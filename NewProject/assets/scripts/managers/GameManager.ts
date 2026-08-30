import { _decorator, director, Node, Component } from 'cc';
import { DataManager } from './DataManager';
import { TurnManager } from './TurnManager';
import { EventManager, GameEvent } from '../utils/EventManager';
import { IGameState, IPlayer } from '../data/Interfaces';

const { ccclass } = _decorator;

export enum GameScene {
    START = 'StartScene',
    PLAYER_SELECT = 'PlayerSelectScene',
    GAME = 'GameScene',
    END = 'EndScene'
}

@ccclass('GameManager')
export class GameManager extends Component {
    private static _instance: GameManager | null = null;

    private _currentScene: GameScene = GameScene.START;
    private _playerCount: number = 4;
    private _isGameRunning: boolean = false;

    public static get instance(): GameManager {
        if (!this._instance) {
            const node = new Node('GameManager');
            this._instance = node.addComponent(GameManager);
        }
        return this._instance;
    }

    protected onLoad(): void {
        if (GameManager._instance && GameManager._instance !== this) {
            this.node.destroy();
            return;
        }
        GameManager._instance = this;
        console.log('GameManager initialized');
    }

    public get playerCount(): number {
        return this._playerCount;
    }

    public set playerCount(value: number) {
        this._playerCount = Math.max(2, Math.min(10, value));
    }

    public get isGameRunning(): boolean {
        return this._isGameRunning;
    }

    public switchScene(scene: GameScene): void {
        console.log(`Switching to scene: ${scene}`);
        this._currentScene = scene;
        director.loadScene(scene);
    }

    public startGame(): void {
        console.log('Starting game...');
        
        const dataManager = DataManager.instance;
        const gameState = dataManager.createGameState(this._playerCount);
        
        this._isGameRunning = true;
        
        const turnManager = TurnManager.instance;
        turnManager.initialize(gameState);
        
        EventManager.instance.emit(GameEvent.GAME_STARTED, gameState);
        
        this.switchScene(GameScene.GAME);
    }

    public startGameLoop(): void {
        const turnManager = TurnManager.instance;
        turnManager.startGame();
    }

    public endGame(winnerCamp?: any): void {
        console.log('Ending game...');
        
        this._isGameRunning = false;
        
        EventManager.instance.emit(GameEvent.GAME_END, winnerCamp);
        
        this.switchScene(GameScene.END);
    }

    public restartGame(): void {
        console.log('Restarting game...');
        
        const dataManager = DataManager.instance;
        dataManager.clearGameState();
        
        this._isGameRunning = false;
        
        this.switchScene(GameScene.START);
    }

    public goToMainMenu(): void {
        console.log('Going to main menu...');
        
        const dataManager = DataManager.instance;
        dataManager.clearGameState();
        
        this._isGameRunning = false;
        
        this.switchScene(GameScene.START);
    }

    public getGameState(): IGameState | null {
        const dataManager = DataManager.instance;
        return dataManager.getGameState();
    }

    public getCurrentPlayer(): IPlayer | undefined {
        const dataManager = DataManager.instance;
        return dataManager.getCurrentPlayer();
    }

    public getPlayerCount(): number {
        return this._playerCount;
    }

    public setPlayerCount(count: number): void {
        this.playerCount = count;
    }

    protected onDestroy(): void {
        if (GameManager._instance === this) {
            GameManager._instance = null;
        }
    }
}
