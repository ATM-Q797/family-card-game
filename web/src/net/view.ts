/**
 * 客户端视图/消息类型 —— 与服务端 shared/src/engine/view.ts 对齐（网络传输形态）。
 */
import type { GameView } from '@jiarenpai/shared';
export type { GameView };

/** 视图中的玩家（ViewPlayer 网络形态） */
export type ViewPlayer = GameView['players'][number];

/** 房间概要（lobby/roomUpdate 推送） */
export interface RoomSummary {
  roomCode: string;
  phase: 'lobby' | 'starting' | 'playing' | 'ended';
  maxPlayers: number;
  hostPlayerId: string | null;
  config: { playerCount: number; responseTimeoutMs: number; playPhaseTimeoutMs: number | null; maxTurns?: number };
  rematchRequestedBy: string | null;
  rematchConfirmed: string[];
  seats: { playerId: string; nickname: string; ready: boolean; connected: boolean; isHost: boolean }[];
}

/** 服务端 prompt（ActionRequest 的网络形态） */
export interface PromptPayload {
  promptId: string;
  kind: string;
  text: string;
  options?: { id: string; text: string; cardId?: string; playerId?: string }[];
  cardChoices?: string[];
  playerChoices?: string[];
  openPlay?: boolean;
  /** null=不限时（出牌阶段未开倒计时） */
  deadlineMs: number | null;
  deadlineAt: number | null;
  meta?: Record<string, unknown>;
}

/** 选角提示的 meta（服务端 characterSelection 注入） */
export interface CharacterSelectMeta {
  identity: string | null;
  identityName: string;
  identityDescription: string;
  isLord: boolean;
  candidates: { characterId: string; name: string; hpMax: number; skills: { name: string; description: string }[] }[];
}

/** 结算数据（gameEnd 推送） */
export interface GameEndSummary {
  winnerCamp: string | null;
  winnerDescription: string;
  identities: { playerId: string; playerName: string; identity: string | null; character: string | null; alive: boolean }[];
}

/** 类型形状占位（仅让 client.ts 的 import 生效） */
export type RoomSummaryShape = RoomSummary;
export type PromptShape = PromptPayload;
export type GameEndShape = GameEndSummary;
