import { ICard, IPlayer } from '../data/Interfaces';
import { CardLocation } from '../data/Enums';
import { DataManager } from '../managers/DataManager';
import { EventManager, GameEvent } from '../utils/EventManager';

export class CardMovementService {
    private dataManager: DataManager;
    private eventManager: EventManager;

    constructor(dataManager: DataManager, eventManager: EventManager) {
        this.dataManager = dataManager;
        this.eventManager = eventManager;
    }

    moveCard(card: ICard, fromPlayer: IPlayer, toPlayer: IPlayer, newLocation: CardLocation): void {
        this.removeCardFromPlayer(card, fromPlayer);
        this.addCardToPlayer(card, toPlayer, newLocation);
        this.notifyCardMovement(fromPlayer, toPlayer);
    }

    discardCardFromPlayer(card: ICard, player: IPlayer): void {
        this.removeCardFromPlayer(card, player);
        this.dataManager.discardCard(card);
        this.notifyCardMovement(player, player);
    }

    getRandomCardFromPlayer(player: IPlayer): ICard | null {
        const allCards = [...player.handCards, ...player.equipmentCards, ...player.judgeCards];
        if (allCards.length === 0) return null;
        return allCards[Math.floor(Math.random() * allCards.length)];
    }

    private removeCardFromPlayer(card: ICard, player: IPlayer): void {
        const handIndex = player.handCards.findIndex(c => c.cardId === card.cardId);
        if (handIndex !== -1) {
            player.handCards.splice(handIndex, 1);
            return;
        }

        const equipIndex = player.equipmentCards.findIndex(c => c.cardId === card.cardId);
        if (equipIndex !== -1) {
            player.equipmentCards.splice(equipIndex, 1);
            return;
        }

        const judgeIndex = player.judgeCards.findIndex(c => c.cardId === card.cardId);
        if (judgeIndex !== -1) {
            player.judgeCards.splice(judgeIndex, 1);
            return;
        }
    }

    private addCardToPlayer(card: ICard, player: IPlayer, location: CardLocation): void {
        card.location = location;
        card.ownerPlayerId = player.playerId;

        switch (location) {
            case CardLocation.HAND:
                player.handCards.push(card);
                break;
            case CardLocation.EQUIPMENT:
                player.equipmentCards.push(card);
                break;
            case CardLocation.JUDGE:
                player.judgeCards.push(card);
                break;
        }
    }

    private notifyCardMovement(fromPlayer: IPlayer, toPlayer: IPlayer): void {
        this.eventManager.emit(GameEvent.HAND_CARDS_UPDATED, fromPlayer.playerId);
        if (fromPlayer.playerId !== toPlayer.playerId) {
            this.eventManager.emit(GameEvent.HAND_CARDS_UPDATED, toPlayer.playerId);
        }
    }
}
