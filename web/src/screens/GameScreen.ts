/**
 * 对局屏：绑定服务端 view 快照渲染。
 *
 * 布局：顶部状态条 → 左侧玩家面板（他人）→ 中央信息 → 自己面板（手牌/装备/判定区）→ 底部提示条（倒计时+操作）。
 * 所有操作来自 prompt（服务端下发），客户端只发意图（action）。
 */
import type { GameView, ViewPlayer } from '../net/view';
import type { PromptPayload } from '../net/client';
import { client } from '../net/client';
import { getState, setState } from '../state';
import { shouldClearPromptBar } from '../net/uiRoute';
import { mergeLogLines, pickableProcessingCards } from '../net/display';

const SUIT_SYMBOL: Record<string, string> = { spade: '♠', heart: '♥', club: '♣', diamond: '♦' };

/** 多选提示的当前选中集合（棋盘局部重绘时保留选中态） */
let activePicked: Set<string> | null = null;
/** 多选提示的委托点击处理器（挂在 root 上，手牌/亮牌重建后仍有效，快速连点不丢） */
let cardPickHandler: ((ev: MouseEvent) => void) | null = null;

function clearCardPickHandler(root: HTMLElement): void {
  if (!cardPickHandler) return;
  root.removeEventListener('click', cardPickHandler);
  cardPickHandler = null;
}

function suitColor(suit: string): string {
  return suit === 'heart' || suit === 'diamond' ? '#ff8a7a' : '#c8d8c8';
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/** 身份中文名（自己/亮明后显示） */
function identityName(identity: string | null): string {
  if (!identity) return '';
  return { lord: '主公', loyalist: '忠臣', rebel: '反贼', spy: '内奸' }[identity] ?? identity;
}

export function renderGame(root: HTMLElement): void {
  const { view, prompt, myPlayerId, systemLogs } = getState();
  if (!view || !myPlayerId) return;
  const me = view.players.find((p) => p.playerId === myPlayerId);
  if (!me) return;
  const others = view.players.filter((p) => p.playerId !== myPlayerId);
  // 中央区只展示"当前提示可选"的处理区亮牌；提示已切换则不显示，避免残留上一轮五谷亮牌
  const processing = pickableProcessingCards(view.processingCards, prompt?.cardChoices);

  root.innerHTML = `
    <style>
      .game { display: flex; flex-direction: column; height: 100vh; box-sizing: border-box; }
      .topbar { display: flex; justify-content: space-between; align-items: center; padding: 8px 16px; background: #16210f; border-bottom: 1px solid #3a4d36; font-size: 13px; color: #9ab89a; }
      .main { flex: 1; display: flex; gap: 10px; padding: 10px; overflow: hidden; }
      .opponents { display: flex; flex-direction: column; gap: 8px; width: 240px; overflow-y: auto; }
      .player-card { background: #22301f; border: 1px solid #3a4d36; border-radius: 10px; padding: 10px 12px; font-size: 13px; }
      .player-card.active { border-color: #ffd97a; box-shadow: 0 0 8px rgba(255,217,122,0.35); }
      .player-card.dead { opacity: 0.45; }
      .dead-badge { font-size: 12px; color: #ff8a7a; font-weight: 700; }
      .detail-btn { font-size: 11px; background: #3a4d36; color: #9ab89a; border: none; border-radius: 8px; padding: 2px 7px; cursor: pointer; font-family: inherit; }
      .detail-btn:hover { color: #a8d08d; }
      /* 手机竖屏 → 对局屏自动旋转为横屏布局 */
      @media (orientation: portrait) and (pointer: coarse), (orientation: portrait) and (max-width: 640px) {
        .game {
          position: absolute;
          top: 0;
          left: 100vw;
          width: 100vh;
          height: 100vw;
          transform: rotate(90deg);
          transform-origin: left top;
        }
      }
      .pc-guess { position: absolute; top: 6px; right: 8px; }
      .guess-btn { font-size: 11px; background: #3a4d36; color: #9ab89a; border: none; border-radius: 8px; padding: 2px 7px; cursor: pointer; font-family: inherit; }
      .guess-btn:hover { color: #ffd97a; }
      .guess-tag { font-size: 11px; padding: 2px 7px; border-radius: 8px; background: #4a3a20; color: #ffd97a; }
      .overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; z-index: 100; }
      .detail-box { background: #22301f; border: 1px solid #7ec850; border-radius: 12px; padding: 18px 20px; max-width: 360px; width: 92%; max-height: 80vh; overflow-y: auto; color: #c8e0b8; font-size: 13px; line-height: 1.6; position: relative; }
      .detail-box h3 { margin: 0 0 8px; color: #a8d08d; }
      .detail-box .sec { margin-top: 10px; border-top: 1px solid #2a3a28; padding-top: 8px; }
      .detail-box .sec b { color: #9ab89a; font-size: 12px; }
      .detail-x { position: absolute; top: 8px; right: 12px; cursor: pointer; color: #9ab89a; font-size: 18px; }
      .guess-opts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
      .guess-opts button { flex: 1 1 40%; background: #3a4d36; color: #e8e8e8; border: 1px solid #4a5c46; border-radius: 8px; padding: 10px; font-size: 14px; cursor: pointer; }
      .guess-opts button:hover { background: #4a5c46; color: #ffd97a; }
      .spectate { display: flex; align-items: center; justify-content: center; gap: 8px; color: #ffd97a; font-size: 14px; }
      .pc-head { display: flex; align-items: center; gap: 8px; }
      .pc-name { font-weight: 600; }
      .pc-char { color: #a8d08d; font-size: 12px; }
      .pc-id { font-size: 11px; padding: 1px 7px; border-radius: 8px; background: #3a4d36; color: #ffd97a; }
      .hp { display: inline-flex; gap: 2px; }
      .hp span { width: 9px; height: 14px; border-radius: 2px; background: #d84a3a; }
      .hp span.empty { background: #33422f; }
      .pc-zone { margin-top: 6px; color: #9ab89a; font-size: 12px; line-height: 1.5; }
      .center { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #6a8a68; font-size: 13px; min-width: 0; }
      .deck-info { text-align: center; width: 100%; }
      .deck-row { display: flex; align-items: center; justify-content: center; gap: 14px; }
      .pile { color: #6a8a68; }
      .pile-title { font-size: 12px; margin-bottom: 6px; }
      .pile-cards { width: 58px; height: 78px; background: #26361f; border: 1px solid #3a4d36; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: 26px; }
      .table-cards { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; min-height: 80px; align-items: center; max-width: 100%; }
      .table-hint { margin-top: 8px; color: #4a5c46; font-size: 12px; }
      .mini-card { width: 46px; height: 64px; background: #f5f0e0; color: #222; border-radius: 6px; padding: 4px; box-sizing: border-box; position: relative; animation: dealIn .25s ease; }
      .mini-card[data-card-id] { cursor: pointer; }
      .mini-card.selected { border: 2px solid #ffd97a; transform: translateY(-5px); }
      .mini-card .num { font-size: 10px; font-weight: 700; }
      .mini-card .name { font-size: 11px; font-weight: 700; text-align: center; margin-top: 12px; line-height: 1.15; }
      .mini-card .suit { position: absolute; bottom: 3px; right: 5px; font-size: 12px; }
      @keyframes dealIn { from { transform: scale(1.3) translateY(-10px); opacity: 0; } to { transform: none; opacity: 1; } }
      .logs { width: 260px; background: #1a2418; border-radius: 10px; padding: 10px 12px; overflow-y: auto; font-size: 12px; color: #9ab89a; line-height: 1.7; }
      .me { background: #26361f; border-top: 2px solid #4a7c3a; padding: 10px 14px; }
      .me-head { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; font-size: 13px; flex-wrap: wrap; }
      .skill-tags { display: flex; gap: 6px; }
      .skill-btn { font-size: 12px; color: #a8d08d; background: #324631; border: 1px solid #4a7c3a; border-radius: 8px; padding: 2px 8px; cursor: pointer; font-family: inherit; }
      .skill-btn:hover { background: #3e5a3c; }
      .skill-bar { font-size: 12px; color: #c8e0b8; background: #2e3d26; border-radius: 8px; padding: 6px 10px; margin-bottom: 8px; min-height: 18px; line-height: 1.5; }
      .hand { display: flex; gap: 6px; flex-wrap: wrap; min-height: 78px; }
      .cardv { width: 58px; height: 78px; background: #f5f0e0; color: #222; border-radius: 8px; padding: 6px; box-sizing: border-box;
               cursor: pointer; position: relative; border: 2px solid transparent; user-select: none; }
      .cardv.selected { border-color: #ffd97a; transform: translateY(-6px); }
      .cardv .num { font-size: 11px; font-weight: 700; }
      .cardv .name { font-size: 12px; font-weight: 700; margin-top: 14px; text-align: center; line-height: 1.2; }
      .cardv .suit { position: absolute; bottom: 4px; right: 6px; font-size: 14px; }
      .promptbar { background: #2e3d22; border-top: 1px solid #4a7c3a; padding: 10px 14px; min-height: 56px; }
      .prompt-text { font-size: 14px; margin-bottom: 8px; }
      .prompt-opts { display: flex; gap: 8px; flex-wrap: wrap; }
      .prompt-opts button { background: #4a7c3a; color: #fff; border: none; border-radius: 8px; padding: 9px 18px; font-size: 14px; cursor: pointer; }
      .prompt-opts button:hover { background: #5a9446; }
      .prompt-opts button.decline { background: transparent; border: 1px solid #3a4d36; color: #9ab89a; }
      .countdown { color: #ffd97a; font-weight: 700; margin-left: 10px; }
      .my-tags { display: flex; gap: 6px; }
    </style>
    <div class="game">
      <div class="topbar">
        <span>回合 ${view.turnNumber} · ${phaseName(view.phase)}</span>
        <span>牌堆 ${view.deckCount} · 弃牌 ${view.discardCount}</span>
      </div>
      <div class="main">
        <div class="opponents">
          ${others.map((p) => playerCard(p, view.currentPlayerId, myPlayerId)).join('')}
        </div>
        <div class="center">
          <div class="deck-info">
            <div class="deck-row">
              <div class="pile">
                <div class="pile-title" id="pileDeck">牌堆 ${view.deckCount}</div>
                <div class="pile-cards">🀄</div>
              </div>
              <div class="table-cards" id="tableCards">
                ${processing.length > 0
                  ? processing.map((c) => miniCard(c.name, c.suit, c.number, c.cardId)).join('')
                  : view.recentDiscards.map((c) => miniCard(c.name, c.suit, c.number)).join('')}
              </div>
              <div class="pile">
                <div class="pile-title" id="pileDiscard">弃牌 ${view.discardCount}</div>
                <div class="pile-cards">🗑</div>
              </div>
            </div>
            <div class="table-hint">${processing.length > 0 ? '【五谷丰登】亮出的牌 — 点选后确认' : '最近打出的牌'}</div>
          </div>
        </div>
        <div class="logs" id="logs">${mergeLogLines(view.recentLogs, systemLogs).map((l) => escapeHtml(l)).join('<br/>')}</div>
      </div>
      <div class="me">
        <div class="me-head">
          <b>${escapeHtml(me.playerName)}</b>
          <span class="pc-char">${me.characterName ? escapeHtml(me.characterName) : '?'}</span>
          ${me.isLord ? '<span class="pc-id">主公</span>' : ''}
          ${me.identity ? `<span class="pc-id">${identityName(me.identity)}</span>` : ''}
          <span class="hp">${hpBars(me.hpCurrent, me.hpMax)}</span>
          ${me.isAI ? '<span class="tag offline">托管</span>' : ''}
          <div class="my-tags">${me.equipment.map((e) => `<span class="tag">${escapeHtml(e.name)}</span>`).join('')}
            ${me.judgeCards.map((j) => `<span class="tag" style="color:#ff8a7a">判定:${escapeHtml(j.name)}</span>`).join('')}</div>
          <div class="skill-tags" id="skillTags">
            ${(me.characterSkills ?? [])
              .map(
                (s) =>
                  `<button class="skill-btn" data-desc="${escapeHtml(s.description)}" data-skill-id="${escapeHtml(s.skillId)}">【${escapeHtml(s.name)}】</button>`,
              )
              .join('')}
          </div>
        </div>
        <div class="skill-bar" id="skillBar">点技能名查看说明</div>
        <div class="hand" id="hand" data-hand-hash="${(me.handCards ?? []).map((c) => c.cardId).join(',')}">
          ${(me.handCards ?? []).map((c) => cardHtml(c.cardId, c.name, c.suit, c.number)).join('')}
        </div>
      </div>
      <div class="promptbar" id="promptbar"></div>
    </div>
  `;

  root.querySelector('.logs')?.scrollTo({ top: 999999 });
  bindOpponentCardEvents(root, view, myPlayerId);
  // 技能栏：点技能名在固定栏位显示说明（无悬停，避免跳动）
  const skillBar = root.querySelector('#skillBar') as HTMLElement | null;
  root.querySelectorAll('.skill-btn').forEach((el) => {
    el.addEventListener('click', () => {
      if (skillBar) skillBar.textContent = (el as HTMLElement).dataset.desc ?? '';
    });
  });
  renderPrompt(root, prompt, view);
}

/**
 * 只更新棋盘区域（顶栏/对手/中央/日志/自己面板）——不重建提示条。
 * 技能流程（如新闻学大佬）会在提示条的多步请求间推送多条日志视图，
 * 若整屏重绘会销毁提示条 DOM 导致点击无响应。
 */
export function renderGameBoard(root: HTMLElement): void {
  const { view, prompt, myPlayerId, systemLogs } = getState();
  if (!view || !myPlayerId) return;
  const board = root.querySelector('.game');
  if (!board) {
    renderGame(root);
    return;
  }
  // 自己死亡 → 观战模式：手牌区/提示条换成观战常驻条
  const meNow = view.players.find((p) => p.playerId === myPlayerId);
  const mePanel = root.querySelector('.me');
  if (meNow && !meNow.alive && mePanel && !mePanel.querySelector('.spectate')) {
    const hand = mePanel.querySelector('#hand') as HTMLElement | null;
    if (hand) hand.innerHTML = '';
    const bar = root.querySelector('#promptbar') as HTMLElement | null;
    if (bar) bar.innerHTML = `<div class="spectate">💀 你已阵亡 — 观战中，等待对局结束（身份已亮明）</div>`;
  }

  // 分区就地更新：不整屏重绘，手牌选中上浮状态天然保留
  const me = view.players.find((p) => p.playerId === myPlayerId);
  const others = view.players.filter((p) => p.playerId !== myPlayerId);

  // 1. 顶栏 + 中央牌堆/弃牌计数（原来只更新顶栏，pile-title 会停在首帧）
  const topbar = root.querySelector('.topbar');
  if (topbar) {
    topbar.innerHTML = `<span>回合 ${view.turnNumber} · ${phaseName(view.phase)}</span><span>牌堆 ${view.deckCount} · 弃牌 ${view.discardCount}</span>`;
  }
  const pileDeck = root.querySelector('#pileDeck');
  if (pileDeck) pileDeck.textContent = `牌堆 ${view.deckCount}`;
  const pileDiscard = root.querySelector('#pileDiscard');
  if (pileDiscard) pileDiscard.textContent = `弃牌 ${view.discardCount}`;

  // 2. 对手面板
  const opp = root.querySelector('.opponents');
  if (opp) {
    opp.innerHTML = others.map((p) => playerCard(p, view.currentPlayerId, myPlayerId)).join('');
    bindOpponentCardEvents(root, view, myPlayerId);
  }

  // 3. 中央展示区（只展示当前提示可选的亮牌，提示切换后立即消失）
  const processing = pickableProcessingCards(view.processingCards, prompt?.cardChoices);
  const table = root.querySelector('.table-cards');
  if (table) {
    table.innerHTML =
      processing.length > 0
        ? processing.map((c) => miniCard(c.name, c.suit, c.number, c.cardId)).join('')
        : view.recentDiscards.map((c) => miniCard(c.name, c.suit, c.number)).join('');
  }
  const tableHint = root.querySelector('.table-hint');
  if (tableHint) {
    tableHint.textContent = processing.length > 0 ? '【五谷丰登】亮出的牌 — 点选后确认' : '最近打出的牌';
  }

  // 4. 日志（尾部变化才滚动；合并系统事件日志）
  const logs = root.querySelector('#logs') as HTMLElement | null;
  if (logs) {
    const html = mergeLogLines(view.recentLogs, systemLogs).map((l) => escapeHtml(l)).join('<br/>');
    if (logs.innerHTML !== html) {
      logs.innerHTML = html;
      logs.scrollTo({ top: 999999 });
    }
  }

  // 5. 自己面板（技能/装备/血量），手牌按 hash 决定是否重建
  const meEl = root.querySelector('.me');
  if (meEl && me) {
    const head = meEl.querySelector('.me-head');
    if (head) {
      head.innerHTML = `
        <b>${escapeHtml(me.playerName)}</b>
        <span class="pc-char">${me.characterName ? escapeHtml(me.characterName) : '?'}</span>
        ${me.isLord ? '<span class="pc-id">主公</span>' : ''}
        ${me.identity ? `<span class="pc-id">${identityName(me.identity)}</span>` : ''}
        <span class="hp">${hpBars(me.hpCurrent, me.hpMax)}</span>
        ${me.isAI ? '<span class="tag offline">托管</span>' : ''}
        <div class="my-tags">${me.equipment.map((e) => `<span class="tag">${escapeHtml(e.name)}</span>`).join('')}
          ${me.judgeCards.map((j) => `<span class="tag" style="color:#ff8a7a">判定:${escapeHtml(j.name)}</span>`).join('')}</div>
        <div class="skill-tags" id="skillTags">
          ${(me.characterSkills ?? [])
            .map((s) => `<button class="skill-btn" data-desc="${escapeHtml(s.description)}" data-skill-id="${escapeHtml(s.skillId)}">【${escapeHtml(s.name)}】</button>`)
            .join('')}
        </div>`;
      // 重绑技能按钮（固定栏位显示说明）
      const skillBar = root.querySelector('#skillBar');
      head.querySelectorAll('.skill-btn').forEach((el) => {
        el.addEventListener('click', () => {
          if (skillBar) skillBar.textContent = (el as HTMLElement).dataset.desc ?? '';
        });
      });
    }
    // 手牌：hash 不变则不动（保留选中上浮）；变了才重建
    const hand = meEl.querySelector('#hand') as HTMLElement | null;
    const handHash = (me.handCards ?? []).map((c) => c.cardId).join(',');
    if (hand && hand.dataset.handHash !== handHash) {
      hand.dataset.handHash = handHash;
      hand.innerHTML = (me.handCards ?? []).map((c) => cardHtml(c.cardId, c.name, c.suit, c.number)).join('');
    }
  }

  // 多选提示进行中：手牌/亮牌节点被重建后，按选中集合恢复高亮（不重建整排、不丢点）
  if (activePicked && activePicked.size > 0) {
    root.querySelectorAll('.cardv, .mini-card').forEach((el) => {
      const id = (el as HTMLElement).dataset.cardId;
      if (id && activePicked?.has(id)) el.classList.add('selected');
    });
  }

  // 提示已结束（取消/超时/提交）而 prompt=null：同帧清掉提示条旧 DOM，旧按钮不可再点。
  // 有提示时不重绘提示条——多选点击走事件委托，避免整排重建丢选中。
  const spectating = Boolean(meNow && !meNow.alive);
  if (shouldClearPromptBar(getState().screen, Boolean(prompt), spectating)) {
    renderPrompt(root, null, view);
  }
}

/**
 * 只更新提示条（prompt 变化时调用）。
 * 手牌等棋盘内容不动，用户当前的选择状态（若 UI 支持）不丢。
 */
export function renderGamePromptOnly(root: HTMLElement): void {
  const { prompt, view } = getState();
  if (!view) return;
  const bar = root.querySelector('#promptbar') as HTMLElement | null;
  if (!bar) {
    renderGame(root);
    return;
  }
  // 重渲染提示条内容（renderPrompt 的挂载点即 #promptbar）
  renderPrompt(root, prompt, view);
}

function phaseName(phase: string): string {
  return (
    { prepare: '准备阶段', judge: '判定阶段', draw: '摸牌阶段', play: '出牌阶段', discard: '弃牌阶段', end: '结束阶段' }[phase] ??
    phase
  );
}

/** 按牌名推断是否需要目标（客户端展示辅助；校验仍以服务端为准） */
function guessTargetType(name: string): string {
  const map: Record<string, string> = {
    杀: 'sha', 顺手牵羊: 'shunshou', 过河拆桥: 'guochai', 决斗: 'juedou', 乐不思蜀: 'le', 兵粮寸断: 'bingliang',
  };
  return map[name] ?? 'auto';
}

function hpBars(current: number, max: number): string {
  const total = Math.max(max, current);
  let html = '';
  for (let i = 0; i < total; i++) html += `<span class="${i < current ? '' : 'empty'}"></span>`;
  return html;
}

function playerCard(p: ViewPlayer, currentPlayerId: string | null, myPlayerId: string): string {
  const guess = loadGuess(myPlayerId, p.playerId);
  return `
    <div class="player-card ${p.playerId === currentPlayerId ? 'active' : ''} ${p.alive ? '' : 'dead'}" style="position:relative">
      <span class="pc-guess">
        ${guess ? `<span class="guess-tag">猜:${escapeHtml(guess)}</span>` : ''}
        <button class="detail-btn" data-detail="${escapeHtml(p.playerId)}" title="查看角色/装备/判定详情">ℹ</button>
        <button class="guess-btn" data-guess="${escapeHtml(p.playerId)}" title="标记身份猜测">?</button>
      </span>
      <div class="pc-head">
        <span class="pc-name">${escapeHtml(p.playerName)}</span>
        ${p.isLord ? '<span class="pc-id">主公</span>' : ''}
        <span class="pc-char">${p.characterName ? escapeHtml(p.characterName) : '❓'}</span>
        ${p.alive ? '' : '<span class="dead-badge">💀</span>'}
      </div>
      <div class="pc-zone">
        <span class="hp">${hpBars(p.hpCurrent, p.hpMax)}</span>
        ${p.isAI ? '<span class="tag offline">托管</span>' : ''}
        ${p.identity && p.identityVisible ? `<span class="pc-id">${identityName(p.identity)}</span>` : ''}
        <div>手牌 ${p.handCount} 张</div>
        ${p.equipment.length ? `<div>装备：${p.equipment.map((e) => escapeHtml(e.name)).join('、')}</div>` : ''}
        ${p.judgeCards.length ? `<div>判定区：${p.judgeCards.map((j) => escapeHtml(j.name)).join('、')}</div>` : ''}
      </div>
    </div>
  `;
}

// ───────── 身份猜测（本地标记，不上传） ─────────
function guessKey(myPlayerId: string, targetId: string): string {
  return `guess:${myPlayerId}:${targetId}`;
}
function loadGuess(myPlayerId: string, targetId: string): string | null {
  try {
    return sessionStorage.getItem(guessKey(myPlayerId, targetId));
  } catch {
    return null;
  }
}

/** 对手卡片区事件绑定（详情浮窗 + 身份猜测）；renderGame 与 renderGameBoard 都要调用 */
function bindOpponentCardEvents(root: HTMLElement, view: GameView, myPlayerId: string): void {
  root.querySelectorAll('.detail-btn').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation(); // 不触发出牌选目标
      showDetailOverlay(root, view, (el as HTMLElement).dataset.detail ?? '');
    });
  });
  root.querySelectorAll('.guess-btn').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      showGuessOverlay(root, view, myPlayerId, (el as HTMLElement).dataset.guess ?? '');
    });
  });
}

/** 他人详情浮窗：角色技能（亮明后）/装备/判定区/身份（亮明后） */
function showDetailOverlay(root: HTMLElement, view: GameView, playerId: string): void {
  const p = view.players.find((x) => x.playerId === playerId);
  if (!p) return;
  const closeExisting = root.querySelector('.overlay');
  closeExisting?.remove();
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = `
    <div class="detail-box">
      <span class="detail-x">×</span>
      <h3>${escapeHtml(p.playerName)}${p.isLord ? '（主公）' : ''}${p.alive ? '' : ' 💀阵亡'}</h3>
      <div>体力：${hpBars(p.hpCurrent, p.hpMax)}</div>
      <div>手牌：${p.handCount} 张</div>
      ${p.identity && p.identityVisible ? `<div>身份：<b style="color:#ffd97a">${identityName(p.identity)}</b></div>` : '<div>身份：未亮明</div>'}
      <div class="sec"><b>角色</b>
        <div>${p.characterName ? escapeHtml(p.characterName) : '❓ 未亮明'}</div>
        ${(p.characterSkills ?? [])
          .map((sk) => `<div style="margin-top:4px">【${escapeHtml(sk.name)}】${escapeHtml(sk.description)}</div>`)
          .join('')}
      </div>
      <div class="sec"><b>装备区</b>
        ${p.equipment.length ? p.equipment.map((e) => `<div>【${escapeHtml(e.name)}】</div>`).join('') : '<div>无</div>'}
      </div>
      <div class="sec"><b>判定区</b>
        ${p.judgeCards.length ? p.judgeCards.map((j) => `<div>【${escapeHtml(j.name)}】</div>`).join('') : '<div>无</div>'}
      </div>
    </div>
  `;
  el.addEventListener('click', (ev) => {
    if (ev.target === el) el.remove();
  });
  el.querySelector('.detail-x')?.addEventListener('click', () => el.remove());
  root.appendChild(el);
}

/** 身份猜测浮窗：本地标记主公/忠臣/反贼/内奸（可清除），仅自己可见 */
function showGuessOverlay(root: HTMLElement, view: GameView, myPlayerId: string, targetId: string): void {
  const target = view.players.find((x) => x.playerId === targetId);
  if (!target) return;
  const closeExisting = root.querySelector('.overlay');
  closeExisting?.remove();
  const cur = loadGuess(myPlayerId, targetId);
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = `
    <div class="detail-box">
      <span class="detail-x">×</span>
      <h3>猜测 ${escapeHtml(target.playerName)} 的身份</h3>
      <div style="font-size:12px;color:#9ab89a">仅自己可见的标记（不影响对局）</div>
      <div class="guess-opts">
        ${['主公', '忠臣', '反贼', '内奸'].map((id) => `<button data-id="${id}" ${cur === id ? 'style="border-color:#ffd97a;color:#ffd97a"' : ''}>${id}</button>`).join('')}
      </div>
      ${cur ? '<div class="guess-opts"><button data-id="__clear" style="flex-basis:100%">清除标记</button></div>' : ''}
    </div>
  `;
  el.addEventListener('click', (ev) => {
    if (ev.target === el) el.remove();
  });
  el.querySelector('.detail-x')?.addEventListener('click', () => el.remove());
  el.querySelectorAll('.guess-opts button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = (btn as HTMLElement).dataset.id;
      try {
        if (id === '__clear') sessionStorage.removeItem(guessKey(myPlayerId, targetId));
        else sessionStorage.setItem(guessKey(myPlayerId, targetId), id ?? '');
      } catch { /* ignore */ }
      el.remove();
      // 刷新角标
      const { view: v } = getState();
      const opp = root.querySelector('.opponents');
      if (v && opp) {
        const others = v.players.filter((x) => x.playerId !== myPlayerId);
        opp.innerHTML = others.map((x) => playerCard(x, v.currentPlayerId, myPlayerId)).join('');
        bindOpponentCardEvents(root, v, myPlayerId);
      }
    });
  });
  root.appendChild(el);
}

function cardHtml(cardId: string, name: string, suit: string, number: number): string {
  return `
    <div class="cardv" data-card-id="${escapeHtml(cardId)}">
      <span class="num" style="color:${suitColor(suit)}">${number}</span>
      <div class="name">${escapeHtml(name)}</div>
      <span class="suit" style="color:${suitColor(suit)}">${SUIT_SYMBOL[suit] ?? ''}</span>
    </div>
  `;
}

/** 中央展示区的小牌面（最近打出/弃置；五谷丰登亮牌时可点选） */
function miniCard(name: string, suit: string, number: number, cardId?: string): string {
  return `
    <div class="mini-card" ${cardId ? `data-card-id="${escapeHtml(cardId)}"` : ''}>
      <span class="num" style="color:${suitColor(suit)}">${number}</span>
      <div class="name">${escapeHtml(name)}</div>
      <span class="suit" style="color:${suitColor(suit)}">${SUIT_SYMBOL[suit] ?? ''}</span>
    </div>
  `;
}

/** 提交动作并本地确认：立即清提示条（防止确认框挂起重影），ack 失败则回滚提示 */
function submitAndClear(prompt: PromptPayload, action: Parameters<typeof client.submitAction>[1], bar: HTMLElement): void {
  const prevHtml = bar.innerHTML;
  const prevDeadline = getState().promptDeadlineAt;
  bar.innerHTML = `<div class="prompt-text" style="color:#a8d08d">✓ 已确认（${escapeHtml(action.type === 'respond' ? String(action.option) : action.type)}），等待结算…</div>`;
  // 提交成功即清空提示状态（不等 ack）：否则下一次视图刷新可能把旧提示条重画出来继续倒计时
  if (getState().prompt?.promptId === prompt.promptId) setState({ prompt: null, promptDeadlineAt: null });
  client.submitAction(prompt.promptId, action, (err) => {
    if (err) {
      // 提交失败（提示已超时/不存在等）：恢复提示状态与提示条，并显示错误
      setState({ prompt, promptDeadlineAt: prevDeadline });
      bar.innerHTML = prevHtml;
      const errEl = document.createElement('div');
      errEl.style.cssText = 'color:#ff8a7a;font-size:12px';
      errEl.textContent = err;
      bar.appendChild(errEl);
    }
  });
}

/** 提示条：倒计时 + 选项/出牌/选人交互 */
function renderPrompt(root: HTMLElement, prompt: PromptPayload | null, view: GameView): void {
  // 每次渲染新提示前先摘掉上一轮的多选委托，避免重复绑定/误点旧按钮
  clearCardPickHandler(root);
  activePicked = null;
  const bar = root.querySelector('#promptbar') as HTMLElement;
  const { myPlayerId, promptDeadlineAt } = getState();
  if (!bar) return;
  if (!prompt) {
    const current = view.players.find((p) => p.playerId === view.currentPlayerId);
    bar.innerHTML = `<div class="prompt-text" style="color:#9ab89a">等待 <b>${escapeHtml(current?.playerName ?? '…')}</b> 行动…</div>`;
    return;
  }

  const countdownSpan = `<span class="countdown" id="cd"></span>`;
  if (prompt.kind === 'play_phase') {
    // 出牌阶段：点选手牌 →（需要的牌）点目标玩家 → 点「出牌」确认
    bar.innerHTML = `
      <div class="prompt-text" id="playTitle">你的出牌阶段（点选手牌${'<'}需要目标时再点玩家${'>'}，点「出牌」打出）${countdownSpan}</div>
      <div class="prompt-opts">
        <button id="btnPlay" disabled>出 牌</button>
        <button id="btnEndPlay" class="decline">结束出牌</button>
        <span id="playHint" style="align-self:center;color:#9ab89a;font-size:13px"></span>
      </div>
    `;
    // 需要目标的牌（与服务端 validateJinang/杀校验一致；闪电/桃/装备/AOE 无需目标）
    const TARGETED = new Set(['sha', 'shunshou', 'guochai', 'juedou', 'le', 'bingliang']);
    let selectedCardId: string | null = null;
    let selectedTargetId: string | null = null;
    const btnPlay = bar.querySelector('#btnPlay') as HTMLButtonElement;
    const hint = bar.querySelector('#playHint') as HTMLElement;
    const title = bar.querySelector('#playTitle') as HTMLElement;

    const refresh = () => {
      btnPlay.disabled = !selectedCardId;
      if (!selectedCardId) {
        title.innerHTML = `你的出牌阶段（点选手牌打出）${countdownSpan}`;
      } else {
        const name = getState().view?.players
          .find((p) => p.playerId === myPlayerId)?.handCards?.find((c) => c.cardId === selectedCardId)?.name ?? '';
        const needsTarget = TARGETED.has(guessTargetType(name));
        title.innerHTML = `已选【${escapeHtml(name)}】${needsTarget ? ' — 请点击目标玩家' : ' — 无需目标，直接出牌'}${countdownSpan}`;
      }
    };

    root.querySelectorAll('.cardv').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.cardId;
        root.querySelectorAll('.cardv').forEach((c) => c.classList.remove('selected'));
        if (!id) return;
        (el as HTMLElement).classList.add('selected');
        selectedCardId = id;
        selectedTargetId = null;
        refresh();
      });
    });
    root.querySelectorAll('.opponents .player-card').forEach((el) => {
      el.addEventListener('click', () => {
        if (!selectedCardId) return;
        const idx = [...(el.parentElement?.children ?? [])].indexOf(el);
        const target = view.players.filter((p) => p.playerId !== myPlayerId)[idx];
        if (!target) return;
        selectedTargetId = target.playerId;
        hint.textContent = `目标：${target.playerName}，点「出牌」打出`;
      });
    });
    btnPlay.addEventListener('click', () => {
      if (!selectedCardId) return;
      const name = getState().view?.players
        .find((p) => p.playerId === myPlayerId)?.handCards?.find((c) => c.cardId === selectedCardId)?.name ?? '';
      const needsTarget = TARGETED.has(guessTargetType(name));
      if (needsTarget && !selectedTargetId) {
        hint.textContent = '⚠ 该牌需要选择目标玩家';
        return;
      }
      const act = { type: 'play_card' as const, cardId: selectedCardId, targets: needsTarget && selectedTargetId ? [selectedTargetId] : [] };
      selectedCardId = null;
      selectedTargetId = null;
      hint.textContent = '';
      root.querySelectorAll('.cardv').forEach((c) => c.classList.remove('selected'));
      submitAndClear(prompt, act, bar);
    });
    bar.querySelector('#btnEndPlay')?.addEventListener('click', () => {
      submitAndClear(prompt, { type: 'end_play' }, bar);
    });
  } else if (prompt.options && prompt.options.length > 0) {
    // 选项类（respond/skill_choice/choose_character 等）
    bar.innerHTML = `
      <div class="prompt-text">${escapeHtml(prompt.text)}${countdownSpan}</div>
      <div class="prompt-opts">
        ${prompt.options
          .map(
            (o) =>
              `<button data-opt="${escapeHtml(o.id)}" class="${o.id === 'decline' ? 'decline' : ''}">${escapeHtml(o.text)}</button>`,
          )
          .join('')}
      </div>
    `;
    bar.querySelectorAll('button[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        submitAndClear(prompt, { type: 'respond', option: (btn as HTMLElement).dataset.opt ?? 'decline' }, bar);
      });
    });
  } else if (prompt.cardChoices && prompt.cardChoices.length > 0) {
    // 选牌类（弃牌等）：点选手牌确认
    bar.innerHTML = `
      <div class="prompt-text">${escapeHtml(prompt.text)}${countdownSpan}</div>
      <div class="prompt-opts"><button id="btnConfirmCards" disabled>确认</button><span id="pickHint" style="align-self:center;color:#9ab89a;font-size:13px"></span></div>
    `;
    const picked = new Set<string>();
    activePicked = picked;
    const clickable = '.cardv, .mini-card'; // 手牌 + 桌面中央亮出的牌（五谷丰登）
    const refreshPick = () => {
      const btn = bar.querySelector('#btnConfirmCards') as HTMLButtonElement | null;
      const hint = bar.querySelector('#pickHint');
      if (btn) btn.disabled = picked.size === 0;
      if (hint) hint.textContent = picked.size ? `已选 ${picked.size} 张` : '';
    };
    // 委托绑定在 root 上：手牌/亮牌节点重建后依然有效，连续点击只切换选中态，不重建整排
    cardPickHandler = (ev: MouseEvent) => {
      const el = (ev.target as HTMLElement | null)?.closest(clickable) as HTMLElement | null;
      if (!el) return;
      const id = el.dataset.cardId;
      if (!id || !prompt.cardChoices?.includes(id)) return;
      if (picked.has(id)) {
        picked.delete(id);
        el.classList.remove('selected');
      } else {
        picked.add(id);
        el.classList.add('selected');
      }
      refreshPick();
    };
    root.addEventListener('click', cardPickHandler);
    refreshPick();
    bar.querySelector('#btnConfirmCards')?.addEventListener('click', () => {
      const cardIds = [...picked];
      clearCardPickHandler(root);
      activePicked = null;
      submitAndClear(prompt, { type: 'choose_cards', cardIds }, bar);
    });
  } else if (prompt.playerChoices && prompt.playerChoices.length > 0) {
    // 选人类：点对手面板
    bar.innerHTML = `
      <div class="prompt-text">${escapeHtml(prompt.text)}${countdownSpan}</div>
      <div class="prompt-opts"><span style="color:#9ab89a;font-size:13px;align-self:center">点击左侧目标玩家</span></div>
    `;
    root.querySelectorAll('.opponents .player-card').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = [...(el.parentElement?.children ?? [])].indexOf(el);
        const target = view.players.filter((p) => p.playerId !== myPlayerId)[idx];
        if (!target || !prompt.playerChoices?.includes(target.playerId)) return;
        submitAndClear(prompt, { type: 'choose_player', playerId: target.playerId }, bar);
      });
    });
  } else {
    bar.innerHTML = `<div class="prompt-text">${escapeHtml(prompt.text)}${countdownSpan}</div>`;
  }

  startCountdown(root);
}

/** 倒计时（按 deadlineAt 本地推算，无需服务端推送） */
function startCountdown(root: HTMLElement): void {
  const el = root.querySelector('#cd') as HTMLElement | null;
  const { promptDeadlineAt } = getState();
  if (!el || !promptDeadlineAt) return;
  const tick = () => {
    const remain = Math.max(0, Math.ceil((promptDeadlineAt - Date.now()) / 1000));
    el.textContent = remain > 0 ? `⏳ ${remain}s` : '';
    if (remain > 0) requestAnimationFrame(() => setTimeout(tick, 250));
  };
  tick();
}
