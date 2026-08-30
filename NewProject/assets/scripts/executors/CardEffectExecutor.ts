import { ICard, IPlayer } from '../data/Interfaces';
import { CardType } from '../data/Enums';
import { CardEffectStrategy } from './strategies/CardEffectStrategy';
import { BasicCardEffectStrategy } from './strategies/BasicCardEffectStrategy';
import { JinangCardEffectStrategy } from './strategies/JinangCardEffectStrategy';
import { EquipmentCardEffectStrategy } from './strategies/EquipmentCardEffectStrategy';
import { DamageCalculator } from '../services/DamageCalculator';
import { CardMovementService } from '../services/CardMovementService';
import { DataManager } from '../managers/DataManager';

export class CardEffectExecutor {
    private strategies: Map<CardType, CardEffectStrategy>;

    constructor(
        damageCalculator: DamageCalculator,
        cardMovementService: CardMovementService,
        dataManager: DataManager
    ) {
        this.strategies = new Map();
        
        const basicCardStrategy = new BasicCardEffectStrategy(damageCalculator);
        const jinangCardStrategy = new JinangCardEffectStrategy(
            damageCalculator,
            cardMovementService,
            dataManager
        );
        const equipmentCardStrategy = new EquipmentCardEffectStrategy(
            cardMovementService
        );

        this.strategies.set(CardType.BASIC, basicCardStrategy);
        this.strategies.set(CardType.JINANG, jinangCardStrategy);
        this.strategies.set(CardType.EQUIPMENT, equipmentCardStrategy);
    }

    execute(card: ICard, user: IPlayer, targets: IPlayer[]): void {
        console.log('=== CardEffectExecutor.execute 开始 ===');
        console.log('卡牌:', card.cardName);
        console.log('使用者:', user.playerName);
        console.log('目标:', targets.map(t => t.playerName));
        
        const strategy = this.strategies.get(card.cardType);
        if (strategy) {
            strategy.execute(card, user, targets);
        } else {
            console.log('✗ 未找到卡牌效果策略');
        }
        
        console.log('=== CardEffectExecutor.execute 完成 ===');
    }
}
