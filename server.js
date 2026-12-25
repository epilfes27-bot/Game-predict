const express = require("express");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, methods: ["GET", "POST"] },
  pingInterval: 25000,
  pingTimeout: 20000
});

const publicDir = path.join(__dirname, "public");
app.use(express.static(publicDir));
app.get("/", (_req, res) => res.sendFile(path.join(publicDir, "index.html")));
app.get("/health", (_req, res) => res.status(200).json({ ok: true, game: "PREDICT" }));

const rooms = new Map();
const MOVES = ["cima", "baixo", "frente"];
const CHARACTERS = ["raio", "brutus", "sombra", "luna"];
const ACTIONS_PER_PLAYER = 10;
const TOTAL_ACTIONS = ACTIONS_PER_PLAYER * 2;
const REVEAL_MS = 3000;

function roomCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function publicState(room) {
  // Nunca enviar as escolhas privadas antes de ambos confirmarem.
  return {
    code: room.code,
    players: room.players.map(player => player && ({
      name: player.name,
      character: player.character,
      connected: Boolean(player.socketId)
    })),
    phase: room.phase,
    mode: room.mode || "classic",
    round: room.round,
    action: room.action,
    maxActions: TOTAL_ACTIONS,
    attacksPerPlayer: ACTIONS_PER_PLAYER,
    hp: [...room.hp],
    scores: [...room.scores],
    roundWins: [...room.roundWins],
    attacker: room.attacker,
    submitted: room.picks.map(Boolean),
    coinChooser: room.coinChooser,
    roundWinner: room.roundWinner,
    lastResult: room.lastResult,
    winner: room.winner,
    modeRound: room.action,
    maxModeRounds: 11
  };
}

function emitState(room) {
  io.to(room.code).emit("state", publicState(room));
}

function validName(name) {
  return String(name || "").trim().slice(0, 18) || "Lutador";
}

function findPlayer(room, socketId) {
  return room.players.findIndex(player => player && player.socketId === socketId);
}

function getRoomForSocket(socketId) {
  for (const room of rooms.values()) {
    const playerIndex = findPlayer(room, socketId);
    if (playerIndex !== -1) return { room, playerIndex };
  }
  return null;
}

function prepareRound(room, roundNumber) {
  // O modo Soco/Agarrão/Defesa é simultâneo: nunca usa sorteio de moeda.
  if (room.mode === "trio") {
    room.round = roundNumber;
    room.action = 1;
    room.hp = [10, 10];
    room.scores = [0, 0];
    room.attacker = null;
    room.picks = [null, null];
    room.lastResult = null;
    room.roundWinner = null;
    room.coinChooser = null;
    room.coinSide = null;
    room.phase = "playing";
    emitState(room);
    return;
  }
  room.round = roundNumber;
  room.action = 1;
  room.hp = [10, 10];
  room.scores = [0, 0];
  room.attacker = 0;
  room.picks = [null, null];
  room.lastResult = null;
  room.roundWinner = null;
  room.coinSide = null;

  // 1º round: CPU sorteia quem escolhe a face.
  // 2º round: o direito passa ao outro jogador.
  // 3º round (se necessário): CPU sorteia novamente.
  if (roundNumber === 1 || roundNumber === 3) {
    room.coinChooser = crypto.randomInt(0, 2);
    if (roundNumber === 1) room.firstCoinChooser = room.coinChooser;
  } else {
    room.coinChooser = 1 - room.firstCoinChooser;
  }

  room.phase = "coin-choice";
  emitState(room);
}

function finishMatch(room) {
  room.phase = "finished";
  room.winner = room.roundWins[0] === room.roundWins[1]
    ? "draw"
    : (room.roundWins[0] > room.roundWins[1] ? 0 : 1);
  emitState(room);
}

function finishRound(room) {
  room.roundWinner = room.scores[0] === room.scores[1]
    ? "draw"
    : (room.scores[0] > room.scores[1] ? 0 : 1);
  if (room.roundWinner !== "draw") room.roundWins[room.roundWinner] += 1;
  room.phase = "round-finished";
  emitState(room);

  setTimeout(() => {
    const current = rooms.get(room.code);
    if (!current || current.phase !== "round-finished") return;

    if (current.round === 1) {
      prepareRound(current, 2); // Os dois primeiros rounds são obrigatórios.
      return;
    }

    if (current.round === 2 && current.roundWins[0] === current.roundWins[1]) {
      prepareRound(current, 3); // Terceiro round somente em caso de empate.
      return;
    }

    finishMatch(current);
  }, REVEAL_MS);
}

function finishAction(room) {
  const attackPlayer = room.attacker;
  const defendPlayer = 1 - attackPlayer;
  const attackMove = room.picks[attackPlayer];
  const defendMove = room.picks[defendPlayer];
  const hit = attackMove !== defendMove;

  if (hit) {
    room.scores[attackPlayer] += 1;
    room.hp[defendPlayer] = Math.max(0, room.hp[defendPlayer] - 1);
  }

  room.lastResult = {
    round: room.round,
    action: room.action,
    attacker: attackPlayer,
    defender: defendPlayer,
    attackMove,
    defendMove,
    hit,
    points: hit ? 1 : 0
  };
  room.picks = [null, null];

  if (room.action >= TOTAL_ACTIONS) {
    finishRound(room);
    return;
  }

  room.phase = "reveal";
  emitState(room);
  setTimeout(() => {
    const current = rooms.get(room.code);
    if (!current || current.phase !== "reveal") return;
    current.action += 1;
    current.attacker = 1 - current.attacker;
    current.phase = "playing";
    current.lastResult = null;
    emitState(current);
  }, REVEAL_MS);
}

io.on("connection", socket => {
  socket.on("create-room", payload => {
    let code = roomCode();
    while (rooms.has(code)) code = roomCode();
    const room = {
      code,
      hostId: socket.id,
      players: [
        { socketId: socket.id, name: validName(payload && payload.name), character: null },
        null
      ],
      phase: "lobby",
      mode: "classic",
      round: 1,
      action: 1,
      hp: [10, 10],
      scores: [0, 0],
      roundWins: [0, 0],
      attacker: 0,
      picks: [null, null],
      coinChooser: null,
      firstCoinChooser: null,
      coinSide: null,
      roundWinner: null,
      lastResult: null,
      winner: null
    };
    rooms.set(code, room);
    socket.join(code);
    socket.emit("room-created", { code, playerIndex: 0 });
    emitState(room);
  });

  socket.on("join-room", payload => {
    const code = String(payload && payload.code || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return socket.emit("error-message", "Sala não encontrada. Confira o código.");
    if (room.phase !== "lobby") return socket.emit("error-message", "Esta partida já começou.");
    if (room.players[1] && room.players[1].socketId) {
      return socket.emit("error-message", "Esta sala já está cheia.");
    }
    room.players[1] = {
      socketId: socket.id,
      name: validName(payload && payload.name),
      character: null
    };
    socket.join(code);
    socket.emit("joined-room", { code, playerIndex: 1 });
    emitState(room);
  });

  socket.on("choose-character", payload => {
    const found = getRoomForSocket(socket.id);
    const character = payload && payload.character;
    if (!found || found.room.phase !== "lobby" || !CHARACTERS.includes(character)) return;
    found.room.players[found.playerIndex].character = character;
    emitState(found.room);
  });

  socket.on("select-mode", payload => {
    const found = getRoomForSocket(socket.id);
    if (!found || found.playerIndex !== 0 || found.room.phase !== "lobby") return;
    const mode = payload && payload.mode;
    if (!["classic", "trio"].includes(mode)) return;
    found.room.mode = mode;
    emitState(found.room);
  });

  socket.on("start-match", payload => {
    const found = getRoomForSocket(socket.id);
    if (!found || found.playerIndex !== 0) return;
    const room = found.room;
    if (room.phase !== "lobby") return;
    // O modo também segue junto com o comando de início, evitando iniciar
    // no modo antigo caso a atualização da seleção ainda esteja em trânsito.
    const requestedMode = payload && payload.mode;
    if (["classic", "trio"].includes(requestedMode)) room.mode = requestedMode;
    if (!room.players[1] || !room.players.every(player => player && player.character)) {
      return socket.emit("error-message", "Os dois jogadores precisam entrar e escolher um personagem.");
    }
    room.roundWins = [0, 0];
    room.winner = null;
    if (room.mode === "trio") {
      room.round = 1;
      room.action = 1;
      room.scores = [0, 0];
      room.picks = [null, null];
      room.lastResult = null;
      room.phase = "playing";
      emitState(room);
    } else {
      prepareRound(room, 1);
    }
  });

  socket.on("choose-coin-side", payload => {
    const found = getRoomForSocket(socket.id);
    const side = payload && payload.side;
    if (!found || found.room.phase !== "coin-choice") return;
    const { room, playerIndex } = found;
    if (playerIndex !== room.coinChooser || !["cara", "coroa"].includes(side)) return;

    room.coinSide = side;
    const otherSide = side === "cara" ? "coroa" : "cara";
    const coinFace = crypto.randomInt(0, 2) === 0 ? "cara" : "coroa";
    room.attacker = coinFace === side ? playerIndex : 1 - playerIndex;
    room.phase = "playing";
    room.action = 1;
    room.picks = [null, null];
    room.lastResult = null;

    io.to(room.code).emit("coin-result", {
      round: room.round,
      chooser: playerIndex,
      chosenSide: side,
      otherSide,
      face: coinFace,
      firstAttacker: room.attacker
    });
    emitState(room);
  });

  function finishTrioAction(room) {
    const a = room.picks[0], b = room.picks[1];
    const beats = {soco: "agarrao", agarrao: "defesa", defesa: "soco"};
    // Escolhas iguais contam como uma rodada normal, mas não dão ponto.
    const winner = a === b ? "draw" : (beats[a] === b ? 0 : 1);
    if (winner !== "draw") room.scores[winner] += 1;
    room.lastResult = {
      mode: "trio",
      action: room.action,
      moves: [a, b],
      winner,
      points: winner === "draw" ? 0 : 1
    };
    room.picks = [null, null];

    const reachedSix = room.scores[0] >= 6 || room.scores[1] >= 6;
    const lastRound = room.action >= 11;
    // Sempre revela o resultado da rodada, inclusive a 11ª ou a que fecha 6 pontos.
    room.phase = "reveal";
    emitState(room);

    setTimeout(() => {
      const current = rooms.get(room.code);
      if (!current || current.phase !== "reveal" || current.mode !== "trio") return;

      if (reachedSix || lastRound) {
        current.phase = "finished";
        current.winner = current.scores[0] === current.scores[1]
          ? "draw"
          : (current.scores[0] > current.scores[1] ? 0 : 1);
        emitState(current);
        return;
      }

      // Empate também consome a rodada: avança sem alterar o placar.
      current.action += 1;
      current.phase = "playing";
      current.lastResult = null;
      emitState(current);
    }, REVEAL_MS);
  }

  socket.on("submit-move", payload => {
    const found = getRoomForSocket(socket.id);
    const move = payload && payload.move;
    if (!found) {
      socket.emit("move-rejected", { message: "Você não está vinculado a uma sala. Entre novamente." });
      return;
    }
    const { room, playerIndex } = found;
    if (room.phase !== "playing") {
      socket.emit("move-rejected", { message: "A partida não está aceitando jogadas neste momento. Aguarde a próxima rodada." });
      return;
    }
    const allowedMoves = room.mode === "trio" ? ["soco", "agarrao", "defesa"] : MOVES;
    if (!allowedMoves.includes(move)) {
      socket.emit("move-rejected", { message: "Ação inválida para o modo de jogo atual. Atualize a página e tente novamente." });
      return;
    }
    if (room.picks[playerIndex] !== null) {
      socket.emit("move-rejected", { message: "Sua jogada desta rodada já foi recebida." });
      return;
    }

    room.picks[playerIndex] = move;
    // Confirma ao jogador somente depois que o servidor gravou a escolha.
    socket.emit("move-locked");

    const bothPlayersSubmitted = room.picks[0] !== null && room.picks[1] !== null;
    if (bothPlayersSubmitted) {
      // No modo trio, não publicar um estado intermediário "playing"
      // com os dois jogadores presos na tela de espera. Revela diretamente.
      if (room.mode === "trio") {
        finishTrioAction(room);
      } else {
        emitState(room);
        finishAction(room);
      }
    } else {
      // Só informa que uma escolha foi feita; o movimento continua secreto.
      emitState(room);
    }
  });

  socket.on("disconnect", () => {
    const found = getRoomForSocket(socket.id);
    if (!found) return;
    const { room, playerIndex } = found;
    room.players[playerIndex].socketId = null;
    io.to(room.code).emit("player-disconnected", { playerIndex });
    emitState(room);
    setTimeout(() => {
      const current = rooms.get(room.code);
      if (current && current.players.every(player => !player || !player.socketId)) rooms.delete(room.code);
    }, 60000);
  });
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, "0.0.0.0", () => console.log(`PREDICT online na porta ${PORT}`));
