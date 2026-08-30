import { _decorator, Component, Node, Button, Label, Prefab, instantiate, Sprite, Color, Vec3, UITransform, EventTouch } from 'cc';
import { GameManager } from '../managers/GameManager';
import { TurnManager } from '../managers/TurnManager';
import { DataManager } from '../managers/DataManager';
import { CardInteractionManager } from '../managers/CardInteractionManager';
import { TurnPhase } from '../data/Enums';
import { IPlayer, ICard } from '../data/Interfaces';
import { EventManager, GameEvent } from '../utils/EventManager';
import { CardUI } from './CardUI';
import { PlayerInfoUI } from './PlayerInfoUI';
import { PlayLogUI } from './PlayLogUI';
import { SkillButtonsUI } from './SkillButtonsUI';

const { ccclass, property } = _decorator;

@ccclass('GameSceneUI')
export class GameSceneUI extends Component {
    @property(Node)
    handCardsNode: Node | null = null;

    @property(Prefab)
    cardPrefab: Prefab | null = null;

    @property(Label)
    turnInfoLabel: Label | null = null;

    @property(Label)
    phaseInfoLabel: Label | null = null;

    @property(Label)
    playerInfoLabel: Label | null = null;

    @property(Button)
    endTurnButton: Button | null = null;

    @property(Button)
    playCardButton: Button | null = null;

    @property(Label)
    deckCountLabel: Label | null = null;

    @property(Label)
    discardCountLabel: Label | null = null;

    @property(Sprite)
    deckSprite: Sprite | null = null;

    @property(Sprite)
    discardSprite: Sprite | null = null;

    @property(Node)
    playersInfoNode: Node | null = null;

    @property(Prefab)
    playerInfoPrefab: Prefab | null = null;

    @property(Node)
    playAreaNode: Node | null = null;

    @property(PlayLogUI)
    playLogUI: PlayLogUI | null = null;

    @property(SkillButtonsUI)
    skillButtonsUI: SkillButtonsUI | null = null;

    private currentPlayer: IPlayer | null = null;
    private handCardNodes: Node[] = [];
    private handCardUIs: Map<string, CardUI> = new Map();
    private handCardOriginalPositions: Map<string, Vec3> = new Map();
    private playerInfoNodes: Map<string, Node> = new Map();
    private playerInfoUIs: Map<string, PlayerInfoUI> = new Map();
    private currentlySelectedCardId: string | null = null;
    private validTargetPlayerIds: Set<string> = new Set();
    private isSelectingTargetMode: boolean = false;
    private playAreaCards: Node[] = [];
    private currentlySelectedTargetId: string | null = null;
    private _isDraggingCard: boolean = false;
    private _draggingCardId: string | null = null;

    onLoad() {
        console.log('=== GameSceneUI.onLoad ===');
        this.initUI();
        this.setupEvents();
        this.setupGameEventListeners();
        
        console.log('初始化CardInteractionManager...');
        const cardManager = CardInteractionManager.instance;
        console.log('CardInteractionManager初始化完成:', cardManager);
    }

    start() {
        console.log('=== GameSceneUI.start ===');
        setTimeout(() => {
            const gameManager = GameManager.instance;
            gameManager.startGameLoop();
        }, 500);
    }

    initUI() {
        if (this.turnInfoLabel) {
            this.turnInfoLabel.string = '回合 1';
        }
        if (this.phaseInfoLabel) {
            this.phaseInfoLabel.string = '准备阶段';
        }
        if (this.playerInfoLabel) {
            this.playerInfoLabel.string = '';
        }
        if (this.deckCountLabel) {
            this.deckCountLabel.string = '牌堆: 0';
        }
        if (this.discardCountLabel) {
            this.discardCountLabel.string = '弃牌堆: 0';
        }
    }

    setupEvents() {
        if (this.endTurnButton) {
            this.endTurnButton.node.on(Button.EventType.CLICK, this.onEndTurnClick, this);
        }
        if (this.playCardButton) {
            this.playCardButton.node.on(Button.EventType.CLICK, this.onPlayCardClick, this);
        }
    }

    setupGameEventListeners() {
        EventManager.instance.on(GameEvent.TURN_START, this.onTurnStart.bind(this));
        EventManager.instance.on(GameEvent.PHASE_CHANGE, this.onPhaseChange.bind(this));
        EventManager.instance.on(GameEvent.PLAY_PHASE_START, this.onPlayPhaseStart.bind(this));
        EventManager.instance.on(GameEvent.HAND_CARDS_UPDATED, this.onHandCardsUpdated.bind(this));
        EventManager.instance.on(GameEvent.DRAW_CARDS, this.onDrawCards.bind(this));
        EventManager.instance.on(GameEvent.DECK_UPDATED, this.onDeckUpdated.bind(this));
        EventManager.instance.on(GameEvent.DISCARD_UPDATED, this.onDiscardUpdated.bind(this));
        EventManager.instance.on(GameEvent.GAME_STARTED, this.onGameStarted.bind(this));
        EventManager.instance.on(GameEvent.CARD_SELECTED, this.onCardSelected.bind(this));
        EventManager.instance.on(GameEvent.PLAYER_DAMAGED, this.onPlayerDamaged.bind(this));
        EventManager.instance.on(GameEvent.PLAYER_HEALED, this.onPlayerHealed.bind(this));
        EventManager.instance.on(GameEvent.CARD_USED, this.onCardUsed.bind(this));
        
        EventManager.instance.on('card_drag_start', this.onCardDragStart.bind(this));
        EventManager.instance.on('card_drag_move', this.onCardDragMove.bind(this));
        EventManager.instance.on('card_drag_end', this.onCardDragEnd.bind(this));
    }

    onGameStarted(gameState: any) {
        console.log('游戏开始，初始化牌堆和弃牌堆');
        if (gameState && gameState.deckCards) {
            this.updateDeckCount(gameState.deckCards.length);
        }
        if (gameState && gameState.discardCards) {
            this.updateDiscardCount(gameState.discardCards.length);
        }
        this.createPlayersInfoDisplay();
        
        if (this.playLogUI) {
            this.playLogUI.clearLogs();
            this.playLogUI.addCustomLog('游戏开始！');
        }
    }

    onDeckUpdated(count: number) {
        console.log('牌堆更新:', count);
        this.updateDeckCount(count);
    }

    onDiscardUpdated(count: number) {
        console.log('弃牌堆更新:', count);
        this.updateDiscardCount(count);
    }

    updateDeckCount(count: number) {
        if (this.deckCountLabel) {
            this.deckCountLabel.string = `牌堆: ${count}`;
        }
    }

    updateDiscardCount(count: number) {
        if (this.discardCountLabel) {
            this.discardCountLabel.string = `弃牌堆: ${count}`;
        }
    }

    onTurnStart(data: any) {
        console.log('回合开始:', data);
        this.currentPlayer = data.player;
        this.updateTurnInfo(data.turnCount);
        this.updatePlayerInfo(data.player);
        this.clearPlayAreaToDiscard();
        this.refreshHandCards();
        
        if (this.skillButtonsUI && this.currentPlayer) {
            this.skillButtonsUI.setCurrentPlayer(this.currentPlayer);
        }
    }

    clearPlayAreaToDiscard() {
        console.log('[GameSceneUI] 清空出牌区域到弃牌堆');
        const dataManager = DataManager.instance;
        
        this.playAreaCards.forEach(cardNode => {
            const cardUI = cardNode.getComponent(CardUI);
            if (cardUI) {
                const cardData = cardUI.getCardData();
                if (cardData) {
                    dataManager.discardCard(cardData);
                }
            }
            cardNode.destroy();
        });
        
        this.playAreaCards = [];
    }

    addCardToPlayArea(card: ICard) {
        if (!this.playAreaNode || !this.cardPrefab) return;
        
        console.log(`[GameSceneUI] 添加卡牌 ${card.cardName} 到出牌区域`);
        
        const cardNode = instantiate(this.cardPrefab);
        this.playAreaNode.addChild(cardNode);
        this.playAreaCards.push(cardNode);
        
        const cardUI = cardNode.getComponent(CardUI);
        if (cardUI) {
            cardUI.setCardData(card);
            cardUI.setInPlayArea(true);
        }
        
        const cardWidth = 100;
        const totalWidth = this.playAreaCards.length * cardWidth;
        let startX = -totalWidth / 2 + cardWidth / 2;
        
        this.playAreaCards.forEach((node, index) => {
            const posX = startX + index * cardWidth;
            node.setPosition(posX, 0, 0);
            node.setScale(0.8, 0.8, 1);
        });
    }

    onPhaseChange(data: any) {
        console.log('阶段变更:', data);
        this.updatePhaseInfo(data.phase);
    }

    onPlayPhaseStart(player: IPlayer) {
        console.log('出牌阶段开始:', player);
        if (this.endTurnButton) {
            this.endTurnButton.node.active = true;
        }
        if (this.playCardButton) {
            this.playCardButton.node.active = true;
        }
    }

    onHandCardsUpdated(playerId: string) {
        if (this.currentPlayer && this.currentPlayer.playerId === playerId) {
            this.refreshHandCards();
        }
    }

    onDrawCards(data: any) {
        console.log('收到抽牌事件:', data);
        if (data.player && data.player.playerId === this.currentPlayer?.playerId) {
            console.log('刷新手牌');
            this.refreshHandCards();
        }
    }

    updateTurnInfo(turnNumber: number) {
        if (this.turnInfoLabel) {
            this.turnInfoLabel.string = `回合 ${turnNumber}`;
        }
    }

    updatePhaseInfo(phase: TurnPhase) {
        if (this.phaseInfoLabel) {
            const phaseNames: Record<TurnPhase, string> = {
                [TurnPhase.PREPARE]: '准备阶段',
                [TurnPhase.JUDGE]: '判定阶段',
                [TurnPhase.DRAW]: '摸牌阶段',
                [TurnPhase.PLAY]: '出牌阶段',
                [TurnPhase.DISCARD]: '弃牌阶段',
                [TurnPhase.END]: '结束阶段'
            };
            this.phaseInfoLabel.string = phaseNames[phase] || '';
        }
    }

    updatePlayerInfo(player: IPlayer) {
        if (this.playerInfoLabel) {
            this.playerInfoLabel.string = `${player.playerName} - ${player.character.characterName}`;
        }
    }

    refreshHandCards() {
        if (!this.handCardsNode || !this.cardPrefab) return;
        
        if (this._isDraggingCard) {
            console.log('[GameSceneUI] 正在拖拽卡牌，跳过刷新');
            return;
        }

        this.clearHandCards();

        if (!this.currentPlayer) return;

        const handCards = this.currentPlayer.handCards;
        const cardWidth = 120;
        const maxHandAreaWidth = 900;
        
        let overlapAmount = 0;
        if (handCards.length > 4) {
            const excessCards = handCards.length - 4;
            overlapAmount = Math.min(excessCards * 15, 80);
        }
        
        const totalWidth = handCards.length * cardWidth - (handCards.length - 1) * overlapAmount;
        let startX = -totalWidth / 2 + cardWidth / 2;
        
        if (totalWidth > maxHandAreaWidth) {
            const scale = maxHandAreaWidth / totalWidth;
            overlapAmount *= scale;
            const adjustedTotalWidth = handCards.length * cardWidth - (handCards.length - 1) * overlapAmount;
            startX = -adjustedTotalWidth / 2 + cardWidth / 2;
        }

        console.log(`[GameSceneUI] 手牌数量: ${handCards.length}, 重叠量: ${overlapAmount}, 总宽度: ${totalWidth}`);

        this.currentlySelectedCardId = null;
        this.handCardUIs.clear();
        this.handCardOriginalPositions.clear();

        handCards.forEach((card, index) => {
            const cardNode = instantiate(this.cardPrefab);
            this.handCardsNode.addChild(cardNode);
            this.handCardNodes.push(cardNode);

            const posX = startX + index * (cardWidth - overlapAmount);
            const originalPos = new Vec3(posX, 0, 0);
            cardNode.setPosition(originalPos);

            const cardUI = cardNode.getComponent(CardUI);
            if (cardUI) {
                cardUI.setCardData(card);
                this.handCardUIs.set(card.cardId, cardUI);
                this.handCardOriginalPositions.set(card.cardId, originalPos.clone());
            }

            cardNode.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
                const ui = cardNode.getComponent(CardUI);
                if (ui && ui.hasStartedDragging()) {
                    console.log(`[GameSceneUI] 卡牌已拖拽过，忽略点击: ${card.cardName}`);
                    return;
                }
                console.log(`[GameSceneUI] 卡牌被点击: ${card.cardName}`);
                this.handleCardClickDirect(card, cardNode);
            });
        });
    }



    handleCardClickDirect(card: ICard, cardNode: Node) {
        console.log(`[GameSceneUI] handleCardClickDirect: ${card.cardName}`);
        
        if (this.currentlySelectedCardId === card.cardId) {
            console.log(`[GameSceneUI] 取消选择: ${card.cardName}`);
            this.currentlySelectedCardId = null;
            this.isSelectingTargetMode = false;
            this.validTargetPlayerIds.clear();
            this.currentlySelectedTargetId = null;
            this.resetAllCardsVisual();
            this.resetAllPlayersVisual();
            EventManager.instance.emit(GameEvent.CARD_CLICKED, { card: null, cardNode: null });
        } else {
            console.log(`[GameSceneUI] 选择卡牌: ${card.cardName}`);
            this.currentlySelectedCardId = card.cardId;
            this.currentlySelectedTargetId = null;
            this.resetAllCardsVisual();
            this.resetAllPlayersVisual();
            this.setCardVisualSelected(card, cardNode, true);
            EventManager.instance.emit(GameEvent.CARD_CLICKED, { card, cardNode });
            this.scheduleOnce(() => {
                this.updateTargetHighlightsFromManager();
            }, 0.05);
        }
    }

    resetAllCardsVisual() {
        console.log('[GameSceneUI] 重置所有卡牌视觉');
        this.handCardUIs.forEach((cardUI, cardId) => {
            const originalPos = this.handCardOriginalPositions.get(cardId);
            if (originalPos && cardUI.node) {
                cardUI.node.setPosition(originalPos);
                cardUI.node.setScale(1, 1, 1);
                if (cardUI.bgSprite) {
                    cardUI.bgSprite.color = Color.WHITE;
                }
            }
        });
    }

    setCardVisualSelected(card: ICard, cardNode: Node, selected: boolean) {
        console.log(`[GameSceneUI] 设置卡牌 ${card.cardName} 选中状态: ${selected}`);
        const originalPos = this.handCardOriginalPositions.get(card.cardId);
        if (originalPos) {
            if (selected) {
                const newPos = new Vec3(originalPos.x, originalPos.y + 40, originalPos.z);
                cardNode.setPosition(newPos);
                cardNode.setScale(1.15, 1.15, 1);
                const cardUI = this.handCardUIs.get(card.cardId);
                if (cardUI && cardUI.bgSprite) {
                    cardUI.bgSprite.color = new Color(255, 255, 0, 255);
                }
                console.log(`[GameSceneUI] 卡牌 ${card.cardName} 已上浮40像素，黄色高亮`);
            } else {
                cardNode.setPosition(originalPos);
                cardNode.setScale(1, 1, 1);
                const cardUI = this.handCardUIs.get(card.cardId);
                if (cardUI && cardUI.bgSprite) {
                    cardUI.bgSprite.color = Color.WHITE;
                }
            }
        }
    }

    resetAllPlayersVisual() {
        console.log('[GameSceneUI] 重置所有玩家视觉');
        this.playerInfoNodes.forEach((node, playerId) => {
            node.setScale(1, 1, 1);
        });
    }

    updateTargetHighlightsFromManager() {
        console.log('=== GameSceneUI.updateTargetHighlightsFromManager ===');
        const cardInteractionManager = CardInteractionManager.instance;
        const validTargets = cardInteractionManager.getValidTargetsList();
        this.isSelectingTargetMode = cardInteractionManager.isSelectingTarget();
        const selectedCard = cardInteractionManager.getSelectedCard();

        console.log('  正在选择目标:', this.isSelectingTargetMode);
        console.log('  选中卡牌:', selectedCard?.cardName);
        console.log('  有效目标数量:', validTargets.length);
        console.log('  保存的PlayerInfoUI数量:', this.playerInfoUIs.size);
        console.log('  当前选中的目标ID:', this.currentlySelectedTargetId);

        this.validTargetPlayerIds.clear();
        validTargets.forEach(p => this.validTargetPlayerIds.add(p.playerId));

        this.playerInfoNodes.forEach((node, playerId) => {
            const isTarget = this.validTargetPlayerIds.has(playerId);
            const isSelected = playerId === this.currentlySelectedTargetId;
            
            console.log('  玩家:', playerId, '是目标:', isTarget, '是选中目标:', isSelected);
            
            if (this.isSelectingTargetMode && isTarget) {
                if (isSelected) {
                    console.log('    设置为选中目标 - 1.3倍');
                    node.setScale(1.3, 1.3, 1);
                } else {
                    console.log('    设置为有效目标 - 1.2倍');
                    node.setScale(1.2, 1.2, 1);
                }
            } else {
                console.log('    设置为普通状态 - 1倍');
                node.setScale(1, 1, 1);
            }
        });
    }

    clearHandCards() {
        this.handCardNodes.forEach(node => {
            node.destroy();
        });
        this.handCardNodes = [];
        this.handCardUIs.clear();
        this.handCardOriginalPositions.clear();
        this.currentlySelectedCardId = null;
    }

    onCardClicked(card: ICard, cardNode: Node) {
        console.log('=== GameSceneUI.onCardClicked ===');
        console.log('卡牌被点击:', card.cardName);
        console.log('发送CARD_CLICKED事件...');
        EventManager.instance.emit(GameEvent.CARD_CLICKED, { card, cardNode });
        console.log('CARD_CLICKED事件已发送');
    }

    onEndTurnClick() {
        console.log('结束回合');
        const turnManager = TurnManager.instance;
        turnManager.endPlayPhase();
        
        if (this.endTurnButton) {
            this.endTurnButton.node.active = false;
        }
        if (this.playCardButton) {
            this.playCardButton.node.active = false;
        }
    }

    onPlayCardClick() {
        console.log('出牌按钮被点击');
        if (this.currentlySelectedCardId) {
            const cardUI = this.handCardUIs.get(this.currentlySelectedCardId);
            if (cardUI) {
                const card = cardUI.getCardData();
                if (card) {
                    console.log('尝试出卡牌:', card.cardName);
                    EventManager.instance.emit(GameEvent.PLAY_CARD_BUTTON_CLICKED, { card });
                }
            }
        } else {
            console.log('没有选中的卡牌');
        }
    }

    onCardSelected(card: ICard | null) {
        console.log('=== GameSceneUI.onCardSelected ===');
        console.log('收到的卡牌:', card?.cardName);
        
        if (!card) {
            console.log('取消选择所有卡牌');
            this.currentlySelectedCardId = null;
            this.isSelectingTargetMode = false;
            this.validTargetPlayerIds.clear();
            this.resetAllCardsVisual();
            this.resetAllPlayersVisual();
        }
        
        console.log('调用updateTargetHighlightsFromManager...');
        this.updateTargetHighlightsFromManager();
        console.log('updateTargetHighlightsFromManager调用完成');
        
        const cardInteractionManager = CardInteractionManager.instance;
        console.log('CardInteractionManager状态:');
        console.log('  isSelectingTarget:', cardInteractionManager.isSelectingTarget());
        console.log('  validTargets:', cardInteractionManager.getValidTargetsList().map(p => p.playerName));
    }

    onPlayerDamaged(data: { player: IPlayer; damage: number; source: IPlayer }) {
        console.log(`${data.player.playerName} 受到 ${data.damage} 点伤害`);
        this.updatePlayerInfoDisplay(data.player);
    }

    onPlayerHealed(data: { player: IPlayer; healAmount: number }) {
        console.log(`${data.player.playerName} 回复 ${data.healAmount} 点血量`);
        this.updatePlayerInfoDisplay(data.player);
    }

    onCardUsed(data: { card: ICard; playerId: string }) {
        console.log('卡牌被使用，添加到出牌区域');
        this.addCardToPlayArea(data.card);
        this.currentlySelectedCardId = null;
        this.isSelectingTargetMode = false;
        this.validTargetPlayerIds.clear();
        this.resetAllCardsVisual();
        this.resetAllPlayersVisual();
        this.updateAllPlayersHandCount();
    }

    updateAllPlayersHandCount() {
        const dataManager = DataManager.instance;
        const gameState = dataManager.getGameState();
        if (!gameState) return;

        gameState.players.forEach(player => {
            this.updatePlayerInfoDisplay(player);
        });
    }

    updateTargetHighlights() {
        console.log('=== GameSceneUI.updateTargetHighlights ===');
        this.updateTargetHighlightsFromManager();
    }

    createPlayersInfoDisplay() {
        if (!this.playersInfoNode) return;

        const dataManager = DataManager.instance;
        const gameState = dataManager.getGameState();

        if (!gameState) return;

        this.clearPlayersInfoDisplay();

        const playerCount = gameState.players.length;
        const nodeWidth = 170;
        const nodeHeight = 130;
        const horizontalSpacing = 15;
        const verticalSpacing = 15;
        const cols = 5;
        const rows = 2;

        gameState.players.forEach((player, index) => {
            const playerNode = this.createPlayerInfoNode(player, index, nodeWidth, nodeHeight);
            
            const col = index % cols;
            const row = Math.floor(index / cols);
            
            const startX = -(cols * nodeWidth + (cols - 1) * horizontalSpacing) / 2 + nodeWidth / 2;
            const startY = (rows * nodeHeight + (rows - 1) * verticalSpacing) / 2 - nodeHeight / 2;
            
            const x = startX + col * (nodeWidth + horizontalSpacing);
            const y = startY - row * (nodeHeight + verticalSpacing);
            
            playerNode.setPosition(x, y, 0);
            this.playersInfoNode.addChild(playerNode);
            this.playerInfoNodes.set(player.playerId, playerNode);
        });
    }

    createPlayerInfoNode(player: IPlayer, index: number, width: number, height: number): Node {
        let node: Node;
        let playerInfoUI: PlayerInfoUI | null = null;

        if (this.playerInfoPrefab) {
            node = instantiate(this.playerInfoPrefab);
            playerInfoUI = node.getComponent(PlayerInfoUI);
            if (!playerInfoUI) {
                playerInfoUI = node.addComponent(PlayerInfoUI);
            }
        } else {
            node = new Node(`PlayerInfo_${player.playerId}`);
            
            const uiTransform = node.addComponent(UITransform);
            uiTransform.setContentSize(width, height);
            
            playerInfoUI = node.addComponent(PlayerInfoUI);
        }

        if (playerInfoUI) {
            playerInfoUI.setPlayerData(player);
            this.playerInfoUIs.set(player.playerId, playerInfoUI);
            console.log(`[GameSceneUI] 保存玩家 ${player.playerName} 的PlayerInfoUI引用`);
        }

        const isTargetRef = { value: false };

        node.on(Node.EventType.TOUCH_START, () => {
            if (!isTargetRef.value) {
                node.setScale(1.08, 1.08, 1);
            }
        });

        node.on(Node.EventType.TOUCH_END, () => {
            const cardInteractionManager = CardInteractionManager.instance;
            const validTargets = cardInteractionManager.getValidTargetsList();
            isTargetRef.value = validTargets.some(p => p.playerId === player.playerId);
            
            if (!isTargetRef.value) {
                node.setScale(1, 1, 1);
            }
            this.onPlayerInfoClicked(player);
        });

        node.on(Node.EventType.TOUCH_CANCEL, () => {
            const cardInteractionManager = CardInteractionManager.instance;
            const validTargets = cardInteractionManager.getValidTargetsList();
            isTargetRef.value = validTargets.some(p => p.playerId === player.playerId);
            
            if (!isTargetRef.value) {
                node.setScale(1, 1, 1);
            }
        });

        node.on(Node.EventType.MOUSE_ENTER, () => {
            const cardInteractionManager = CardInteractionManager.instance;
            const validTargets = cardInteractionManager.getValidTargetsList();
            isTargetRef.value = validTargets.some(p => p.playerId === player.playerId);
            
            if (!isTargetRef.value) {
                node.setScale(1.08, 1.08, 1);
            }
        });

        node.on(Node.EventType.MOUSE_LEAVE, () => {
            const cardInteractionManager = CardInteractionManager.instance;
            const validTargets = cardInteractionManager.getValidTargetsList();
            isTargetRef.value = validTargets.some(p => p.playerId === player.playerId);
            
            if (!isTargetRef.value) {
                node.setScale(1, 1, 1);
            }
        });

        return node;
    }

    onPlayerInfoClicked(player: IPlayer) {
        console.log('=== GameSceneUI.onPlayerInfoClicked ===');
        console.log('点击玩家信息:', player.playerName);
        
        const cardInteractionManager = CardInteractionManager.instance;
        const isSelecting = cardInteractionManager.isSelectingTarget();
        console.log('当前是否在选择目标:', isSelecting);
        
        if (isSelecting) {
            if (this.currentlySelectedTargetId === player.playerId) {
                console.log('取消选择目标');
                this.currentlySelectedTargetId = null;
            } else {
                console.log('选择新目标');
                this.currentlySelectedTargetId = player.playerId;
            }
            console.log('发送TARGET_SELECTED事件');
            EventManager.instance.emit(GameEvent.TARGET_SELECTED, { player });
            this.updateTargetHighlightsFromManager();
        } else {
            console.log('不在选择目标状态，忽略点击');
        }
    }

    clearPlayersInfoDisplay() {
        this.playerInfoNodes.forEach(node => {
            node.destroy();
        });
        this.playerInfoNodes.clear();
        this.playerInfoUIs.clear();
    }

    updatePlayerInfoDisplay(player: IPlayer) {
        const playerInfoUI = this.playerInfoUIs.get(player.playerId);
        if (playerInfoUI) {
            playerInfoUI.setPlayerData(player);
        }
    }

    onCardDragStart(data: { cardId: string, cardUI: CardUI }) {
        console.log('[GameSceneUI] 卡牌开始拖拽:', data.cardId);
        this._isDraggingCard = true;
        this._draggingCardId = data.cardId;
    }

    onCardDragMove(data: { cardId: string, cardUI: CardUI }) {
        if (!this._isDraggingCard || !this._draggingCardId) return;
        
        this.reorderCardsDuringDrag(data.cardUI);
    }

    reorderCardsDuringDrag(draggingUI: CardUI) {
        if (!this.currentPlayer || !draggingUI || !draggingUI.cardData) return;
        
        const draggingId = draggingUI.cardData.cardId;
        const draggingPos = draggingUI.node.getPosition();
        
        let targetIndex = -1;
        const handCards = this.currentPlayer.handCards;
        
        for (let i = 0; i < this.handCardNodes.length; i++) {
            const node = this.handCardNodes[i];
            const cardUI = node.getComponent(CardUI);
            if (cardUI && cardUI.cardData && cardUI.cardData.cardId !== draggingId) {
                const nodePos = node.getPosition();
                if (draggingPos.x < nodePos.x) {
                    targetIndex = i;
                    break;
                }
            }
        }
        
        if (targetIndex === -1) {
            targetIndex = this.handCardNodes.length - 1;
        }
        
        this.updateCardsOrderVisual(draggingId, targetIndex);
    }

    updateCardsOrderVisual(draggingId: string, targetIndex: number) {
        if (!this.currentPlayer) return;
        
        const handCards = this.currentPlayer.handCards;
        const draggingCardIndex = handCards.findIndex(c => c.cardId === draggingId);
        if (draggingCardIndex === -1 || draggingCardIndex === targetIndex) return;
        
        const [draggingCard] = handCards.splice(draggingCardIndex, 1);
        handCards.splice(targetIndex, 0, draggingCard);
        
        this.refreshHandCards();
    }

    onCardDragEnd(data: { cardId: string, cardUI: CardUI }) {
        console.log('[GameSceneUI] 卡牌结束拖拽:', data.cardId);
        this._isDraggingCard = false;
        this._draggingCardId = null;
        this.refreshHandCards();
    }

    onDestroy() {
        EventManager.instance.off(GameEvent.TURN_START);
        EventManager.instance.off(GameEvent.PHASE_CHANGE);
        EventManager.instance.off(GameEvent.PLAY_PHASE_START);
        EventManager.instance.off(GameEvent.HAND_CARDS_UPDATED);
        EventManager.instance.off(GameEvent.DRAW_CARDS);
        EventManager.instance.off(GameEvent.DECK_UPDATED);
        EventManager.instance.off(GameEvent.DISCARD_UPDATED);
        EventManager.instance.off(GameEvent.GAME_STARTED);
        EventManager.instance.off(GameEvent.CARD_SELECTED);
        EventManager.instance.off(GameEvent.PLAYER_DAMAGED);
        EventManager.instance.off(GameEvent.PLAYER_HEALED);
        EventManager.instance.off(GameEvent.CARD_USED);
        EventManager.instance.off('card_drag_start');
        EventManager.instance.off('card_drag_move');
        EventManager.instance.off('card_drag_end');

        if (this.endTurnButton && this.endTurnButton.node && this.endTurnButton.node.isValid) {
            try {
                this.endTurnButton.node.off(Button.EventType.CLICK, this.onEndTurnClick, this);
            } catch (e) {
                console.warn('移除结束回合按钮事件失败:', e);
            }
        }
        if (this.playCardButton && this.playCardButton.node && this.playCardButton.node.isValid) {
            try {
                this.playCardButton.node.off(Button.EventType.CLICK, this.onPlayCardClick, this);
            } catch (e) {
                console.warn('移除出牌按钮事件失败:', e);
            }
        }

        this.clearPlayersInfoDisplay();
    }
}
