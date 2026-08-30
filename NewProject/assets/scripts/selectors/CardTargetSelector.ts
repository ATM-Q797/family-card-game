import { ICard, IPlayer } from '../data/Interfaces';
import { CardType, BasicCardSubType, JinangCardSubType } from '../data/Enums';

export class CardTargetSelector {
    getValidTargets(card: ICard, currentPlayer: IPlayer, allPlayers: IPlayer[]): IPlayer[] {
        if (!currentPlayer || !allPlayers) return [];

        switch (card.cardType) {
            case CardType.BASIC:
                return this.getBasicCardTargets(card, currentPlayer, allPlayers);
            case CardType.JINANG:
                return this.getJinangCardTargets(card, currentPlayer, allPlayers);
            case CardType.EQUIPMENT:
                return [];
            default:
                return [];
        }
    }

    private getBasicCardTargets(card: ICard, currentPlayer: IPlayer, allPlayers: IPlayer[]): IPlayer[] {
        switch (card.subType) {
            case BasicCardSubType.SHA:
                return this.filterAliveOpponents(currentPlayer, allPlayers);
            case BasicCardSubType.TAO:
                return [];
            default:
                return [];
        }
    }

    private getJinangCardTargets(card: ICard, currentPlayer: IPlayer, allPlayers: IPlayer[]): IPlayer[] {
        const singleTargetCards = [
            JinangCardSubType.SHUN_SHOU_QIAN_YANG,
            JinangCardSubType.GUO_HE_CHAI_QIAO,
            JinangCardSubType.LE_BU_SI_SHU,
            JinangCardSubType.BING_LIANG_CUN_DUAN
        ];

        if (singleTargetCards.includes(card.subType as JinangCardSubType)) {
            return this.filterAliveOpponents(currentPlayer, allPlayers);
        }

        return [];
    }

    private filterAliveOpponents(currentPlayer: IPlayer, allPlayers: IPlayer[]): IPlayer[] {
        return allPlayers.filter(p => 
            p.alive && 
            p.playerId !== currentPlayer.playerId
        );
    }
}
