import { ICharacter, ISkill } from './Interfaces';
import { SkillTriggerType, SkillPhase } from './Enums';
import { Utils } from '../utils/Utils';
import { SkillImplementations } from '../managers/SkillImplementations';

export interface CharacterConfig {
    characterId: string;
    characterName: string;
    hpMax: number;
    skills: SkillConfig[];
    avatarPath?: string;
    portraitPath?: string;
}

export interface SkillConfig {
    skillId: string;
    skillName: string;
    triggerType: SkillTriggerType;
    triggerPhase: SkillPhase[];
    description: string;
}

export const CharacterConfigs: CharacterConfig[] = [
    {
        characterId: 'character_keqindong',
        characterName: '可钦董',
        hpMax: 5,
        skills: [
            {
                skillId: 'skill_keqindong_1',
                skillName: '理解能力0分',
                triggerType: SkillTriggerType.PASSIVE,
                triggerPhase: [SkillPhase.BECOME_TARGET],
                description: '当你被技能牌指定时，可以进行一次判定，如果是红桃牌，则进入装傻状态，无视该技能牌效果。'
            },
            {
                skillId: 'skill_keqindong_2',
                skillName: '烤肠真好吃',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '出牌阶段，你可以弃置一张红色牌，恢复一点血量（每回合一次）。'
            }
        ],
        avatarPath: 'characters/可钦董'
    },
    {
        characterId: 'character_cengdezhong',
        characterName: 'Ceng德忠',
        hpMax: 4,
        skills: [
            {
                skillId: 'skill_cengdezhong_1',
                skillName: '杠精本杠',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.DAMAGE],
                description: '在你的回合外，别人出牌时，你可以打出一张相同的牌，使此牌无效。'
            },
            {
                skillId: 'skill_cengdezhong_2',
                skillName: '嘴臭大王',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '出牌阶段，可选择所有人依次判定，判定为梅花牌的玩家弃置一张手牌。'
            }
        ],
        avatarPath: 'characters/Ceng德忠'
    },
    {
        characterId: 'character_xiaoting',
        characterName: '晓婷',
        hpMax: 3,
        skills: [
            {
                skillId: 'skill_xiaoting_1',
                skillName: '一个巴掌一颗糖',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '扣自己一点血，进行一次判定，如果为红桃，则恢复两点血，为方块，则摸两张牌，为黑桃，则弃置任意一名玩家一张手牌，为梅花，则中毒再扣一点血。'
            },
            {
                skillId: 'skill_xiaoting_2',
                skillName: '我家JW会帮我',
                triggerType: SkillTriggerType.PASSIVE,
                triggerPhase: [SkillPhase.END],
                description: '当你的回合结束时，可展示牌顶堆一张牌，如果为技能牌，则打出这张技能牌。'
            }
        ],
        avatarPath: 'characters/晓婷'
    },
    {
        characterId: 'character_qiujinli',
        characterName: '邱锦鲤',
        hpMax: 4,
        skills: [
            {
                skillId: 'skill_qiujinli_1',
                skillName: '脚底抹油',
                triggerType: SkillTriggerType.PASSIVE,
                triggerPhase: [SkillPhase.DAMAGE],
                description: '血量为一点的时候，免疫基础牌的攻击伤害。'
            },
            {
                skillId: 'skill_qiujinli_2',
                skillName: '鸽子王',
                triggerType: SkillTriggerType.PASSIVE,
                triggerPhase: [SkillPhase.DISCARD],
                description: '若本回合未打出技能牌，则跳过自己的弃牌阶段。'
            }
        ],
        avatarPath: 'characters/邱锦鲤'
    },
    {
        characterId: 'character_ziqi',
        characterName: '子琪',
        hpMax: 4,
        skills: [
            {
                skillId: 'skill_ziqi_1',
                skillName: '我只爱纸片人老婆',
                triggerType: SkillTriggerType.PASSIVE,
                triggerPhase: [SkillPhase.BECOME_TARGET],
                description: '女性角色的普通攻击对你无效。'
            },
            {
                skillId: 'skill_ziqi_2',
                skillName: '加特林输出',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '出牌阶段，你可以进行一次判定，如果结果为红桃，此回合可以出任意张攻击。（每回合限一次）'
            }
        ],
        avatarPath: 'characters/子琪'
    },
    {
        characterId: 'character_meimei',
        characterName: '梅梅',
        hpMax: 3,
        skills: [
            {
                skillId: 'skill_meimei_1',
                skillName: '共产主义战士',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PREPARE],
                description: '回合开始时可以选择不抽牌，改为抽取3位玩家各一张手牌，然后弃掉其中一张牌。'
            },
            {
                skillId: 'skill_meimei_2',
                skillName: '新闻学大佬',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '你可以将手牌不展示当成任意牌使用，其他角色可以选择质疑或者不质疑。如果都不质疑，则视为打出该效果牌且无法无懈可击。当有角色质疑时，质疑成功摸两张牌，质疑失败则扣一点生命值。'
            },
            {
                skillId: 'skill_meimei_3',
                skillName: '刘氏家族',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PREPARE],
                description: '如果可钦董在场，你的一技能可以选择将所要弃置的牌给可钦董。'
            }
        ],
        avatarPath: 'characters/梅梅1'
    },
    {
        characterId: 'character_xiaocaicai',
        characterName: '小彩彩',
        hpMax: 5,
        skills: [
            {
                skillId: 'skill_xiaocaicai_1',
                skillName: '真性情',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '可以把攻击当格挡，格挡当攻击使用。'
            },
            {
                skillId: 'skill_xiaocaicai_2',
                skillName: '女汉子',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.DYING],
                description: '当你濒死时，你可以进行一次判定，如果结果为红桃，则恢复一点生命值。'
            }
        ],
        avatarPath: 'characters/小彩彩'
    },
    {
        characterId: 'character_ahua',
        characterName: '阿花',
        hpMax: 4,
        skills: [
            {
                skillId: 'skill_ahua_1',
                skillName: '发癫',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '你可以弃置一张牌，让两名角色与你一起依次判定猜颜色，先猜错的一方扣一点生命值。'
            },
            {
                skillId: 'skill_ahua_2',
                skillName: '男人只有挂在墙上才会老实',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '你攻击男性角色时，可以让他选择，你摸一张牌或者他弃置一张牌。'
            }
        ],
        avatarPath: 'characters/阿花'
    },
    {
        characterId: 'character_daju',
        characterName: '大橘',
        hpMax: 4,
        skills: [
            {
                skillId: 'skill_daju_1',
                skillName: '股神附体',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.DRAW],
                description: '摸牌阶段，你可以进行一次判定，为红桃，则摸四张牌，为黑桃，则跳过摸牌阶段。'
            },
            {
                skillId: 'skill_daju_2',
                skillName: '养生大师',
                triggerType: SkillTriggerType.PASSIVE,
                triggerPhase: [SkillPhase.END],
                description: '回合结束时，你如果本回合未造成伤害，你可以进行一次判定，若为红桃，则摸一张牌。'
            }
        ],
        avatarPath: 'characters/大橘'
    },
    {
        characterId: 'character_zengda',
        characterName: '曾大',
        hpMax: 4,
        skills: [
            {
                skillId: 'skill_zengda_1',
                skillName: '你怎么穿着品如的衣服？',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '在你的回合，你可以弃置一张牌，将一名玩家的一个装备移动到另一名玩家的装备区。'
            },
            {
                skillId: 'skill_zengda_2',
                skillName: '油腻先生',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.DAMAGE],
                description: '当你被攻击时，你可以用红桃牌抵消受到的一次伤害。'
            },
            {
                skillId: 'skill_zengda_3',
                skillName: '曾氏家族',
                triggerType: SkillTriggerType.ACTIVE,
                triggerPhase: [SkillPhase.PLAY],
                description: '限定技，当德忠在场时，你可以让他帮你出攻击或者格挡，然后奖励他摸一张牌。'
            }
        ],
        avatarPath: 'characters/曾大'
    }
];

export function getCharacterConfig(characterId: string): CharacterConfig | undefined {
    return CharacterConfigs.find(config => config.characterId === characterId);
}

export function getAllCharacters(): CharacterConfig[] {
    return [...CharacterConfigs];
}

export function getRandomCharacters(count: number): CharacterConfig[] {
    return Utils.randomPickMultiple(CharacterConfigs, count);
}

export function createCharacter(characterId: string): ICharacter {
    const config = getCharacterConfig(characterId);
    if (!config) {
        throw new Error(`Unknown character id: ${characterId}`);
    }

    const skillImpl = SkillImplementations.instance;
    const skills: ISkill[] = config.skills.map(skillConfig => 
        skillImpl.createSkill(
            skillConfig.skillId,
            skillConfig.skillName,
            skillConfig.triggerType,
            skillConfig.triggerPhase,
            skillConfig.description
        )
    );

    return {
        characterId: config.characterId,
        characterName: config.characterName,
        hpMax: config.hpMax,
        skills: skills,
        avatarPath: config.avatarPath,
        portraitPath: config.portraitPath
    };
}
