// ⚠️ 本文件由 tools/export.mjs 从 群家人卡牌.xlsx 自动生成，请勿手改。
// 数据源哈希: 83f1c9b91ada（改 xlsx 后重新运行: npm run export）
// ⚠️ gender 字段为占位推断，待用户确认 10 名角色真实性别后修正 tools/export.mjs 中的 GENDER_MAP。

export interface GeneratedSkillSpec {
  skillId: string;
  name: string;
  description: string;
  triggerType: 'active' | 'passive';
}

export interface GeneratedCharacterSpec {
  characterId: string;
  name: string;
  hpMax: number;
  note: string;
  gender: 'male' | 'female';
  skills: GeneratedSkillSpec[];
}

export const GENERATED_CHARACTERS: GeneratedCharacterSpec[] = [
  {
    characterId: "keqindong",
    name: "可钦董",
    hpMax: 5,
    note: "血厚+免疫",
    gender: "male",
    skills: [
      { skillId: "keqindong_s1", name: "理解能力0分", description: "当你被技能牌指定时，可以进行一次判定，如果是红桃牌，则进入装傻状态，无视该技能牌效果。", triggerType: "passive" },
      { skillId: "keqindong_s2", name: "烤肠真好吃", description: "出牌阶段，你可以弃置一张红色牌，恢复一点血量（每回合一次）。", triggerType: "active" },
    ],
  },
  {
    characterId: "cengdezhong",
    name: "Ceng德忠",
    hpMax: 4,
    note: "敏捷和突袭",
    gender: "male",
    skills: [
      { skillId: "cengdezhong_s1", name: "杠精本杠", description: "在你的回合外，别人出牌时，你可以打出一张相同的牌，使此牌无效。", triggerType: "active" },
      { skillId: "cengdezhong_s2", name: "嘴臭大王", description: "出牌阶段，可选择所有人依次判定，判定为梅花牌的玩家弃置一张手牌。", triggerType: "active" },
    ],
  },
  {
    characterId: "xiaoting",
    name: "晓婷",
    hpMax: 3,
    note: "法系最强\n能苟有输出",
    gender: "female",
    skills: [
      { skillId: "xiaoting_s1", name: "一个巴掌一颗糖", description: "扣自己一点血，进行一次判定，如果为红桃，则恢复两点血，为方块，则摸两张牌，为黑桃，则弃置任意一名玩家一张手牌，为梅花，则中毒再扣一点血。", triggerType: "active" },
      { skillId: "xiaoting_s2", name: "我家JW会帮我", description: "当你的回合结束时，可展示牌顶堆一张牌，如果为技能牌，则打出这张技能牌。", triggerType: "passive" },
    ],
  },
  {
    characterId: "qiujinli",
    name: "邱锦鲤",
    hpMax: 4,
    note: "老6+苟王\n猥琐向技能",
    gender: "male",
    skills: [
      { skillId: "qiujinli_s1", name: "脚底抹油", description: "血量为一点的时候，免疫基础牌的攻击伤害。", triggerType: "passive" },
      { skillId: "qiujinli_s2", name: "鸽子王", description: "若本回合未打出技能牌，则跳过自己的弃牌阶段。", triggerType: "passive" },
    ],
  },
  {
    characterId: "ziqi",
    name: "子琪",
    hpMax: 4,
    note: "技能净化+惩戒",
    gender: "male",
    skills: [
      { skillId: "ziqi_s1", name: "我只爱纸片人老婆", description: "女性角色的普通攻击对你无效。", triggerType: "passive" },
      { skillId: "ziqi_s2", name: "加特林输出", description: "出牌阶段，你可以进行一次判定，如果结果为红桃，此回合可以出任意张攻击。（每回合限一次）", triggerType: "active" },
    ],
  },
  {
    characterId: "meimei",
    name: "梅梅",
    hpMax: 3,
    note: "精神+控制",
    gender: "female",
    skills: [
      { skillId: "meimei_s1", name: "共产主义战士", description: "回合开始时可以选择不抽牌，改为抽取3位玩家各一张手牌，然后弃掉其中一张牌。", triggerType: "active" },
      { skillId: "meimei_s2", name: "新闻学大佬", description: "你可以将手牌不展示当成任意牌使用，其他角色可以选择质疑或者不质疑。如果都不质疑，则视为打出该效果牌且无法无懈可击。当有角色质疑时，质疑成功摸两张牌，质疑失败则扣一点生命值。", triggerType: "active" },
      { skillId: "meimei_s3", name: "刘氏家族：", description: "如果可钦董在场，你的一技能可以选择将所要弃置的牌给可钦董。", triggerType: "active" },
    ],
  },
  {
    characterId: "xiaocaicai",
    name: "小彩彩",
    hpMax: 5,
    note: "女武神攻守平衡",
    gender: "female",
    skills: [
      { skillId: "xiaocaicai_s1", name: "真性情", description: "可以把攻击当格挡，格挡当攻击使用。", triggerType: "active" },
      { skillId: "xiaocaicai_s2", name: "女汉子", description: "当你濒死时，你可以进行一次判定，如果结果为红桃，则恢复一点生命值。", triggerType: "active" },
    ],
  },
  {
    characterId: "ahua",
    name: "阿花",
    hpMax: 4,
    note: "嘴遁+嘲讽",
    gender: "female",
    skills: [
      { skillId: "ahua_s1", name: "发癫", description: "你可以弃置一张牌，让两名角色与你一起依次判定猜颜色，先猜错的一方扣一点生命值。", triggerType: "active" },
      { skillId: "ahua_s2", name: "男人只有挂在墙上才会老实", description: "你攻击男性角色时，可以让他选择，你摸一张牌或者他弃置一张牌。", triggerType: "active" },
    ],
  },
  {
    characterId: "daju",
    name: "大橘",
    hpMax: 4,
    note: "猪脚饭+股神",
    gender: "male",
    skills: [
      { skillId: "daju_s1", name: "股神附体", description: "摸排阶段，你可以进行一次判定，为红桃，则摸四张牌，为黑桃，则跳过摸牌阶段。", triggerType: "active" },
      { skillId: "daju_s2", name: "养生大师", description: "回合结束时，你如果本回合未造成伤害，你可以进行一次判定，若为红桃，则摸一张牌。", triggerType: "passive" },
    ],
  },
  {
    characterId: "zengda",
    name: "曾大",
    hpMax: 4,
    note: "",
    gender: "male",
    skills: [
      { skillId: "zengda_s1", name: "你怎么穿着品如的衣服？", description: "在你的回合，你可以弃置一张牌，将一名玩家的一个装备移动到另一名玩家的装备区。", triggerType: "active" },
      { skillId: "zengda_s2", name: "油腻先生", description: "当你被攻击时，你可以用红桃牌抵消受到的一次伤害。", triggerType: "active" },
      { skillId: "zengda_s3", name: "曾氏家族", description: "限定技，当德忠在场时，你可以让他帮你出攻击或者格挡，然后奖励他摸一张牌。", triggerType: "active" },
    ],
  },
];
