/**
 * 规则场景抽测（引擎层 · 4 座脚本驱动）
 *
 * 目的：用可复现的固定牌堆/手牌，逐条验证规则场景，不做任何产品代码改动。
 * 运行：npx tsx qa/rule-scenarios.ts
 */
import {
  GameEngine,
  ScriptedInputProvider,
  createCard,
  createInitialGameState,
  getCardSpecById,
  getCharacterById,
  getIdentityPool,
  getViewForPlayer,
  mulberry32,
  type IGameState,
  type ICard,
  type InputProvider,
  type ActionRequest,
  type PlayerAction,
} from '@jiarenpai/shared';

// ─────────────────────────── 断言与输出 ───────────────────────────
let passCount = 0;
let failCount = 0;
const failures: string[] = [];
let currentScenario = '';

function scenario(name: string): void {
  currentScenario = name;
  console.log(`\n=== ${name} ===`);
}

function check(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passCount += 1;
    console.log(`  ✅ ${name}${detail ? `  (${detail})` : ''}`);
  } else {
    failCount += 1;
    failures.push(`${currentScenario} / ${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  ❌ ${name}${detail ? `  (${detail})` : ''}`);
  }
}

// ─────────────────────────── 造局工具 ───────────────────────────
type Role = 'lord' | 'loyalist' | 'rebel' | 'spy';
const ROLES: Role[] = ['lord', 'loyalist', 'rebel', 'spy'];

function card(cardId: string): ICard {
  const spec = getCardSpecById(cardId);
  if (!spec) throw new Error(`未知牌: ${cardId}`);
  return createCard(spec);
}

interface BuildOpts {
  /** 每个座位的手牌（按 cardId） */
  hands?: string[][];
  /** 抽牌顺序（第一张最先被摸到） */
  deckOrder?: string[];
  /** 角色（默认全部阿花：仅主动技能，无自动被动干扰） */
  characters?: string[];
  /** 座位身份顺序 */
  roles?: Role[];
  /** 体力覆盖（按座位） */
  hp?: number[];
  /** 装备区（按座位） */
  equipment?: string[][];
  /** 判定区（按座位，数组头部先判定） */
  judge?: string[][];
  /** 预置弃牌堆（cardId 列表） */
  discard?: string[];
  currentPlayerId?: string;
  /** 最大回合数（run() 用，防无限循环） */
  maxTurns?: number;
  /** 角色是否预选（false 时走 characterSelection） */
  preselected?: boolean;
}

interface Built {
  state: IGameState;
  engine: GameEngine;
  provider: RecordingProvider;
  scripted: ScriptedInputProvider;
}

/** 记录全部请求（复现/核查用）+ 转发给脚本 provider */
class RecordingProvider implements InputProvider {
  readonly requests: ActionRequest[] = [];
  constructor(private readonly inner: ScriptedInputProvider) {}
  request(req: ActionRequest): Promise<PlayerAction> {
    this.requests.push(req);
    return this.inner.request(req);
  }
  announce(): void {}
  kindsFor(playerId: string): string[] {
    return this.requests.filter((r) => r.playerId === playerId).map((r) => r.kind);
  }
  find(kind: string, playerId?: string): ActionRequest | undefined {
    return this.requests.find((r) => r.kind === kind && (playerId ? r.playerId === playerId : true));
  }
}

const NAMES = ['甲', '乙', '丙', '丁'];

function build(opts: BuildOpts = {}): Built {
  const config = {
    playerCount: 4,
    responseTimeoutMs: 20_000,
    playPhaseTimeoutMs: null as number | null,
    maxTurns: opts.maxTurns ?? 1,
    charactersPreselected: opts.preselected !== false,
  };
  const rng = mulberry32(20260823);
  const state = createInitialGameState(
    config,
    NAMES.map((n, i) => ({ playerId: `p${i + 1}`, playerName: n })),
    rng,
  );
  const pool = getIdentityPool(4);
  const roles = opts.roles ?? ROLES;
  state.players.forEach((p, i) => {
    const role = roles[i] as Role;
    const ident = pool.find((x) => x.identityType === role);
    if (!ident) throw new Error('身份池缺失');
    p.identity = { ...ident };
    p.isLord = role === 'lord';
    p.identityVisible = p.isLord;
    p.character = opts.preselected === false ? null : (getCharacterById(opts.characters?.[i] ?? 'ahua') ?? null);
    const baseHp = (p.character?.hpMax ?? 4) + (p.isLord ? 1 : 0);
    p.hpMax = opts.hp?.[i] ?? baseHp;
    p.hpCurrent = opts.preselected === false ? 0 : p.hpMax;
    p.handCards = (opts.hands?.[i] ?? []).map((id) => {
      const c = card(id);
      c.location = 'hand';
      c.ownerPlayerId = p.playerId;
      return c;
    });
    p.equipmentCards = (opts.equipment?.[i] ?? []).map((id) => {
      const c = card(id);
      c.location = 'equipment';
      c.ownerPlayerId = p.playerId;
      return c;
    });
    p.judgeCards = (opts.judge?.[i] ?? []).map((id) => {
      const c = card(id);
      c.location = 'judge';
      c.ownerPlayerId = p.playerId;
      return c;
    });
    // 装备直接注入时需重算连弩状态（正常流程由 resolveEquipmentCard 重算）
    p.unlimitedSha = p.equipmentCards.some((c) => c.name === '诸葛连弩');
  });
  // 抽牌顺序 → deckCards 末尾先被 pop
  state.deckCards = [...(opts.deckOrder ?? [])].map(card).reverse();
  // 预置弃牌堆（用于构造"牌堆耗尽 → 洗牌回收"场景）
  state.discardCards = (opts.discard ?? []).map((id) => {
    const c = card(id);
    c.location = 'discard';
    c.ownerPlayerId = null;
    return c;
  });
  state.currentPlayerId = opts.currentPlayerId ?? 'p1';
  state.gameStarted = true;
  state.turnNumber = 1;

  const scripted = new ScriptedInputProvider();
  const provider = new RecordingProvider(scripted);
  const engine = GameEngine.fromState({ input: provider, rng, config }, state);
  return { state, engine, provider, scripted };
}

/** 用脚本规则（按序匹配）重建一个可自定义 provider 的局 */
function buildWithRules(opts: BuildOpts, rules: ((req: ActionRequest) => PlayerAction | 'auto' | null)[]): Built {
  const built = build(opts);
  for (const r of rules) built.scripted.add(r);
  return built;
}

const handCount = (s: IGameState, i: number): number => s.players[i]?.handCards.length ?? -1;
const hp = (s: IGameState, i: number): number => s.players[i]?.hpCurrent ?? -1;
const logText = (s: IGameState): string =>
  s.logs.map((l) => (typeof l === 'string' ? l : l.text)).join('\n');
const hasLog = (s: IGameState, sub: string): boolean => logText(s).includes(sub);

/** 全量卡牌（所有容器），用于守恒/重复检测 */
const allCards = (s: IGameState): ICard[] => [
  ...s.deckCards,
  ...s.discardCards,
  ...s.players.flatMap((p) => [...p.handCards, ...p.equipmentCards, ...p.judgeCards]),
];

// ─────────────────────────── S1 无懈可击嵌套链 ───────────────────────────
const USE_WUXIE: PlayerAction = { type: 'respond', option: 'use' };

async function s1_wuxieChain(): Promise<void> {
  scenario('S1 无懈可击嵌套链（无中生有 + 1/2/3 层无懈）');

  // 1 层：p3 无懈 → 原锦囊被抵消
  {
    const { state, engine } = buildWithRules(
      { hands: [['wuzhong_01'], [], ['wuxie_01'], []], deckOrder: ['sha_01', 'sha_02'] },
      [(req) => (req.kind === 'play_wuxie' && req.playerId === 'p3' ? USE_WUXIE : null)],
    );
    const before = handCount(state, 0);
    await engine.useCard('p1', 'wuzhong_01', []);
    check('1 层无懈：锦囊被抵消（净 -1 张）', handCount(state, 0) === before - 1, `手牌 ${before} → ${handCount(state, 0)}`);
    check('1 层无懈：日志记录无懈', hasLog(state, '使用无懈可击'));
    check('1 层无懈：无中生有未摸牌', !hasLog(state, '摸了 2 张牌'));
    check('1 层无懈：无懈牌进弃牌堆', state.discardCards.some((c) => c.cardId === 'wuxie_01'));
  }

  // 2 层：p3 无懈 + p4 对无懈无懈 → 原锦囊恢复生效
  {
    const { state, engine } = buildWithRules(
      { hands: [['wuzhong_01'], [], ['wuxie_01'], ['wuxie_02']], deckOrder: ['sha_03', 'sha_04'] },
      [
        (req) => {
          if (req.kind !== 'play_wuxie') return null;
          if (req.playerId === 'p3' && req.text.includes('无中生有')) return USE_WUXIE;
          if (req.playerId === 'p4' && req.text.includes('无懈可击')) return USE_WUXIE;
          return null;
        },
      ],
    );
    const before = handCount(state, 0);
    await engine.useCard('p1', 'wuzhong_01', []);
    check(
      '2 层无懈：原锦囊恢复生效（净 +1 张）',
      handCount(state, 0) === before - 1 + 2,
      `手牌 ${before} → ${handCount(state, 0)}`,
    );
    check(
      '2 层无懈：日志出现嵌套文本"无懈可击(无中生有)"',
      hasLog(state, '无懈可击（无中生有）') || hasLog(state, '无懈可击(无中生有)'),
    );
  }

  // 3 层：p3 / p4 / p3 依次无懈 → 最终仍被抵消
  {
    const { state, engine } = buildWithRules(
      { hands: [['wuzhong_01'], [], ['wuxie_01', 'wuxie_03'], ['wuxie_02']], deckOrder: ['sha_05', 'sha_06'] },
      [
        (() => {
          let p3Used = 0;
          return (req: ActionRequest): PlayerAction | null => {
            if (req.kind !== 'play_wuxie') return null;
            if (req.playerId === 'p3' && p3Used === 0) {
              p3Used += 1;
              return USE_WUXIE;
            }
            if (req.playerId === 'p4' && req.text.includes('无懈可击')) return USE_WUXIE;
            if (req.playerId === 'p3' && req.text.includes('无懈可击') && p3Used === 1) {
              p3Used += 1;
              return USE_WUXIE;
            }
            return null;
          };
        })(),
      ],
    );
    const before = handCount(state, 0);
    await engine.useCard('p1', 'wuzhong_01', []);
    check(
      '3 层无懈：奇数次取消，锦囊最终被抵消',
      handCount(state, 0) === before - 1,
      `手牌 ${before} → ${handCount(state, 0)}`,
    );
    check('3 层无懈：三张无懈全部进弃牌堆', state.discardCards.filter((c) => c.subType === 'wuxie').length === 3);
  }

  // 单目标锦囊（顺手牵羊）被无懈
  {
    const { state, engine } = buildWithRules(
      { hands: [['shunshou_01'], ['sha_07'], ['wuxie_04'], []] },
      [(req) => (req.kind === 'play_wuxie' && req.playerId === 'p3' ? USE_WUXIE : null)],
    );
    const targetHand = handCount(state, 1);
    await engine.useCard('p1', 'shunshou_01', ['p2']);
    check('顺手牵羊被无懈：目标手牌不变', handCount(state, 1) === targetHand, `乙手牌 ${targetHand} → ${handCount(state, 1)}`);
    check('顺手牵羊被无懈：日志提示被抵消', hasLog(state, '【顺手牵羊】被无懈可击抵消'));
    check('顺手牵羊被无懈：使用者未获得牌', handCount(state, 0) === 0);
  }
}

// ─────────────────────────── S2 濒死求桃 ───────────────────────────
async function s2_dying(): Promise<void> {
  scenario('S2 濒死求桃（自救 / 他人救 / 无人救阵亡）');

  // 他人救
  {
    const { state, engine } = buildWithRules(
      { hands: [['sha_01'], [], ['tao_01'], []], hp: [5, 1, 4, 4] },
      [(req) => (req.kind === 'play_tao' && req.playerId === 'p3' ? { type: 'respond', option: `tao:${req.options?.[0]?.cardId}` } : null)],
    );
    await engine.useCard('p1', 'sha_01', ['p2']);
    check('濒死：乙被救活（体力回到 1）', hp(state, 1) === 1, `乙体力 ${hp(state, 1)}`);
    check('濒死：救人的丙消耗了桃', handCount(state, 2) === 0);
    check('濒死：日志出现濒死提示', hasLog(state, '进入濒死状态'));
    check('濒死：乙未阵亡', state.players[1]?.alive === true);
  }

  // 自救
  {
    const { state, engine } = buildWithRules(
      { hands: [['sha_01'], ['tao_02'], [], []], hp: [5, 1, 4, 4] },
      [(req) => (req.kind === 'play_tao' && req.playerId === 'p2' ? { type: 'respond', option: `tao:${req.options?.[0]?.cardId}` } : null)],
    );
    await engine.useCard('p1', 'sha_01', ['p2']);
    check('濒死自救：乙用桃自救存活', state.players[1]?.alive === true && hp(state, 1) === 1);
    check('濒死自救：日志显示乙对自己用桃', hasLog(state, '对 乙 使用【桃】'));
  }

  // 无人救 → 阵亡，身份亮明
  {
    const { state, engine } = build({ hands: [['sha_01'], [], [], []], hp: [5, 1, 4, 4] });
    await engine.useCard('p1', 'sha_01', ['p2']);
    check('濒死阵亡：乙 alive=false', state.players[1]?.alive === false);
    check('濒死阵亡：身份亮明', state.players[1]?.identityVisible === true);
    check('濒死阵亡：日志公布身份（忠臣）', hasLog(state, '身份为【忠臣】'));
    check('濒死阵亡：清空手牌/装备/判定区', (state.players[1]?.handCards.length ?? -1) === 0);
  }
}

// ─────────────────────────── S3 南蛮/万箭/五谷 ───────────────────────────
async function s3_aoe(): Promise<void> {
  scenario('S3 南蛮入侵 / 万箭齐发 / 五谷丰登 多目标结算');

  // 南蛮：p2 出杀；p3 无杀受伤；p4 有杀但放弃 → 受伤
  {
    const { state, engine, provider } = buildWithRules(
      { hands: [['nanman_01'], ['sha_02'], ['tao_03'], ['sha_03']] },
      [
        (req) => (req.kind === 'play_sha_response' && req.playerId === 'p2' ? { type: 'respond', option: `card:${req.options?.[0]?.cardId}` } : null),
      ],
    );
    await engine.useCard('p1', 'nanman_01', []);
    check('南蛮：乙出杀，不受伤', hp(state, 1) === 4, `乙 ${hp(state, 1)}`);
    check('南蛮：丙无杀，受到 1 点伤害', hp(state, 2) === 3, `丙 ${hp(state, 2)}`);
    check('南蛮：丁主动放弃，受到 1 点伤害', hp(state, 3) === 3, `丁 ${hp(state, 3)}`);
    check('南蛮：目标顺序为乙→丙→丁（不含使用者）', provider.requests.filter((r) => r.kind === 'play_sha_response').length === 2, '丙无杀不发提示');
    check('南蛮：日志有"未打出杀"', hasLog(state, '未打出杀'));
  }

  // 万箭：p2 出闪；p3 无闪受伤；p4 放弃受伤
  {
    const { state, engine } = buildWithRules(
      { hands: [['wanjian_01'], ['shan_01'], ['tao_04'], ['shan_02']] },
      [
        (req) => (req.kind === 'play_shan_response' && req.playerId === 'p2' ? { type: 'respond', option: `card:${req.options?.[0]?.cardId}` } : null),
      ],
    );
    await engine.useCard('p1', 'wanjian_01', []);
    check('万箭：乙出闪，不受伤', hp(state, 1) === 4);
    check('万箭：丙无闪受伤', hp(state, 2) === 3);
    check('万箭：丁放弃出闪受伤', hp(state, 3) === 3);
    check('万箭：日志有"未打出闪"', hasLog(state, '未打出闪'));
  }

  // 五谷丰登：4 名存活各拿 1 张
  {
    let stateRef: IGameState | undefined;
    let capturedProcessing = -1;
    const built = buildWithRules(
      {
        hands: [['wugu_01'], [], [], []],
        deckOrder: ['sha_04', 'tao_05', 'shan_03', 'juedou_01', 'sha_05'],
      },
      [
        (req) => {
          // 只记录"第一次"选牌提示时刻的处理区（此时应看到全部 4 张亮牌）
          if (req.kind === 'choose_cards' && req.text.includes('五谷') && stateRef && capturedProcessing < 0) {
            capturedProcessing = getViewForPlayer(stateRef, 'p1').processingCards.length;
          }
          return null;
        },
      ],
    );
    stateRef = built.state;
    const { state, engine, provider } = built;
    const before = [0, 1, 2, 3].map((i) => handCount(state, i));
    await engine.useCard('p1', 'wugu_01', []);
    const wuguReqs = provider.requests.filter((r) => r.kind === 'choose_cards');
    const choiceCount = wuguReqs[0]?.cardChoices?.length ?? -1;
    check('五谷：亮牌数 = 存活人数 4', choiceCount === 4, `首个提示可选 ${choiceCount} 张`);
    check(
      '五谷：四名玩家各获得 1 张（使用者 出1 得1，其余 +1）',
      handCount(state, 0) === before[0] && [1, 2, 3].every((i) => handCount(state, i) === before[i]! + 1),
      [0, 1, 2, 3].map((i) => `${before[i]}→${handCount(state, i)}`).join(' '),
    );
    check('五谷：牌堆减少 4 张', state.deckCards.length === 1, `剩余 ${state.deckCards.length}`);
    check('五谷：弃牌堆无残留（亮出的牌全部被拿走）', !state.discardCards.some((c) => c.location === 'processing'));
    check(
      '五谷：选牌期间视图 processingCards 数量（客户端亮牌区依赖）',
      capturedProcessing === 4,
      `processingCards=${capturedProcessing}`,
    );
    // ── 第二轮回归新增：不重复进弃牌堆 / 提示选项递减 ──
    const pickedIds = [0, 1, 2, 3]
      .map((i) => state.players[i]!.handCards.at(-1)?.cardId)
      .filter((x): x is string => !!x);
    check('五谷回归：4 人拿到的亮牌互不相同', new Set(pickedIds).size === 4, pickedIds.join(','));
    check(
      '五谷回归：被选走的牌不残留在弃牌堆',
      !state.discardCards.some((c) => pickedIds.includes(c.cardId)),
      `弃牌堆 ${state.discardCards.map((c) => c.cardId).join(',') || '空'}`,
    );
    check(
      '五谷回归：后续提示的可选项递减（第 2 位只剩 3 张且不含已选）',
      wuguReqs[1]?.cardChoices?.length === 3 && !wuguReqs[1]?.cardChoices?.includes(pickedIds[0] ?? ''),
      `第2位可选 ${wuguReqs[1]?.cardChoices?.length} 张`,
    );
    check(
      '五谷回归：全量牌无重复实例（同张牌不会同时存在于手牌与弃牌堆）',
      new Set(allCards(state)).size === allCards(state).length,
      `共 ${allCards(state).length} 张`,
    );
    check(
      '五谷回归：视图 discardCount 不把处理区亮牌算作弃牌',
      getViewForPlayer(state, 'p1').discardCount === state.discardCards.length,
      `discardCount=${getViewForPlayer(state, 'p1').discardCount} / 容器 ${state.discardCards.length}`,
    );
  }

  // 五谷：牌堆不足时触发洗牌回收，处理区亮牌不得被洗回牌堆
  {
    const { state, engine, provider } = build({
      hands: [['wugu_01'], [], [], []],
      deckOrder: ['sha_20', 'sha_19'],
      discard: ['tao_04', 'tao_05', 'shan_10'],
    });
    const before = [0, 1, 2, 3].map((i) => handCount(state, i));
    await engine.useCard('p1', 'wugu_01', []);
    const reqs = provider.requests.filter((r) => r.kind === 'choose_cards');
    const firstChoices = reqs[0]?.cardChoices ?? [];
    check('五谷洗牌：亮牌仍为 4 张（含洗牌回收的牌）', firstChoices.length === 4, `可选 ${firstChoices.length} 张`);
    check('五谷洗牌：4 张亮牌互不相同（处理区牌未被重复洗入）', new Set(firstChoices).size === 4, firstChoices.join(','));
    check(
      '五谷洗牌：四人各得 1 张（出1 得1 / 其余 +1）',
      handCount(state, 0) === before[0] && [1, 2, 3].every((i) => handCount(state, i) === before[i]! + 1),
      [0, 1, 2, 3].map((i) => `${before[i]}→${handCount(state, i)}`).join(' '),
    );
    check('五谷洗牌：结算后无处理区残留', !state.discardCards.some((c) => c.location === 'processing'));
    check(
      '五谷洗牌：全量牌无重复实例（亮牌未丢失/未复制）',
      new Set(allCards(state)).size === allCards(state).length,
      `共 ${allCards(state).length} 张`,
    );
  }

  // 五谷选牌超时/放弃 → 系统随机兜底
  {
    const { state, engine } = buildWithRules(
      {
        hands: [['wugu_02'], [], [], []],
        deckOrder: ['sha_06', 'tao_06', 'shan_04', 'juedou_02'],
      },
      // 返回空选择 = 超时/放弃
      [(req) => (req.kind === 'choose_cards' && req.text.includes('五谷') ? { type: 'choose_cards', cardIds: [] } : null)],
    );
    const before = [0, 1, 2, 3].map((i) => handCount(state, i));
    await engine.useCard('p1', 'wugu_02', []);
    check(
      '五谷放弃选择：系统随机兜底，四人仍各得 1 张',
      handCount(state, 0) === before[0] && [1, 2, 3].every((i) => handCount(state, i) === before[i]! + 1),
      [0, 1, 2, 3].map((i) => `${before[i]}→${handCount(state, i)}`).join(' '),
    );
    check('五谷放弃选择：日志提示系统随机分配', hasLog(state, '系统随机分配一张'));
  }

  // 五谷整张被无懈 → 全体无效
  {
    const { state, engine } = buildWithRules(
      {
        hands: [['wugu_01'], [], ['wuxie_01'], []],
        deckOrder: ['sha_07', 'tao_07', 'shan_05', 'juedou_03'],
      },
      [(req) => (req.kind === 'play_wuxie' && req.playerId === 'p3' ? USE_WUXIE : null)],
    );
    const before = [0, 1, 2, 3].map((i) => handCount(state, i));
    await engine.useCard('p1', 'wugu_01', []);
    const deckIds = ['sha_07', 'tao_07', 'shan_05', 'juedou_03'];
    check(
      '五谷被无懈：无人获得亮出的牌',
      state.players.every((p) => p.handCards.every((c) => !deckIds.includes(c.cardId))),
      [0, 1, 2, 3].map((i) => `${before[i]}→${handCount(state, i)}`).join(' '),
    );
    check('五谷被无懈：牌堆未被翻开', state.deckCards.length === 4, `牌堆 ${state.deckCards.length}`);
  }
}

// ─────────────────────────── S4 装备 / 距离 / 马 ───────────────────────────
async function s4_distance(): Promise<void> {
  scenario('S4 装备与距离（武器射程 / ±1 马 / 装备替换 / 连弩）');

  // 基础距离 2：无武器（射程 1）杀不到
  {
    const { state, engine } = build({ hands: [['sha_01'], [], [], ['sha_02']] });
    await engine.useCard('p1', 'sha_01', ['p3']);
    check('距离 2 且射程 1：杀被拒（目标不在攻击范围内）', hasLog(state, '目标不在攻击范围内'));
    check('距离 2：丙未受伤', hp(state, 2) === 4);
  }

  // -1 马：距离 2 → 1，射程 1 可命中
  {
    const { state, engine } = build({ hands: [['sha_01'], [], [], []], equipment: [['offensive_horse_01'], [], [], []] });
    await engine.useCard('p1', 'sha_01', ['p3']);
    check('-1 马：距离降为 1，杀命中', hp(state, 2) === 3, `丙 ${hp(state, 2)}`);
    check('-1 马：日志有出杀记录', hasLog(state, '对 丙 出【杀】'));
  }

  // 目标 +1 马：距离 1 → 2，射程 1 打不到
  {
    const { state, engine } = build({
      hands: [['sha_01'], [], ['tao_03'], []],
      equipment: [[], [], ['defensive_horse_01'], []],
    });
    await engine.useCard('p1', 'sha_01', ['p3']);
    check('+1 马：相邻目标距离升为 2，杀被拒', hasLog(state, '目标不在攻击范围内'));
    check('+1 马：丙未受伤', hp(state, 2) === 4);
  }

  // 青龙偃月刀（射程 3）：距离 2 可命中
  {
    const { state, engine } = build({ hands: [['sha_01'], [], [], []], equipment: [['weapon_01'], [], [], []] });
    await engine.useCard('p1', 'sha_01', ['p3']);
    check('青龙偃月刀（射程 3）：距离 2 可命中', hp(state, 2) === 3);
  }

  // 诸葛连弩：出杀无次数限制
  {
    const { state, engine } = build({
      hands: [['sha_01', 'sha_02', 'sha_03'], [], [], []],
      equipment: [['weapon_02'], [], [], []],
    });
    await engine.useCard('p1', 'sha_01', ['p2']);
    await engine.useCard('p1', 'sha_02', ['p2']);
    check('诸葛连弩：同一回合连出 2 杀均生效', hp(state, 1) === 2, `乙 ${hp(state, 1)}`);
    check('诸葛连弩：unlimitedSha=true', state.players[0]?.unlimitedSha === true);
  }

  // 无连弩：第二张杀被拒
  {
    const { state, engine } = build({ hands: [['sha_01', 'sha_02'], [], [], []] });
    await engine.useCard('p1', 'sha_01', ['p2']);
    await engine.useCard('p1', 'sha_02', ['p2']);
    check('默认每回合 1 杀：第二张被拒', hp(state, 1) === 3 && hasLog(state, '本回合出杀次数已达上限'));
  }

  // 装备替换
  {
    const { state, engine } = build({ hands: [['weapon_01', 'weapon_02'], [], [], []] });
    await engine.useCard('p1', 'weapon_01', []);
    await engine.useCard('p1', 'weapon_02', []);
    check('装备替换：同槽位只保留 1 件并弃置旧装备', state.players[0]?.equipmentCards.length === 1 && hasLog(state, '替换了武器'));
    check('装备替换：旧武器进弃牌堆', state.discardCards.some((c) => c.cardId === 'weapon_01'));
  }

  // 仁王盾：黑色杀免疫；青釭剑无视防具
  {
    const { state, engine } = build({
      hands: [['sha_08'], [], [], []],
      equipment: [[], ['armor_01'], [], []],
    });
    await engine.useCard('p1', 'sha_08', ['p2']);
    check('仁王盾：黑色杀免疫', hasLog(state, '免除了伤害') && hp(state, 1) === 4);
  }
  {
    const { state, engine } = build({
      hands: [['sha_08'], [], [], []],
      equipment: [['weapon_07'], ['armor_01'], [], []],
    });
    await engine.useCard('p1', 'sha_08', ['p2']);
    check('青釭剑：无视仁王盾，伤害生效', hp(state, 1) === 3, `乙 ${hp(state, 1)}`);
  }
}

// ─────────────────────────── S5 延时锦囊判定 ───────────────────────────
async function s5_delayed(): Promise<void> {
  scenario('S5 延时锦囊判定（乐不思蜀 / 兵粮寸断 / 闪电 / 无懈判定 / 后放先判）');

  // 乐不思蜀：非红桃 → 跳过出牌阶段
  {
    const { state, engine, provider } = build({ judge: [[], ['le_01'], [], []], deckOrder: ['sha_09'], currentPlayerId: 'p2' });
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    check('乐不思蜀（非红桃）：设置跳过出牌阶段', state.players[1]?.skipPlayPhase === true);
    check('乐不思蜀（非红桃）：判定牌进弃牌堆', state.discardCards.some((c) => c.cardId === 'sha_09'));
    check('乐不思蜀：判定区清空', state.players[1]?.judgeCards.length === 0);
    provider.requests.length = 0;
    await (engine as unknown as { runPhase(p: string): Promise<void> }).runPhase('play');
    check('乐不思蜀（非红桃）：出牌阶段被跳过（未询问出牌）', provider.requests.filter((r) => r.kind === 'play_phase').length === 0);
    check('乐不思蜀：日志提示跳过出牌阶段', hasLog(state, '被乐不思蜀，跳过出牌阶段'));
  }

  // 乐不思蜀：红桃 → 无效
  {
    const { state, engine, provider } = build({ judge: [[], ['le_02'], [], []], deckOrder: ['tao_08'], currentPlayerId: 'p2' });
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    check('乐不思蜀（红桃）：不跳过出牌阶段', state.players[1]?.skipPlayPhase !== true);
    provider.requests.length = 0;
    await (engine as unknown as { runPhase(p: string): Promise<void> }).runPhase('play');
    check('乐不思蜀（红桃）：正常询问出牌阶段', provider.requests.some((r) => r.kind === 'play_phase'));
  }

  // 兵粮寸断：非梅花 → 跳过摸牌
  {
    const { state, engine } = build({ judge: [[], ['bingliang_01'], [], []], deckOrder: ['sha_17', 'sha_18'], currentPlayerId: 'p2' });
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    check('兵粮寸断（非梅花）：设置跳过摸牌阶段', state.players[1]?.skipDrawPhase === true);
    const before = handCount(state, 1);
    await (engine as unknown as { runPhase(p: string): Promise<void> }).runPhase('draw');
    check('兵粮寸断（非梅花）：摸牌阶段未摸牌', handCount(state, 1) === before);
    check('兵粮寸断：日志提示跳过摸牌阶段', hasLog(state, '被兵粮寸断，跳过摸牌阶段'));
  }

  // 兵粮寸断：梅花 → 无效
  {
    const { state, engine } = build({ judge: [[], ['bingliang_02'], [], []], deckOrder: ['sha_12', 'shan_06'], currentPlayerId: 'p2' });
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    check('兵粮寸断（梅花）：不跳过摸牌阶段', state.players[1]?.skipDrawPhase !== true);
    check('兵粮寸断：判定为梅花，锦囊无效', hasLog(state, '判定为梅花'));
  }

  // 闪电：黑桃 2-9 → 3 点雷电伤害
  {
    const { state, engine } = build({ judge: [[], ['shandian_01'], [], []], deckOrder: ['sha_13'], currentPlayerId: 'p2' });
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    check('闪电（黑桃 2）：自己受 3 点雷电伤害', hp(state, 1) === 1, `乙 ${hp(state, 1)}`);
    check('闪电：闪电进弃牌堆', state.discardCards.some((c) => c.subType === 'shandian'));
  }

  // 闪电：判定失败 → 移动到下家
  {
    const { state, engine } = build({ judge: [[], ['shandian_02'], [], []], deckOrder: ['tao_01'], currentPlayerId: 'p2' });
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    check('闪电（红桃）：判定失败后移动到下家判定区', state.players[2]?.judgeCards.some((c) => c.subType === 'shandian') === true);
    check('闪电：原判定区清空', state.players[1]?.judgeCards.length === 0);
  }

  // 判定被无懈：乐不思蜀直接失效
  {
    const { state, engine } = buildWithRules(
      {
        judge: [[], ['le_03'], [], []],
        hands: [[], [], ['wuxie_02'], []],
        deckOrder: ['sha_14'],
        currentPlayerId: 'p2',
      },
      [(req) => (req.kind === 'play_wuxie' && req.playerId === 'p3' ? USE_WUXIE : null)],
    );
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    check('判定被无懈：乐不思蜀被抵消，不跳过出牌', state.players[1]?.skipPlayPhase !== true);
    check('判定被无懈：不消耗判定牌', state.deckCards.length === 1, `牌堆 ${state.deckCards.length}`);
    check('判定被无懈：日志提示被抵消', hasLog(state, '的【乐不思蜀】被无懈可击抵消'));
    check('判定被无懈：乐不思蜀进弃牌堆', state.discardCards.some((c) => c.subType === 'le'));
  }

  // 后放置先判定
  {
    const { state, engine } = build({
      judge: [[], ['bingliang_01', 'le_01'], [], []],
      deckOrder: ['sha_15', 'sha_16'],
      currentPlayerId: 'p2',
    });
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    const text = logText(state);
    const iBing = text.indexOf('为【兵粮寸断】判定');
    const iLe = text.indexOf('为【乐不思蜀】判定');
    check('后放先判：先判兵粮寸断，再判乐不思蜀', iBing >= 0 && iLe >= 0 && iBing < iLe, `兵粮@${iBing} 乐@${iLe}`);
  }

  // 放置延时锦囊受距离限制（乐不思蜀距离 1）
  {
    const { state, engine } = build({ hands: [['le_01'], [], [], []] });
    await engine.useCard('p1', 'le_01', ['p3']);
    check('乐不思蜀：距离 2 不可放置', hasLog(state, '目标不在距离 1 内') && (state.players[2]?.judgeCards.length ?? -1) === 0);
  }
}

// ─────────────────────────── S6 死亡奖惩 / 胜负 ───────────────────────────
async function s6_death(): Promise<void> {
  scenario('S6 死亡奖惩与主忠反内胜负判定');

  // 忠臣杀反贼 → 摸 3
  {
    const { state, engine } = build({
      hands: [['sha_01'], ['sha_02'], [], []],
      hp: [5, 4, 1, 4],
      deckOrder: ['tao_01', 'tao_02', 'tao_03'],
    });
    const before = handCount(state, 1);
    state.currentPlayerId = 'p2';
    await engine.useCard('p2', 'sha_02', ['p3']);
    check('忠臣杀反贼：丙阵亡', state.players[2]?.alive === false);
    check('忠臣杀反贼：乙摸 3 张（净 +2）', handCount(state, 1) === before - 1 + 3, `${before} → ${handCount(state, 1)}`);
    check('忠臣杀反贼：日志提示摸 3 张', hasLog(state, '击杀反贼，摸 3 张牌'));
  }

  // 主公误杀忠臣 → 弃所有手牌与装备
  {
    const { state, engine } = build({
      hands: [['sha_01', 'tao_02', 'shan_01'], ['sha_03'], [], []],
      equipment: [['weapon_01'], [], [], []],
      hp: [5, 1, 4, 4],
    });
    await engine.useCard('p1', 'sha_01', ['p2']);
    check('主公杀忠臣：乙阵亡', state.players[1]?.alive === false);
    check('主公杀忠臣：主公手牌清空', handCount(state, 0) === 0, `手牌 ${handCount(state, 0)}`);
    check('主公杀忠臣：主公装备清空', state.players[0]?.equipmentCards.length === 0);
    check('主公杀忠臣：日志提示惩罚', hasLog(state, '主公误杀忠臣，弃置所有手牌与装备'));
    check('主公杀忠臣：对局继续（反贼/内奸仍在）', state.gameEnded === false);
  }

  // 主公阵亡 → 反贼胜
  {
    const { state, engine } = build({ hands: [[], [], ['sha_02'], []], hp: [1, 4, 4, 4] });
    state.currentPlayerId = 'p3';
    await engine.dealDamage('p3', 'p1', 1);
    check('主公阵亡：反贼获胜', state.gameEnded === true && state.winnerCamp === 'rebel', `${state.winnerCamp}`);
    check('主公阵亡：结算描述正确', (state.winnerDescription ?? '').includes('反贼获胜'));
  }

  // 主公阵亡且仅剩内奸 → 内奸胜
  {
    const { state, engine } = build({ hands: [], hp: [1, 4, 4, 4] });
    state.players[1]!.alive = false;
    state.players[2]!.alive = false;
    state.players[1]!.identityVisible = true;
    state.players[2]!.identityVisible = true;
    state.currentPlayerId = 'p4';
    await engine.dealDamage('p4', 'p1', 1);
    check('主公阵亡且仅剩内奸：内奸获胜', state.winnerCamp === 'neutral', `${state.winnerCamp}`);
    check('内奸获胜描述正确', (state.winnerDescription ?? '').includes('内奸获胜'));
  }

  // 反贼全灭 + 内奸在 → 未结束；内奸也死 → 忠臣胜
  {
    const { state, engine } = build({ hands: [], hp: [5, 4, 1, 4] });
    state.currentPlayerId = 'p1';
    await engine.dealDamage('p1', 'p3', 1);
    check('反贼全灭但内奸存活：对局未结束', state.gameEnded === false, `ended=${state.gameEnded}`);
    await engine.dealDamage('p1', 'p4', 5);
    check('反贼+内奸全灭：主公与忠臣获胜', state.winnerCamp === 'loyalist', `${state.winnerCamp}`);
  }

  // 主公阵亡且存活者 >1（还有反贼或忠臣）→ 反贼胜
  {
    const { state, engine } = build({ hands: [], hp: [1, 4, 4, 4] });
    state.currentPlayerId = 'p3';
    await engine.dealDamage('p3', 'p1', 1);
    check('主公阵亡且仍有 3 人存活：判反贼胜（非内奸胜）', state.winnerCamp === 'rebel', `${state.winnerCamp}`);
  }
}

// ─────────────────────────── S7 弃牌阶段 & P0 修复 ───────────────────────────
async function s7_discard(): Promise<void> {
  scenario('S7 弃牌阶段（P0 修复：onTimeout=decline + 随机兜底）');

  {
    const { state, engine, provider } = build({ hands: [['sha_01', 'sha_02', 'sha_03', 'sha_04', 'tao_01', 'tao_02'], [], [], []], hp: [3, 4, 4, 4] });
    await (engine as unknown as { runDiscardPhase(): Promise<void> }).runDiscardPhase();
    const req = provider.find('discard');
    check('P0 修复：弃牌请求 onTimeout === decline', req?.onTimeout === 'decline', `onTimeout=${req?.onTimeout}`);
    check('P0 修复：弃牌请求带 deadlineMs', typeof req?.deadlineMs === 'number', `deadlineMs=${req?.deadlineMs}`);
    check('弃牌兜底：超时/放弃后随机弃满额（6 → 3）', handCount(state, 0) === 3, `手牌 ${handCount(state, 0)}`);
    check('弃牌兜底：日志提示系统随机弃置', hasLog(state, '超时未弃牌，系统随机弃置 3 张手牌'));
  }

  // 正常弃牌
  {
    const { state, engine } = buildWithRules(
      { hands: [['sha_01', 'sha_02', 'sha_03', 'sha_04'], [], [], []], hp: [2, 4, 4, 4] },
      [
        (req) =>
          req.kind === 'discard'
            ? { type: 'choose_cards', cardIds: (req.cardChoices ?? []).slice(0, 2) }
            : null,
      ],
    );
    await (engine as unknown as { runDiscardPhase(): Promise<void> }).runDiscardPhase();
    check('正常弃牌：按选择弃 2 张', handCount(state, 0) === 2, `手牌 ${handCount(state, 0)}`);
    check('正常弃牌：不触发系统随机兜底', !hasLog(state, '系统随机弃置'));
  }

  // 手牌不超上限 → 不询问
  {
    const { state, engine, provider } = build({ hands: [['sha_01'], [], [], []], hp: [4, 4, 4, 4] });
    await (engine as unknown as { runDiscardPhase(): Promise<void> }).runDiscardPhase();
    check('弃牌阶段：手牌不超上限时不询问', provider.find('discard') === undefined && handCount(state, 0) === 1);
  }

  // 第二轮修复：playPhaseTimeoutMs=null 不再回落房间响应超时
  {
    const { engine, provider } = build({ hands: [['sha_01'], [], [], []] });
    await (engine as unknown as { runPhase(p: string): Promise<void> }).runPhase('play');
    const req = provider.find('play_phase');
    check(
      'playPhaseTimeoutMs=null：出牌阶段不设倒计时（不回落 20s）',
      req !== undefined && !req.deadlineMs,
      `deadlineMs=${req?.deadlineMs}`,
    );
  }
}

// ─────────────────────────── S8 选角 & 视图隐私 ───────────────────────────
async function s8_selectAndView(): Promise<void> {
  scenario('S8 选角流程（三选一/技能说明数据/去重）与视图隐私');

  {
    const { state, engine, provider } = buildWithRules(
      { preselected: false, deckOrder: ['sha_01', 'tao_01', 'shan_01', 'wuxie_01', 'sha_02', 'tao_02', 'shan_02', 'wuxie_02'] },
      [
        (req) => {
          if (req.kind !== 'choose_character') return null;
          const meta = req.meta as { candidates: { characterId: string; skills: unknown[] }[] };
          // 每人选第 2 个候选，用于验证"按玩家选择生效"
          return { type: 'choose_character', characterId: meta.candidates[1]?.characterId ?? '' };
        },
      ],
    );
    const runP = engine.run();
    await runP;
    const reqs = provider.requests.filter((r) => r.kind === 'choose_character');
    check('选角：4 名玩家各收到 1 次选角请求', reqs.length === 4, `${reqs.length}`);
    check('选角：主公第一个被询问', reqs[0]?.playerId === 'p1');
    const meta = reqs[0]?.meta as { candidates: { characterId: string; hpMax: number; skills: { name: string; description: string }[] }[]; identity: string; isLord: boolean };
    check('选角：候选 3 名', meta?.candidates?.length === 3);
    check(
      '选角：候选携带技能名与说明（选角页技能说明数据源）',
      (meta?.candidates?.[0]?.skills?.length ?? 0) > 0 && (meta?.candidates?.[0]?.skills?.[0]?.description ?? '').length > 5,
      meta?.candidates?.[0]?.skills?.[0]?.name,
    );
    check('选角：meta 带自己的身份（主公）', meta?.identity === 'lord' && meta?.isLord === true);
    const chosen = state.players.map((p) => p.character?.characterId);
    check('选角：角色不重复', new Set(chosen).size === 4, chosen.join(','));
    check('选角：主公体力 +1（hpMax = 角色血+1）', state.players[0]?.hpMax === (state.players[0]?.character?.hpMax ?? 0) + 1);
  }

  // 视图隐私
  {
    const { state } = build({
      hands: [['sha_01', 'tao_01'], ['sha_02'], ['shan_01'], ['wuxie_01']],
    });
    const v1 = getViewForPlayer(state, 'p1');
    const others = v1.players.filter((p) => p.playerId !== 'p1');
    check('视图：自己的手牌内容可见', (v1.players[0]?.handCards?.length ?? 0) === 2);
    check('视图：他人手牌内容为 null', others.every((p) => p.handCards === null));
    check('视图：他人只暴露手牌数量', others.every((p) => typeof p.handCount === 'number'));
    check('视图：非主公身份不可见', others.filter((p) => !p.isLord).every((p) => p.identity === null));
    check('视图：主公身份可见', (v1.players.find((p) => p.isLord)?.identity ?? null) === 'lord');
  }
}

// ─────────────────────────── S9 新发现缺陷探测（非本轮补丁引入） ───────────────────────────
async function s9_selfRecycle(): Promise<void> {
  scenario('S9 牌被自身结算洗回又抽到 → 是否重复入弃牌堆（卡牌守恒）');

  // 无中生有：牌堆空 + 弃牌堆仅剩自己 → 摸牌时把自己洗回牌堆并抽到手
  {
    const { state, engine } = build({ hands: [['wuzhong_01'], [], [], []] });
    await engine.useCard('p1', 'wuzhong_01', []);
    const handIds = state.players[0]!.handCards.map((c) => c.cardId);
    const discardIds = state.discardCards.map((c) => c.cardId);
    check(
      '无中生有自回收：同一张牌不应同时存在于手牌与弃牌堆',
      !state.players[0]!.handCards.some((h) => state.discardCards.includes(h)),
      `手牌 ${handIds.join(',') || '空'} / 弃牌 ${discardIds.join(',') || '空'}`,
    );
    check(
      '无中生有自回收：容器总数应等于去重实例数',
      allCards(state).length === new Set(allCards(state)).size,
      `容器 ${allCards(state).length} / 去重 ${new Set(allCards(state)).size}`,
    );
  }
}

// ─────────────────────────── S10 常规消耗路径（防止 N1 修复过度） ───────────────────────────
async function s10_normalDisposal(): Promise<void> {
  scenario('S10 常规消耗：杀/锦囊/装备/判定牌各自只落一个牌区');

  {
    const { state, engine } = build({ hands: [['sha_01'], [], [], []] });
    await engine.useCard('p1', 'sha_01', ['p2']);
    check('常规：杀结算后进入弃牌堆且仅 1 次', state.discardCards.filter((c) => c.cardId === 'sha_01').length === 1);
    check('常规：杀已不在手牌', handCount(state, 0) === 0);
  }

  {
    const { state, engine } = build({ hands: [['wuzhong_01'], [], [], []], deckOrder: ['sha_01', 'sha_02'] });
    await engine.useCard('p1', 'wuzhong_01', []);
    check('常规：无中生有（牌堆充足）牌本体进弃牌堆 1 次', state.discardCards.filter((c) => c.cardId === 'wuzhong_01').length === 1);
    check('常规：无中生有摸到 2 张新手牌', handCount(state, 0) === 2, `手牌 ${handCount(state, 0)}`);
  }

  {
    const { state, engine } = build({ hands: [['weapon_01'], [], [], []] });
    await engine.useCard('p1', 'weapon_01', []);
    check(
      '常规：装备进装备区且不在弃牌堆',
      (state.players[0]?.equipmentCards.length ?? 0) === 1 && !state.discardCards.some((c) => c.cardId === 'weapon_01'),
    );
  }

  {
    const { state, engine } = build({ judge: [[], ['le_01'], [], []], deckOrder: ['sha_03'], currentPlayerId: 'p2' });
    await (engine as unknown as { runJudgePhase(): Promise<void> }).runJudgePhase();
    check(
      '常规：判定牌与乐不思蜀各进弃牌堆 1 次',
      state.discardCards.filter((c) => c.cardId === 'sha_03').length === 1 &&
        state.discardCards.filter((c) => c.subType === 'le').length === 1,
    );
    check('常规：全量牌无重复实例', allCards(state).length === new Set(allCards(state)).size);
  }
}

async function main(): Promise<void> {
  console.log('规则场景抽测开始（引擎层，4 座脚本驱动）');
  await s1_wuxieChain();
  await s2_dying();
  await s3_aoe();
  await s4_distance();
  await s5_delayed();
  await s6_death();
  await s7_discard();
  await s8_selectAndView();
  await s9_selfRecycle();
  await s10_normalDisposal();

  console.log('\n────────────────────────────');
  console.log(`通过 ${passCount} 项，失败 ${failCount} 项`);
  if (failCount > 0) {
    console.log('失败明细：');
    for (const f of failures) console.log(` - ${f}`);
    process.exitCode = 1;
  }
}

void main();
