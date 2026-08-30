import { _decorator, Component, Button, Label, Sprite } from 'cc';
import { GameManager, GameScene } from '../managers/GameManager';
const { ccclass, property } = _decorator;

@ccclass('StartSceneUI')
export class StartSceneUI extends Component {
    @property(Sprite)
    bgSprite: Sprite | null = null;

    @property(Button)
    startButton: Button | null = null;

    @property(Button)
    rulesButton: Button | null = null;

    @property(Button)
    settingsButton: Button | null = null;

    @property(Label)
    titleLabel: Label | null = null;

    onLoad() {
        this.initUI();
        this.setupEvents();
    }

    initUI() {
        if (this.titleLabel) {
            this.titleLabel.string = '家人杀';
        }
    }

    setupEvents() {
        if (this.startButton) {
            this.startButton.node.on(Button.EventType.CLICK, this.onStartClick, this);
        }

        if (this.rulesButton) {
            this.rulesButton.node.on(Button.EventType.CLICK, this.onRulesClick, this);
        }

        if (this.settingsButton) {
            this.settingsButton.node.on(Button.EventType.CLICK, this.onSettingsClick, this);
        }
    }

    onStartClick() {
        console.log('开始游戏');
        const gameManager = GameManager.instance;
        gameManager.switchScene(GameScene.PLAYER_SELECT);
    }

    onRulesClick() {
        console.log('查看规则');
        
    }

    onSettingsClick() {
        console.log('设置');
        
    }

    onDestroy() {
        if (this.startButton && this.startButton.node) {
            this.startButton.node.off(Button.EventType.CLICK, this.onStartClick, this);
        }
        if (this.rulesButton && this.rulesButton.node) {
            this.rulesButton.node.off(Button.EventType.CLICK, this.onRulesClick, this);
        }
        if (this.settingsButton && this.settingsButton.node) {
            this.settingsButton.node.off(Button.EventType.CLICK, this.onSettingsClick, this);
        }
    }
}
