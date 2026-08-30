/**
 * 技能系统测试（批次 1：邱锦鲤×2、子琪×2、大橘×2）
 */
import { describe, expect, it } from 'vitest';
import {
  GameEngine,
  ScriptedInputProvider,
  createCard,
  createInitialGameState,
  getAllCardSpecs,
  getCharacterById,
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

function card(name: string, overrides: Partial<ICard> = {}): ICard {
  const spec = getAllCardSpecs().find((c) => c.name === name);
  if (!spec) throw new Error(`卡牌不存在: ${name}`);
  return { ...createCard(spec), ...overrides };
}

function fillerDeck(n = 60): ICard[] {
  return Array.from({ length: n }, (_, i) => card('杀', { cardId: `deck_${i}` }));
}

interface Fixture {
  engine: GameEngine;
  input: ScriptedInputProvider;
  state: IGameState;
  at: (seat: number) => IPlayer;
  /** 指定判定牌在"第 pops 次抽牌"时被抽到（牌堆栈顶在尾部，pop 抽取） */
  judgePops: (c: ICard, pops: number) => void;
}

function makeFixture(opts: {
  identities?: IdentityType[];
  characters?: string[];
  hands?: Record<number, ICard[]>;
  equipment?: Record<number, ICard[]>;
  hp?: Record<number, number>;
  maxTurns?: number;
} = {}): Fixture {
  const input = new ScriptedInputProvider();
  const rng = mulberry32(99887766);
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
  state.deckCards = fillerDeck();
  const engine = GameEngine.fromState({ input, rng, config }, state);
  return {
    engine,
    input,
    state,
    at: (seat) => state.players[seat] as IPlayer,
    judgePops: (c, pops) => {
      c.location = 'deck';
      c.ownerPlayerId = null;
      const idx = Math.max(0, state.deckCards.length - pops);
      state.deckCards.splice(idx, 0, c);
    },
  };
}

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

describe('邱锦鲤·脚底抹油（1血免疫基础牌伤害）', () => {
  it('杀（基本牌）被免疫', async () => {
    const fx = makeFixture({
      characters: ['keqindong', 'cengdezhong', 'qiujinli', 'xiaoting'],
      hp: { 2: 1 },
      equipment: { 0: [card('-1马', { cardId: 'm1' })] },
    });
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p2'] });
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(1); // 免疫，血量不变
    expect(fx.state.logs.some((l) => l.includes('脚底抹油'))).toBe(true);
  });

  it('南蛮入侵（锦囊伤害）不被免疫', async () => {
    const fx = makeFixture({ characters: ['keqindong', 'cengdezhong', 'qiujinli', 'xiaoting'], hp: { 2: 2 } });
    fx.at(0).handCards.push(card('南蛮入侵', { cardId: 'nm' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'nm', targets: [] });
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(1); // 锦囊伤害正常
  });
});

describe('子琪·我只爱纸片人老婆（女性普通攻击无效）', () => {
  it('女性角色的杀被免疫', async () => {
    const fx = makeFixture({ characters: ['meimei', 'cengdezhong', 'ziqi', 'xiaoting'] });
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p2'] });
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax); // 免疫
  });

  it('男性角色的杀正常造成伤害', async () => {
    const fx = makeFixture({ characters: ['zengda', 'cengdezhong', 'ziqi', 'xiaoting'], equipment: { 0: [card('-1马', { cardId: 'm2' })] } });
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p2'] });
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax - 1);
  });
});

describe('子琪·加特林输出（判定红桃出杀无次数限制）', () => {
  it('发动后本回合可出多张杀', async () => {
    const fx = makeFixture({ characters: ['ziqi', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }), card('杀', { cardId: 's2' }));
    fx.judgePops(card('桃', { cardId: 'j_red', suit: 'heart', number: 5 }), 18); // 初始16 + 摸牌2 之后
    respondOnce(fx, 'use_skill', 0, 'use'); // 出牌阶段开始时发动
    let count = 0;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0') {
        count += 1;
        if (count === 1) return { type: 'play_card', cardId: 's1', targets: ['p1'] };
        if (count === 2) return { type: 'play_card', cardId: 's2', targets: ['p3'] };
        return { type: 'end_play' };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('出杀无次数限制'))).toBe(true);
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax - 1);
    expect(fx.at(3).hpCurrent).toBe(fx.at(3).hpMax - 1); // 第二张杀打距离1的 p3
  });
});

describe('大橘·股神附体（摸牌阶段判定红桃摸4/黑桃跳过）', () => {
  it('判定红桃：摸 4 张并跳过默认摸牌', async () => {
    const fx = makeFixture({ characters: ['daju', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.judgePops(card('桃', { cardId: 'j_red', suit: 'heart', number: 5 }), 16); // 初始发牌之后
    respondOnce(fx, 'use_skill', 0, 'use'); // 摸牌阶段发动
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('摸 4 张牌'))).toBe(true);
    expect(fx.at(0).handCards.length).toBe(4 + 4); // 初始4 + 技能摸4，无默认摸2
  });

  it('判定黑桃：跳过摸牌阶段', async () => {
    const fx = makeFixture({ characters: ['daju', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.judgePops(card('杀', { cardId: 'j_black', suit: 'spade', number: 5 }), 16);
    respondOnce(fx, 'use_skill', 0, 'use');
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('跳过摸牌阶段'))).toBe(true);
    expect(fx.at(0).handCards.length).toBe(4); // 只摸到初始4张
  });
});

describe('大橘·养生大师（回合结束未造成伤害则判定红桃摸1）', () => {
  it('未造成伤害且判定红桃：摸 1 张', async () => {
    const fx = makeFixture({ characters: ['daju', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.judgePops(card('桃', { cardId: 'j_red', suit: 'heart', number: 5 }), 18); // 初始16 + 摸牌2
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('养生大师') && l.includes('摸 1 张牌'))).toBe(true);
    // 初始4 + 摸牌2 = 6，弃牌阶段(6>5)弃1 → 5，回合结束技能摸1 → 6
    expect(fx.at(0).handCards.length).toBe(4 + 2 - 1 + 1);
  });

  it('本回合造成过伤害则不触发', async () => {
    const fx = makeFixture({ characters: ['daju', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p1'] });
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('养生大师'))).toBe(false);
    expect(fx.at(0).handCards.length).toBe(4 + 2 - 1); // 无技能摸牌
  });
});

describe('邱锦鲤·鸽子王（未使用锦囊则跳过弃牌阶段）', () => {
  it('未使用锦囊：跳过弃牌阶段，手牌保留', async () => {
    const fx = makeFixture({ characters: ['qiujinli', 'cengdezhong', 'xiaoting', 'zengda'] });
    fx.at(0).handCards.push(card('杀', { cardId: 'x1' }), card('杀', { cardId: 'x2' }), card('杀', { cardId: 'x3' }));
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('跳过弃牌阶段'))).toBe(true);
    expect(fx.at(0).handCards.length).toBe(4 + 2 + 3); // 未弃牌
  });

  it('使用过锦囊：正常弃牌', async () => {
    const fx = makeFixture({ characters: ['qiujinli', 'cengdezhong', 'xiaoting', 'zengda'] });
    fx.at(0).handCards.push(card('无中生有', { cardId: 'wz' }));
    let played = false;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p0' && !played) {
        played = true;
        return { type: 'play_card', cardId: 'wz', targets: [] };
      }
      if (req.kind === 'discard') {
        const m = /弃置 (\d+) 张手牌/.exec(req.text);
        if (m) return { type: 'choose_cards', cardIds: (req.cardChoices ?? []).slice(-Number(m[1])) };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('鸽子王'))).toBe(false);
    // 4初始 + 2摸 - 1无中 + 2无中摸牌 = 7，弃至体力(5) → 5
    expect(fx.at(0).handCards.length).toBe(5);
  });
});

describe('可钦董·烤肠真好吃（弃红回血，每回合一次）', () => {
  it('弃一张红色牌回复 1 点体力', async () => {
    const fx = makeFixture({ hp: { 0: 2 } });
    fx.at(0).handCards.push(card('桃', { cardId: 'red_tao', suit: 'heart' }));
    respondOnce(fx, 'use_skill', 0, 'use'); // 出牌阶段发动
    fx.input.add((req) => {
      if (req.kind === 'choose_cards' && req.text.includes('烤肠真好吃')) {
        return { type: 'choose_cards', cardIds: ['red_tao'] };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.at(0).hpCurrent).toBe(3); // 2 → 3
    expect(fx.state.logs.some((l) => l.includes('烤肠真好吃'))).toBe(true);
  });
});

describe('晓婷·一个巴掌一颗糖（自伤判定）', () => {
  it('判定红桃：回复 2 点体力', async () => {
    const fx = makeFixture({ characters: ['xiaoting', 'cengdezhong', 'keqindong', 'qiujinli'] });
    fx.judgePops(card('桃', { cardId: 'j_heart', suit: 'heart', number: 5 }), 18); // 初始16 + 摸牌2 之后
    respondOnce(fx, 'use_skill', 0, 'use');
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('扣自己一点血'))).toBe(true);
    expect(fx.at(0).hpCurrent).toBe(4); // 主公晓婷 4血：4-1=3，+2=5 → 上限4
  });
});

describe('曾大·你怎么穿着品如的衣服？（移装备）', () => {
  it('将 p1 的装备移到 p2 的装备区', async () => {
    const fx = makeFixture({
      characters: ['zengda', 'cengdezhong', 'xiaoting', 'qiujinli'],
      equipment: { 1: [card('诸葛连弩', { cardId: 'nu_src' })] },
    });
    respondOnce(fx, 'use_skill', 0, 'use');
    let step = 0;
    fx.input.add((req) => {
      if (req.kind === 'choose_player' && req.playerId === 'p0') {
        step += 1;
        if (step === 1) return { type: 'choose_player', playerId: 'p1' }; // 来源
        if (step === 2) return { type: 'choose_player', playerId: 'p2' }; // 目标
      }
      if (req.kind === 'choose_cards' && req.text.includes('移动的装备')) {
        return { type: 'choose_cards', cardIds: ['nu_src'] };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.at(1).equipmentCards.some((c) => c.cardId === 'nu_src')).toBe(false);
    expect(fx.at(2).equipmentCards.some((c) => c.cardId === 'nu_src')).toBe(true);
    expect(fx.state.logs.some((l) => l.includes('移动到'))).toBe(true);
  });
});

describe('曾大·油腻先生（红桃抵消伤害）', () => {
  it('用红桃牌抵消杀造成的伤害', async () => {
    const fx = makeFixture({
      characters: ['keqindong', 'cengdezhong', 'zengda', 'qiujinli'],
      equipment: { 0: [card('-1马', { cardId: 'm1' })] },
    });
    fx.at(2).handCards.push(card('桃', { cardId: 'heart_tao', suit: 'heart' }));
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p2'] });
    respondOnce(fx, 'use_skill', 2, 'use'); // 受伤时确认发动
    respondOnce(fx, 'skill_choice', 2, 'use:heart_tao'); // 选择红桃牌
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax); // 伤害被抵消
    expect(fx.at(2).handCards.some((c) => c.cardId === 'heart_tao')).toBe(false); // 红桃已打出
  });
});

describe('小彩彩·女汉子（濒死判定回血）', () => {
  it('濒死时判定红桃恢复 1 点体力', async () => {
    const fx = makeFixture({
      characters: ['keqindong', 'cengdezhong', 'xiaocaicai', 'qiujinli'],
      hp: { 2: 1 },
      equipment: { 0: [card('-1马', { cardId: 'm2' })] },
    });
    fx.judgePops(card('桃', { cardId: 'j_red', suit: 'heart', number: 5 }), 18);
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p2'] });
    respondOnce(fx, 'use_skill', 2, 'use'); // 濒死时发动
    await fx.engine.run();
    expect(fx.at(2).alive).toBe(true);
    expect(fx.at(2).hpCurrent).toBe(1); // 0 → 女汉子回1
  });
});

describe('Ceng德忠·嘴臭大王（全场判定弃牌）', () => {
  it('梅花判定的玩家各弃置 1 张手牌', async () => {
    const fx = makeFixture({ characters: ['cengdezhong', 'keqindong', 'xiaoting', 'qiujinli'] });
    // 4 名存活玩家依次判定（出牌阶段，位于 16+2=18 次抽牌之后）
    fx.judgePops(card('杀', { cardId: 'j_c1', suit: 'club', number: 5 }), 18);
    fx.judgePops(card('杀', { cardId: 'j_c2', suit: 'club', number: 6 }), 19);
    fx.judgePops(card('杀', { cardId: 'j_h1', suit: 'heart', number: 7 }), 20);
    fx.judgePops(card('杀', { cardId: 'j_h2', suit: 'heart', number: 8 }), 21);
    respondOnce(fx, 'use_skill', 0, 'use');
    await fx.engine.run();
    const clubDiscards = fx.state.logs.filter((l) => l.includes('判定为梅花，弃置 1 张手牌'));
    expect(clubDiscards.length).toBe(2); // p0、p1 梅花弃牌；p2、p3 红桃不弃
  });
});

