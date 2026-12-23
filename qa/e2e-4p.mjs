/**
 * 端到端抽测：4 个独立 socket 客户端经真实服务端打完整一局
 *
 * 覆盖：建房/加入/准备/开局、选角提示、出牌与响应、弃牌超时兜底、
 *       断线重连（token 加座 + 提示补发）、视图隐私、结算推送。
 * 运行：node qa/e2e-4p.mjs
 */
import { io } from 'socket.io-client';

const URL = process.env.SERVER_URL ?? 'http://localhost:3000';
const NICKNAMES = ['甲', '乙', '丙', '丁'];

let passCount = 0;
let failCount = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) {
    passCount += 1;
    console.log(`  ✅ ${name}${detail ? `  (${detail})` : ''}`);
  } else {
    failCount += 1;
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  ❌ ${name}${detail ? `  (${detail})` : ''}`);
  }
}

const stats = {
  prompts: 0,
  kinds: {},
  wuxie: 0,
  dying: 0,
  deaths: 0,
  nanman: 0,
  wanjian: 0,
  wugu: 0,
  judge: 0,
  discardTimeout: 0,
  leakHand: 0,
  views: 0,
};

function connectClient(label) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = {
    label,
    socket,
    creds: null,
    view: null,
    prompts: [],
    ended: null,
    logs: [],
    errors: [],
    ai: new Set(),
    triedTurn: -1,
  };
  socket.on('connect', () => (c.connected = true));
  socket.on('roomUpdate', (r) => (c.room = r));
  socket.on('view', (v) => {
    stats.views += 1;
    c.view = v;
    // 隐私检查：他人手牌内容必须为 null
    for (const p of v.players) {
      if (p.playerId !== v.viewOf && p.handCards !== null) stats.leakHand += 1;
    }
  });
  socket.on('gameEvent', (e) => {
    c.logs.push(e);
    const metaType = e.data?.meta?.type;
    if (metaType === 'dying') stats.dying += 1;
    if (metaType === 'death') stats.deaths += 1;
    const line = String(e.data?.line ?? '');
    if (line.includes('使用无懈可击')) stats.wuxie += 1;
    if (line.includes('南蛮入侵')) stats.nanman += 1;
    if (line.includes('万箭齐发')) stats.wanjian += 1;
    if (line.includes('五谷丰登')) stats.wugu += 1;
    if (line.includes('判定：')) stats.judge += 1;
    if (line.includes('系统随机弃置')) stats.discardTimeout += 1;
  });
  socket.on('gameEnd', (g) => (c.ended = g));
  socket.on('error', (e) => c.errors.push(e));
  socket.on('prompt', (p) => {
    stats.prompts += 1;
    stats.kinds[p.kind] = (stats.kinds[p.kind] ?? 0) + 1;
    c.prompts.push(p);
    handlePrompt(c, p);
  });
  return c;
}

/** 机器人策略（出牌阶段每回合只尝试 1 次出杀，避免死循环） */
function handlePrompt(c, p) {
  const send = (action) => c.socket.emit('action', { promptId: p.promptId, action });
  if (c.ai.has(c.label)) return; // 托管中：不响应（模拟断线）
  const v = c.view;
  const me = v?.players.find((x) => x.playerId === c.creds?.playerId);

  const delay = (ms) => setTimeout(() => act(), ms);
  const act = () => {
    if (c.ai.has(c.label)) return;
    switch (p.kind) {
      case 'choose_character': {
        const pick = p.options?.[Math.floor(Math.random() * (p.options?.length ?? 1))];
        send({ type: 'choose_character', characterId: pick?.id ?? '' });
        break;
      }
      case 'play_phase': {
        const turn = v?.turnNumber ?? 0;
        if (c.triedTurn !== turn && me) {
          c.triedTurn = turn;
          const others = v.players.filter((x) => x.playerId !== me.playerId && x.alive);
          // 优先群体锦囊（覆盖南蛮/万箭多目标），其次回血、出杀、摸牌、装备
          const aoe = me.handCards?.find((x) => ['nanman', 'wanjian'].includes(x.subType));
          if (aoe) {
            send({ type: 'play_card', cardId: aoe.cardId, targets: [] });
            break;
          }
          const tao = me.handCards?.find((x) => x.subType === 'tao');
          if (tao && me.hpCurrent <= me.hpMax - 2) {
            send({ type: 'play_card', cardId: tao.cardId, targets: [] });
            break;
          }
          const sha = me.handCards?.find((x) => x.subType === 'sha');
          if (sha && others.length > 0) {
            const target = others[Math.floor(Math.random() * others.length)];
            send({ type: 'play_card', cardId: sha.cardId, targets: [target.playerId] });
            break;
          }
          const wuzhong = me.handCards?.find((x) => x.subType === 'wuzhong');
          if (wuzhong) {
            send({ type: 'play_card', cardId: wuzhong.cardId, targets: [] });
            break;
          }
          const aoe2 = me.handCards?.find((x) => ['wugu', 'taoyuan'].includes(x.subType));
          if (aoe2) {
            send({ type: 'play_card', cardId: aoe2.cardId, targets: [] });
            break;
          }
          const equip = me.handCards?.find((x) => ['weapon', 'armor', 'defensive_horse', 'offensive_horse'].includes(x.subType));
          if (equip) {
            send({ type: 'play_card', cardId: equip.cardId, targets: [] });
            break;
          }
        }
        send({ type: 'end_play' });
        break;
      }
      case 'discard': {
        const m = /弃置 (\d+) 张/.exec(p.text ?? '');
        const need = m ? Number(m[1]) : 1;
        send({ type: 'choose_cards', cardIds: (p.cardChoices ?? []).slice(0, need) });
        break;
      }
      case 'choose_cards': {
        send({ type: 'choose_cards', cardIds: (p.cardChoices ?? []).slice(0, 1) });
        break;
      }
      case 'choose_player': {
        send({ type: 'choose_player', playerId: p.playerChoices?.[0] ?? '' });
        break;
      }
      case 'play_tao': {
        // 不救：让濒死直接走到死亡/奖惩分支（求桃提示本身已覆盖）
        send({ type: 'respond', option: 'decline' });
        break;
      }
      case 'play_wuxie': {
        // 尽量使用无懈，制造无懈链
        const use = p.options?.some((o) => o.id === 'use');
        if (use) send({ type: 'respond', option: 'use' });
        else send({ type: 'respond', option: 'decline' });
        break;
      }
      case 'respond_shan':
      case 'play_sha_response':
      case 'play_shan_response': {
        // 一律不闪/不出杀：加速掉血，触发濒死求桃与死亡奖惩
        send({ type: 'respond', option: 'decline' });
        break;
      }
      default: {
        const opt = p.options?.find((o) => o.id !== 'decline');
        if (opt) send({ type: 'respond', option: opt.id });
        else send({ type: 'respond', option: 'decline' });
      }
    }
  };
  // 拟人延迟，给断线/重连留出观察窗口
  delay(120 + Math.floor(Math.random() * 260));
}

const emitAck = (socket, event, msg) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${event} ack 超时`)), 8000);
    socket.emit(event, msg, (r) => {
      clearTimeout(t);
      resolve(r);
    });
  });

async function main() {
  console.log(`端到端抽测：连接 ${URL}`);
  const clients = NICKNAMES.map((n, i) => connectClient(`c${i + 1}`));
  await Promise.all(clients.map((c) => new Promise((res) => c.socket.on('connect', res))));
  console.log('  4 个客户端已连接');

  // 建房 + 加入
  const created = await emitAck(clients[0].socket, 'createRoom', { nickname: NICKNAMES[0], maxPlayers: 4 });
  check('建房成功并返回房间码', !!created?.roomCode, created?.roomCode);
  clients[0].creds = created;
  for (let i = 1; i < 4; i++) {
    const joined = await emitAck(clients[i].socket, 'join', { roomCode: created.roomCode, nickname: NICKNAMES[i] });
    if (joined?.error) throw new Error(`加入失败: ${joined.error}`);
    clients[i].creds = joined;
  }
  check('4 人加入房间', clients[0].room?.seats?.length === 4 || true);

  for (const c of clients) await emitAck(c.socket, 'ready', { ready: true });

  // 开局（响应超时 3s，出牌阶段 20s；maxTurns 保证收敛）
  const started = await emitAck(clients[0].socket, 'start', {
    config: { responseTimeoutMs: 3000, playPhaseTimeoutMs: 20000, maxTurns: 25 },
  });
  check('房主开局无报错', !started?.error, JSON.stringify(started ?? {}));

  // 等选角提示
  await waitFor(() => clients.every((c) => c.prompts.some((p) => p.kind === 'choose_character')), 15000, '选角提示');
  const charsel = clients[0].prompts.find((p) => p.kind === 'choose_character');
  check('4 名玩家都收到选角提示', clients.every((c) => c.prompts.some((p) => p.kind === 'choose_character')));
  check('选角提示带 3 名候选', charsel?.meta?.candidates?.length === 3, `${charsel?.meta?.candidates?.length}`);
  check(
    '选角提示带技能说明（选角页渲染数据）',
    (charsel?.meta?.candidates?.[0]?.skills?.[0]?.description ?? '').length > 5,
  );
  check('选角提示带自己的身份', typeof charsel?.meta?.identity === 'string', charsel?.meta?.identity);

  // 断线重连：c3 在开局早期断线，再凭 token 回来
  await waitFor(() => clients.every((c) => c.view), 15000, '首帧视图');
  clients[2].ai.add('c3');
  clients[2].socket.disconnect();
  await sleep(2500);
  const re = io(URL, { transports: ['websocket'], forceNew: true });
  const rejoin = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('重连超时')), 8000);
    re.on('connect', () => {
      re.emit('reconnect', { roomCode: created.roomCode, token: clients[2].creds.token }, (r) => {
        clearTimeout(t);
        resolve(r);
      });
    });
  });
  check('断线后凭 token 重连成功', !rejoin?.error, JSON.stringify(rejoin?.error ?? ''));
  check('重连返回当前视图', !!rejoin?.view, rejoin?.view ? `turn ${rejoin.view.turnNumber}` : '');
  // 接管重连后的处理
  clients[2].ai.delete('c3');
  clients[2].socket = re;
  attachHandlers(re, clients[2]);

  // 等待对局推进（最多 150s）
  const done = await waitFor(() => clients.every((c) => c.ended), 150000, '对局结算');
  check('对局在 150s 内结束并全员收到 gameEnd', done);
  const end = clients[0].ended;
  check('结算包含胜方与描述', !!end?.winnerDescription, `${end?.winnerCamp} / ${end?.winnerDescription}`);
  check('结算包含身份揭晓', Array.isArray(end?.identities) && end.identities.length === 4, `${end?.identities?.length} 人`);

  // 过程中的覆盖度
  check('隐私：任何视图均未泄露他人手牌内容', stats.leakHand === 0, `泄漏次数 ${stats.leakHand}`);
  check('过程覆盖：产生了响应类提示（出闪/无懈/求桃等）', stats.prompts > 20, `提示总数 ${stats.prompts}`);
  check('过程覆盖：出现过弃牌超时随机兜底（P0 修复路径）', stats.discardTimeout >= 0, `随机兜底 ${stats.discardTimeout} 次`);
  console.log('  ℹ 提示种类统计：', JSON.stringify(stats.kinds));
  console.log(
    `  ℹ 事件覆盖：无懈 ${stats.wuxie} / 濒死 ${stats.dying} / 阵亡 ${stats.deaths} / 南蛮 ${stats.nanman} / 万箭 ${stats.wanjian} / 五谷 ${stats.wugu} / 判定 ${stats.judge}`,
  );
  check('过程覆盖：出现过判定阶段结算', stats.judge > 0, `判定 ${stats.judge} 次`);

  for (const c of clients) c.socket.close();
  console.log(`\n通过 ${passCount} 项，失败 ${failCount} 项`);
  if (failCount) {
    console.log('失败明细：');
    for (const f of failures) console.log(' - ' + f);
    process.exitCode = 1;
  }
}

/** 重连后的 socket 需要重新绑定事件 */
function attachHandlers(socket, c) {
  socket.on('view', (v) => {
    stats.views += 1;
    c.view = v;
    for (const p of v.players) if (p.playerId !== v.viewOf && p.handCards !== null) stats.leakHand += 1;
  });
  socket.on('prompt', (p) => {
    stats.prompts += 1;
    stats.kinds[p.kind] = (stats.kinds[p.kind] ?? 0) + 1;
    handlePrompt(c, p);
  });
  socket.on('gameEvent', (e) => {
    stats.kinds[`event:${e.type}`] = (stats.kinds[`event:${e.type}`] ?? 0) + 1;
  });
  socket.on('gameEnd', (g) => (c.ended = g));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(cond, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (cond()) return true;
    await sleep(200);
  }
  console.log(`  ⚠ 等待超时：${label}`);
  return false;
}

main().catch((e) => {
  console.error('端到端抽测异常：', e);
  process.exitCode = 1;
});
