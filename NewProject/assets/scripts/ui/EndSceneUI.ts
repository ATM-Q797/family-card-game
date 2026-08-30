import { _decorator, Component, Node, Button, Label, Sprite } from 'cc';
import { GameManager, GameScene } from '../managers/GameManager';
const { ccclass, property } = _decorator;

@ccclass('EndSceneUI')
export class EndSceneUI extends Component {
    @property(Sprite)
    bgSprite: Sprite | null = null;

    @property(Label)
    resultLabel: Label | null = null;

    @property([Node])
    playerInfoNodes: Node[] = [];

    @property(Button)
    restartButton: Button | null = null;

    @property(Button)
    mainMenuButton: Button | null = null;

    onLoad() {
        this.initUI();
        this.setupEvents();
    }

    initUI() {
        if (this.resultLabel) {
            this.resultLabel.string = '游戏结束';
        }
    }

    setupEvents() {
        if (this.restartButton) {
            this.restartButton.node.on(Button.EventType.CLICK, this.onRestartClick, this);
        }

        if (this.mainMenuButton) {
            this.mainMenuButton.node.on(Button.EventType.CLICK, this.onMainMenuClick, this);
        }
    }

    setResult(isWin: boolean, winnerName: string) {
        if (this.resultLabel) {
            this.resultLabel.string = isWin ? '胜利！' : '失败...';
        }
    }

    onRestartClick() {
        console.log('再来一局');
        const gameManager = GameManager.instance;
        gameManager.restartGame();
    }

    onMainMenuClick() {
        console.log('返回主菜单');
        const gameManager = GameManager.instance;
        gameManager.goToMainMenu();
    }

    onDestroy() {
        if (this.restartButton && this.restartButton.node) {
            this.restartButton.node.off(Button.EventType.CLICK, this.onRestartClick, this);
        }
        if (this.mainMenuButton && this.mainMenuButton.node) {
            this.mainMenuButton.node.off(Button.EventType.CLICK, this.onMainMenuClick, this);
        }
    }
}
