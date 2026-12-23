/**
 * 为"真人浏览器"准备一局：3 个 bot + 1 个手动机位。
 *
 * 用法：node qa/room-for-browser.mjs
 * 打印房间码后等待第 4 人加入（浏览器手动输入），随后自动开局并驱动 3 个 bot，
 * 让浏览器里的真人能观察选角页技能说明、对局界面、提示条。
 */
import { io } from 'socket.io-client';

const URL = process.env.SERVER_URL ?? 'http://localhost:3000';
const BOT_NAMES = ['阿甲', '阿乙', '阿丙'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeClient(name) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { name, socket, creds: null, view: null, prompt: null, ended: null, turnTried: -1, room: null };
  socket.on('roomUpdate', (r) => (c.room = r));
  socket.on('view', (v) => (c.view = v));
  socket.on('prompt', (p) => {
    c.prompt = p;
    // prompt 载荷不携带 playerId（服务端按 socket 精确投递），收到即为本人提示
    if (c.creds?.playerId) handle(c, p);
  });
  socket.on('gameEnd', (g) => (c.ended = g));
  socket.on('gameEvent', (e) => {
    const line = e.data?.line;
    if (line) console.log(`   [日志] ${line}`);
  });
  return c;
}

function handle(c, p) {
  const send = (action) => c.socket.emit('action', { promptId: p.promptId, action });
  const me = c.view?.players.find((x) => x.playerId === c.creds.playerId);
  setTimeout(() => {
    switch (p.kind) {
      case 'choose_character':
        send({ type: 'choose_character', characterId: p.options?.[0]?.id ?? '' });
        break;
      case 'play_phase': {
        const turn = c.view?.turnNumber ?? 0;
        if (c.turnTried !== turn && me) {
          c.turnTried = turn;
          const others = c.view.players.filter((x) => x.playerId !== me.playerId && x.alive);
          const equip = me.handCards?.find((x) => ['weapon', 'armor', 'defensive_horse', 'offensive_horse'].includes(x.subType));
          if (equip) return send({ type: 'play_card', cardId: equip.cardId, targets: [] });
          const sha = me.handCards?.find((x) => x.subType === 'sha');
          if (sha && others.length) {
            return send({ type: 'play_card', cardId: sha.cardId, targets: [others[0].playerId] });
          }
        }
        send({ type: 'end_play' });
        break;
      }
      case 'discard': {
        const m = /弃置 (\d+) 张/.exec(p.text ?? '');
        send({ type: 'choose_cards', cardIds: (p.cardChoices ?? []).slice(0, m ? Number(m[1]) : 1) });
        break;
      }
      case 'choose_cards':
        send({ type: 'choose_cards', cardIds: (p.cardChoices ?? []).slice(0, 1) });
        break;
      case 'choose_player':
        send({ type: 'choose_player', playerId: p.playerChoices?.[0] ?? '' });
        break;
      default: {
        const opt = p.options?.find((o) => o.id !== 'decline');
        send({ type: 'respond', option: opt?.id ?? 'decline' });
      }
    }
  }, 200);
}

const ack = (socket, event, msg) =>
  new Promise((resolve) => socket.emit(event, msg, (r) => resolve(r)));

async function main() {
  const bots = BOT_NAMES.map(makeClient);
  await Promise.all(bots.map((b) => new Promise((r) => b.socket.on('connect', r))));

  const created = await ack(bots[0].socket, 'createRoom', { nickname: BOT_NAMES[0], maxPlayers: 4 });
  bots[0].creds = created;
  for (let i = 1; i < 3; i++) {
    bots[i].creds = await ack(bots[i].socket, 'join', { roomCode: created.roomCode, nickname: BOT_NAMES[i] });
  }
  for (const b of bots) await ack(b.socket, 'ready', { ready: true });

  console.log('════════════════════════════════════');
  console.log(`  房间码： ${created.roomCode}`);
  console.log('  浏览器请加入该房间（昵称任意）');
  console.log('════════════════════════════════════');

  // 等待第 4 位玩家（浏览器）就座
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if ((bots[0].room?.seats?.length ?? 0) >= 4) break;
    await sleep(1000);
  }
  if ((bots[0].room?.seats?.length ?? 0) < 4) {
    console.log('⚠ 等待 4 人超时，退出');
    process.exit(1);
  }
  console.log('4 人已就座，3 秒后开局…');
  await sleep(3000);
  const started = await ack(bots[0].socket, 'start', {
    config: { responseTimeoutMs: 30000, playPhaseTimeoutMs: 60000, maxTurns: 40 },
  });
  console.log('开局：', JSON.stringify(started));
  // 长留（真人需要时间操作）
  const endDeadline = Date.now() + 600_000;
  while (Date.now() < endDeadline && !bots[0].ended) await sleep(1000);
  console.log('对局结束：', JSON.stringify(bots[0].ended));
  for (const b of bots) b.socket.close();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
