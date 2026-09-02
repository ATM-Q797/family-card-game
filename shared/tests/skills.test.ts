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

function respondOnce(fx: Fixture, kind: string, playerSeat: number, optionId: string, skillId?: string): void {
  let fired = false;
  fx.input.add((req) => {
    if (
      req.kind === kind &&
      req.playerId === fx.at(playerSeat).playerId &&
      (!skillId || (req as { meta?: { skillId?: string } }).meta?.skillId === skillId) &&
      !fired
    ) {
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
    // 4初始+4技能=8 > 体力5 → 弃牌阶段脚本只选1张(数量无效) → 系统随机弃3张（P4 联调新增兜底）
    expect(fx.at(0).handCards.length).toBe(8 - 3);
    expect(fx.state.logs.some((l) => l.includes('系统随机弃置 3 张手牌'))).toBe(true);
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


describe('可钦董·理解能力0分（被锦囊指定判定红桃无视）', () => {
  it('南蛮入侵对可钦董无效', async () => {
    // p2 = 可钦董，被 p0 的南蛮指定
    const fx = makeFixture({ characters: ['cengdezhong', 'xiaoting', 'keqindong', 'zengda'] });
    fx.judgePops(card('桃', { cardId: 'j_red', suit: 'heart', number: 5 }), 18); // p2 的免疫判定（第19次抽牌）
    fx.at(0).handCards.push(card('南蛮入侵', { cardId: 'nm' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'nm', targets: [] });
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax); // 免疫，未受伤
    expect(fx.state.logs.some((l) => l.includes('无视该锦囊效果'))).toBe(true);
  });
});

describe('Ceng德忠·杠精本杠（回合外相同牌反制）', () => {
  it('他人出杀被德忠用相同杀反制', async () => {
    // p0 = 德忠（主公），p1 = 可钦董在别人回合出杀
    const fx = makeFixture({ characters: ['cengdezhong', 'keqindong', 'xiaoting', 'qiujinli'], maxTurns: 2 });
    fx.at(1).handCards.push(card('杀', { cardId: 's1' }));
    fx.at(0).handCards.push(card('杀', { cardId: 's2' })); // 德忠的相同牌
    let played = false;
    fx.input.add((req) => {
      if (req.kind === 'play_phase' && req.playerId === 'p1' && !played) {
        played = true;
        return { type: 'play_card', cardId: 's1', targets: ['p2'] };
      }
      return null;
    });
    respondOnce(fx, 'use_skill', 0, 'use', 'cengdezhong_s1'); // 德忠确认发动杠精本杠
    respondOnce(fx, 'skill_choice', 0, 'use'); // 德忠打出相同杀反制
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax); // 杀被反制，p2 无伤
    expect(fx.state.logs.some((l) => l.includes('杠精本杠'))).toBe(true);
  });
});

describe('晓婷·我家JW会帮我（回合末展示锦囊并打出）', () => {
  it('展示牌堆顶无中生有并打出', async () => {
    const fx = makeFixture({ characters: ['xiaoting', 'cengdezhong', 'keqindong', 'qiujinli'] });
    fx.judgePops(card('无中生有', { cardId: 'wz_top', suit: 'diamond', number: 3 }), 18); // 结束阶段第19次抽牌
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('展示牌堆顶【无中生有】'))).toBe(true);
    expect(fx.state.logs.some((l) => l.includes('使用【无中生有】'))).toBe(true);
  });
});

describe('梅梅·共产主义战士（摸牌阶段改抽他人手牌）', () => {
  it('抽取 3 名玩家各 1 张手牌并弃置 1 张', async () => {
    const fx = makeFixture({ characters: ['meimei', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    respondOnce(fx, 'use_skill', 0, 'use'); // 摸牌阶段发动
    let step = 0;
    fx.input.add((req) => {
      if (req.kind === 'choose_player' && req.playerId === 'p0') {
        step += 1;
        if (step <= 3) return { type: 'choose_player', playerId: `p${step}` };
      }
      if (req.kind === 'choose_cards' && req.text.includes('共产主义战士')) {
        return { type: 'choose_cards', cardIds: [req.cardChoices![0]!] };
      }
      return null;
    });
    await fx.engine.run();
    const draws = fx.state.logs.filter((l) => l.includes('抽取了'));
    expect(draws.length).toBe(3);
    expect(fx.at(1).handCards.length).toBe(3); // 各被抽走 1 张
    expect(fx.at(2).handCards.length).toBe(3);
    expect(fx.at(3).handCards.length).toBe(3);
    expect(fx.state.logs.some((l) => l.includes('弃置了 1 张牌'))).toBe(true);
  });
});

describe('梅梅·新闻学大佬（手牌当任意牌+质疑）', () => {
  it('声明万箭齐发且无人质疑：正常结算且不可无懈', async () => {
    const fx = makeFixture({ characters: ['meimei', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.at(0).handCards.push(card('杀', { cardId: 'fake_wanjian', suit: 'spade', number: 7 }));
    respondOnce(fx, 'use_skill', 0, 'use', 'meimei_s2'); // 出牌阶段发动新闻学大佬
    fx.input.add((req) => {
      if (req.kind === 'choose_cards' && req.text.includes('新闻学大佬')) {
        return { type: 'choose_cards', cardIds: ['fake_wanjian'] };
      }
      if (req.kind === 'skill_choice' && req.text.includes('声称')) {
        return { type: 'respond', option: 'decline' }; // 无人质疑
      }
      return null;
    });
    respondOnce(fx, 'skill_choice', 0, 'wanjian'); // 声明为万箭齐发
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('无人质疑'))).toBe(true);
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax - 1); // 万箭造成伤害
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax - 1);
    expect(fx.at(3).hpCurrent).toBe(fx.at(3).hpMax - 1);
  });

  it('声明桃被质疑且撒谎：质疑者摸 2 张，牌作废', async () => {
    const fx = makeFixture({ characters: ['meimei', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.at(0).handCards.push(card('杀', { cardId: 'fake_tao', suit: 'spade', number: 7 }));
    respondOnce(fx, 'use_skill', 0, 'use', 'meimei_s2');
    fx.input.add((req) => {
      if (req.kind === 'choose_cards' && req.text.includes('新闻学大佬')) {
        return { type: 'choose_cards', cardIds: ['fake_tao'] };
      }
      if (req.kind === 'skill_choice' && req.text.includes('声称')) {
        // p1 第一个质疑，其余人不会再被问
        return { type: 'respond', option: 'challenge' };
      }
      return null;
    });
    respondOnce(fx, 'skill_choice', 0, 'tao'); // 声明为桃
    await fx.engine.run();
    expect(fx.state.logs.some((l) => l.includes('质疑成功'))).toBe(true);
    expect(fx.at(1).handCards.length).toBe(4 + 2); // 初始4 + 摸2
    expect(fx.at(0).handCards.some((c) => c.cardId === 'fake_tao')).toBe(false); // 牌作废
  });
});

describe('阿花·发癫（猜颜色判定）', () => {
  it('阿花猜错颜色扣 1 血', async () => {
    const fx = makeFixture({ characters: ['ahua', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.judgePops(card('杀', { cardId: 'j_black', suit: 'spade', number: 5 }), 18); // 阿花的判定
    fx.at(0).handCards.push(card('杀', { cardId: 'discard_me' }));
    respondOnce(fx, 'use_skill', 0, 'use', 'ahua_s1'); // 发动发癫
    let chooseStep = 0;
    fx.input.add((req) => {
      if (req.kind === 'choose_cards' && req.text.includes('发癫')) {
        return { type: 'choose_cards', cardIds: ['discard_me'] };
      }
      if (req.kind === 'choose_player' && req.playerId === 'p0') {
        chooseStep += 1;
        if (chooseStep === 1) return { type: 'choose_player', playerId: 'p1' };
        if (chooseStep === 2) return { type: 'choose_player', playerId: 'p2' };
      }
      return null;
    });
    respondOnce(fx, 'skill_choice', 0, 'red'); // 阿花猜红色
    await fx.engine.run();
    expect(fx.state.logs.some((l) => (typeof l === 'string' ? l : l.text).includes('猜错了'))).toBe(true);
    expect(fx.at(0).hpCurrent).toBe(fx.at(0).hpMax - 1); // 猜错扣 1 血
  });
});

describe('阿花·男人只有挂在墙上才会老实（攻击男性）', () => {
  it('出杀指定男性后目标选择摸 1 张', async () => {
    const fx = makeFixture({ characters: ['ahua', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p1'] });
    respondOnce(fx, 'use_skill', 0, 'use', 'ahua_s2'); // 阿花发动（排除发癫的确认）
    respondOnce(fx, 'skill_choice', 1, 'draw'); // 德忠（男性）选择摸 1 张
    await fx.engine.run();
    expect(fx.at(1).handCards.length).toBe(4 + 1); // 初始4 + 技能摸1（若被杀命中需出闪，这里断言摸牌）
    expect(fx.state.logs.some((l) => l.includes('男人只有挂在墙上才会老实'))).toBe(true);
  });
});

describe('曾大·曾氏家族（限定技：德忠代出闪）', () => {
  it('被杀时让德忠代出闪并奖励摸 1 张', async () => {
    const fx = makeFixture({
      characters: ['keqindong', 'cengdezhong', 'zengda', 'qiujinli'],
      equipment: { 0: [card('-1马', { cardId: 'm1' })] },
      hands: { 1: [card('闪', { cardId: 'dez_shan' })] },
    });
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p2'] });
    respondOnce(fx, 'skill_choice', 2, 'use'); // 曾大发动曾氏家族
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax); // 代闪成功，无伤
    expect(fx.state.logs.some((l) => l.includes('曾氏家族'))).toBe(true);
    const skill = fx.at(2).character?.skills.find((s) => s.skillId === 'zengda_s3');
    expect(skill?.limitedUsed).toBe(true); // 限定技已使用
  });
});

describe('小彩彩·真性情（杀闪互转）', () => {
  it('出牌阶段用闪当杀', async () => {
    const fx = makeFixture({ characters: ['xiaocaicai', 'cengdezhong', 'xiaoting', 'qiujinli'] });
    fx.at(0).handCards.push(card('闪', { cardId: 'shan_as_sha' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 'shan_as_sha', targets: ['p1'], asSubType: 'sha' });
    await fx.engine.run();
    expect(fx.at(1).hpCurrent).toBe(fx.at(1).hpMax - 1); // 闪当杀命中
  });

  it('被杀时用杀当闪响应', async () => {
    const fx = makeFixture({
      characters: ['keqindong', 'cengdezhong', 'xiaocaicai', 'qiujinli'],
      equipment: { 0: [card('-1马', { cardId: 'm2' })] },
      hands: { 2: [card('杀', { cardId: 'sha_as_shan' })] },
    });
    fx.at(0).handCards.push(card('杀', { cardId: 's1' }));
    playOnce(fx, 0, { type: 'play_card', cardId: 's1', targets: ['p2'] });
    fx.input.add((req) => {
      if (req.kind === 'respond_shan' && req.playerId === 'p2') {
        return { type: 'respond', option: 'shan:sha_as_shan' };
      }
      return null;
    });
    await fx.engine.run();
    expect(fx.at(2).hpCurrent).toBe(fx.at(2).hpMax); // 杀当闪成功，无伤
  });
});

