import { CardEffectStrategy } from './CardEffectStrategy';
import { ICard, IPlayer } from '../../data/Interfaces';
import { BasicCardSubType } from '../../data/Enums';
import { DamageCalculator } from '../../services/DamageCalculator';

export class BasicCardEffectStrategy implements CardEffectStrategy {
    private damageCalculator: DamageCalculator;

    constructor(damageCalculator: DamageCalculator) {
        this.damageCalculator = damageCalculator;
    }

    execute(card: ICard, user: IPlayer, targets: IPlayer[]): void {
        switch (card.subType) {
            case BasicCardSubType.SHA:
                this.executeSha(user, targets);
                break;
            case BasicCardSubType.TAO:
                this.executeTao(user);
                break;
            case BasicCardSubType.SHAN:
                break;
        }
    }

    private executeSha(user: IPlayer, targets: IPlayer[]): void {
        user.shaUsedCount++;
        console.log(`${user.playerName} 对 ${targets.map(p => p.playerName).join(', ')} 使用了杀`);
        targets.forEach(target => {
            this.damageCalculator.dealDamage(target, 1, user);
        });
    }

    private executeTao(user: IPlayer): void {
        console.log(`${user.playerName} 使用了桃`);
        this.damageCalculator.healPlayer(user, 1);
    }
}
