import { ICard } from '../data/Interfaces';
import { EquipmentCardSubType } from '../data/Enums';

export class EquipmentTypeManager {
    private static readonly WEAPON_TYPES: EquipmentCardSubType[] = [
        EquipmentCardSubType.WEAPON,
        EquipmentCardSubType.ZHU_GE_LIAN_NU,
        EquipmentCardSubType.QING_GANG_JIAN,
        EquipmentCardSubType.CI_XIONG_SHUANG_GU_JIAN,
        EquipmentCardSubType.QING_LONG_YAN_YUE_DAO,
        EquipmentCardSubType.ZHANG_BA_SHE_MAO,
        EquipmentCardSubType.GUAN_SHI_FU,
        EquipmentCardSubType.FANG_TIAN_HUA_JI,
        EquipmentCardSubType.QI_LIN_GONG,
        EquipmentCardSubType.HAN_BING_JIAN,
        EquipmentCardSubType.GU_DING_DAO
    ];

    private static readonly ARMOR_TYPES: EquipmentCardSubType[] = [
        EquipmentCardSubType.ARMOR,
        EquipmentCardSubType.BA_GUA_ZHEN,
        EquipmentCardSubType.REN_WANG_DUN,
        EquipmentCardSubType.TENG_JIA,
        EquipmentCardSubType.BAI_YIN_SHI_ZI
    ];

    private static readonly DEFENSIVE_HORSE_TYPES: EquipmentCardSubType[] = [
        EquipmentCardSubType.DEFENSIVE_HORSE
    ];

    private static readonly OFFENSIVE_HORSE_TYPES: EquipmentCardSubType[] = [
        EquipmentCardSubType.OFFENSIVE_HORSE
    ];

    isSameEquipmentType(card1: ICard, card2: ICard): boolean {
        const type1 = card1.subType as EquipmentCardSubType;
        const type2 = card2.subType as EquipmentCardSubType;

        return (
            this.isSameType(type1, type2, EquipmentTypeManager.WEAPON_TYPES) ||
            this.isSameType(type1, type2, EquipmentTypeManager.ARMOR_TYPES) ||
            this.isSameType(type1, type2, EquipmentTypeManager.DEFENSIVE_HORSE_TYPES) ||
            this.isSameType(type1, type2, EquipmentTypeManager.OFFENSIVE_HORSE_TYPES)
        );
    }

    private isSameType(type1: EquipmentCardSubType, type2: EquipmentCardSubType, typeList: EquipmentCardSubType[]): boolean {
        return typeList.includes(type1) && typeList.includes(type2);
    }

    isWeapon(card: ICard): boolean {
        return EquipmentTypeManager.WEAPON_TYPES.includes(card.subType as EquipmentCardSubType);
    }

    isArmor(card: ICard): boolean {
        return EquipmentTypeManager.ARMOR_TYPES.includes(card.subType as EquipmentCardSubType);
    }

    isDefensiveHorse(card: ICard): boolean {
        return EquipmentTypeManager.DEFENSIVE_HORSE_TYPES.includes(card.subType as EquipmentCardSubType);
    }

    isOffensiveHorse(card: ICard): boolean {
        return EquipmentTypeManager.OFFENSIVE_HORSE_TYPES.includes(card.subType as EquipmentCardSubType);
    }
}
