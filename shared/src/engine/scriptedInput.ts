/**
 * 脚本化输入提供者（测试用；断线托管 AI 可复用 auto 分支）。
 *
 * 规则列表按序匹配请求：返回 PlayerAction 则采用；返回 'auto' 或 null 则落到自动默认行为。
 */
import type { ActionRequest, InputProvider, PlayerAction } from './prompts';

export type ScriptRule = (req: ActionRequest) => PlayerAction | 'auto' | null;

export class ScriptedInputProvider implements InputProvider {
  private rules: ScriptRule[];

  constructor(rules: ScriptRule[] = []) {
    this.rules = rules;
  }

  /** 追加规则（链式调用） */
  add(rule: ScriptRule): this {
    this.rules.push(rule);
    return this;
  }

  request(req: ActionRequest): Promise<PlayerAction> {
    for (const rule of this.rules) {
      const r = rule(req);
      if (r === 'auto') break;
      if (r !== null) return Promise.resolve(r);
    }
    return Promise.resolve(this.autoRespond(req));
  }

  announce(): void {
    // 测试环境忽略广播
  }

  /** 自动默认行为（对应服务端 20s 超时托管） */
  private autoRespond(req: ActionRequest): PlayerAction {
    switch (req.kind) {
      case 'choose_character':
        return { type: 'choose_character', characterId: req.options?.[0]?.id ?? '' };
      case 'play_phase':
        return { type: 'end_play' };
      case 'discard':
      case 'choose_cards':
        return { type: 'choose_cards', cardIds: req.cardChoices?.slice(0, 1) ?? [] };
      case 'choose_player':
        return { type: 'choose_player', playerId: req.playerChoices?.[0] ?? '' };
      case 'respond_shan':
      case 'play_tao':
      case 'play_wuxie':
      case 'play_sha_response':
      case 'play_shan_response':
      case 'choose_target':
      case 'skill_choice':
      case 'use_skill':
        return { type: 'respond', option: 'decline' };
    }
  }
}

/** 便捷规则构造：匹配 (kind, playerId) 时返回动作 */
export function when(
  kind: ActionRequest['kind'] | null,
  playerId: string | null,
  respond: PlayerAction | 'auto',
): ScriptRule {
  return (req) => {
    if (kind !== null && req.kind !== kind) return null;
    if (playerId !== null && req.playerId !== playerId) return null;
    return respond;
  };
}
