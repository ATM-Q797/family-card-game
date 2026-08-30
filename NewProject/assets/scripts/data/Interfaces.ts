import { 
    IdentityType, 
    CampType, 
    CardType, 
    BasicCardSubType, 
    JinangCardSubType, 
    EquipmentCardSubType,
    CardSuit,
    CardLocation,
    TurnPhase,
    SkillTriggerType,
    SkillPhase
} from './Enums';

export interface IIdentity {
    identityType: IdentityType;
    campType: CampType;
    visible: boolean;
}

export interface ISkill {
    skillId: string;
    skillName: string;
    triggerType: SkillTriggerType;
    triggerPhase: SkillPhase[];
    description: string;
    canTrigger: (context: any) => boolean;
    execute: (context: any) => void;
}

export interface ICharacter {
    characterId: string;
    characterName: string;
    hpMax: number;
    skills: ISkill[];
    avatarPath?: string;
    portraitPath?: string;
}

export interface ICard {
    cardId: string;
    cardName: string;
    cardType: CardType;
    subType: BasicCardSubType | JinangCardSubType | EquipmentCardSubType;
    suit: CardSuit;
    number: string;
    effectDesc: string;
    location: CardLocation;
    ownerPlayerId?: string;
    useLimit: number;
    cardImagePath?: string;
    canUse: (context: any) => boolean;
    execute: (context: any) => void;
}

export interface IPlayer {
    playerId: string;
    playerName: string;
    identity: IIdentity;
    character: ICharacter;
    hpCurrent: number;
    hpMax: number;
    alive: boolean;
    handCards: ICard[];
    equipmentCards: ICard[];
    judgeCards: ICard[];
    isLord: boolean;
    position: number;
    kills: number;
    cardUsedCount: number;
    shaUsedCount: number;
}

export interface IGameState {
    gameId: string;
    players: IPlayer[];
    deckCards: ICard[];
    discardCards: ICard[];
    currentPlayerId: string;
    currentTurnPhase: TurnPhase;
    turnNumber: number;
    gameStarted: boolean;
    gameEnded: boolean;
    winnerCamp?: CampType;
}
