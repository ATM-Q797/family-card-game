/**
 * 引擎核心规则测试（P1 引擎批次）
 * 通过 ScriptedInputProvider 无头驱动完整对局，断言规则行为。
 */
import { describe, expect, it } from 'vitest';
import {
  GameEngine,
  ScriptedInputProvider,
  createCard,
  createInitialGameState,
  getAllCardSpecs,
  getCharacterById,
  getViewForPlayer,
  mulberry32,
  type IGameConfig,
  type ICard,
  type IGameState,
  type IPlayer,
  type IdentityType,
  type PlayerAction,
} from '../src/index';

const CONFIG: IGameConfig = {
  playerCount: 4,
  responseTimeoutMs: 5000,
  playPhaseTimeoutMs: null,
  charactersPreselected: true,
  maxTurns: 1,
};

const PLAYER_INITS = ['p0', 'p1', 'p2', 'p3'].map((id, i) => ({ playerId: id, playerName: `玩家${i + 1}` }));

/** 按名称造牌（可覆盖 suit/number/cardId 等） */
function card(name: string, overrides: Partial<ICard> = {}): ICard {
  const spec = getAllCardSpecs().find((c) => c.name === name);
  if (!spec) throw new Error(`卡牌不存在: ${name}`);
  return { ...createCard(spec), ...overrides };
}

/** 默认填充牌堆（60 张唯一 id 的杀） */
function fillerDeck(n = 60): ICard[] {
  return Array.from({ length: n }, (_, i) => card('杀', { cardId: `deck_${i}` }));
}

interface Fixture {
  engine: GameEngine;
  input: ScriptedInputProvider;
  state: IGameState;
  at: (seat: number) => IPlayer;
  /** 在牌堆顶部放置判定牌（偏移 = 2 × (turn-1)，因为每个前置玩家回合摸 2 张） */
  judgeOn: (c: ICard, turn: number) => void;
}

function makeFixture(opts: {
  identities?: IdentityType[];
  characters?: string[];
  hands?: Record<number, ICard[]>;
  equipment?: Record<number, ICard[]>;
  deck?: ICard[];
  hp?: Record<number, number>;
  maxTurns?: number;
  /** 跳过默认弃牌规则（测试弃牌兜底文案用） */
  skipAutoDiscard?: boolean;
} = {}): Fixture {
  const input = new ScriptedInputProvider();
  const rng = mulberry32(20260830);
  const identities: IdentityType[] = opts.identities ?? ['lord', 'loyalist', 'rebel', 'spy'];
  const config: IGameConfig = { ...CONFIG, maxTurns: opts.maxTurns ?? CONFIG.maxTurns };
  const state = createInitialGameState(config, PLAYER_INITS, rng);
  state.players.forEach((p, i) => {
    const type = identities[i] ?? 'loyalist';
    p.identity = {
      identityType: type,
      name: type === 'lord' ? '主公' : type === 'loyalist' ? '忠臣' : type === 'rebel' ? '反贼' : '内奸',
      camp: type === 'rebel' ? 'rebel' : type === 'spy' ? 'neutral' : 'loyalist',
      isLord: type === 'lord',
      description: '',
    };
    p.isLord = type === 'lord';
    p.identityVisible = type === 'lord';
    const characterId = opts.characters?.[i] ?? ['keqindong', 'cengdezhong', 'xiaoting', 'qiujinli'][i];
    const character = getCharacterById(characterId!);
    if (!character) throw new Error(`角色不存在: ${characterId}`);
    p.character = character;
    p.hpMax = character.hpMax + (p.isLord ? 1 : 0);
    p.hpCurrent = opts.hp?.[i] ?? p.hpMax;
    for (const c of opts.hands?.[i] ?? []) {
      c.location = 'hand';
      c.ownerPlayerId = p.playerId;
      p.handCards.push(c);
    }
    for (const c of opts.equipment?.[i] ?? []) {
      c.location = 'equipment';
      c.ownerPlayerId = p.playerId;
      p.equipmentCards.push(c);
    }
  });
  const deck = opts.deck ?? fillerDeck();
  for (const c of deck) {
    c.location = 'deck';
    c.ownerPlayerId = null;
  }
  state.deckCards = [...deck];
  state.currentPlayerId = state.players.find((p) => p.isLord)?.playerId ?? 'p0';

  // 全局自动弃牌规则：按提示文本解析需弃张数，从手牌尾部选（保护测试牌不被误弃）
  if (!opts.skipAutoDiscard) {
    input.add((req) => {
      if (req.kind === 'discard') {
        const m = /弃置 (\d+) 张手牌/.exec(req.text);
        if (m) {
          const n = Number(m[1]);
          const ids = req.cardChoices ?? [];
          return { type: 'choose_cards', cardIds: ids.slice(-n) };
        }
      }
      return null;
    });
  }

  const engine = GameEngine.fromState({ input, rng, config }, state);
  return {
    engine,
    input,
    state,
    at: (seat) => state.players[seat] as IPlayer,
    judgeOn: (c, turn) => {
      c.location = 'deck';
      c.ownerPlayerId = null;
      // 牌堆栈顶在数组尾部（pop 抽取）；判定牌需在初始发牌(4/人) + 前置回合摸牌(2/回合) 之后被抽到
      const popsBefore = 4 * state.players.length + Math.max(0, (turn - 1) * 2);
      const idx = Math.max(0, state.deckCards.length - popsBefore);
      state.deckCards.splice(idx, 0, c);
    },
  };
}

/** 便捷：某座位在其出牌阶段执行一次动作（one-shot） */
function playOnce(fx: Fixture, seat: number, action: PlayerAction): void {
  let fired = false;
  fx.input.add((req) => {
    if (req.kind === 'play_phase' && req.playerId === fx.at(seat).playerId && !fired) {
      fired = true;
      return action;
    }
    return null;
  });
}

/** 便捷：某玩家响应某 kind 提示选择指定选项（one-shot） */
function respondOnce(fx: Fixture, kind: string, playerSeat: number, optionId: string): void {
  let fired = false;
  fx.input.add((req) => {
    if (req.kind === kind && req.playerId === fx.at(playerSeat).playerId && !fired) {
      fired = true;
      return req.options?.some((o) => o.id === optionId)
        ? ({ type: 'respond', option: optionId } as PlayerAction)
        : null;
    }
    return null;
  });
}

describe('对局准备', () => {
  it('主公先手、血量上限 +1、每人 4 张初始手牌（首回合再摸 2）', async () => {
    const fx = makeFixture();
    await fx.engine.run();
    expect(fx.state.currentPlayerId).toBe('p0');
    expect(fx.at(0).hpMax).toBe(fx.at(0).character!.hpMax + 1);
    expect(fx.at(0).handCards.length).toBe(4 + 2); // 初始 4 + 首回合摸 2
    expect(fx.at(2).handCards.length).toBe(4);
    expect(fx.at(0).identityVisible).toBe(true); // 主公开局亮明
    expect(fx.at(1).identityVisible).toBe(false);
  });
});

describe('基本牌：杀 / 闪 / 桃', () => {
  it('杀→出闪：不受伤', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('杀', { cardId: 'my_sha' }), card('杀', { cardId: 'h1' }));
    fx.at(1).handCards.push(card('闪', { cardId: 'my_shan' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'my_sha', targets: ['p1'] });
    respondOnce(fx, 'respond_shan', 1, 'shan:my_shan');
    await fx.engine.run();
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax);
    expect(fx.at(1).handCards.some((c) => c.cardId === 'my_shan')).toBe(false);
  });

  it('杀→未出闪：受到 1 点伤害', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('杀', { cardId: 'my_sha' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'my_sha', targets: ['p1'] });
    await fx.engine.run();
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax - 1);
  });

  it('同回合第二次出杀被拒绝（无诸葛连弩）', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }), card('杀', { cardId: 's2' }));
    let count = 0;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        count += 1;
        if (count === 1) return { type: 'play_card', cardId: 's1', targets: ['p1'] };
        if (count === 2) return { type: 'play_card', cardId: 's2', targets: ['p1'] };
        return { type: 'end_play' };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax - 1);
    expect(fx.state.logs.some((l) => l.includes('次数已达上限'))).toBe(true);
  });

  it('桃：受伤后回血', async () => {
    const fx = makeFixture({ hp: { 0: 2 } });
    fx.at(0).handCards.push(card('桃', { cardId: 'tao1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'tao1', targets: [] });
    await fx.engine.run();
    expect(fx.at(0).hpCurrent).toBe(3);
  });
});

describe('距离与装备', () => {
  it('攻击范围 1 无法攻击距离 2 的目标', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p2'] });
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax);
    expect(fx.state.logs.some((l) => l.includes('不在攻击范围'))).toBe(true);
  });

  it('-1马（进攻马）扩大攻击范围', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }), card('-1马', { cardId: 'horse' }));
    let count = 0;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        count += 1;
        if (count === 1) return { type: 'play_card', cardId: 'horse', targets: [] };
        if (count === 2) return { type: 'play_card', cardId: 's1', targets: ['p2'] };
        return { type: 'end_play' };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax - 1);
  });

  it('诸葛连弩：装备后本回合可出多张杀', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('诸葛连弩', { cardId: 'nu' }), card('杀', { cardId: 's1' }), card('杀', { cardId: 's2' }));
    let count = 0;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        count += 1;
        if (count === 1) return { type: 'play_card', cardId: 'nu', targets: [] };
        if (count === 2) return { type: 'play_card', cardId: 's1', targets: ['p1'] };
        if (count === 3) return { type: 'play_card', cardId: 's2', targets: ['p3'] }; // 连弩射程1，p3距离1
        return { type: 'end_play' };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax - 1);
    expect(fx.at(3).hpCurrent).toBe(fx.at(3).hpMax - 1); // 两张杀都命中 → 次数突破生效
  });

  it('仁王盾：免疫黑色杀；红桃杀正常造成伤害', async () => {
    // 黑杀被免疫
    const fxA = makeFixture({ equipment: { 0: [card('-1马', { cardId: 'm1' })], 2: [card('仁王盾', { cardId: 'rw' })] } });
    fxA.at(0).handCards.push(card('杀', { cardId: 'black_sha', suit: 'spade', number: 5 }));
    playOnce(fxA, 0, { type: 'play_card', cardId: 'black_sha', targets: ['p2'] });
    await fxA.engine.run();
    expect(fxA.at(2).hpCurrent).toBe(fxA.at(2).hpMax);
    expect(fxA.state.logs.some((l) => l.includes('免除'))).toBe(true);

    // 红桃杀正常造成伤害
    const fxB = makeFixture({ equipment: { 0: [card('-1马', { cardId: 'm2' })], 2: [card('仁王盾', { cardId: 'rw2' })] } });
    fxB.at(0).handCards.push(card('杀', { cardId: 'red_sha', suit: 'heart', number: 5 }));
    playOnce(fxB, 0, { type: 'play_card', cardId: 'red_sha', targets: ['p2'] });
    await fxB.engine.run();
    expect(fxB.at(2).hpCurrent).toBe(fxB.at(2).hpMax - 1);
  });
});

describe('锦囊', () => {
  it('南蛮入侵：未打出杀的玩家各受 1 点伤害', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('南蛮入侵', { cardId: 'nm' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'nm', targets: [] });
    await fx.engine.run();
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax - 1);
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax - 1);
    expect(fx.at(3).hpCurrent).toBe(fx.at(3).hpMax - 1);
  });

  it('万箭齐发：打出闪则不受伤害', async () => {
    const fx = makeFixture();
    fx.at(1).handCards.push(card('闪', { cardId: 'sh1' }));
    fx.at(0).handCards.push(card('万箭齐发', { cardId: 'wj' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'wj', targets: [] });
    respondOnce(fx, 'play_shan_response', 1, 'card:sh1');
    await fx.engine.run();
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax);
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax - 1);
  });

  it('无中生有：摸 2 张牌', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('无中生有', { cardId: 'wz' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'wz', targets: [] });
    await fx.engine.run();
    expect(fx.at(0).handCards.some((c) => c.cardId === 'wz')).toBe(false); // 已打出
    expect(fx.state.logs.filter((l) => l.includes('摸了 2 张牌')).length).toBeGreaterThanOrEqual(2); // 回合摸牌 + 无中
  });

  it('桃园结义：全体回复 1 点体力', async () => {
    const fx = makeFixture({ hp: { 0: 2, 1: 1, 2: 1, 3: 1 } });
    fx.at(0).handCards.push(card('桃园结义', { cardId: 'ty' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'ty', targets: [] });
    await fx.engine.run();
    expect(fx.at(0).hpCurrent).toBe(3);
    expect(fx.at(1).hpCurrent).toBe(2);
    expect(fx.at(2).hpCurrent).toBe(2);
    expect(fx.at(3).hpCurrent).toBe(2);
  });

  it('顺手牵羊：距离 2 不能选为目标；距离 1 可取装备', async () => {
    const fx = makeFixture({ equipment: { 1: [card('诸葛连弩', { cardId: 'nu_target' })] } });
    fx.at(0).handCards.push(card('顺手牵羊', { cardId: 'ss1' }), card('顺手牵羊', { cardId: 'ss2' }));
    let count = 0;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        count += 1;
        if (count === 1) return { type: 'play_card', cardId: 'ss1', targets: ['p2'] };
        if (count === 2) return { type: 'play_card', cardId: 'ss2', targets: ['p1'] };
        return { type: 'end_play' };
      }
      return null;
    });
    respondOnce(fx, 'choose_target', 0, 'card:nu_target');
    await fx.engine.run();
    expect(fx.at(1).equipmentCards.some((c) => c.cardId === 'nu_target')).toBe(false); // 装备被拿走
    expect(fx.state.logs.some((l) => l.includes('获得') && l.includes('诸葛连弩'))).toBe(true);
    expect(fx.state.logs.some((l) => l.includes('不在距离 1 内'))).toBe(true);
  });

  it('决斗：目标未打出杀则目标受伤；目标出杀则主动方受伤', async () => {
    const fxA = makeFixture();
    fxA.at(0).handCards.push(card('决斗', { cardId: 'jd1' }));
    playOnce(fxA, 0, { type: 'play_card', cardId: 'jd1', targets: ['p1'] });
    await fxA.engine.run();
    expect(fxA.at(1).hpCurrent).toBe(fxA.at(1).hpMax - 1);

    const fxB = makeFixture();
    fxB.at(1).handCards.push(card('杀', { cardId: 'shar' }));
    fxB.at(0).handCards.push(card('决斗', { cardId: 'jd2' }));
    playOnce(fxB, 0, { type: 'play_card', cardId: 'jd2', targets: ['p1'] });
    respondOnce(fxB, 'play_sha_response', 1, 'card:shar');
    await fxB.engine.run();
    expect(fxB.at(0).hpCurrent).toBe(fxB.at(0).hpMax - 1);
  });

  it('无懈可击：抵消无中生有；反无懈恢复效果', async () => {
    // A：B 有无懈 → 无中生有被抵消
    const fxA = makeFixture();
    fxA.at(1).handCards.push(card('无懈可击', { cardId: 'wx1' }));
    fxA.at(0).handCards.push(card('无中生有', { cardId: 'wz1' }));
    playOnce(fxA, 0, { type: 'play_card', cardId: 'wz1', targets: [] });
    respondOnce(fxA, 'play_wuxie', 1, 'use');
    await fxA.engine.run();
    expect(fxA.state.logs.some((l) => l.includes('被无懈可击抵消'))).toBe(true); // 效果被抵消
    expect(fxA.at(1).handCards.some((c) => c.cardId === 'wx1')).toBe(false); // 无懈已打出

    // B：B 无懈、C 反无懈 → 无中生有生效，摸 2
    const fxB = makeFixture();
    fxB.at(1).handCards.push(card('无懈可击', { cardId: 'wx2' }));
    fxB.at(2).handCards.push(card('无懈可击', { cardId: 'wx3' }));
    fxB.at(0).handCards.push(card('无中生有', { cardId: 'wz2' }));
    playOnce(fxB, 0, { type: 'play_card', cardId: 'wz2', targets: [] });
    respondOnce(fxB, 'play_wuxie', 1, 'use');
    respondOnce(fxB, 'play_wuxie', 2, 'use');
    await fxB.engine.run();
    expect(fxB.state.logs.some((l) => l.includes('被无懈可击抵消'))).toBe(false); // 效果恢复，未被抵消
    expect(fxB.state.logs.filter((l) => l.includes('使用无懈可击')).length).toBe(2);
    expect(fxB.at(1).handCards.some((c) => c.cardId === 'wx2')).toBe(false);
    expect(fxB.at(2).handCards.some((c) => c.cardId === 'wx3')).toBe(false);
  });

  it('五谷丰登：按行动顺序依次选择', async () => {
    const fx = makeFixture();
    fx.at(0).handCards.push(card('五谷丰登', { cardId: 'wg' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'wg', targets: [] });
    fx.input.add((req) => {
      if (req.kind === 'choose_cards' && req.text.includes('五谷丰登')) {
        return { type: 'choose_cards', cardIds: [req.cardChoices?.[0] ?? ''] };
      }
      return null;
    });
    await fx.engine.run();
    const gained = fx.state.logs.filter((l) => l.includes('获得了【')).length;
    expect(gained).toBe(4); // 4 名存活玩家各得 1 张
  });
});

describe('延时锦囊与判定', () => {
  it('乐不思蜀：判定非红桃跳过出牌阶段；判定红桃则正常', async () => {
    const fxA = makeFixture({ maxTurns: 2 });
    fxA.at(1).judgeCards.push(card('乐不思蜀', { cardId: 'le1', suit: 'club', number: 3 }));
    fxA.judgeOn(card('杀', { cardId: 'judgeA', suit: 'spade', number: 5 }), 2);
    await fxA.engine.run();
    expect(fxA.state.logs.some((l) => l.includes('跳过出牌阶段'))).toBe(true);
    expect(fxA.at(1).judgeCards.length).toBe(0);

    const fxB = makeFixture({ maxTurns: 2 });
    fxB.at(1).judgeCards.push(card('乐不思蜀', { cardId: 'le2', suit: 'spade', number: 3 }));
    fxB.judgeOn(card('桃', { cardId: 'judgeB', suit: 'heart', number: 7 }), 2);
    await fxB.engine.run();
    expect(fxB.state.logs.some((l) => l.includes('乐不思蜀】无效'))).toBe(true);
  });

  it('兵粮寸断：判定非梅花则跳过摸牌阶段', async () => {
    const fx = makeFixture({ maxTurns: 2 });
    fx.at(1).judgeCards.push(card('兵粮寸断', { cardId: 'bl1', suit: 'spade', number: 3 }));
    fx.judgeOn(card('桃', { cardId: 'judgeC', suit: 'heart', number: 2 }), 2);
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('跳过摸牌阶段'))).toBe(true);
    expect(fx.at(1).handCards.length).toBe(4); // 只有初始 4 张，未摸牌
  });

  it('闪电：判定黑桃 2-9 受 3 点雷电伤害；否则移下家', async () => {
    const fxA = makeFixture({ maxTurns: 2, hp: { 1: 3 } });
    fxA.at(1).judgeCards.push(card('闪电', { cardId: 'sd1', suit: 'club', number: 3 }));
    fxA.judgeOn(card('杀', { cardId: 'judgeD', suit: 'spade', number: 5 }), 2);
    await fxA.engine.run();
    expect(fxA.state.logs.some((l) => l.includes('闪电生效'))).toBe(true);
    expect(fxA.at(1).alive).toBe(false); // 3 血遭 3 雷伤阵亡

    const fxB = makeFixture({ maxTurns: 2 });
    fxB.at(1).judgeCards.push(card('闪电', { cardId: 'sd2', suit: 'spade', number: 3 }));
    fxB.judgeOn(card('桃', { cardId: 'judgeE', suit: 'heart', number: 7 }), 2);
    await fxB.engine.run();
    expect(fxB.at(1).judgeCards.length).toBe(0);
    expect(fxB.at(2).judgeCards.some((c) => c.cardId === 'sd2')).toBe(true); // 移下家
  });

  it('后放置的锦囊先判定（LIFO）', async () => {
    const fx = makeFixture({ maxTurns: 2 });
    fx.at(1).judgeCards.push(card('乐不思蜀', { cardId: 'le_first', suit: 'spade', number: 3 }));
    fx.at(1).judgeCards.unshift(card('兵粮寸断', { cardId: 'bl_last', suit: 'spade', number: 3 }));
    fx.judgeOn(card('杀', { cardId: 'j1', suit: 'spade', number: 6 }), 2);
    fx.judgeOn(card('杀', { cardId: 'j2', suit: 'spade', number: 7 }), 2);
    await fx.engine.run();
    const logs = fx.state.logs.join('\n');
    const blIdx = logs.indexOf('兵粮寸断');
    const leIdx = logs.indexOf('乐不思蜀');
    expect(blIdx).toBeGreaterThan(-1);
    expect(leIdx).toBeGreaterThan(blIdx); // 后放置的兵粮先判定
  });
});

describe('濒死 / 死亡 / 奖惩 / 胜利', () => {
  it('濒死时自己用桃自救', async () => {
    const fx = makeFixture({ hp: { 1: 1 } });
    fx.at(1).handCards.push(card('桃', { cardId: 'self_tao' }));
    fx.at(0).handCards.push(card('杀', { cardId: 'k1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'k1', targets: ['p1'] });
    respondOnce(fx, 'play_tao', 1, 'tao:self_tao');
    await fx.engine.run();
    expect(fx.at(1).alive).toBe(true);
    expect(fx.at(1).hpCurrent).toBe(1);
  });

  it('濒死时其他玩家用桃救援', async () => {
    const fx = makeFixture({ hp: { 1: 1 } });
    fx.at(2).handCards.push(card('桃', { cardId: 'other_tao' }));
    fx.at(0).handCards.push(card('杀', { cardId: 'k2' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'k2', targets: ['p1'] });
    respondOnce(fx, 'play_tao', 2, 'tao:other_tao');
    await fx.engine.run();
    expect(fx.at(1).alive).toBe(true);
    expect(fx.at(1).hpCurrent).toBe(1);
  });

  it('无人救援则死亡，亮明身份并清空手牌', async () => {
    const fx = makeFixture({ hp: { 1: 1 } });
    fx.at(0).handCards.push(card('杀', { cardId: 'k3' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'k3', targets: ['p1'] });
    await fx.engine.run();
    expect(fx.at(1).alive).toBe(false);
    expect(fx.at(1).identityVisible).toBe(true);
    expect(fx.at(1).handCards.length).toBe(0);
  });

  it('击杀反贼：主公摸 3 张牌', async () => {
    const fx = makeFixture({ identities: ['lord', 'rebel', 'loyalist', 'spy'], hp: { 1: 1 } });
    fx.at(0).handCards.push(card('杀', { cardId: 'k4' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'k4', targets: ['p1'] });
    await fx.engine.run();
    expect(fx.at(0).kills).toBe(1);
    expect(fx.state.logs.some((l) => l.includes('击杀反贼') && l.includes('摸 3 张牌'))).toBe(true);
  });

  it('主公误杀忠臣：弃置所有手牌与装备', async () => {
    const fx = makeFixture({ hp: { 1: 1 } });
    fx.at(0).handCards.push(card('杀', { cardId: 'k5' }));
    fx.at(0).equipmentCards.push(card('诸葛连弩', { cardId: 'nu_keep' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'k5', targets: ['p1'] });
    await fx.engine.run();
    expect(fx.at(0).handCards.length).toBe(0);
    expect(fx.at(0).equipmentCards.length).toBe(0);
  });

  it('胜利：主公阵亡 → 反贼获胜', async () => {
    const fx = makeFixture({ identities: ['lord', 'rebel', 'loyalist', 'spy'], hp: { 0: 1 }, maxTurns: 5 });
    fx.at(1).handCards.push(card('杀', { cardId: 'k6' }));
    playOnce(fx, 1, { type: 'play_card', cardId: 'k6', targets: ['p0'] });
    await fx.engine.run();
    expect(fx.state.gameEnded).toBe(true);
    expect(fx.state.winnerCamp).toBe('rebel');
    expect(fx.state.winnerDescription).toContain('反贼获胜');
  });

  it('胜利：反贼与内奸全灭 → 主公忠臣获胜', async () => {
    // p3 用曾大（避免邱锦鲤 1 血"脚底抹油"免疫干扰测试）
    const fx = makeFixture({
      characters: ['keqindong', 'cengdezhong', 'xiaoting', 'zengda'],
      hp: { 2: 1, 3: 1 },
      maxTurns: 6,
      equipment: { 0: [card('-1马', { cardId: 'm0' })] },
    });
    fx.at(0).handCards.push(card('诸葛连弩', { cardId: 'nu2' }), card('杀', { cardId: 'k7' }), card('杀', { cardId: 'k8' }));
    let p0Actions = 0;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        p0Actions += 1;
        if (p0Actions === 1) return { type: 'play_card', cardId: 'nu2', targets: [] };
        if (p0Actions === 2) return { type: 'play_card', cardId: 'k7', targets: ['p2'] };
        if (p0Actions === 3) return { type: 'play_card', cardId: 'k8', targets: ['p3'] };
        return { type: 'end_play' };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.state.gameEnded).toBe(true);
    expect(fx.state.winnerCamp).toBe('loyalist');
  });

  it('胜利：单挑中内奸击杀主公 → 内奸获胜', async () => {
    const fx = makeFixture({ identities: ['lord', 'spy'], hp: { 0: 1 }, maxTurns: 4 });
    fx.at(2).alive = false;
    fx.at(3).alive = false;
    fx.at(1).handCards.push(card('杀', { cardId: 'k9' }));
    playOnce(fx, 1, { type: 'play_card', cardId: 'k9', targets: ['p0'] });
    await fx.engine.run();
    expect(fx.state.gameEnded).toBe(true);
    expect(fx.state.winnerCamp).toBe('neutral');
  });
});

describe('弃牌阶段', () => {
  it('手牌数大于体力值需弃至等于体力值', async () => {
    const fx = makeFixture({ characters: ['keqindong', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    // p0 主公 6 血，首回合手牌 4+2=6，需额外塞牌制造超量
    fx.at(0).handCards.push(card('杀', { cardId: 'x1' }), card('杀', { cardId: 'x2' }), card('杀', { cardId: 'x3' }));
    await fx.engine.run();
    expect(fx.at(0).handCards.length).toBe(6); // 弃至体力值
    expect(fx.state.logs.some((l) => l.includes('弃置了 3 张手牌'))).toBe(true);
  });
});

describe('五谷丰登处理区（视图可见）', () => {
  it('亮出的牌进入视图 processingCards，点选后不残留弃牌堆', async () => {
    const fx = makeFixture({ maxTurns: 1 });
    fx.at(0).handCards.push(card('五谷丰登', { cardId: 'my_wugu' }));
    let seen: string[] = [];
    let played = false;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        if (!played) {
          played = true;
          return { type: 'play_card', cardId: 'my_wugu', targets: [] };
        }
        return { type: 'end_play' };
      }
      if (req.kind === 'choose_cards' && req.text.includes('五谷丰登')) {
        if (seen.length === 0) {
          seen = getViewForPlayer(fx.state, req.playerId).processingCards.map((c) => c.cardId);
        }
        return { type: 'choose_cards', cardIds: [req.cardChoices?.[0] ?? ''] };
      }
      return null;
    });
    await fx.engine.run();
    expect(seen).toHaveLength(4); // 4 名存活玩家各亮 1 张，且都在视图处理区可见
    expect(new Set(seen).size).toBe(4);
    expect(fx.state.discardCards.every((c) => c.location !== 'processing')).toBe(true);
    // 处理区不会重复入堆：弃牌堆里同一张牌最多出现一次
    const discardIds = fx.state.discardCards.map((c) => c.cardId);
    expect(new Set(discardIds).size).toBe(discardIds.length);
    // 亮出的牌都有去向（某人手牌或弃牌堆），不会凭空消失
    const handIds = new Set([0, 1, 2, 3].flatMap((i) => fx.at(i).handCards).map((c) => c.cardId));
    for (const id of seen) {
      expect(handIds.has(id) || discardIds.includes(id)).toBe(true);
    }
  });
});

describe('出牌结算不重复入弃牌堆（牌堆耗尽洗牌）', () => {
  /** 空牌堆 + 空弃牌堆 + 只有 p0 一张指定牌：出牌后必然触发洗牌回收 */
  function emptyDeckFixture(cardToPlay: ICard): Fixture {
    const fx = makeFixture({ maxTurns: 1, deck: [] });
    for (const p of fx.state.players) p.handCards.length = 0;
    fx.state.discardCards.length = 0;
    fx.at(0).handCards.push(cardToPlay);
    return fx;
  }

  it('无中生有：洗回牌堆后又被自己抽到，不应再次进弃牌堆', async () => {
    const zhong = card('无中生有', { cardId: 'dup_wuzhong' });
    const fx = emptyDeckFixture(zhong);
    let played = false;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        if (!played) {
          played = true;
          return { type: 'play_card', cardId: 'dup_wuzhong', targets: [] };
        }
        return { type: 'end_play' };
      }
      return null;
    });
    await fx.engine.run();
    const owners = fx.state.players.filter((p) => p.handCards.some((c) => c.cardId === 'dup_wuzhong'));
    expect(owners).toHaveLength(1); // 被抽回手牌
    expect(fx.state.discardCards.some((c) => c.cardId === 'dup_wuzhong')).toBe(false);
  });

  it('五谷丰登：自身被洗入亮牌区并被拿走，不应再次进弃牌堆', async () => {
    const wugu = card('五谷丰登', { cardId: 'dup_wugu' });
    const fx = emptyDeckFixture(wugu);
    let played = false;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        if (!played) {
          played = true;
          return { type: 'play_card', cardId: 'dup_wugu', targets: [] };
        }
        return { type: 'end_play' };
      }
      if (req.kind === 'choose_cards' && req.text.includes('五谷丰登')) {
        return { type: 'choose_cards', cardIds: [req.cardChoices?.[0] ?? ''] };
      }
      return null;
    });
    await fx.engine.run();
    const owners = fx.state.players.filter((p) => p.handCards.some((c) => c.cardId === 'dup_wugu'));
    expect(owners).toHaveLength(1); // 亮出后被某名玩家拿走
    expect(fx.state.discardCards.some((c) => c.cardId === 'dup_wugu')).toBe(false);
    // 任何牌都不能同时出现在手牌与弃牌堆
    const handIds = new Set(fx.state.players.flatMap((p) => p.handCards.map((c) => c.cardId)));
    for (const c of fx.state.discardCards) expect(handIds.has(c.cardId)).toBe(false);
  });
});

describe('弃牌兜底日志（托管与超时区分）', () => {
  async function runDiscard(reason?: 'managed'): Promise<string[]> {
    const fx = makeFixture({ maxTurns: 1, skipAutoDiscard: true });
    fx.at(0).hpCurrent = 1; // 手牌 6 > 体力 1，必然进入弃牌阶段
    fx.input.add((req) => {
      if (req.kind === 'play_phase') return { type: 'end_play' };
      // 不返回合法弃牌数量 → 走随机兜底；reason 区分托管/超时
      if (req.kind === 'discard') return reason ? { type: 'respond', option: 'decline', reason } : null;
      return null;
    });
    await fx.engine.run();
    return fx.state.logs.filter((l): l is string => typeof l === 'string');
  }

  it('托管中未弃牌写「托管」、超时写「超时」', async () => {
    expect((await runDiscard('managed')).some((l) => l.includes('托管中未主动弃牌'))).toBe(true);
    expect((await runDiscard()).some((l) => l.includes('超时未弃牌'))).toBe(true);
  });
});

describe('完整对局集成（无头自动化）', () => {
  it('脚本驱动跑完整局：反贼击杀主公后正确判胜', async () => {
    const fx = makeFixture({
      identities: ['lord', 'rebel', 'loyalist', 'spy'],
      hp: { 0: 1 },
      maxTurns: 10,
      equipment: { 1: [card('-1马', { cardId: 'm_r' })] },
    });
    fx.at(1).handCards.push(card('杀', { cardId: 'final_sha' }));
    let fired = false;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p1' && !fired) {
        fired = true;
        return { type: 'play_card', cardId: 'final_sha', targets: ['p0'] };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.state.gameEnded).toBe(true);
    expect(fx.state.winnerCamp).toBe('rebel');
    expect(fx.state.turnNumber).toBeGreaterThan(1);
    expect(fx.state.logs.length).toBeGreaterThan(10);
    expect(fx.state.logs.some((l) => l.includes('阵亡') && l.includes('主公'))).toBe(true);
  });

  it('牌堆耗尽：弃牌堆洗入牌堆继续摸牌', async () => {
    const fx = makeFixture();
    fx.state.deckCards = [card('杀', { cardId: 'last1' }), card('杀', { cardId: 'last2' })];
    fx.state.discardCards = [card('桃', { cardId: 'rec1' }), card('闪', { cardId: 'rec2' })];
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('弃牌堆洗入牌堆'))).toBe(true);
  });
});
