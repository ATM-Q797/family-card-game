import { _decorator, Component, Sprite, Label, Color, SpriteFrame, Vec3, Node, EventTouch, UITransform } from 'cc';
import { ICard } from '../data/Interfaces';
import { CardType, CardSuit } from '../data/Enums';
import { EventManager, GameEvent } from '../utils/EventManager';

const { ccclass, property } = _decorator;

@ccclass('CardUI')
export class CardUI extends Component {
    @property(Sprite)
    bgSprite: Sprite | null = null;

    @property(Label)
    cardNameLabel: Label | null = null;

    @property(Sprite)
    suitSprite: Sprite | null = null;

    @property(Label)
    numberLabel: Label | null = null;

    @property(Label)
    effectDescLabel: Label | null = null;

    @property(Sprite)
    cardTypeIcon: Sprite | null = null;

    @property(SpriteFrame)
    spadeSpriteFrame: SpriteFrame | null = null;

    @property(SpriteFrame)
    heartSpriteFrame: SpriteFrame | null = null;

    @property(SpriteFrame)
    clubSpriteFrame: SpriteFrame | null = null;

    @property(SpriteFrame)
    diamondSpriteFrame: SpriteFrame | null = null;

    @property(SpriteFrame)
    frontSpriteFrame: SpriteFrame | null = null;

    @property(SpriteFrame)
    backSpriteFrame: SpriteFrame | null = null;

    @property(Color)
    selectedColor: Color = new Color(255, 255, 0, 255);

    @property(Color)
    normalColor: Color = Color.WHITE;

    private cardData: ICard | null = null;
    private _isSelected: boolean = false;
    private _originalPosition: Vec3 = new Vec3();
    private _hasSetupEvents: boolean = false;
    private _hasSavedOriginalPosition: boolean = false;
    private _isInPlayArea: boolean = false;
    
    private _isDragging: boolean = false;
    private _longPressTimer: number = -1;
    private _longPressThreshold: number = 500;
    private _isDraggingEnabled: boolean = true;
    private _dragStartPosition: Vec3 = new Vec3();
    private _hasStartedDragging: boolean = false;

    onLoad() {
        this.setupTouchEvents();
    }

    setCardData(card: ICard) {
        this.cardData = card;
        this.updateCardDisplay();
        this.setupEventListeners();
    }

    setInPlayArea(isInPlayArea: boolean) {
        this._isInPlayArea = isInPlayArea;
        if (isInPlayArea) {
            this.removeTouchEvents();
        }
    }

    removeTouchEvents() {
        try {
            if (this.node && this.node.isValid) {
                this.node.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
                this.node.off(Node.EventType.TOUCH_END, this.onTouchEnd, this);
                this.node.off(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
                this.node.off(Node.EventType.MOUSE_ENTER, this.onMouseEnter, this);
                this.node.off(Node.EventType.MOUSE_LEAVE, this.onMouseLeave, this);
            }
        } catch (e) {
            console.warn('移除出牌区卡牌触摸事件时出错:', e);
        }
    }

    saveOriginalPosition() {
        this._originalPosition.set(this.node.getPosition());
        this._hasSavedOriginalPosition = true;
        if (this.cardData) {
            console.log(`[CardUI] ${this.cardData.cardName} 保存原始位置:`, this._originalPosition);
        }
    }

    setupTouchEvents() {
        this.node.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
        this.node.on(Node.EventType.MOUSE_ENTER, this.onMouseEnter, this);
        this.node.on(Node.EventType.MOUSE_LEAVE, this.onMouseLeave, this);
    }

    onTouchStart(event: EventTouch) {
        if (this._isInPlayArea) return;
        
        this._hasStartedDragging = false;
        
        console.log(`[CardUI] ${this.cardData?.cardName} 触摸开始`);
        
        this._longPressTimer = setTimeout(() => {
            this.startDrag(event);
        }, this._longPressThreshold) as unknown as number;
        
        if (!this._isSelected) {
            this.node.setScale(1.05, 1.05, 1);
        }
    }

    onTouchMove(event: EventTouch) {
        if (this._isInPlayArea) return;
        
        if (this._isDragging) {
            this.handleDrag(event);
        }
    }

    onTouchEnd(event: EventTouch) {
        if (this._isInPlayArea) return;
        
        console.log(`[CardUI] ${this.cardData?.cardName} 触摸结束`);
        
        if (this._longPressTimer !== -1) {
            clearTimeout(this._longPressTimer as unknown as number);
            this._longPressTimer = -1;
        }
        
        if (this._isDragging) {
            this._hasStartedDragging = true;
            this.endDrag(event);
        } else if (!this._isSelected) {
            this.node.setScale(1, 1, 1);
        }
    }

    onTouchCancel(event: EventTouch) {
        if (this._isInPlayArea) return;
        
        if (this._longPressTimer !== -1) {
            clearTimeout(this._longPressTimer as unknown as number);
            this._longPressTimer = -1;
        }
        
        if (this._isDragging) {
            this._hasStartedDragging = true;
            this.endDrag(event);
        } else if (!this._isSelected) {
            this.node.setScale(1, 1, 1);
        }
    }

    hasStartedDragging(): boolean {
        return this._hasStartedDragging || this._isDragging;
    }

    startDrag(event: EventTouch) {
        if (this._isInPlayArea) return;
        
        console.log(`[CardUI] ${this.cardData?.cardName} 开始拖拽`);
        this._isDragging = true;
        this._dragStartPosition.set(this.node.getPosition());
        
        this.node.setScale(1.2, 1.2, 1);
        
        EventManager.instance.emit('card_drag_start', { 
            cardId: this.cardData?.cardId, 
            cardUI: this 
        });
    }

    handleDrag(event: EventTouch) {
        const uiTrans = this.node.getComponent(UITransform);
        if (uiTrans && this.node.parent) {
            const parentUit = this.node.parent.getComponent(UITransform);
            if (parentUit) {
                const pos = event.getUILocation();
                const localPos = parentUit.convertToNodeSpaceAR(new Vec3(pos.x, pos.y, 0));
                this.node.setPosition(localPos.x, localPos.y, 0);
            }
        }
        
        EventManager.instance.emit('card_drag_move', { 
            cardId: this.cardData?.cardId, 
            cardUI: this 
        });
    }

    endDrag(event: EventTouch) {
        console.log(`[CardUI] ${this.cardData?.cardName} 结束拖拽`);
        this._isDragging = false;
        
        if (!this._isSelected) {
            this.node.setScale(1, 1, 1);
        }
        
        EventManager.instance.emit('card_drag_end', { 
            cardId: this.cardData?.cardId, 
            cardUI: this 
        });
    }

    onMouseEnter() {
        if (!this._isSelected) {
            this.node.setScale(1.08, 1.08, 1);
        }
    }

    onMouseLeave() {
        if (!this._isSelected) {
            this.node.setScale(1, 1, 1);
        }
    }

    getCardData(): ICard | null {
        return this.cardData;
    }

    setupEventListeners() {
        if (!this._hasSetupEvents) {
            EventManager.instance.on(GameEvent.CARD_SELECTED, this.onCardSelected, this);
            this._hasSetupEvents = true;
        }
    }

    removeEventListeners() {
        if (this._hasSetupEvents) {
            try {
                EventManager.instance.off(GameEvent.CARD_SELECTED, this.onCardSelected, this);
                this._hasSetupEvents = false;
            } catch (e) {
                console.warn('[CardUI] 移除事件监听器出错:', e);
            }
        }
    }

    onCardSelected(card: ICard | null) {
        if (!this.node || !this.node.isValid) {
            console.log('[CardUI] 节点已无效，移除事件监听器');
            this.removeEventListeners();
            return;
        }
        
        if (!this.cardData) {
            console.log('[CardUI] 没有cardData，忽略');
            return;
        }
        
        try {
            console.log(`[CardUI] 收到CARD_SELECTED事件, 当前卡牌: ${this.cardData.cardName}, 选中卡牌: ${card?.cardName}`);

            const shouldSelect = card && card.cardId === this.cardData.cardId;
            console.log(`[CardUI] ${this.cardData.cardName} 设置选中状态: ${shouldSelect}`);
            
            this.setSelected(shouldSelect);
        } catch (e) {
            console.warn('[CardUI] onCardSelected出错:', e);
        }
    }

    setSelected(isSelected: boolean) {
        if (!this.cardData) {
            return;
        }
        
        if (this._isSelected === isSelected) {
            console.log(`[CardUI] ${this.cardData.cardName} 状态未改变，跳过`);
            return;
        }
        
        console.log(`[CardUI] ${this.cardData.cardName} 状态改变: ${this._isSelected} -> ${isSelected}`);
        this._isSelected = isSelected;
        this.updateSelectedDisplay();
    }

    isSelected(): boolean {
        return this._isSelected;
    }

    updateSelectedDisplay() {
        if (!this.cardData) {
            return;
        }
        
        console.log(`[CardUI] updateSelectedDisplay, ${this.cardData.cardName}, _isSelected: ${this._isSelected}`);
        
        if (!this._hasSavedOriginalPosition) {
            this.saveOriginalPosition();
        }
        
        if (this._isSelected) {
            console.log(`[CardUI] ${this.cardData.cardName} 应用选中效果`);
            
            if (this.bgSprite) {
                this.bgSprite.color = this.selectedColor;
                console.log(`[CardUI] ${this.cardData.cardName} bgSprite颜色已设置为黄色`);
            }
            
            this.node.setScale(1.15, 1.15, 1);
            console.log(`[CardUI] ${this.cardData.cardName} 缩放已设置为1.15`);
            
            if (this._hasSavedOriginalPosition) {
                const newPos = new Vec3(
                    this._originalPosition.x, 
                    this._originalPosition.y + 40, 
                    this._originalPosition.z
                );
                this.node.setPosition(newPos);
                console.log(`[CardUI] ${this.cardData.cardName} 位置已设置为:`, newPos);
            }
        } else {
            console.log(`[CardUI] ${this.cardData.cardName} 恢复正常状态`);
            
            if (this.bgSprite) {
                this.bgSprite.color = this.normalColor;
                console.log(`[CardUI] ${this.cardData.cardName} bgSprite颜色已恢复`);
            }
            
            this.node.setScale(1, 1, 1);
            console.log(`[CardUI] ${this.cardData.cardName} 缩放已恢复`);
            
            if (this._hasSavedOriginalPosition) {
                this.node.setPosition(this._originalPosition);
                console.log(`[CardUI] ${this.cardData.cardName} 位置已恢复:`, this._originalPosition);
            }
        }
    }

    updateCardDisplay() {
        if (!this.cardData) return;

        this.updateCardName();
        this.updateSuit();
        this.updateNumber();
        this.updateEffectDesc();
        this.updateCardTypeTheme();
    }

    updateCardName() {
        if (this.cardNameLabel && this.cardData) {
            this.cardNameLabel.string = this.cardData.cardName;
        }
    }

    updateSuit() {
        if (this.suitSprite && this.cardData) {
            let spriteFrame: SpriteFrame | null = null;
            switch (this.cardData.suit) {
                case CardSuit.SPADE:
                    spriteFrame = this.spadeSpriteFrame;
                    break;
                case CardSuit.HEART:
                    spriteFrame = this.heartSpriteFrame;
                    break;
                case CardSuit.CLUB:
                    spriteFrame = this.clubSpriteFrame;
                    break;
                case CardSuit.DIAMOND:
                    spriteFrame = this.diamondSpriteFrame;
                    break;
            }
            if (spriteFrame) {
                this.suitSprite.spriteFrame = spriteFrame;
            }
        }
    }

    updateNumber() {
        if (this.numberLabel && this.cardData) {
            this.numberLabel.string = this.cardData.number;
            this.numberLabel.color = this.getSuitColor(this.cardData.suit);
        }
    }

    updateEffectDesc() {
        if (this.effectDescLabel && this.cardData) {
            this.effectDescLabel.string = this.cardData.effectDesc;
        }
    }

    updateCardTypeTheme() {
        if (!this.cardData) return;

        const color = this.getCardTypeColor(this.cardData.cardType);
        
        if (this.cardNameLabel) {
            this.cardNameLabel.color = color;
        }

        if (this.bgSprite && !this._isSelected) {
            this.bgSprite.color = this.normalColor;
        }
    }

    getSuitColor(suit: CardSuit): Color {
        switch (suit) {
            case CardSuit.SPADE:
            case CardSuit.CLUB:
                return new Color(0, 0, 0, 255);
            case CardSuit.HEART:
            case CardSuit.DIAMOND:
                return new Color(200, 0, 0, 255);
            default:
                return Color.BLACK;
        }
    }

    getCardTypeColor(cardType: CardType): Color {
        switch (cardType) {
            case CardType.BASIC:
                return new Color(180, 50, 50, 255);
            case CardType.JINANG:
                return new Color(200, 150, 50, 255);
            case CardType.EQUIPMENT:
                return new Color(80, 100, 150, 255);
            default:
                return Color.BLACK;
        }
    }

    setFaceUp(isFaceUp: boolean) {
        if (this.bgSprite) {
            if (isFaceUp && this.frontSpriteFrame) {
                this.bgSprite.spriteFrame = this.frontSpriteFrame;
            } else if (!isFaceUp && this.backSpriteFrame) {
                this.bgSprite.spriteFrame = this.backSpriteFrame;
            }
        }

        const isActive = isFaceUp;
        if (this.cardNameLabel) this.cardNameLabel.node.active = isActive;
        if (this.suitSprite) this.suitSprite.node.active = isActive;
        if (this.numberLabel) this.numberLabel.node.active = isActive;
        if (this.effectDescLabel) this.effectDescLabel.node.active = isActive;
        if (this.cardTypeIcon) this.cardTypeIcon.node.active = isActive;
    }

    protected onDestroy() {
        console.log('[CardUI] 组件销毁，清理事件监听器');
        this.removeEventListeners();
        try {
            if (this.node && this.node.isValid) {
                this.node.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
                this.node.off(Node.EventType.TOUCH_END, this.onTouchEnd, this);
                this.node.off(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
                this.node.off(Node.EventType.MOUSE_ENTER, this.onMouseEnter, this);
                this.node.off(Node.EventType.MOUSE_LEAVE, this.onMouseLeave, this);
            }
        } catch (e) {
            console.warn('清理CardUI事件时出错:', e);
        }
    }
}
