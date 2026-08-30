export enum IdentityType {
    LORD = 'lord',
    LOYALIST = 'loyalist',
    REBEL = 'rebel',
    SPY = 'spy'
}

export enum CampType {
    LOYALIST = 'loyalist',
    REBEL = 'rebel',
    NEUTRAL = 'neutral'
}

export enum CardType {
    BASIC = 'basic',
    JINANG = 'jinang',
    EQUIPMENT = 'equipment'
}

export enum BasicCardSubType {
    SHA = 'sha',
    SHAN = 'shan',
    TAO = 'tao'
}

export enum JinangCardSubType {
    IMMEDIATE = 'immediate',
    DELAYED = 'delayed',
    NAN_MAN_RU_QIN = 'nan_man_ru_qin',
    WAN_JIAN_QI_FA = 'wan_jian_qi_fa',
    TAO_YUAN_JIE_YI = 'tao_yuan_jie_yi',
    WU_GU_FENG_DENG = 'wu_gu_feng_deng',
    WU_ZHONG_SHENG_YOU = 'wu_zhong_sheng_you',
    SHUN_SHOU_QIAN_YANG = 'shun_shou_qian_yang',
    GUO_HE_CHAI_QIAO = 'guo_he_chai_qiao',
    WU_XIE_KE_JI = 'wu_xie_ke_ji',
    LE_BU_SI_SHU = 'le_bu_si_shu',
    BING_LIANG_CUN_DUAN = 'bing_liang_cun_duan',
    SHAN_DIAN = 'shan_dian'
}

export enum EquipmentCardSubType {
    WEAPON = 'weapon',
    ARMOR = 'armor',
    MOUNT = 'mount',
    DEFENSIVE_HORSE = 'defensive_horse',
    OFFENSIVE_HORSE = 'offensive_horse',
    ZHU_GE_LIAN_NU = 'zhu_ge_lian_nu',
    QING_GANG_JIAN = 'qing_gang_jian',
    CI_XIONG_SHUANG_GU_JIAN = 'ci_xiong_shuang_gu_jian',
    QING_LONG_YAN_YUE_DAO = 'qing_long_yan_yue_dao',
    ZHANG_BA_SHE_MAO = 'zhang_ba_she_mao',
    GUAN_SHI_FU = 'guan_shi_fu',
    FANG_TIAN_HUA_JI = 'fang_tian_hua_ji',
    QI_LIN_GONG = 'qi_lin_gong',
    HAN_BING_JIAN = 'han_bing_jian',
    GU_DING_DAO = 'gu_ding_dao',
    BA_GUA_ZHEN = 'ba_gua_zhen',
    REN_WANG_DUN = 'ren_wang_dun',
    TENG_JIA = 'teng_jia',
    BAI_YIN_SHI_ZI = 'bai_yin_shi_zi'
}

export enum CardSuit {
    SPADE = 'spade',
    HEART = 'heart',
    CLUB = 'club',
    DIAMOND = 'diamond'
}

export enum CardLocation {
    DECK = 'deck',
    DISCARD = 'discard',
    HAND = 'hand',
    EQUIPMENT = 'equipment',
    JUDGE = 'judge',
    PROCESSING = 'processing'
}

export enum TurnPhase {
    PREPARE = 'prepare',
    JUDGE = 'judge',
    DRAW = 'draw',
    PLAY = 'play',
    DISCARD = 'discard',
    END = 'end'
}

export enum SkillTriggerType {
    ACTIVE = 'active',
    PASSIVE = 'passive'
}

export enum SkillPhase {
    PREPARE = 'prepare',
    JUDGE = 'judge',
    DRAW = 'draw',
    PLAY = 'play',
    DISCARD = 'discard',
    END = 'end',
    DYING = 'dying',
    DAMAGE = 'damage',
    USE_CARD = 'use_card',
    BECOME_TARGET = 'become_target'
}
