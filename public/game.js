const socket = io();
const $ = id => document.getElementById(id);
let myIndex = null, roomCode = null, isHost = false, state = null, selectedCharacter = null, locked = false, selectedMode = "classic";
const characterNames = {raio:"RAIO",brutus:"BRUTUS",sombra:"SOMBRA",luna:"LUNA"};
const colors = {raio:"#36a9e8",brutus:"#d85b55",sombra:"#48a77c",luna:"#a77bd8"};
const moveNames = {cima:"CIMA",baixo:"BAIXO",frente:"FRENTE"};
let fighterAnims = [{type:"idle",started:0,move:"frente"},{type:"idle",started:0,move:"frente"}];
function playAnim(index,type,move="frente"){fighterAnims[index]={type,move,started:performance.now()};}
function playBattleResult(r){playAnim(r.attacker,"attack",r.attackMove);playAnim(r.defender,r.hit?"hurt":"block",r.attackMove);}

function show(id){$(id).classList.remove("hidden")}
function hide(id){$(id).classList.add("hidden")}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2300)}
function setError(msg){$("entryError").textContent=msg}
function getName(){return $("playerName").value.trim() || "Lutador"}

$("createBtn").onclick=()=>{setError("");socket.emit("create-room",{name:getName()})};
$("joinBtn").onclick=()=>{setError("");socket.emit("join-room",{code:$("roomCode").value,name:getName()})};
$("copyCode").onclick=async()=>{try{await navigator.clipboard.writeText(roomCode);toast("Código copiado!")}catch{toast("Código: "+roomCode)}};
$("characterGrid").addEventListener("click",e=>{const card=e.target.closest("[data-character]");if(!card)return;selectedCharacter=card.dataset.character;document.querySelectorAll(".fighter-card").forEach(c=>c.classList.toggle("selected",c===card));socket.emit("choose-character",{character:selectedCharacter});});
$("startBtn").onclick=()=>socket.emit("start-match",{mode:selectedMode});
$("modeSelect").addEventListener("click",e=>{const card=e.target.closest("[data-mode]");if(!card||!isHost)return;selectedMode=card.dataset.mode;document.querySelectorAll(".mode-card").forEach(c=>c.classList.toggle("selected",c===card));$("selectedModeHint").textContent="Modo selecionado: "+(selectedMode==="trio"?"Soco, Agarrão e Defesa":"Luta Estratégica")+".";socket.emit("select-mode",{mode:selectedMode});});
$("moveControls").addEventListener("click",e=>{const btn=e.target.closest("[data-move]");if(!btn||locked||!state)return;socket.emit("submit-move",{move:btn.dataset.move});locked=true;hide("moveControls");show("waiting");$("turnDescription").textContent="Sua escolha está protegida. Aguarde o adversário.";});
$("trioMoveControls").addEventListener("click",e=>{const btn=e.target.closest("[data-trio-move]");if(!btn||locked||!state||state.mode!=="trio"||state.phase!=="playing")return;socket.emit("submit-move",{move:btn.dataset.trioMove});locked=true;hide("trioMoveControls");show("waiting");$("turnDescription").textContent="Sua escolha está protegida. Aguarde o adversário.";});
$("coinChoiceButtons").addEventListener("click",e=>{const btn=e.target.closest("[data-side]");if(!btn||!state||state.phase!=="coin-choice"||state.coinChooser!==myIndex)return;socket.emit("choose-coin-side",{side:btn.dataset.side});hide("coinChoiceButtons");show("coinWaiting");$("coinTitle").textContent="Face escolhida!";$("coinDescription").textContent="A moeda será lançada agora.";});
$("backLobby").onclick=()=>toast("Para sair da partida, feche esta página.");

socket.on("room-created",d=>{roomCode=d.code;myIndex=d.playerIndex;isHost=true;enterLobby()});
socket.on("joined-room",d=>{roomCode=d.code;myIndex=d.playerIndex;isHost=false;enterLobby()});
socket.on("error-message",setError);
socket.on("move-locked",()=>{locked=true;hide("moveControls");hide("trioMoveControls");show("waiting")});
socket.on("coin-result",d=>{toast("Round "+d.round+": deu "+d.face+"! "+(d.firstAttacker===myIndex?"Você começa atacando!":"Seu adversário começa atacando!"));});
socket.on("player-disconnected",()=>toast("Seu adversário desconectou."));
socket.on("state",s=>{state=s;renderState()});

function enterLobby(){hide("entry");show("lobby");$("roomCodeDisplay").textContent=roomCode;toast(isHost?"Sala criada!":"Você entrou na sala!")}
function renderState(){
  if(!state)return;
  if(state.phase==="lobby"){
    show("lobby");hide("game");
    const p0=state.players[0],p1=state.players[1];
    $("p0Name").textContent=p0?.name||"Aguardando...";
    $("p1Name").textContent=p1?.name||"Aguardando amigo...";
    $("p0Character").textContent=p0?.character?characterNames[p0.character]:"Escolhendo personagem";
    $("p1Character").textContent=p1?.character?characterNames[p1.character]:"Aguardando escolha";
    selectedMode=state.mode||selectedMode;
    document.querySelectorAll(".mode-card").forEach(c=>c.classList.toggle("selected",c.dataset.mode===selectedMode));
    $("selectedModeHint").textContent="Modo selecionado: "+(selectedMode==="trio"?"Soco, Agarrão e Defesa":"Luta Estratégica")+".";
    document.querySelectorAll(".mode-card").forEach(c=>c.disabled=!isHost);
    $("startBtn").disabled=!(isHost&&p0?.character&&p1?.character);
    $("startBtn").textContent=isHost?"Iniciar partida":"Aguardando o host iniciar";
    $("lobbyStatus").textContent=(!p1?"Compartilhe o código com seu amigo.":(p0?.character&&p1?.character?"Os dois estão prontos!":"Os dois jogadores devem escolher um personagem."));
  } else {
    hide("lobby");show("game");
    renderGame();
  }
}
function renderGame(){
  const p0=state.players[0],p1=state.players[1];
  if(state.mode==="trio"){hide("coinPanel");hide("coinChoiceButtons");hide("coinWaiting");renderTrioGame();return;}
  show("moveControls");hide("trioMoveControls");
  $("coinPanel").classList.add("hidden");
  $("gameP0").textContent=(p0?.name||"JOGADOR 1").toUpperCase();
  $("gameP1").textContent=(p1?.name||"JOGADOR 2").toUpperCase();
  $("fighter0Name").textContent=characterNames[p0?.character]||"RAIO";
  $("fighter1Name").textContent=characterNames[p1?.character]||"BRUTUS";
  $("hp0Text").textContent=(state.scores?.[0] ?? (10-state.hp[1]))+" acertos";$("hp1Text").textContent=(state.scores?.[1] ?? (10-state.hp[0]))+" acertos";
  $("hp0").style.width=((state.scores?.[0] ?? (10-state.hp[1]))*10)+"%";$("hp1").style.width=((state.scores?.[1] ?? (10-state.hp[0]))*10)+"%";
  $("turn").textContent=state.action;
  $("roundNumber").textContent=state.round;
  hide("coinPanel");
  if(state.phase==="coin-choice"){
    hide("moveControls");hide("waiting");show("coinPanel");
    $("roleBadge").textContent="MOEDA";
    $("turnTitle").textContent="Definindo quem começa";
    $("turnDescription").textContent="O direito de escolher a face muda a cada round conforme as regras.";
    $("arenaMessage").textContent="ROUND "+state.round+" · MOEDA";
    if(state.coinChooser===myIndex){
      $("coinTitle").textContent="Você escolhe a face";
      $("coinDescription").textContent="Escolha cara ou coroa. Seu adversário ficará com a outra face.";
      show("coinChoiceButtons");hide("coinWaiting");
    }else{
      $("coinTitle").textContent="Seu adversário escolhe a face";
      $("coinDescription").textContent="Você receberá automaticamente a face oposta.";
      hide("coinChoiceButtons");show("coinWaiting");
    }
    $("battleLog").textContent="A moeda define quem dará o primeiro golpe.";
    return;
  }
  if(state.phase==="round-finished"){
    hide("moveControls");hide("waiting");
    $("roleBadge").textContent="ROUND CONCLUÍDO";
    $("turnTitle").textContent=state.roundWinner==="draw"?"EMPATE NO ROUND":(state.roundWinner===myIndex?"VOCÊ VENCEU O ROUND":"SEU ADVERSÁRIO VENCEU O ROUND");
    $("turnDescription").textContent="Placar do round: "+state.scores[0]+" × "+state.scores[1]+" acertos. Próxima etapa em instantes.";
    $("arenaMessage").textContent="ROUND "+state.round+" FINALIZADO";
    $("battleLog").textContent="Rounds vencidos: "+state.roundWins[0]+" × "+state.roundWins[1]+".";
    return;
  }
  if(state.phase==="finished"){
    hide("moveControls");hide("trioMoveControls");trioControls.style.display="none";hide("waiting");
    $("roleBadge").textContent="FIM DE JOGO";
    $("turnTitle").textContent=state.winner==="draw"?"EMPATE!":(state.winner===myIndex?"VOCÊ VENCEU!":"VOCÊ PERDEU!");
    $("turnDescription").textContent="Partida encerrada. Rounds vencidos: "+state.roundWins[0]+" × "+state.roundWins[1]+". Cada round teve 20 ações.";
    $("arenaMessage").textContent=state.winner==="draw"?"EMPATE":"FIM DE JOGO";
    $("battleLog").textContent=`Rounds vencidos: ${state.roundWins[0]} × ${state.roundWins[1]}. `+(state.lastResult?resultText(state.lastResult):"Partida encerrada.");
    playAnim(0,state.winner==="draw"?"idle":(state.winner===0?"victory":"defeat"));playAnim(1,state.winner==="draw"?"idle":(state.winner===1?"victory":"defeat"));
    return;
  }
  if(state.phase==="reveal"&&state.lastResult){
    hide("moveControls");hide("waiting");
    $("roleBadge").textContent="JOGADA REVELADA";
    $("turnTitle").textContent=state.lastResult.hit?"GOLPE ACERTOU!":"DEFESA PERFEITA!";
    $("turnDescription").textContent=resultText(state.lastResult);
    $("arenaMessage").textContent=state.lastResult.hit?"IMPACTO!":"BLOQUEADO!";
    $("battleLog").textContent=resultText(state.lastResult);
    playBattleResult(state.lastResult);
    return;
  }
  const role=state.attacker===myIndex?"ATACANTE":"DEFENSOR";
  const actionLabels = role==="ATACANTE"
    ? {cima:"GOLPE AÉREO",baixo:"GOLPE RASTEIRO",frente:"GOLPE DIRETO"}
    : {cima:"DEFESA AÉREA",baixo:"DEFESA RASTEIRA",frente:"DEFESA EM PÉ"};
  document.querySelectorAll(".move-btn").forEach(btn=>{
    const label=btn.querySelector("b");
    if(label) label.textContent=actionLabels[btn.dataset.move];
    btn.setAttribute("aria-label",actionLabels[btn.dataset.move]||"Movimento");
  });
  $("roleBadge").textContent=role;
  $("roleBadge").className="role-badge "+(role==="DEFENSOR"?"defender":"");
  $("turnTitle").textContent=role==="ATACANTE"?"Escolha seu ataque":"Escolha sua defesa";
  $("turnDescription").textContent="Cada jogador escolhe em segredo. As duas escolhas só aparecem quando ambos confirmarem.";
  $("arenaMessage").textContent="ROUND "+state.round+" · AÇÃO "+state.action+" / 20";
  $("battleLog").textContent=state.submitted[myIndex]?"Sua jogada está confirmada. Aguardando...":"Escolhas secretas: ninguém vê a jogada do adversário.";
  if(state.submitted[myIndex]){hide("moveControls");show("waiting");locked=true;}
  else{show("moveControls");hide("waiting");locked=false;}
}

function renderTrioGame(){
  // Controles do modo trio são independentes dos controles do modo clássico.
  const trioControls = $("trioMoveControls");
  hide("moveControls");
  trioControls.style.display = "flex";
  trioControls.classList.add("hidden");
  const p0=state.players[0],p1=state.players[1];
  $("gameP0").textContent=(p0?.name||"JOGADOR 1").toUpperCase();
  $("gameP1").textContent=(p1?.name||"JOGADOR 2").toUpperCase();
  $("fighter0Name").textContent=characterNames[p0?.character]||"RAIO";
  $("fighter1Name").textContent=characterNames[p1?.character]||"BRUTUS";
  $("roundNumber").textContent=state.action;
  $("turn").textContent=state.action;
  document.querySelector(".round-pill").textContent="RODADA "+state.action+" · MÁX. 11";
  $("hp0Text").textContent=(state.scores?.[0]||0)+" pontos";
  $("hp1Text").textContent=(state.scores?.[1]||0)+" pontos";
  $("hp0").style.width=Math.min(100,(state.scores?.[0]||0)/6*100)+"%";
  $("hp1").style.width=Math.min(100,(state.scores?.[1]||0)/6*100)+"%";
  $("roundNumber").textContent=state.action;
  $("coinPanel").classList.add("hidden");
  const trioMoves=[
    {id:"soco",icon:"👊",label:"SOCO"},
    {id:"agarrao",icon:"🤼",label:"AGARRÃO"},
    {id:"defesa",icon:"🛡️",label:"DEFESA"}
  ];
  document.querySelectorAll(".trio-move-btn").forEach(btn=>{
    const m=trioMoves.find(move=>move.id===btn.dataset.trioMove);
    if(!m)return;
    btn.querySelector(".action-icon").textContent=m.icon;
    btn.querySelector("b").textContent=m.label;
    btn.setAttribute("aria-label",m.label);
  });
  $("arenaMessage").textContent="SOCO · AGARRÃO · DEFESA";
  $("roleBadge").textContent="ESCOLHA SECRETA";
  $("roleBadge").className="role-badge";
  $("turnTitle").textContent="Escolha sua jogada";
  $("turnDescription").textContent="Até 11 rodadas. O primeiro a alcançar 6 pontos vence.";
  if(state.phase==="reveal"&&state.lastResult){
    hide("moveControls");hide("trioMoveControls");hide("waiting");
    const r=state.lastResult, names={soco:"SOCO",agarrao:"AGARRÃO",defesa:"DEFESA"};
    $("roleBadge").textContent=r.winner==="draw"?"EMPATE":"PONTO PARA "+state.players[r.winner].name.toUpperCase();
    $("turnTitle").textContent=r.winner==="draw"?"EMPATE NA RODADA":"PONTO!";
    $("turnDescription").textContent=state.players[0].name+" escolheu "+names[r.moves[0]]+" · "+state.players[1].name+" escolheu "+names[r.moves[1]];
    $("battleLog").textContent=r.winner==="draw"?"Escolhas iguais: ninguém pontua.":state.players[r.winner].name+" marcou 1 ponto!";
    $("arenaMessage").textContent=r.winner==="draw"?"EMPATE!":"PONTO!";
    if(r.winner!=="draw"){playAnim(r.winner,"victory");playAnim(1-r.winner,"hurt","frente");}
    return;
  }
  if(state.phase==="finished"){
    hide("moveControls");hide("trioMoveControls");trioControls.style.display="none";hide("waiting");
    $("roleBadge").textContent="FIM DE JOGO";
    $("turnTitle").textContent=state.winner==="draw"?"EMPATE!":(state.winner===myIndex?"VOCÊ VENCEU!":"VOCÊ PERDEU!");
    $("turnDescription").textContent="Placar final: "+state.scores[0]+" × "+state.scores[1]+".";
    $("battleLog").textContent=(state.lastResult?.winner==="draw"?"Última rodada empatada, sem pontos. ":"")+
      "Partida encerrada em "+state.action+" rodada(s).";
    $("arenaMessage").textContent=state.winner==="draw"?"EMPATE":"VITÓRIA!";
    return;
  }
  $("battleLog").textContent="Rodada "+state.action+" de 11 · Primeiro a 6 pontos vence.";
  const myChoiceIsLocked = Array.isArray(state.submitted) && state.submitted[myIndex] === true;
  if(state.phase !== "playing"){
    hide("trioMoveControls");trioControls.style.display="none";
    show("waiting");
    $("waiting").querySelector("b").textContent="Aguardando a próxima rodada...";
    $("waiting").querySelector("span").textContent="As escolhas continuam protegidas.";
    locked=true;
  } else if(myChoiceIsLocked){
    hide("trioMoveControls");trioControls.style.display="none";
    show("waiting");
    $("waiting").querySelector("b").textContent="Movimento confirmado!";
    $("waiting").querySelector("span").textContent="Aguardando o adversário...";
    locked=true;
  } else {
    hide("waiting");
    $("waiting").querySelector("b").textContent="Movimento confirmado!";
    $("waiting").querySelector("span").textContent="Aguardando o adversário...";
    trioControls.classList.remove("hidden");
    trioControls.style.display="flex";
    locked=false;
  }
}

function resultText(r){const attack={cima:"golpe aéreo",frente:"golpe direto",baixo:"golpe rasteiro"}[r.attackMove];const defense={cima:"defesa aérea",frente:"defesa em pé",baixo:"defesa rasteira"}[r.defendMove];return `${state.players[r.attacker].name} usou ${attack} · ${state.players[r.defender].name} usou ${defense} · ${r.hit?"ACERTO! +1 PONTO":"BLOQUEIO!"}`}

// Pixel-art fighters with per-player, move-specific combat animation.
function drawFighter(canvas, character, facing, time, motion){
  const ctx=canvas.getContext("2d");ctx.clearRect(0,0,180,190);
  const color=colors[character]||"#36a9e8",dark="#20243a",skin="#e9ae83",gold="#f5d65e";
  const elapsed=time-(motion.started||0),duration=760,p=Math.max(0,Math.min(1,elapsed/duration));
  const pulse=Math.sin(time/115),move=motion.move||"frente",type=motion.type||"idle";
  let x=0,y=Math.sin(time/210)*2,lean=0,tilt=0,arm=0,leg=0,flash=0;
  const ease=t=>1-Math.pow(1-t,3),q=ease(p);
  if(type==="attack"){
    if(move==="cima"){y-=Math.sin(p*Math.PI)*25;lean=facing*8;arm=-38*q;leg=18*q;}
    else if(move==="baixo"){y+=Math.sin(p*Math.PI)*5;lean=facing*17*q;arm=12*q;leg=42*q;}
    else{lean=facing*25*Math.sin(p*Math.PI);arm=-48*Math.sin(p*Math.PI);leg=12*Math.sin(p*Math.PI);}
  }else if(type==="block"){
    if(move==="cima"){arm=-42; y+=2;}
    else if(move==="baixo"){y+=10;leg=25;}
    else{arm=30;lean=-facing*5;}
  }else if(type==="hurt"){
    flash=p<.22?1:0;
    if(move==="cima"){lean=-facing*20*Math.sin(p*Math.PI);y+=Math.sin(p*Math.PI)*12;}
    else if(move==="baixo"){y+=Math.sin(Math.min(1,p*1.6)*Math.PI/2)*25;tilt=facing*18*Math.sin(p*Math.PI);}
    else{lean=-facing*27*Math.sin(p*Math.PI);x=-facing*12*Math.sin(p*Math.PI);}
  }else if(type==="victory"){y-=Math.abs(pulse)*7;arm=-35;}
  else if(type==="defeat"){y+=18;lean=-facing*12;}
  if(type==="attack"&&p>.35&&p<.72 || type==="hurt"&&flash){ctx.fillStyle=type==="hurt"?"#fff":"#ffe28a";ctx.globalAlpha=.7;ctx.fillRect(22,18,136,145);ctx.globalAlpha=1;}
  const px=(a,b,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(a),Math.round(b),w,h);};
  ctx.save();ctx.translate(90+x,0);ctx.rotate(tilt*Math.PI/180);ctx.translate(-90,0);
  // Ground shadow and chunky pixel-art legs
  const crouch=move==="baixo"&&(type==="block"||type==="attack");
  px(52,169,78,7,"#34251f66");
  px(62+leg*.25,128+y+(crouch?10:0),23,37,dark);px(98-leg*.25,128+y+(crouch?10:0),23,37,dark);
  px(55+leg*.25,160+y+(crouch?10:0),34,12,color);px(94-leg*.25,160+y+(crouch?10:0),34,12,color);
  px(60,84+y+(crouch?8:0),62,54,color);px(60,119+y+(crouch?8:0),62,8,gold);px(84,119+y+(crouch?8:0),13,9,dark);
  // Rear arm
  px(43,91+y,17,34,skin);px(38,119+y,26,12,color);
  // Front arm changes pose for attack and guard
  if(type==="attack"&&move==="cima"){
    px(117,57+y,16,38,skin);px(112,48+y,25,18,color);px(119,39+y,13,12,gold);
  }else if(type==="attack"&&move==="baixo"){
    px(112,111+y,43,13,skin);px(145,106+y,17,20,color);
  }else if(type==="attack"||type==="block"){
    const ay=type==="block"?(move==="cima"?36:move==="baixo"?101:61):83;
    const ax=type==="block"?111:116;
    px(ax,ay+y,17,43,skin);px(ax-5,ay-7+y,27,16,color);px(ax+10,ay+29+y,15,13,gold);
  }else{px(120,91+y,17,34,skin);px(117,119+y,25,12,color);}
  // Head, hair and character silhouette
  px(59,28+y,62,57,skin);px(55,21+y,70,20,dark);px(54,32+y,12,25,dark);px(114,32+y,12,25,dark);
  px(66,17+y,36,10,color);px(58,25+y,16,9,color);
  px(72,54+y,8,7,dark);px(102,54+y,8,7,dark);px(83,72+y,16,4,"#9a4e50");
  if(character==="raio"){px(79,5+y,22,9,gold);px(91,0+y,8,17,"#fff0a0");}
  if(character==="brutus"){px(48,80+y,17,18,"#d9a16f");px(116,80+y,17,18,"#d9a16f");}
  if(character==="sombra"){px(56,20+y,68,8,"#253c42");px(62,37+y,56,7,"#b6f0c8");}
  if(character==="luna"){px(60,20+y,15,12,gold);px(105,20+y,15,12,gold);}
  ctx.restore();
  // Small impact sparks on the receiving fighter
  if(type==="hurt"&&p<.55){
    const a=1-p/.55;ctx.save();ctx.globalAlpha=a;ctx.fillStyle="#fff0a0";
    for(let i=0;i<5;i++){const sx=90+Math.cos(i*1.25+time/40)*(25+p*25),sy=85+Math.sin(i*1.25+time/40)*28;ctx.fillRect(sx,sy,5,5);}
    ctx.restore();
  }
  // Return to idle after the one-shot animation without changing game state.
  if(type!=="idle"&&type!=="victory"&&type!=="defeat"&&p>=1)motion.type="idle";
}
function animate(){
  const now=performance.now();
  document.querySelectorAll(".fighter canvas").forEach((c,i)=>drawFighter(c,state?.players?.[i]?.character||(i?"brutus":"raio"),i===0?1:-1,now,fighterAnims[i]));
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);


// PREDICT SD animation pass
const sdPalettes = {
  raio:{main:"#35b8f2",shade:"#17618e",light:"#9ce9ff",accent:"#ffe36b",hair:"#172b46",skin:"#f2bd91"},
  brutus:{main:"#d85c58",shade:"#7d303c",light:"#ff9b78",accent:"#f0c36b",hair:"#3a2630",skin:"#d99a72"},
  sombra:{main:"#4bb58b",shade:"#205e57",light:"#a7f1c8",accent:"#c7f4e1",hair:"#183b3d",skin:"#dca987"},
  luna:{main:"#a982e8",shade:"#59458e",light:"#e0c9ff",accent:"#ffe58a",hair:"#382a58",skin:"#f2c3a9"}
};
function drawFighter(canvas, character, facing, time, motion){
  const ctx=canvas.getContext("2d"), W=180,H=190;
  ctx.clearRect(0,0,W,H);
  const pal=sdPalettes[character]||sdPalettes.raio;
  const type=motion?.type||"idle", move=motion?.move||"frente";
  const elapsed=time-(motion?.started||0), duration=type==="victory"?1200:820;
  const p=Math.max(0,Math.min(1,elapsed/duration));
  const wave=Math.sin(time/170), hit=Math.sin(p*Math.PI), ease=1-Math.pow(1-p,3);
  let x=0,y=0,lean=0,tilt=0,crouch=0,armReach=0,armLift=0,legSpread=0;
  if(type==="idle"){y=wave*1.8; x=Math.sin(time/380)*1.5;}
  if(type==="attack"){
    if(move==="cima"){y=-Math.sin(p*Math.PI)*25;armLift=-42*hit;legSpread=12*hit;lean=facing*5;}
    else if(move==="baixo"){crouch=18*hit;lean=facing*15*hit;legSpread=28*hit;armReach=17*hit;}
    else{lean=facing*19*hit;armReach=43*hit;x=facing*8*hit;}
  }
  if(type==="block"){
    if(move==="cima"){armLift=-43;crouch=1;y=-3;}
    else if(move==="baixo"){crouch=20;legSpread=15;armReach=9;}
    else{armReach=18;lean=-facing*4;}
  }
  if(type==="hurt"){
    x=-facing*18*hit;lean=-facing*23*hit;
    if(move==="cima")y=12*hit;
    if(move==="baixo"){crouch=14*hit;tilt=facing*14*hit;}
  }
  if(type==="victory"){y=-Math.abs(wave)*8;armLift=-38;legSpread=7;}
  if(type==="defeat"){y=13;tilt=facing*8;crouch=10;}
  const px=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),w,h);};
  const rect=(x,y,w,h,color)=>px(x,y,w,h,color);
  ctx.save();
  ctx.translate(90+x,0);ctx.rotate(tilt*Math.PI/180);ctx.translate(-90,0);
  // Ground shadow and chunky boots
  ctx.globalAlpha=.28;ctx.fillStyle="#211b2c";ctx.beginPath();ctx.ellipse(90,174,39-crouch*.45,7,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
  const baseY=129+crouch*.45+y;
  rect(57-legSpread*.2,baseY,27,31,pal.shade);rect(96+legSpread*.2,baseY,27,31,pal.shade);
  rect(51-legSpread*.2,baseY+24,36,13,pal.accent);rect(93+legSpread*.2,baseY+24,36,13,pal.accent);
  rect(55,baseY+34,35,5,"#26263c");rect(92,baseY+34,35,5,"#26263c");
  // Torso, belt and shoulder pads
  const torsoY=83+crouch*.2+y;
  rect(55,torsoY,70,52-crouch*.15,pal.shade);
  rect(61,torsoY-3,58,48-crouch*.15,pal.main);
  rect(58,torsoY+32,64,9,pal.accent);rect(84,torsoY+30,13,13,"#fff0ad");
  rect(48,torsoY+1,17,19,pal.light);rect(116,torsoY+1,17,19,pal.light);
  // Back arm
  rect(43,torsoY+15,17,31,pal.skin);rect(39,torsoY+39,23,12,pal.shade);
  // Front arm pose changes by action
  if(type==="attack"&&move==="cima"){
    rect(116,torsoY-35+armLift,17,38,pal.skin);rect(110,torsoY-42+armLift,29,17,pal.main);
    rect(116,torsoY-52+armLift,18,12,pal.accent);
  }else if(type==="attack"&&move==="baixo"){
    rect(112+armReach,torsoY+28,38,13,pal.skin);rect(142+armReach,torsoY+22,19,19,pal.accent);
  }else if(type==="attack"||type==="block"){
    const reach=type==="block"?armReach:armReach;
    const ay=type==="block"?(move==="cima"?torsoY-42:move==="baixo"?torsoY+26:torsoY+7):torsoY+8;
    rect(116+reach,ay+armLift,17,33,pal.skin);rect(111+reach,ay-5+armLift,27,16,pal.main);
    rect(129+reach,ay+18+armLift,14,12,pal.accent);
  }else{
    rect(119,torsoY+15,17,31,pal.skin);rect(116,torsoY+39,24,12,pal.shade);
  }
  // Oversized SD head (large head / compact body)
  const headY=24+crouch*.12+y;
  rect(54,headY+9,72,57,pal.skin);rect(49,headY+19,10,34,pal.skin);rect(121,headY+19,10,34,pal.skin);
  // Hair cap and signature silhouette
  rect(51,headY+2,78,22,pal.hair);rect(47,headY+13,13,29,pal.hair);rect(120,headY+13,13,29,pal.hair);
  rect(59,headY-5,62,13,pal.main);rect(65,headY+5,50,7,pal.shade);
  // Expressive eyes, brows and mouth
  rect(68,headY+34,12,8,"#fff");rect(101,headY+34,12,8,"#fff");
  rect(73,headY+35,5,7,"#22243a");rect(106,headY+35,5,7,"#22243a");
  rect(66,headY+29,15,4,pal.hair);rect(100,headY+29,15,4,pal.hair);
  rect(86,headY+53,12,3,"#9a4e58");
  // Individual character details
  if(character==="raio"){rect(73,headY-15,28,13,pal.accent);rect(94,headY-22,12,20,"#fff3a6");rect(58,torsoY+10,8,20,pal.light);}
  if(character==="brutus"){rect(43,headY+3,20,15,pal.accent);rect(117,headY+3,20,15,pal.accent);rect(75,headY+55,30,8,pal.hair);}
  if(character==="sombra"){rect(51,headY+13,78,9,pal.shade);rect(67,headY+35,47,5,pal.light);rect(79,torsoY+5,22,22,pal.accent);}
  if(character==="luna"){rect(53,headY-5,17,18,pal.accent);rect(112,headY-5,17,18,pal.accent);rect(79,torsoY+7,22,19,pal.light);}
  ctx.restore();
  // Action trails / impact stars / guard shimmer
  if(type==="attack"&&p>.12&&p<.82){
    ctx.save();ctx.globalAlpha=.65*hit;ctx.strokeStyle=pal.light;ctx.lineWidth=5;ctx.lineCap="square";
    ctx.beginPath();
    if(move==="cima"){ctx.moveTo(130,85);ctx.lineTo(151,40);ctx.lineTo(160,20);}
    else if(move==="baixo"){ctx.moveTo(119,145);ctx.lineTo(151,157);ctx.lineTo(169,151);}
    else{ctx.moveTo(132,96);ctx.lineTo(160,88);ctx.lineTo(176,82);}
    ctx.stroke();ctx.restore();
  }
  if(type==="hurt"&&p<.7){
    ctx.save();ctx.globalAlpha=1-p/.7;
    for(let i=0;i<7;i++){const a=i*Math.PI*2/7+time/65;rect(90+Math.cos(a)*38,86+Math.sin(a)*34,5,5,"#fff2a0");}
    ctx.restore();
  }
  if(type==="block"&&p<.8){
    ctx.save();ctx.globalAlpha=.25+.25*Math.sin(time/35);ctx.strokeStyle="#b9edff";ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(90,94,55,Math.PI*1.08,Math.PI*1.92);ctx.stroke();ctx.restore();
  }
  canvas.style.filter=type==="hurt"&&p<.25?"brightness(1.8) saturate(.7)":"none";
  if(type!=="idle"&&type!=="victory"&&type!=="defeat"&&p>=1)motion.type="idle";
}
