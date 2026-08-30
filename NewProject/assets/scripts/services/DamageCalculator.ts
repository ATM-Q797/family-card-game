import { IPlayer } from '../data/Interfaces';
import { EventManager, GameEvent } from '../utils/EventManager';

export class DamageCalculator {
    private eventManager: EventManager;

    constructor(eventManager: EventManager) {
        this.eventManager = eventManager;
    }

    dealDamage(target: IPlayer, damage: number, source: IPlayer): void {
        console.log('=== dealDamage ===');
        console.log('目标:', target.playerName);
        console.log('伤害来源:', source.playerName);
        console.log('伤害值:', damage);
        console.log('目标当前血量:', target.hpCurrent);

        const oldHp = target.hpCurrent;
        target.hpCurrent = Math.max(0, target.hpCurrent - damage);
        const actualDamage = oldHp - target.hpCurrent;

        console.log(`${target.playerName} 受到 ${actualDamage} 点伤害，剩余血量: ${target.hpCurrent}`);

        if (actualDamage > 0) {
            this.eventManager.emit(GameEvent.PLAYER_DAMAGED, { 
                player: target, 
                damage: actualDamage, 
                source: source 
            });
        }

        if (target.hpCurrent <= 0) {
            this.onPlayerDying(target, source);
        }
    }

    healPlayer(player: IPlayer, healAmount: number): void {
        const oldHp = player.hpCurrent;
        player.hpCurrent = Math.min(player.hpMax, player.hpCurrent + healAmount);
        const actualHeal = player.hpCurrent - oldHp;

        console.log(`${player.playerName} 回复 ${actualHeal} 点血量，当前血量: ${player.hpCurrent}`);

        if (actualHeal > 0) {
            this.eventManager.emit(GameEvent.PLAYER_HEALED, { 
                player: player, 
                healAmount: actualHeal 
            });
        }
    }

    private onPlayerDying(player: IPlayer, source: IPlayer): void {
        console.log(`${player.playerName} 进入濒死状态`);
        this.eventManager.emit(GameEvent.PLAYER_DYING, { player, source });
    }
}
