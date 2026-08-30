import { _decorator, Node, Component } from 'cc';
import { ICard, IPlayer } from '../data/Interfaces';
import { DataManager } from './DataManager';
import { TurnManager } from './TurnManager';
import { EventManager, GameEvent } from '../utils/EventManager';
import { CardSelectionValidator } from '../validators/CardSelectionValidator';
import { CardTargetSelector } from '../selectors/CardTargetSelector';
import { CardEffectExecutor } from '../executors/CardEffectExecutor';
import { DamageCalculator } from '../services/DamageCalculator';
import { CardMovementService } from '../services/CardMovementService';

const { ccclass } = _decorator;

@ccclass('CardInteractionManager')
export class CardInteractionManager extends Component {
    private static _instance: CardInteractionManager | null = null;
    private static _eventsSetup: boolean = false;
    
    private _selectedCard: ICard | null = null;
    private _isSelectingTarget: boolean = false;
    private _validTargets: IPlayer[] = [];
    private _selectedTarget: IPlayer | null = null;

    private cardSelectionValidator: CardSelectionValidator;
    private cardTargetSelector: CardTargetSelector;
    private cardEffectExecutor: CardEffectExecutor;
    private damageCalculator: DamageCalculator;
    private cardMovementService: CardMovementService;

    public static get instance(): CardInteractionManager {
        if (!this._instance) {
            console.log('=== CardInteractionManager.instance 创建新实例 ===');
            const node = new Node('CardInteractionManager');
            this._instance = node.addComponent(CardInteractionManager);
            console.log('CardInteractionManager实例创建完成');
        }
        
        if (!this._eventsSetup) {
            console.log('=== CardInteractionManager 设置事件监听器 ===');
            this._instance.setupEventListeners();
            this._eventsSetup = true;
            console.log('事件监听器设置完成');
        }
        
        return this._instance;
    }

    protected onLoad(): void {
        console.log('=== CardInteractionManager.onLoad ===');
        if (CardInteractionManager._instance && CardInteractionManager._instance !== this) {
            console.log('已有实例，销毁当前节点');
            this.node.destroy();
            return;
        }
        CardInteractionManager._instance = this;
        console.log('CardInteractionManager.onLoad 完成');
        
        this.initializeServices();
    }

    private initializeServices(): void {
        console.log('=== 初始化服务组件 ===');
        
        const dataManager = DataManager.instance;
        const turnManager = TurnManager.instance;
        const eventManager = EventManager.instance;

        this.damageCalculator = new DamageCalculator(eventManager);
        this.cardMovementService = new CardMovementService(dataManager, eventManager);
        this.cardSelectionValidator = new CardSelectionValidator(dataManager, turnManager);
        this.cardTargetSelector = new CardTargetSelector();
        this.cardEffectExecutor = new CardEffectExecutor(
            this.damageCalculator,
            this.cardMovementService,
            dataManager
        );

        console.log('✅ 服务组件初始化完成');
    }

    setupEventListeners() {
        console.log('CardInteractionManager.setupEventListeners 执行');
        EventManager.instance.on(GameEvent.CARD_CLICKED, this.onCardClicked.bind(this));
        EventManager.instance.on(GameEvent.TARGET_SELECTED, this.onTargetSelected.bind(this));
        EventManager.instance.on(GameEvent.PLAY_CARD_BUTTON_CLICKED, this.onPlayCardButtonClicked.bind(this));
        console.log('✅ CARD_CLICKED, TARGET_SELECTED, PLAY_CARD_BUTTON_CLICKED 事件监听已设置');
    }

    onPlayCardButtonClicked(data: { card: ICard }) {
        console.log('=== CardInteractionManager.onPlayCardButtonClicked ===');
        const { card } = data;
        
        if (!card) {
            console.log('没有卡牌');
            return;
        }

        console.log('收到出牌按钮事件，卡牌:', card.cardName);
        console.log('当前是否选择目标:', this._isSelectingTarget);
        console.log('选中卡牌:', this._selectedCard?.cardName);
        console.log('选中目标:', this._selectedTarget?.playerName);

        if (this._selectedCard && this._selectedCard.cardId === card.cardId) {
            if (!this._isSelectingTarget) {
                console.log('卡牌不需要选择目标，直接使用');
                this.useCard(this._selectedCard, []);
            } else if (this._selectedTarget) {
                console.log('卡牌有选择目标，使用卡牌');
                this.useCard(this._selectedCard, [this._selectedTarget]);
            } else {
                console.log('请先选择目标');
            }
        }
    }

    onCardClicked(data: { card: ICard | null; cardNode: Node | null }) {
        console.log('=== CardInteractionManager.onCardClicked 收到事件 ===');
        const { card } = data;
        
        if (!card) {
            console.log('收到null卡牌，执行取消选择');
            this.deselectCard();
            return;
        }
        
        console.log('收到的卡牌:', card.cardName);

        if (this._selectedCard && this._selectedCard.cardId === card.cardId) {
            console.log('点击已选中的卡牌，执行取消选择');
            this.deselectCard();
            return;
        }

        console.log('检查卡牌是否可选择...');
        if (this.cardSelectionValidator.canSelectCard(card)) {
            console.log('✓ 卡牌可以选择，执行选择');
            this.selectCard(card);
        } else {
            console.log('✗ 卡牌不能选择');
        }
    }

    selectCard(card: ICard) {
        console.log('=== selectCard 开始 ===');
        this._selectedCard = card;
        console.log('卡牌名称:', card.cardName);
        
        console.log('步骤1: 发送CARD_SELECTED事件');
        EventManager.instance.emit(GameEvent.CARD_SELECTED, card);

        console.log('步骤2: 获取有效目标');
        const currentPlayer = DataManager.instance.getCurrentPlayer();
        const gameState = DataManager.instance.getGameState();
        
        if (currentPlayer && gameState) {
            this._validTargets = this.cardTargetSelector.getValidTargets(
                card,
                currentPlayer,
                gameState.players
            );
        }
        
        console.log('有效目标数量:', this._validTargets.length);
        this._validTargets.forEach(p => console.log('  - 有效目标:', p.playerName));

        if (this._validTargets.length > 0) {
            this._isSelectingTarget = true;
            console.log('步骤3: 设置_isSelectingTarget=true, 请选择目标');
        } else {
            console.log('步骤3: 没有有效目标，请点击出牌按钮');
        }
        console.log('再次发送CARD_SELECTED事件以更新目标高亮');
        EventManager.instance.emit(GameEvent.CARD_SELECTED, card);
        console.log('=== selectCard 完成 ===');
    }

    deselectCard() {
        console.log('=== deselectCard ===');
        this._selectedCard = null;
        this._isSelectingTarget = false;
        this._validTargets = [];
        this._selectedTarget = null;
        console.log('取消选择卡牌，发送CARD_SELECTED事件(null)');
        EventManager.instance.emit(GameEvent.CARD_SELECTED, null);
    }

    onTargetSelected(data: { player: IPlayer }) {
        console.log('=== CardInteractionManager.onTargetSelected 收到事件 ===');
        console.log('是否在选择目标:', this._isSelectingTarget);
        console.log('选中卡牌:', this._selectedCard?.cardName);
        
        if (!this._isSelectingTarget || !this._selectedCard) {
            console.log('✗ 不在选择目标状态或没有选中卡牌，忽略');
            return;
        }

        const { player } = data;
        console.log('目标玩家:', player.playerName);
        
        const isValid = this._validTargets.find(p => p.playerId === player.playerId);
        if (isValid) {
            console.log('✓ 有效目标，已保存，请点击出牌按钮');
            this._selectedTarget = player;
        } else {
            console.log('✗ 无效的目标');
        }
    }

    useCard(card: ICard, targets: IPlayer[]) {
        console.log('=== useCard 开始 ===');
        const dataManager = DataManager.instance;
        const currentPlayer = dataManager.getCurrentPlayer();

        if (!currentPlayer) {
            console.log('✗ 当前玩家不存在');
            return;
        }

        console.log('使用卡牌:', card.cardName, '目标:', targets.map(p => p.playerName));

        console.log('步骤1: 执行卡牌效果');
        this.cardEffectExecutor.execute(card, currentPlayer, targets);

        console.log('步骤2: 调用DataManager.useCard');
        dataManager.useCard(card, currentPlayer.playerId);

        console.log('步骤3: 调用deselectCard');
        this.deselectCard();
        
        console.log('=== useCard 完成 ===');
    }

    getSelectedCard(): ICard | null {
        return this._selectedCard;
    }

    isSelectingTarget(): boolean {
        return this._isSelectingTarget;
    }

    getValidTargetsList(): IPlayer[] {
        return [...this._validTargets];
    }

    protected onDestroy(): void {
        if (CardInteractionManager._instance === this) {
            CardInteractionManager._instance = null;
        }
        EventManager.instance.off(GameEvent.CARD_CLICKED);
        EventManager.instance.off(GameEvent.TARGET_SELECTED);
    }
}
