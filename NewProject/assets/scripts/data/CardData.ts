import { ICard } from './Interfaces';
import { 
    CardType, 
    BasicCardSubType, 
    JinangCardSubType, 
    EquipmentCardSubType,
    CardSuit,
    CardLocation
} from './Enums';
import { Utils } from '../utils/Utils';

export interface CardConfig {
    cardId: string;
    cardName: string;
    cardType: CardType;
    subType: BasicCardSubType | JinangCardSubType | EquipmentCardSubType;
    suit: CardSuit;
    number: string;
    effectDesc: string;
    useLimit: number;
    cardImagePath?: string;
}

export const CardConfigs: CardConfig[] = [];

function addBasicCard(
    cardId: string,
    cardName: string,
    subType: BasicCardSubType,
    suit: CardSuit,
    number: string,
    effectDesc: string,
    useLimit: number = 0
) {
    CardConfigs.push({
        cardId,
        cardName,
        cardType: CardType.BASIC,
        subType,
        suit,
        number,
        effectDesc,
        useLimit
    });
}

function addJinangCard(
    cardId: string,
    cardName: string,
    subType: JinangCardSubType,
    suit: CardSuit,
    number: string,
    effectDesc: string,
    useLimit: number = 0
) {
    CardConfigs.push({
        cardId,
        cardName,
        cardType: CardType.JINANG,
        subType,
        suit,
        number,
        effectDesc,
        useLimit
    });
}

function addEquipmentCard(
    cardId: string,
    cardName: string,
    subType: EquipmentCardSubType,
    suit: CardSuit,
    number: string,
    effectDesc: string,
    useLimit: number = 0
) {
    CardConfigs.push({
        cardId,
        cardName,
        cardType: CardType.EQUIPMENT,
        subType,
        suit,
        number,
        effectDesc,
        useLimit
    });
}

const jinangConfig = [
    { name: '南蛮入侵', subType: JinangCardSubType.NAN_MAN_RU_QIN, desc: '出牌阶段，对除你以外的所有角色使用，目标需打出【杀】，否则受到1点伤害', count: 3 },
    { name: '万箭齐发', subType: JinangCardSubType.WAN_JIAN_QI_FA, desc: '出牌阶段，对除你以外的所有角色使用，目标需打出【闪】，否则受到1点伤害', count: 3 },
    { name: '桃园结义', subType: JinangCardSubType.TAO_YUAN_JIE_YI, desc: '出牌阶段，对所有角色使用，目标回复1点血量', count: 1 },
    { name: '五谷丰登', subType: JinangCardSubType.WU_GU_FENG_DENG, desc: '出牌阶段，亮出牌堆顶X张牌（X为存活角色数），每名存活角色选择获得其中一张', count: 2 },
    { name: '无中生有', subType: JinangCardSubType.WU_ZHONG_SHENG_YOU, desc: '出牌阶段，对你自己使用，摸两张牌', count: 4 },
    { name: '顺手牵羊', subType: JinangCardSubType.SHUN_SHOU_QIAN_YANG, desc: '出牌阶段，对距离1以内的一名角色使用，获得其一张牌', count: 5 },
    { name: '过河拆桥', subType: JinangCardSubType.GUO_HE_CHAI_QIAO, desc: '出牌阶段，对一名角色使用，弃置其一张牌', count: 6 },
    { name: '无懈可击', subType: JinangCardSubType.WU_XIE_KE_JI, desc: '在锦囊牌生效前，抵消该锦囊牌对你的效果', count: 6 },
    { name: '乐不思蜀', subType: JinangCardSubType.LE_BU_SI_SHU, desc: '出牌阶段，对一名其他角色使用，将其横置，该角色下个回合判定阶段进行判定，若不为红桃，跳过出牌阶段', count: 3 },
    { name: '兵粮寸断', subType: JinangCardSubType.BING_LIANG_CUN_DUAN, desc: '出牌阶段，对距离1以内的一名其他角色使用，将其横置，该角色下个回合判定阶段进行判定，若不为草花，跳过摸牌阶段', count: 2 },
    { name: '闪电', subType: JinangCardSubType.SHAN_DIAN, desc: '出牌阶段，对你自己使用，将其横置，该角色下个回合判定阶段进行判定，若为黑桃2-9，受到3点伤害，否则传递给下家', count: 2 }
];

const weaponConfig = [
    { name: '诸葛连弩', subType: EquipmentCardSubType.ZHU_GE_LIAN_NU, desc: '攻击范围1，出牌阶段你可以使用任意数量的【杀】' },
    { name: '青釭剑', subType: EquipmentCardSubType.QING_GANG_JIAN, desc: '攻击范围2，当你使用【杀】指定目标后，无视其防具' },
    { name: '雌雄双股剑', subType: EquipmentCardSubType.CI_XIONG_SHUANG_GU_JIAN, desc: '攻击范围2，当你使用【杀】指定异性目标后，目标需选择弃置一张手牌或让你摸一张牌' },
    { name: '青龙偃月刀', subType: EquipmentCardSubType.QING_LONG_YAN_YUE_DAO, desc: '攻击范围3，当你使用的【杀】被目标【闪】抵消后，你可以对其再使用一张【杀】' },
    { name: '丈八蛇矛', subType: EquipmentCardSubType.ZHANG_BA_SHE_MAO, desc: '攻击范围3，你可以将两张手牌当【杀】使用或打出' },
    { name: '贯石斧', subType: EquipmentCardSubType.GUAN_SHI_FU, desc: '攻击范围3，当你使用的【杀】被目标【闪】抵消后，你可以弃置两张牌，令此【杀】依然造成伤害' },
    { name: '方天画戟', subType: EquipmentCardSubType.FANG_TIAN_HUA_JI, desc: '攻击范围4，当你使用的【杀】是你的最后一张手牌时，你可以额外选择至多两个目标' },
    { name: '麒麟弓', subType: EquipmentCardSubType.QI_LIN_GONG, desc: '攻击范围5，当你使用【杀】对目标造成伤害后，你可以弃置其装备区里的一匹马' },
    { name: '寒冰剑', subType: EquipmentCardSubType.HAN_BING_JIAN, desc: '攻击范围2，当你使用【杀】对目标造成伤害时，你可以防止此伤害，改为弃置其两张牌' },
    { name: '古锭刀', subType: EquipmentCardSubType.GU_DING_DAO, desc: '攻击范围2，当你使用【杀】对没有手牌的目标造成伤害时，此伤害+1' }
];

const armorConfig = [
    { name: '八卦阵', subType: EquipmentCardSubType.BA_GUA_ZHEN, desc: '当你需要使用或打出【闪】时，你可以进行判定，若为红色，视为你使用或打出了一张【闪】' },
    { name: '仁王盾', subType: EquipmentCardSubType.REN_WANG_DUN, desc: '黑色【杀】对你无效' },
    { name: '藤甲', subType: EquipmentCardSubType.TENG_JIA, desc: '【南蛮入侵】、【万箭齐发】和普通【杀】对你无效；当你受到火焰伤害时，此伤害+1' },
    { name: '白银狮子', subType: EquipmentCardSubType.BAI_YIN_SHI_ZI, desc: '当你受到伤害时，最多承受1点伤害；当你失去装备区里的白银狮子时，你回复1点血量' }
];

const defensiveHorseConfig = [
    { name: '的卢', subType: EquipmentCardSubType.DEFENSIVE_HORSE, desc: '+1马，其他角色计算与你的距离时+1' },
    { name: '绝影', subType: EquipmentCardSubType.DEFENSIVE_HORSE, desc: '+1马，其他角色计算与你的距离时+1' },
    { name: '爪黄飞电', subType: EquipmentCardSubType.DEFENSIVE_HORSE, desc: '+1马，其他角色计算与你的距离时+1' }
];

const offensiveHorseConfig = [
    { name: '赤兔', subType: EquipmentCardSubType.OFFENSIVE_HORSE, desc: '-1马，你计算与其他角色的距离时-1' },
    { name: '紫骍', subType: EquipmentCardSubType.OFFENSIVE_HORSE, desc: '-1马，你计算与其他角色的距离时-1' },
    { name: '大宛', subType: EquipmentCardSubType.OFFENSIVE_HORSE, desc: '-1马，你计算与其他角色的距离时-1' }
];

export function initializeCardData() {
    if (CardConfigs.length > 0) return;

    const suits = [CardSuit.SPADE, CardSuit.HEART, CardSuit.CLUB, CardSuit.DIAMOND];
    const numbers = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

    let cardIndex = 1;
    let configIndex = 0;

    for (let i = 0; i < 30; i++) {
        const suit = suits[i % 4];
        const number = numbers[i % 13];
        addBasicCard(
            `sha_${cardIndex++}`,
            '杀',
            BasicCardSubType.SHA,
            suit,
            number,
            '出牌阶段，对你攻击范围内的一名角色使用，造成1点伤害',
            1
        );
    }

    for (let i = 0; i < 15; i++) {
        const suit = suits[i % 4];
        const number = numbers[i % 13];
        addBasicCard(
            `shan_${cardIndex++}`,
            '闪',
            BasicCardSubType.SHAN,
            suit,
            number,
            '当你成为【杀】的目标时，可以抵消此【杀】',
            0
        );
    }

    for (let i = 0; i < 8; i++) {
        const suit = suits[i % 4];
        const number = numbers[i % 13];
        addBasicCard(
            `tao_${cardIndex++}`,
            '桃',
            BasicCardSubType.TAO,
            suit,
            number,
            '出牌阶段或当一名角色处于濒死状态时，回复1点血量',
            0
        );
    }

    configIndex = 0;
    for (const config of jinangConfig) {
        for (let i = 0; i < config.count; i++) {
            const suit = suits[configIndex % 4];
            const number = numbers[configIndex % 13];
            addJinangCard(
                `jinang_${cardIndex++}`,
                config.name,
                config.subType,
                suit,
                number,
                config.desc,
                0
            );
            configIndex++;
        }
    }

    configIndex = 0;
    for (const config of weaponConfig) {
        const suit = suits[configIndex % 4];
        const number = numbers[configIndex % 13];
        addEquipmentCard(
            `weapon_${cardIndex++}`,
            config.name,
            config.subType,
            suit,
            number,
            config.desc,
            0
        );
        configIndex++;
    }

    configIndex = 0;
    for (const config of armorConfig) {
        const suit = suits[configIndex % 4];
        const number = numbers[configIndex % 13];
        addEquipmentCard(
            `armor_${cardIndex++}`,
            config.name,
            config.subType,
            suit,
            number,
            config.desc,
            0
        );
        configIndex++;
    }

    configIndex = 0;
    for (const config of defensiveHorseConfig) {
        const suit = suits[configIndex % 4];
        const number = numbers[configIndex % 13];
        addEquipmentCard(
            `defensive_horse_${cardIndex++}`,
            config.name,
            config.subType,
            suit,
            number,
            config.desc,
            0
        );
        configIndex++;
    }

    for (const config of offensiveHorseConfig) {
        const suit = suits[configIndex % 4];
        const number = numbers[configIndex % 13];
        addEquipmentCard(
            `offensive_horse_${cardIndex++}`,
            config.name,
            config.subType,
            suit,
            number,
            config.desc,
            0
        );
        configIndex++;
    }
}

export function getCardConfig(cardId: string): CardConfig | undefined {
    return CardConfigs.find(config => config.cardId === cardId);
}

export function getAllCards(): CardConfig[] {
    initializeCardData();
    return [...CardConfigs];
}

export function getShuffledDeck(): CardConfig[] {
    initializeCardData();
    return Utils.shuffle([...CardConfigs]);
}

export function createCard(config: CardConfig): ICard {
    return {
        cardId: config.cardId,
        cardName: config.cardName,
        cardType: config.cardType,
        subType: config.subType,
        suit: config.suit,
        number: config.number,
        effectDesc: config.effectDesc,
        location: CardLocation.DECK,
        ownerPlayerId: undefined,
        useLimit: config.useLimit,
        cardImagePath: config.cardImagePath,
        canUse: (context: any) => {
            return true;
        },
        execute: (context: any) => {
            console.log(`Executing card: ${config.cardName}`);
        }
    };
}

export function createFullDeck(): ICard[] {
    initializeCardData();
    return CardConfigs.map(config => createCard(config));
}

export function createShuffledDeck(): ICard[] {
    initializeCardData();
    const shuffledConfigs = Utils.shuffle([...CardConfigs]);
    return shuffledConfigs.map(config => createCard(config));
}
