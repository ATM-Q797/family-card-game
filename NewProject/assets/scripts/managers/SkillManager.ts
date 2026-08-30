import { _decorator, Node, Component } from 'cc';
import { IPlayer, ICard, ISkill } from '../data/Interfaces';
import { SkillTriggerType, SkillPhase, TurnPhase, CardType, CardSuit, BasicCardSubType } from '../data/Enums';
import { EventManager, GameEvent } from '../utils/EventManager';
import { DataManager } from './DataManager';
import { TurnManager } from './TurnManager';

const { ccclass } = _decorator;

export interface SkillContext {
    player?: IPlayer;
    target?: IPlayer;
    card?: ICard;
    damage?: number;
    phase?: TurnPhase;
    [key: string]: any;
}

@ccclass('SkillManager')
export class SkillManager extends Component {
    private static _instance: SkillManager | null = null;

    public static get instance(): SkillManager {
        if (!this._instance) {
            const node = new Node('SkillManager');
            this._instance = node.addComponent(SkillManager);
        }
        return this._instance;
    }

    protected onLoad(): void {
        if (SkillManager._instance && SkillManager._instance !== this) {
            this.node.destroy();
            return;
        }
        SkillManager._instance = this;
        console.log('SkillManager initialized');
        this.setupEventListeners();
    }

    setupEventListeners() {
        EventManager.instance.on(GameEvent.PHASE_CHANGE, this.onPhaseChange.bind(this));
        EventManager.instance.on(GameEvent.CARD_USED, this.onCardUsed.bind(this));
        EventManager.instance.on(GameEvent.PLAYER_DAMAGED, this.onPlayerDamaged.bind(this));
    }

    onPhaseChange(data: any) {
        const { player, phase } = data;
        if (player && player.alive) {
            this.checkPhaseSkills(player, phase);
        }
    }

    onCardUsed(data: any) {
        const { card, playerId } = data;
        const dataManager = DataManager.instance;
        const player = dataManager.getPlayer(playerId);
        if (player && player.alive) {
            this.checkUseCardSkills(player, card);
        }
    }

    onPlayerDamaged(data: any) {
        const { player, damage, source } = data;
        if (player && player.alive) {
            this.checkDamageSkills(player, damage, source);
        }
    }

    checkPhaseSkills(player: IPlayer, phase: TurnPhase) {
        if (!player.character || !player.character.skills) return;
        
        const skillPhase = this.turnPhaseToSkillPhase(phase);
        console.log(`[SkillManager] 检查 ${player.playerName} ${phase} 阶段技能`);

        player.character.skills.forEach(skill => {
            if (skill.triggerPhase.includes(skillPhase)) {
                this.tryTriggerSkill(player, skill, { player, phase });
            }
        });
    }

    checkUseCardSkills(player: IPlayer, card: ICard) {
        if (!player.character || !player.character.skills) return;
        
        console.log(`[SkillManager] 检查 ${player.playerName} 使用卡牌技能`);

        player.character.skills.forEach(skill => {
            if (skill.triggerPhase.includes(SkillPhase.USE_CARD)) {
                this.tryTriggerSkill(player, skill, { player, card });
            }
        });
    }

    checkDamageSkills(player: IPlayer, damage: number, source: IPlayer | null) {
        if (!player.character || !player.character.skills) return;
        
        console.log(`[SkillManager] 检查 ${player.playerName} 受伤技能`);

        player.character.skills.forEach(skill => {
            if (skill.triggerPhase.includes(SkillPhase.DAMAGE)) {
                this.tryTriggerSkill(player, skill, { player, damage, source });
            }
        });
    }

    tryTriggerSkill(player: IPlayer, skill: ISkill, context: SkillContext) {
        try {
            if (skill.canTrigger(context)) {
                console.log(`[SkillManager] 触发技能: ${player.playerName} - ${skill.skillName}`);
                skill.execute(context);
            }
        } catch (error) {
            console.error(`[SkillManager] 技能执行错误: ${skill.skillName}`, error);
        }
    }

    turnPhaseToSkillPhase(turnPhase: TurnPhase): SkillPhase {
        switch (turnPhase) {
            case TurnPhase.PREPARE: return SkillPhase.PREPARE;
            case TurnPhase.JUDGE: return SkillPhase.JUDGE;
            case TurnPhase.DRAW: return SkillPhase.DRAW;
            case TurnPhase.PLAY: return SkillPhase.PLAY;
            case TurnPhase.DISCARD: return SkillPhase.DISCARD;
            case TurnPhase.END: return SkillPhase.END;
            default: return SkillPhase.PLAY;
        }
    }

    protected onDestroy(): void {
        if (SkillManager._instance === this) {
            SkillManager._instance = null;
        }
    }
}
