/**
 * SocketInputProvider —— InputProvider 的服务端实现。
 *
 * 职责（设计文档 §4.2/4.4）：
 * - 把引擎的 ActionRequest 通过 socket.io 派发给对应玩家（prompt 消息 + deadlineMs）；
 * - 等待玩家 action（带 promptId），20s（可房间配置）超时按默认行为处理（自动放弃/结束回合）；
 * - 托管中（isAI）的玩家：所有提示立即自动放弃，出牌阶段立即结束回合；
 * - 无懈链等嵌套场景：同一玩家可能收到 promptCancelled（提示被更高优先级结算覆盖）。
 */
import type { ActionRequest, InputProvider, PlayerAction } from '@jiarenpai/shared';

/** 每个请求的挂起状态 */
interface PendingRequest {
  req: ActionRequest;
  resolve: (action: PlayerAction) => void;
  timer: NodeJS.Timeout | null;
  /** 绝对截止时间（重连补发剩余时长用）；null=不限时 */
  deadlineAt: number | null;
}

/** SocketInputProvider 的宿主：由 Gateway 提供 emit 能力 */
export interface PromptEmitter {
  /** 向指定玩家发送 prompt */
  emitPrompt(playerId: string, payload: Record<string, unknown>): void;
  /** 向指定玩家取消某个 prompt（无懈链覆盖） */
  emitPromptCancelled(playerId: string, promptId: string): void;
}

export interface SocketInputProviderOptions {
  /** 响应类默认超时毫秒（房间配置，默认 20000） */
  responseTimeoutMs: number;
  /** 引擎日志回调（广播 gameEvent + 刷新视图） */
  onAnnounce?: (text: string, meta?: Record<string, unknown>) => void;
}

export class SocketInputProvider implements InputProvider {
  private readonly pending = new Map<string, PendingRequest>();
  /** 托管中的玩家：提示立即自动放弃 */
  private readonly aiPlayers = new Set<string>();
  private timeoutsEnabled = true;

  constructor(
    private readonly emitter: PromptEmitter,
    private readonly options: SocketInputProviderOptions = { responseTimeoutMs: 20_000 },
  ) {}

  /** 标记/解除托管 */
  setAI(playerId: string, isAI: boolean): void {
    if (isAI) this.aiPlayers.add(playerId);
    else this.aiPlayers.delete(playerId);
  }

  isAI(playerId: string): boolean {
    return this.aiPlayers.has(playerId);
  }

  /** 测试用：禁用真实计时器（vitest fake timers 注入） */
  setTimeoutsEnabled(enabled: boolean): void {
    this.timeoutsEnabled = enabled;
  }

  /** 玩家提交动作（Gateway 收到 action 消息时调用）；返回是否被接受 */
  submit(promptId: string, action: PlayerAction): boolean {
    const pending = this.pending.get(promptId);
    if (!pending) return false;
    // 统一通知客户端"该提示已结束"：否则客户端会保留旧提示条，界面刷新后复活并继续倒计时
    this.emitter.emitPromptCancelled(pending.req.playerId, promptId);
    this.cleanup(pending, promptId);
    if (process.env.SIP_DEBUG) console.log(`[SIP] ${Date.now() % 100000} submit ${promptId} <- ${action.type}`);
    pending.resolve(action);
    return true;
  }

  /** 提示被取消（无懈链中有人先出手等）——按超时默认行为处理 */
  cancel(promptId: string): boolean {
    const pending = this.pending.get(promptId);
    if (!pending) return false;
    this.emitter.emitPromptCancelled(pending.req.playerId, promptId);
    this.cleanup(pending, promptId);
    pending.resolve(this.defaultAction(pending.req, this.isAI(pending.req.playerId) ? 'managed' : 'timeout'));
    return true;
  }

  /** 取消某玩家的全部挂起提示（断线托管切换时） */
  cancelAllOf(playerId: string): void {
    for (const [promptId, pending] of this.pending) {
      if (pending.req.playerId === playerId) this.cancel(promptId);
    }
  }

  /** 取消全部挂起提示（看门狗强制推进用）；返回取消条数 */
  cancelAll(): number {
    let count = 0;
    for (const promptId of [...this.pending.keys()]) {
      if (this.cancel(promptId)) count += 1;
    }
    return count;
  }

  /**
   * 断线重连补偿：重发该玩家当前全部挂起提示（多步技能链会有多条按序发出）。
   * 断线期间到达的提示原本已 emit 到旧 socket 丢失——客户端以最后收到的为准。
   */
  resendPendingTo(playerId: string, send: (payload: Record<string, unknown>) => void): void {
    for (const pending of this.pending.values()) {
      if (pending.req.playerId !== playerId) continue;
      const timeoutMs = pending.req.deadlineMs === null ? null : pending.req.deadlineMs ?? this.options.responseTimeoutMs;
      const remain = pending.deadlineAt === null ? null : Math.max(0, pending.deadlineAt - Date.now());
      send({
        promptId: pending.req.requestId,
        kind: pending.req.kind,
        text: pending.req.text,
        options: pending.req.options,
        cardChoices: pending.req.cardChoices,
        playerChoices: pending.req.playerChoices,
        openPlay: pending.req.openPlay,
        deadlineMs: timeoutMs,
        deadlineAt: pending.deadlineAt,
        meta: pending.req.meta,
        reconnected: true, // 标记：这是断线补发
        _remainMs: remain,
      });
    }
  }

  request(req: ActionRequest): Promise<PlayerAction> {
    // 托管中：立即默认行为
    if (this.isAI(req.playerId)) {
      // 必须让出事件循环：纯 AI 对局若用 Promise.resolve 连成无限微任务链，
      // 会饿死 socket 收包、看门狗定时器与 /healthz（表现为 CPU 100%）
      return new Promise<PlayerAction>((resolve) => {
        setTimeout(() => resolve(this.defaultAction(req, 'managed')), 0);
      });
    }
    if (process.env.SIP_DEBUG)
      console.log(`[SIP] ${Date.now() % 100000} req ${req.requestId} ${req.kind} -> ${req.playerId} deadline=${req.deadlineMs === null ? 'none' : req.deadlineMs ?? this.options.responseTimeoutMs} onTimeout=${req.onTimeout ?? 'undefined'}`);
    // deadlineMs=null 表示不限时（出牌阶段配置 null）：不回落房间响应超时
    const timeoutMs = req.deadlineMs === null ? null : req.deadlineMs ?? this.options.responseTimeoutMs;
    const deadlineAt = timeoutMs === null ? null : Date.now() + timeoutMs;
    const payload: Record<string, unknown> = {
      promptId: req.requestId,
      kind: req.kind,
      text: req.text,
      options: req.options,
      cardChoices: req.cardChoices,
      playerChoices: req.playerChoices,
      openPlay: req.openPlay,
      deadlineMs: timeoutMs,
      deadlineAt,
      meta: req.meta,
    };
    this.emitter.emitPrompt(req.playerId, payload);
    return new Promise<PlayerAction>((resolve) => {
      const pending: PendingRequest = { req, resolve, timer: null, deadlineAt };
      this.pending.set(req.requestId, pending);
      if (timeoutMs !== null && req.onTimeout !== 'none' && this.timeoutsEnabled) {
        // +容忍网络抖动（按超时比例，上限 500ms：生产 20s→+500ms；测试短超时按比例）
        const grace = Math.min(500, Math.max(20, Math.floor(timeoutMs * 0.25)));
        pending.timer = setTimeout(() => {
          if (!this.pending.has(req.requestId)) return;
          // 超时同样要通知客户端清掉提示条（否则前端残留旧提示、倒计时继续走）
          this.emitter.emitPromptCancelled(req.playerId, req.requestId);
          this.cleanup(pending, req.requestId);
          if (process.env.SIP_DEBUG) console.log(`[SIP] ${Date.now() % 100000} timeout ${req.requestId} ${req.kind}`);
          resolve(this.defaultAction(req, 'timeout'));
        }, timeoutMs + grace);
      }
    });
  }

  announce(text: string, meta?: Record<string, unknown>): void {
    // visibleTo：定向日志（仅指定玩家可见），gateway 据此单发而非全房广播
    this.options.onAnnounce?.(text, meta);
  }

  /** 超时/取消时的默认动作 */
  private defaultAction(req: ActionRequest, reason: 'timeout' | 'managed'): PlayerAction {
    // 开放出牌阶段必须结束回合：返回 decline 会被引擎忽略并立即再次请求（托管时死循环）
    if (req.kind === 'play_phase' || req.onTimeout === 'end_turn') return { type: 'end_play' };
    return { type: 'respond', option: 'decline', reason };
  }

  private cleanup(pending: PendingRequest, promptId: string): void {
    if (pending.timer) clearTimeout(pending.timer);
    this.pending.delete(promptId);
  }
}
