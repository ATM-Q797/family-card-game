/**
 * 对局屏：绑定服务端 view 快照渲染。
 *
 * 布局：顶部状态条 → 左侧玩家面板（他人）→ 中央信息 → 自己面板（手牌/装备/判定区）→ 底部提示条（倒计时+操作）。
 * 所有操作来自 prompt（服务端下发），客户端只发意图（action）。
 */
import type { GameView, ViewPlayer } from '../net/view';
import type { PromptPayload } from '../net/client';
import { client } from '../net/client';
import { getState } from '../state';

const SUIT_SYMBOL: Record<string, string> = { spade: '♠', heart: '♥', club: '♣', diamond: '♦' };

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
  const { view, prompt, myPlayerId } = getState();
  if (!view || !myPlayerId) return;
  const me = view.players.find((p) => p.playerId === myPlayerId);
  if (!me) return;
  const others = view.players.filter((p) => p.playerId !== myPlayerId);

  root.innerHTML = `
    <style>
      .game { display: flex; flex-direction: column; height: 100vh; box-sizing: border-box; }
      .topbar { display: flex; justify-content: space-between; align-items: center; padding: 8px 16px; background: #16210f; border-bottom: 1px solid #3a4d36; font-size: 13px; color: #9ab89a; }
      .main { flex: 1; display: flex; gap: 10px; padding: 10px; overflow: hidden; }
      .opponents { display: flex; flex-direction: column; gap: 8px; width: 240px; overflow-y: auto; }
      .player-card { background: #22301f; border: 1px solid #3a4d36; border-radius: 10px; padding: 10px 12px; font-size: 13px; }
      .player-card.active { border-color: #ffd97a; box-shadow: 0 0 8px rgba(255,217,122,0.35); }
      .player-card.dead { opacity: 0.45; }
      .pc-head { display: flex; align-items: center; gap: 8px; }
      .pc-name { font-weight: 600; }
      .pc-char { color: #a8d08d; font-size: 12px; }
      .pc-id { font-size: 11px; padding: 1px 7px; border-radius: 8px; background: #3a4d36; color: #ffd97a; }
      .hp { display: inline-flex; gap: 2px; }
      .hp span { width: 9px; height: 14px; border-radius: 2px; background: #d84a3a; }
      .hp span.empty { background: #33422f; }
      .pc-zone { margin-top: 6px; color: #9ab89a; font-size: 12px; line-height: 1.5; }
      .center { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #6a8a68; font-size: 13px; }
      .deck-info { text-align: center; }
      .deck-info .big { font-size: 42px; margin-bottom: 6px; }
      .logs { width: 260px; background: #1a2418; border-radius: 10px; padding: 10px 12px; overflow-y: auto; font-size: 12px; color: #9ab89a; line-height: 1.7; }
      .me { background: #26361f; border-top: 2px solid #4a7c3a; padding: 10px 14px; }
      .me-head { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; font-size: 13px; }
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
          ${others.map((p) => playerCard(p, view.currentPlayerId)).join('')}
        </div>
        <div class="center">
          <div class="deck-info">
            <div class="big">🀄</div>
            <div>牌堆 ${view.deckCount} 张</div>
            <div style="margin-top:10px;color:#4a5c46">（出牌动画/事件提示在日志区）</div>
          </div>
        </div>
        <div class="logs" id="logs">${view.recentLogs.map((l) => escapeHtml(l)).join('<br/>')}</div>
      </div>
      <div class="me">
        <div class="me-head">
          <b>${escapeHtml(me.playerName)}</b>
          <span class="pc-char">${me.characterName ? escapeHtml(me.characterName) : '?'}</span>
          ${me.isLord ? '<span class="pc-id">主公</span>' : ''}
          ${me.identity ? `<span class="pc-id">${identityName(me.identity)}</span>` : ''}
          <span class="hp">${hpBars(me.hpCurrent, me.hpMax)}</span>
          <div class="my-tags">${me.equipment.map((e) => `<span class="tag">${escapeHtml(e.name)}</span>`).join('')}
            ${me.judgeCards.map((j) => `<span class="tag" style="color:#ff8a7a">判定:${escapeHtml(j.name)}</span>`).join('')}</div>
        </div>
        <div class="hand" id="hand">
          ${(me.handCards ?? []).map((c) => cardHtml(c.cardId, c.name, c.suit, c.number)).join('')}
        </div>
      </div>
      <div class="promptbar" id="promptbar"></div>
    </div>
  `;

  renderPrompt(root, prompt, view);
}

function phaseName(phase: string): string {
  return (
    { prepare: '准备阶段', judge: '判定阶段', draw: '摸牌阶段', play: '出牌阶段', discard: '弃牌阶段', end: '结束阶段' }[phase] ??
    phase
  );
}

function hpBars(current: number, max: number): string {
  const total = Math.max(max, current);
  let html = '';
  for (let i = 0; i < total; i++) html += `<span class="${i < current ? '' : 'empty'}"></span>`;
  return html;
}

function playerCard(p: ViewPlayer, currentPlayerId: string | null): string {
  return `
    <div class="player-card ${p.playerId === currentPlayerId ? 'active' : ''} ${p.alive ? '' : 'dead'}">
      <div class="pc-head">
        <span class="pc-name">${escapeHtml(p.playerName)}</span>
        ${p.isLord ? '<span class="pc-id">主公</span>' : ''}
        <span class="pc-char">${p.characterName ? escapeHtml(p.characterName) : '❓'}</span>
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

function cardHtml(cardId: string, name: string, suit: string, number: number): string {
  return `
    <div class="cardv" data-card-id="${escapeHtml(cardId)}">
      <span class="num" style="color:${suitColor(suit)}">${number}</span>
      <div class="name">${escapeHtml(name)}</div>
      <span class="suit" style="color:${suitColor(suit)}">${SUIT_SYMBOL[suit] ?? ''}</span>
    </div>
  `;
}

/** 提示条：倒计时 + 选项/出牌/选人交互 */
function renderPrompt(root: HTMLElement, prompt: PromptPayload | null, view: GameView): void {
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
    // 出牌阶段：点选手牌 + 点选目标 + 操作按钮
    bar.innerHTML = `
      <div class="prompt-text">你的出牌阶段（点选手牌 → 点选目标玩家 → 出牌）${countdownSpan}</div>
      <div class="prompt-opts">
        <button id="btnEndPlay">结束出牌</button>
        <span id="playHint" style="align-self:center;color:#9ab89a;font-size:13px"></span>
      </div>
    `;
    let selectedCardId: string | null = null;
    root.querySelectorAll('.cardv').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.cardId;
        root.querySelectorAll('.cardv').forEach((c) => c.classList.remove('selected'));
        if (id) {
          (el as HTMLElement).classList.add('selected');
          selectedCardId = id;
          const hint = root.querySelector('#playHint');
          if (hint) hint.textContent = '已选手牌，点击目标玩家或结束出牌';
        }
      });
    });
    root.querySelectorAll('.opponents .player-card').forEach((el) => {
      el.addEventListener('click', () => {
        if (!selectedCardId) return;
        const idx = [...(el.parentElement?.children ?? [])].indexOf(el);
        const target = view.players.filter((p) => p.playerId !== myPlayerId)[idx];
        if (!target) return;
        client.submitAction(prompt.promptId, { type: 'play_card', cardId: selectedCardId, targets: [target.playerId] });
        selectedCardId = null;
      });
    });
    bar.querySelector('#btnEndPlay')?.addEventListener('click', () => {
      client.submitAction(prompt.promptId, { type: 'end_play' });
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
        client.submitAction(prompt.promptId, { type: 'respond', option: (btn as HTMLElement).dataset.opt ?? 'decline' });
      });
    });
  } else if (prompt.cardChoices && prompt.cardChoices.length > 0) {
    // 选牌类（弃牌等）：点选手牌确认
    bar.innerHTML = `
      <div class="prompt-text">${escapeHtml(prompt.text)}${countdownSpan}</div>
      <div class="prompt-opts"><button id="btnConfirmCards" disabled>确认</button><span id="pickHint" style="align-self:center;color:#9ab89a;font-size:13px"></span></div>
    `;
    const picked = new Set<string>();
    root.querySelectorAll('.cardv').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.cardId;
        if (!id || !prompt.cardChoices?.includes(id)) return;
        if (picked.has(id)) {
          picked.delete(id);
          el.classList.remove('selected');
        } else {
          picked.add(id);
          el.classList.add('selected');
        }
        const btn = bar.querySelector('#btnConfirmCards') as HTMLButtonElement | null;
        const hint = bar.querySelector('#pickHint');
        if (btn) btn.disabled = picked.size === 0;
        if (hint) hint.textContent = picked.size ? `已选 ${picked.size} 张` : '';
      });
    });
    bar.querySelector('#btnConfirmCards')?.addEventListener('click', () => {
      client.submitAction(prompt.promptId, { type: 'choose_cards', cardIds: [...picked] });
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
        client.submitAction(prompt.promptId, { type: 'choose_player', playerId: target.playerId });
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
