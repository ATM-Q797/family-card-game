import { ICard, IPlayer } from '../data/Interfaces';
import { CardType, BasicCardSubType } from '../data/Enums';
import { DataManager } from '../managers/DataManager';
import { TurnManager } from '../managers/TurnManager';
import { TurnPhase } from '../data/Enums';

export class CardSelectionValidator {
    private dataManager: DataManager;
    private turnManager: TurnManager;

    constructor(dataManager: DataManager, turnManager: TurnManager) {
        this.dataManager = dataManager;
        this.turnManager = turnManager;
    }

    canSelectCard(card: ICard): boolean {
        const currentPlayer = this.dataManager.getCurrentPlayer();

        if (!currentPlayer) {
            console.log('✗ 当前玩家不存在');
            return false;
        }

        if (!this.turnManager.isCurrentPlayer(currentPlayer.playerId)) {
            console.log('✗ 不是当前玩家的回合');
            return false;
        }

        if (this.turnManager.getCurrentPhase() !== TurnPhase.PLAY) {
            console.log('✗ 不在出牌阶段，当前阶段:', this.turnManager.getCurrentPhase());
            return false;
        }

        if (card.ownerPlayerId !== currentPlayer.playerId) {
            console.log('✗ 这张牌不属于当前玩家');
            return false;
        }

        if (!this.canUseCard(card, currentPlayer)) {
            console.log('✗ 这张牌目前不能使用');
            return false;
        }

        console.log('✓ 卡牌可以选择');
        return true;
    }

    canUseCard(card: ICard, player: IPlayer): boolean {
        switch (card.cardType) {
            case CardType.BASIC:
                return this.canUseBasicCard(card, player);
            case CardType.JINANG:
                return true;
            case CardType.EQUIPMENT:
                return true;
            default:
                return false;
        }
    }

    canUseBasicCard(card: ICard, player: IPlayer): boolean {
        console.log('=== canUseBasicCard ===');
        console.log('卡牌类型:', card.subType);
        console.log('玩家:', player.playerName);
        
        switch (card.subType) {
            case BasicCardSubType.SHA:
                console.log('杀的已使用次数:', player.shaUsedCount);
                console.log('卡牌使用限制:', card.useLimit);
                if (card.useLimit > 0 && player.shaUsedCount >= card.useLimit) {
                    console.log('✗ 本回合已经使用过杀了（限制:', card.useLimit, '已用:', player.shaUsedCount, '）');
                    return false;
                }
                console.log('✓ 可以使用杀');
                return true;
            case BasicCardSubType.SHAN:
                console.log('✗ 闪不能主动使用');
                return false;
            case BasicCardSubType.TAO:
                console.log('当前血量:', player.hpCurrent, '/', player.hpMax);
                if (player.hpCurrent >= player.hpMax) {
                    console.log('✗ 血量已满，不需要使用桃');
                    return false;
                }
                console.log('✓ 可以使用桃');
                return true;
            default:
                console.log('✓ 默认可以使用');
                return true;
        }
    }
}
