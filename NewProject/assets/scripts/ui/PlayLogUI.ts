import { _decorator, Component, Node, Prefab, instantiate, Label, ScrollView, Color } from 'cc';
import { IPlayer, ICard } from '../data/Interfaces';
import { EventManager, GameEvent } from '../utils/EventManager';

const { ccclass, property } = _decorator;

export interface PlayLogEntry {
    id: string;
    playerName: string;
    cardName: string;
    effectDescription: string;
    timestamp: number;
}

@ccclass('PlayLogUI')
export class PlayLogUI extends Component {
    @property(Node)
    logContentNode: Node | null = null;

    @property(Prefab)
    logEntryPrefab: Prefab | null = null;

    @property(ScrollView)
    scrollView: ScrollView | null = null;

    private logs: PlayLogEntry[] = [];
    private maxLogEntries: number = 50;

    onLoad() {
        this.setupEventListeners();
    }

    setupEventListeners() {
        EventManager.instance.on(GameEvent.CARD_USED, this.onCardUsed.bind(this));
        EventManager.instance.on(GameEvent.PLAYER_DAMAGED, this.onPlayerDamaged.bind(this));
        EventManager.instance.on(GameEvent.PLAYER_HEALED, this.onPlayerHealed.bind(this));
    }

    onCardUsed(data: { card: ICard; playerId: string }) {
        const dataManager = (window as any).DataManager;
        if (dataManager && dataManager.instance) {
            const player = dataManager.instance.getPlayer(data.playerId);
            if (player) {
                this.addLogEntry({
                    id: this.generateId(),
                    playerName: player.playerName,
                    cardName: data.card.cardName,
                    effectDescription: `使用了 ${data.card.cardName}`,
                    timestamp: Date.now()
                });
            }
        }
    }

    onPlayerDamaged(data: { player: IPlayer; damage: number; source: IPlayer | null }) {
        const sourceName = data.source ? data.source.playerName : '未知';
        this.addLogEntry({
            id: this.generateId(),
            playerName: data.player.playerName,
            cardName: '',
            effectDescription: `受到了 ${sourceName} 的 ${data.damage} 点伤害`,
            timestamp: Date.now()
        });
    }

    onPlayerHealed(data: { player: IPlayer; healAmount: number }) {
        this.addLogEntry({
            id: this.generateId(),
            playerName: data.player.playerName,
            cardName: '',
            effectDescription: `恢复了 ${data.healAmount} 点血量`,
            timestamp: Date.now()
        });
    }

    addCustomLog(message: string) {
        this.addLogEntry({
            id: this.generateId(),
            playerName: '',
            cardName: '',
            effectDescription: message,
            timestamp: Date.now()
        });
    }

    private addLogEntry(entry: PlayLogEntry) {
        this.logs.unshift(entry);
        
        if (this.logs.length > this.maxLogEntries) {
            this.logs.pop();
        }
        
        this.updateDisplay();
    }

    private updateDisplay() {
        if (!this.logContentNode || !this.logEntryPrefab) return;

        this.logContentNode.removeAllChildren();

        this.logs.forEach(entry => {
            const logNode = instantiate(this.logEntryPrefab);
            this.logContentNode.addChild(logNode);

            const playerNameLabel = logNode.getChildByName('PlayerNameLabel')?.getComponent(Label);
            const effectLabel = logNode.getChildByName('EffectLabel')?.getComponent(Label);

            if (playerNameLabel) {
                playerNameLabel.string = entry.playerName ? `【${entry.playerName}】` : '';
                playerNameLabel.color = entry.playerName ? new Color(100, 150, 255, 255) : Color.WHITE;
            }

            if (effectLabel) {
                effectLabel.string = entry.effectDescription;
            }
        });

        this.scheduleOnce(() => {
            if (this.scrollView) {
                this.scrollView.scrollToTop(0.1);
            }
        }, 0.1);
    }

    private generateId(): string {
        return `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    clearLogs() {
        this.logs = [];
        if (this.logContentNode) {
            this.logContentNode.removeAllChildren();
        }
    }

    protected onDestroy() {
        EventManager.instance.off(GameEvent.CARD_USED);
        EventManager.instance.off(GameEvent.PLAYER_DAMAGED);
        EventManager.instance.off(GameEvent.PLAYER_HEALED);
    }
}
