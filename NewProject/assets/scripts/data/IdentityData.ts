import { IdentityType, CampType } from './Enums';
import { IIdentity } from './Interfaces';

export interface IdentityConfig {
    identityType: IdentityType;
    campType: CampType;
    name: string;
    description: string;
    count: number;
    winCondition: string;
}

export const IdentityConfigs: IdentityConfig[] = [
    {
        identityType: IdentityType.LORD,
        campType: CampType.LOYALIST,
        name: '主公',
        description: '保护好自己，与忠臣一起消灭反贼和内奸',
        count: 1,
        winCondition: '所有反贼和内奸死亡'
    },
    {
        identityType: IdentityType.LOYALIST,
        campType: CampType.LOYALIST,
        name: '忠臣',
        description: '保护主公，协助主公消灭反贼和内奸',
        count: 3,
        winCondition: '主公存活，所有反贼和内奸死亡'
    },
    {
        identityType: IdentityType.REBEL,
        campType: CampType.REBEL,
        name: '反贼',
        description: '杀死主公即可获得胜利',
        count: 4,
        winCondition: '主公死亡'
    },
    {
        identityType: IdentityType.SPY,
        campType: CampType.NEUTRAL,
        name: '内奸',
        description: '消灭所有人，最后与主公单挑并获胜',
        count: 2,
        winCondition: '所有反贼、忠臣死亡，只剩主公和内奸，内奸杀死主公'
    }
];

export function getIdentityConfig(identityType: IdentityType): IdentityConfig | undefined {
    return IdentityConfigs.find(config => config.identityType === identityType);
}

export function createIdentity(identityType: IdentityType, visible: boolean = false): IIdentity {
    const config = getIdentityConfig(identityType);
    if (!config) {
        throw new Error(`Unknown identity type: ${identityType}`);
    }
    return {
        identityType: config.identityType,
        campType: config.campType,
        visible: visible
    };
}

export function getIdentityCountForPlayerCount(playerCount: number): { type: IdentityType, count: number }[] {
    const result: { type: IdentityType, count: number }[] = [];
    
    result.push({ type: IdentityType.LORD, count: 1 });
    
    let loyalistCount: number;
    let rebelCount: number;
    let spyCount: number;
    
    switch (playerCount) {
        case 4:
            loyalistCount = 1;
            rebelCount = 1;
            spyCount = 1;
            break;
        case 5:
            loyalistCount = 1;
            rebelCount = 2;
            spyCount = 1;
            break;
        case 6:
            loyalistCount = 1;
            rebelCount = 3;
            spyCount = 1;
            break;
        case 7:
            loyalistCount = 2;
            rebelCount = 3;
            spyCount = 1;
            break;
        case 8:
            loyalistCount = 2;
            rebelCount = 4;
            spyCount = 1;
            break;
        case 9:
            loyalistCount = 3;
            rebelCount = 4;
            spyCount = 1;
            break;
        case 10:
            loyalistCount = 3;
            rebelCount = 4;
            spyCount = 2;
            break;
        default:
            loyalistCount = Math.max(1, Math.floor((playerCount - 2) / 2));
            rebelCount = Math.max(1, Math.floor((playerCount - 1) / 2));
            spyCount = playerCount - 1 - loyalistCount - rebelCount;
    }
    
    if (loyalistCount > 0) {
        result.push({ type: IdentityType.LOYALIST, count: loyalistCount });
    }
    if (rebelCount > 0) {
        result.push({ type: IdentityType.REBEL, count: rebelCount });
    }
    if (spyCount > 0) {
        result.push({ type: IdentityType.SPY, count: spyCount });
    }
    
    return result;
}
