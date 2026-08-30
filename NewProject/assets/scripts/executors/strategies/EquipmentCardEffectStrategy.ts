import { CardEffectStrategy } from './CardEffectStrategy';
import { ICard, IPlayer } from '../../data/Interfaces';
import { CardLocation } from '../../data/Enums';
import { CardMovementService } from '../../services/CardMovementService';
import { EquipmentTypeManager } from '../../managers/EquipmentTypeManager';

export class EquipmentCardEffectStrategy implements CardEffectStrategy {
    private cardMovementService: CardMovementService;
    private equipmentTypeManager: EquipmentTypeManager;

    constructor(
        cardMovementService: CardMovementService,
        equipmentTypeManager: EquipmentTypeManager
    ) {
        this.cardMovementService = cardMovementService;
        this.equipmentTypeManager = equipmentTypeManager;
    }

    execute(card: ICard, user: IPlayer, targets: IPlayer[]): void {
        console.log('装备牌效果:', card.cardName);

        const sameTypeEquipment = user.equipmentCards.find(ec => 
            this.equipmentTypeManager.isSameEquipmentType(ec, card)
        );

        if (sameTypeEquipment) {
            console.log(`${user.playerName} 替换了 ${sameTypeEquipment.cardName} 为 ${card.cardName}`);
            this.cardMovementService.discardCardFromPlayer(sameTypeEquipment, user);
        }

        console.log(`${user.playerName} 装备了 ${card.cardName}`);
        card.location = CardLocation.EQUIPMENT;
        user.equipmentCards.push(card);
    }
}
