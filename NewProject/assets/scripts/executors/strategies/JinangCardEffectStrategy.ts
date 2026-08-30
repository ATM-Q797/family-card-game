import { CardEffectStrategy } from './CardEffectStrategy';
import { ICard, IPlayer } from '../../data/Interfaces';
import { JinangCardSubType, CardLocation } from '../../data/Enums';
import { DamageCalculator } from '../../services/DamageCalculator';
import { CardMovementService } from '../../services/CardMovementService';
import { DataManager } from '../../managers/DataManager';

export class JinangCardEffectStrategy implements CardEffectStrategy {
    private damageCalculator: DamageCalculator;
    private cardMovementService: CardMovementService;
    private dataManager: DataManager;

    constructor(
        damageCalculator: DamageCalculator,
        cardMovementService: CardMovementService,
        dataManager: DataManager
    ) {
        this.damageCalculator = damageCalculator;
        this.cardMovementService = cardMovementService;
        this.dataManager = dataManager;
    }

    execute(card: ICard, user: IPlayer, targets: IPlayer[]): void {
        console.log('锦囊牌效果:', card.cardName);
        const gameState = this.dataManager.getGameState();
        if (!gameState) return;

        switch (card.subType) {
            case JinangCardSubType.NAN_MAN_RU_QIN:
                this.executeNanManRuQin(user, gameState.players);
                break;

            case JinangCardSubType.WAN_JIAN_QI_FA:
                this.executeWanJianQiFa(user, gameState.players);
                break;

            case JinangCardSubType.TAO_YUAN_JIE_YI:
                this.executeTaoYuanJieYi(gameState.players);
                break;

            case JinangCardSubType.WU_GU_FENG_DENG:
                this.executeWuGuFengDeng(user, gameState.players);
                break;

            case JinangCardSubType.WU_ZHONG_SHENG_YOU:
                this.executeWuZhongShengYou(user);
                break;

            case JinangCardSubType.SHUN_SHOU_QIAN_YANG:
                this.executeShunShouQianYang(user, targets);
                break;

            case JinangCardSubType.GUO_HE_CHAI_QIAO:
                this.executeGuoHeChaiQiao(user, targets);
                break;

            case JinangCardSubType.WU_XIE_KE_JI:
                console.log(`${user.playerName} 使用了无懈可击`);
                break;

            case JinangCardSubType.LE_BU_SI_SHU:
                this.executeLeBuSiShu(user, targets);
                break;

            case JinangCardSubType.BING_LIANG_CUN_DUAN:
                this.executeBingLiangCunDuan(user, targets);
                break;

            case JinangCardSubType.SHAN_DIAN:
                this.executeShanDian(user);
                break;
        }
    }

    private executeNanManRuQin(user: IPlayer, players: IPlayer[]): void {
        console.log(`${user.playerName} 使用了南蛮入侵`);
        players.forEach(target => {
            if (target.alive && target.playerId !== user.playerId) {
                console.log(`${target.playerName} 需要打出杀，否则受到1点伤害`);
                this.damageCalculator.dealDamage(target, 1, user);
            }
        });
    }

    private executeWanJianQiFa(user: IPlayer, players: IPlayer[]): void {
        console.log(`${user.playerName} 使用了万箭齐发`);
        players.forEach(target => {
            if (target.alive && target.playerId !== user.playerId) {
                console.log(`${target.playerName} 需要打出闪，否则受到1点伤害`);
                this.damageCalculator.dealDamage(target, 1, user);
            }
        });
    }

    private executeTaoYuanJieYi(players: IPlayer[]): void {
        console.log(`${players[0]?.playerName || '某玩家'} 使用了桃园结义`);
        players.forEach(target => {
            if (target.alive && target.hpCurrent < target.hpMax) {
                this.damageCalculator.healPlayer(target, 1);
            }
        });
    }

    private executeWuGuFengDeng(user: IPlayer, players: IPlayer[]): void {
        console.log(`${user.playerName} 使用了五谷丰登`);
        const alivePlayers = players.filter(p => p.alive);
        alivePlayers.forEach((target) => {
            if (target.handCards.length < 20) {
                const drawnCard = this.dataManager.drawCard(target.playerId);
                if (drawnCard) {
                    console.log(`${target.playerName} 从五谷丰登获得了 ${drawnCard.cardName}`);
                }
            }
        });
    }

    private executeWuZhongShengYou(user: IPlayer): void {
        console.log(`${user.playerName} 使用了无中生有，摸两张牌`);
        for (let i = 0; i < 2; i++) {
            if (user.handCards.length < 20) {
                this.dataManager.drawCard(user.playerId);
            }
        }
    }

    private executeShunShouQianYang(user: IPlayer, targets: IPlayer[]): void {
        console.log(`${user.playerName} 使用了顺手牵羊`);
        if (targets.length > 0) {
            const target = targets[0];
            const cardToSteal = this.cardMovementService.getRandomCardFromPlayer(target);
            if (cardToSteal) {
                console.log(`${user.playerName} 从 ${target.playerName} 处获得了 ${cardToSteal.cardName}`);
                this.cardMovementService.moveCard(cardToSteal, target, user, CardLocation.HAND);
            }
        }
    }

    private executeGuoHeChaiQiao(user: IPlayer, targets: IPlayer[]): void {
        console.log(`${user.playerName} 使用了过河拆桥`);
        if (targets.length > 0) {
            const target = targets[0];
            const cardToDiscard = this.cardMovementService.getRandomCardFromPlayer(target);
            if (cardToDiscard) {
                console.log(`${user.playerName} 弃置了 ${target.playerName} 的 ${cardToDiscard.cardName}`);
                this.cardMovementService.discardCardFromPlayer(cardToDiscard, target);
            }
        }
    }

    private executeLeBuSiShu(user: IPlayer, targets: IPlayer[]): void {
        console.log(`${user.playerName} 使用了乐不思蜀`);
        if (targets.length > 0) {
            const target = targets[0];
            console.log(`${target.playerName} 被放置了乐不思蜀`);
            target.judgeCards.push(target.judgeCards.length > 0 ? target.judgeCards[0] : user.judgeCards[0]);
        }
    }

    private executeBingLiangCunDuan(user: IPlayer, targets: IPlayer[]): void {
        console.log(`${user.playerName} 使用了兵粮寸断`);
        if (targets.length > 0) {
            const target = targets[0];
            console.log(`${target.playerName} 被放置了兵粮寸断`);
            target.judgeCards.push(target.judgeCards.length > 0 ? target.judgeCards[0] : user.judgeCards[0]);
        }
    }

    private executeShanDian(user: IPlayer): void {
        console.log(`${user.playerName} 使用了闪电`);
        console.log(`${user.playerName} 被放置了闪电`);
        user.judgeCards.push(user.judgeCards.length > 0 ? user.judgeCards[0] : null);
    }
}
