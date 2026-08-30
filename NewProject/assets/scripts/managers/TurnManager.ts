import { _decorator, Node, Component } from 'cc';
import { TurnPhase, JinangCardSubType, CardSuit } from '../data/Enums';
import { IPlayer, IGameState, ICard } from '../data/Interfaces';
import { EventManager, GameEvent } from '../utils/EventManager';
import { DataManager } from './DataManager';
import { Utils } from '../utils/Utils';

const { ccclass } = _decorator;

@ccclass('TurnManager')
export class TurnManager extends Component {
    private static _instance: TurnManager | null = null;
    private gameState: IGameState | null = null;
    private currentTurnIndex: number = 0;
    private currentPhase: TurnPhase = TurnPhase.PREPARE;
    private turnCount: number = 1;

    public static get instance(): TurnManager {
        if (!this._instance) {
            const node = new Node('TurnManager');
            this._instance = node.addComponent(TurnManager);
        }
        return this._instance;
    }

    protected onLoad(): void {
        if (TurnManager._instance && TurnManager._instance !== this) {
            this.node.destroy();
            return;
        }
        TurnManager._instance = this;
        console.log('TurnManager initialized');
    }

    initialize(gameState: IGameState) {
        this.gameState = gameState;
        this.currentTurnIndex = 0;
        this.currentPhase = TurnPhase.PREPARE;
        this.turnCount = 1;
    }

    getCurrentPlayer(): IPlayer | null {
        if (!this.gameState || !this.gameState.players) return null;
        return this.gameState.players[this.currentTurnIndex] || null;
    }

    getCurrentTurnIndex(): number {
        return this.currentTurnIndex;
    }

    getCurrentPhase(): TurnPhase {
        return this.currentPhase;
    }

    getTurnCount(): number {
        return this.turnCount;
    }

    isCurrentPlayer(playerId: string): boolean {
        const currentPlayer = this.getCurrentPlayer();
        return currentPlayer !== null && currentPlayer.playerId === playerId;
    }

    startGame() {
        if (!this.gameState || !this.gameState.players || this.gameState.players.length === 0) {
            console.error('No players to start game');
            return;
        }

        this.currentTurnIndex = 0;
        this.turnCount = 1;
        this.currentPhase = TurnPhase.PREPARE;

        EventManager.instance.emit(GameEvent.GAME_STARTED, this.gameState);
        this.startTurn();
    }

    startTurn() {
        const player = this.getCurrentPlayer();
        if (!player) return;

        player.shaUsedCount = 0;
        player.cardUsedCount = 0;

        this.currentPhase = TurnPhase.PREPARE;
        EventManager.instance.emit(GameEvent.TURN_START, { player, turnCount: this.turnCount });

        this.enterPhase(TurnPhase.PREPARE);
    }

    enterPhase(phase: TurnPhase) {
        this.currentPhase = phase;
        const player = this.getCurrentPlayer();

        EventManager.instance.emit(GameEvent.PHASE_CHANGE, { player, phase });

        this.executePhaseLogic(phase);
    }

    executePhaseLogic(phase: TurnPhase) {
        switch (phase) {
            case TurnPhase.PREPARE:
                this.onPreparePhase();
                break;
            case TurnPhase.JUDGE:
                this.onJudgePhase();
                break;
            case TurnPhase.DRAW:
                this.onDrawPhase();
                break;
            case TurnPhase.PLAY:
                this.onPlayPhase();
                break;
            case TurnPhase.DISCARD:
                this.onDiscardPhase();
                break;
            case TurnPhase.END:
                this.onEndPhase();
                break;
        }
    }

    onPreparePhase() {
        console.log('准备阶段');
        setTimeout(() => {
            this.nextPhase();
        }, 500);
    }

    onJudgePhase() {
        console.log('=== 判定阶段 ===');
        const player = this.getCurrentPlayer();
        if (!player) {
            this.nextPhase();
            return;
        }

        console.log(`${player.playerName} 判定阶段开始，判定牌数量: ${player.judgeCards.length}`);
        
        if (player.judgeCards.length === 0) {
            console.log('没有判定牌，跳过判定阶段');
            setTimeout(() => {
                this.nextPhase();
            }, 300);
            return;
        }

        this.processJudgeCards(player);
    }

    processJudgeCards(player: IPlayer) {
        const judgeCards = [...player.judgeCards];
        let index = 0;

        const processNext = () => {
            if (index >= judgeCards.length) {
                console.log('所有判定牌处理完毕');
                setTimeout(() => {
                    this.nextPhase();
                }, 300);
                return;
            }

            const judgeCard = judgeCards[index];
            console.log(`处理判定牌: ${judgeCard.cardName}`);
            this.executeJudgeCard(judgeCard, player, () => {
                index++;
                processNext();
            });
        };

        processNext();
    }

    executeJudgeCard(judgeCard: ICard, player: IPlayer, callback: () => void) {
        const dataManager = DataManager.instance;
        
        const drawCard = dataManager.drawCard();
        if (!drawCard) {
            console.log('牌堆空了，无法判定');
            this.finishJudgeCard(judgeCard, player, false, callback);
            return;
        }

        console.log(`判定牌: ${drawCard.cardName} (${drawCard.suit} ${drawCard.number})`);
        
        let success = false;
        let shouldRemove = true;

        switch (judgeCard.subType) {
            case JinangCardSubType.LE_BU_SI_SHU:
                success = drawCard.suit === CardSuit.HEART;
                console.log(`乐不思蜀判定: ${success ? '红桃，跳过出牌阶段' : '不是红桃，正常出牌'}`);
                break;
                
            case JinangCardSubType.BING_LIANG_CUN_DUAN:
                success = drawCard.suit === CardSuit.CLUB;
                console.log(`兵粮寸断判定: ${success ? '梅花，跳过摸牌阶段' : '不是梅花，正常摸牌'}`);
                break;
                
            case JinangCardSubType.SHAN_DIAN:
                success = drawCard.suit === CardSuit.SPADE && 
                          parseInt(drawCard.number) >= 2 && 
                          parseInt(drawCard.number) <= 9;
                console.log(`闪电判定: ${success ? '黑桃2-9，受到3点伤害' : '安全，传递给下家'}`);
                shouldRemove = success;
                break;
        }

        dataManager.discardCard(drawCard);
        
        this.applyJudgeEffect(judgeCard, player, success, shouldRemove, callback);
    }

    applyJudgeEffect(judgeCard: ICard, player: IPlayer, success: boolean, shouldRemove: boolean, callback: () => void) {
        const dataManager = DataManager.instance;
        const gameState = dataManager.getGameState();

        if (judgeCard.subType === JinangCardSubType.SHAN_DIAN) {
            if (success) {
                console.log(`${player.playerName} 被闪电命中！`);
                this.dealDamageToPlayer(player, 3, null);
                if (shouldRemove) {
                    this.removeJudgeCard(judgeCard, player);
                }
            } else {
                this.passLightningToNext(judgeCard, player);
            }
        } else if (judgeCard.subType === JinangCardSubType.LE_BU_SI_SHU) {
            if (success) {
                console.log(`${player.playerName} 被乐不思蜀影响，跳过出牌阶段`);
                this._skipPlayPhase = true;
            }
            this.removeJudgeCard(judgeCard, player);
        } else if (judgeCard.subType === JinangCardSubType.BING_LIANG_CUN_DUAN) {
            if (success) {
                console.log(`${player.playerName} 被兵粮寸断影响，跳过摸牌阶段`);
                this._skipDrawPhase = true;
            }
            this.removeJudgeCard(judgeCard, player);
        }

        setTimeout(callback, 500);
    }

    passLightningToNext(judgeCard: ICard, currentPlayer: IPlayer) {
        const dataManager = DataManager.instance;
        const gameState = dataManager.getGameState();
        if (!gameState) return;

        this.removeJudgeCard(judgeCard, currentPlayer);

        let nextPlayer = this.getNextAlivePlayer(currentPlayer, gameState.players);
        if (nextPlayer) {
            console.log(`闪电传递给 ${nextPlayer.playerName}`);
            nextPlayer.judgeCards.push(judgeCard);
        } else {
            console.log('没有其他玩家，闪电弃掉');
            dataManager.discardCard(judgeCard);
        }
    }

    getNextAlivePlayer(currentPlayer: IPlayer, allPlayers: IPlayer[]): IPlayer | null {
        const currentIndex = allPlayers.findIndex(p => p.playerId === currentPlayer.playerId);
        for (let i = 1; i <= allPlayers.length; i++) {
            const nextIndex = (currentIndex + i) % allPlayers.length;
            const player = allPlayers[nextIndex];
            if (player.alive && player.playerId !== currentPlayer.playerId) {
                return player;
            }
        }
        return null;
    }

    removeJudgeCard(judgeCard: ICard, player: IPlayer) {
        const index = player.judgeCards.findIndex(c => c.cardId === judgeCard.cardId);
        if (index !== -1) {
            player.judgeCards.splice(index, 1);
            const dataManager = DataManager.instance;
            dataManager.discardCard(judgeCard);
        }
    }

    dealDamageToPlayer(player: IPlayer, damage: number, source: IPlayer | null) {
        const oldHp = player.hpCurrent;
        player.hpCurrent = Math.max(0, player.hpCurrent - damage);
        const actualDamage = oldHp - player.hpCurrent;

        console.log(`${player.playerName} 受到 ${actualDamage} 点伤害，剩余血量: ${player.hpCurrent}`);

        if (actualDamage > 0) {
            EventManager.instance.emit(GameEvent.PLAYER_DAMAGED, { 
                player, 
                damage: actualDamage, 
                source 
            });
        }
    }

    private _skipDrawPhase: boolean = false;
    private _skipPlayPhase: boolean = false;

    onDrawPhase() {
        console.log('=== 摸牌阶段 ===');
        const player = this.getCurrentPlayer();
        
        if (this._skipDrawPhase) {
            console.log(`${player?.playerName} 被兵粮寸断影响，跳过摸牌阶段`);
            this._skipDrawPhase = false;
            setTimeout(() => {
                this.nextPhase();
            }, 500);
            return;
        }
        
        if (player) {
            console.log('玩家', player.playerName, '摸2张牌');
            const dataManager = DataManager.instance;
            dataManager.drawCards(2, player.playerId);
        }
        setTimeout(() => {
            this.nextPhase();
        }, 800);
    }

    onPlayPhase() {
        console.log('=== 出牌阶段 ===');
        const player = this.getCurrentPlayer();
        
        if (this._skipPlayPhase) {
            console.log(`${player?.playerName} 被乐不思蜀影响，跳过出牌阶段`);
            this._skipPlayPhase = false;
            setTimeout(() => {
                this.nextPhase();
            }, 500);
            return;
        }
        
        console.log('玩家', player?.playerName, '的出牌阶段');
        EventManager.instance.emit(GameEvent.PLAY_PHASE_START, this.getCurrentPlayer());
    }
    
    finishJudgeCard(judgeCard: ICard, player: IPlayer, success: boolean, callback: () => void) {
        this.removeJudgeCard(judgeCard, player);
        setTimeout(callback, 500);
    }

    onDiscardPhase() {
        console.log('=== 弃牌阶段 ===');
        const player = this.getCurrentPlayer();
        if (player) {
            console.log('玩家', player.playerName, '手牌数:', player.handCards.length, '血量:', player.hpCurrent);
            const excessCount = player.handCards.length - player.hpCurrent;
            if (excessCount > 0) {
                console.log('需要弃', excessCount, '张牌');
            } else {
                console.log('无需弃牌');
            }
        }
        setTimeout(() => {
            this.nextPhase();
        }, 800);
    }

    onEndPhase() {
        console.log('结束阶段');
        setTimeout(() => {
            this.endTurn();
        }, 500);
    }

    nextPhase() {
        const phaseOrder = [
            TurnPhase.PREPARE,
            TurnPhase.JUDGE,
            TurnPhase.DRAW,
            TurnPhase.PLAY,
            TurnPhase.DISCARD,
            TurnPhase.END
        ];

        const currentIndex = phaseOrder.indexOf(this.currentPhase);
        if (currentIndex < phaseOrder.length - 1) {
            this.enterPhase(phaseOrder[currentIndex + 1]);
        }
    }

    endPlayPhase() {
        if (this.currentPhase === TurnPhase.PLAY) {
            this.nextPhase();
        }
    }

    endTurn() {
        const player = this.getCurrentPlayer();
        EventManager.instance.emit(GameEvent.TURN_END, player);

        this.nextPlayer();
    }

    nextPlayer() {
        if (!this.gameState || !this.gameState.players) return;

        let nextIndex = this.currentTurnIndex + 1;
        if (nextIndex >= this.gameState.players.length) {
            nextIndex = 0;
            this.turnCount++;
        }

        this.currentTurnIndex = nextIndex;
        this.startTurn();
    }

    skipToNextPlayer() {
        this.nextPlayer();
    }

    protected onDestroy(): void {
        if (TurnManager._instance === this) {
            TurnManager._instance = null;
        }
    }
}
