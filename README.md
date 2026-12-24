# PREDICT — Luta Estratégica Online

Jogo de navegador multiplayer para dois jogadores, com salas privadas por código, quatro personagens e escolhas secretas.

## Rodar localmente

Requisitos: Node.js 18 ou superior.

```bash
npm install
npm start
```

Abra `http://localhost:3000` em dois navegadores ou dispositivos para testar os dois jogadores.

## Publicar no Render

1. Extraia este ZIP.
2. Envie os arquivos `server.js`, `package.json`, `README.md` e a pasta `public` para a raiz do repositório GitHub.
3. No Render, use um **Web Service** conectado ao repositório.
4. Configure:
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
5. Não configure uma porta fixa. O servidor usa `process.env.PORT` e escuta em `0.0.0.0`.
6. Depois do deploy, abra a URL do Render. A rota `/health` deve responder `{"ok":true,"game":"PREDICT"}`.

## Regras implementadas

- Dois jogadores por sala, com código de convite de seis caracteres.
- Cada jogador escolhe um personagem: Raio, Brutus, Sombra ou Luna.
- A partida tem dois rounds obrigatórios e um terceiro apenas se houver empate após os dois primeiros.
- Cada round tem 20 ações: cada jogador ataca 10 vezes e defende 10 vezes.
- Em cada ação, um jogador ataca e o outro defende; os papéis alternam após cada ação.
- Os movimentos disponíveis são Cima, Baixo e Frente.
- Cada jogador escolhe sem ver a escolha do adversário. O servidor só revela as duas escolhas depois das duas confirmações.
- Ataque e defesa iguais bloqueiam; movimentos diferentes dão 1 ponto ao atacante.
- Vence o round quem fizer mais acertos. Vence a partida quem ganhar mais rounds.
- A moeda tem 50% de chance para Cara e 50% para Coroa; o resultado define quem começa atacando.
- No primeiro round, o computador sorteia quem escolhe a face. No segundo, o direito passa ao outro jogador. Se houver terceiro round, o computador sorteia novamente quem escolhe.

## Observações

- As salas ficam em memória; reiniciar o servidor encerra as partidas em andamento.
- Esta versão ainda não possui reconexão automática após fechar a página.
- Os personagens usam animações geométricas originais provisórias.


## Novo modo: Soco, Agarrão e Defesa

- O host escolhe o modo no lobby antes de iniciar a partida.
- Cada rodada, os dois jogadores escolhem secretamente Soco, Agarrão ou Defesa.
- Soco vence Agarrão; Agarrão vence Defesa; Defesa vence Soco.
- Escolhas iguais empatam e não pontuam.
- Cada vitória vale 1 ponto; vence quem alcançar 6 pontos primeiro.
- A partida tem no máximo 11 rodadas. Se ninguém chegar a 6, vence quem tiver mais pontos; empate no placar final termina empatado.
