import { _decorator, Component, Node, Button, Label, Sprite, UITransform, Vec3, input, Input, EventTouch, assetManager, SpriteFrame, ImageAsset, Texture2D } from 'cc';
import { GameManager, GameScene } from '../managers/GameManager';
import { getAllCharacters, CharacterConfig } from '../data/CharacterData';
import { Utils } from '../utils/Utils';
import { TooltipUI } from './TooltipUI';
import { CardDetailUI } from './CardDetailUI';

const { ccclass, property } = _decorator;

@ccclass('PlayerSelectUI')
export class PlayerSelectUI extends Component {
    @property(Sprite)
    bgSprite: Sprite | null = null;

    @property([Node])
    playerInfoNodes: Node[] = [];

    @property([SpriteFrame])
    characterAvatarFrames: SpriteFrame[] = [];

    @property(Label)
    playerCountLabel: Label | null = null;

    @property(Button)
    minusButton: Button | null = null;

    @property(Button)
    plusButton: Button | null = null;

    @property(Button)
    confirmButton: Button | null = null;

    @property(Button)
    backButton: Button | null = null;

    private playerCount: number = 4;
    private selectedCharacters: CharacterConfig[] = [];
    private nodeCharacterMap: Map<Node, CharacterConfig> = new Map();
    private avatarFrameMap: Map<string, SpriteFrame> = new Map();
    private avatarClickHandlers: Map<Node, Function> = new Map();

    onLoad() {
        console.log('PlayerSelectUI onLoad');
        const gameManager = GameManager.instance;
        this.playerCount = gameManager.playerCount;
        this.initAvatarMap();
        this.initUI();
        this.setupEvents();
    }

    initAvatarMap() {
        this.avatarFrameMap.clear();
        const allCharacters = getAllCharacters();
        
        console.log('初始化头像映射，配置的头像数量:', this.characterAvatarFrames.length);
        
        this.characterAvatarFrames.forEach((frame, index) => {
            if (frame && index < allCharacters.length) {
                const character = allCharacters[index];
                this.avatarFrameMap.set(character.characterId, frame);
                console.log(`  映射 ${character.characterName} -> 头像 ${index}`);
            }
        });
    }

    start() {
        console.log('PlayerSelectUI start');
        this.updatePlayerInfos();
    }

    initUI() {
        this.updatePlayerCountLabel();
    }

    setupEvents() {
        if (this.minusButton) {
            this.minusButton.node.on(Button.EventType.CLICK, this.onMinusClick, this);
        }

        if (this.plusButton) {
            this.plusButton.node.on(Button.EventType.CLICK, this.onPlusClick, this);
        }

        if (this.confirmButton) {
            this.confirmButton.node.on(Button.EventType.CLICK, this.onConfirmClick, this);
        }

        if (this.backButton) {
            this.backButton.node.on(Button.EventType.CLICK, this.onBackClick, this);
        }
    }

    onMinusClick() {
        if (this.playerCount > 2) {
            this.playerCount--;
            this.updatePlayerCountLabel();
            this.updatePlayerInfos();
        }
    }

    onPlusClick() {
        if (this.playerCount < 10) {
            this.playerCount++;
            this.updatePlayerCountLabel();
            this.updatePlayerInfos();
        }
    }

    updatePlayerCountLabel() {
        if (this.playerCountLabel) {
            this.playerCountLabel.string = `玩家人数: ${this.playerCount}`;
        }
    }

    updatePlayerInfos() {
        console.log('=== updatePlayerInfos 开始 ===');
        console.log('玩家人数:', this.playerCount);
        console.log('playerInfoNodes 数量:', this.playerInfoNodes.length);
        
        const allCharacters = getAllCharacters();
        console.log('可用角色数量:', allCharacters.length);
        
        const shuffledCharacters = Utils.shuffle([...allCharacters]);
        
        this.selectedCharacters = [];
        for (let i = 0; i < this.playerCount; i++) {
            const character = shuffledCharacters[i % shuffledCharacters.length];
            this.selectedCharacters.push(character);
        }
        console.log('选中的角色:', this.selectedCharacters.map(c => c.characterName));

        this.playerInfoNodes.forEach((node, index) => {
            console.log(`处理节点 ${index}:`, node ? node.name : 'null');
            if (index < this.playerCount) {
                if (node) {
                    node.active = true;
                    this.updatePlayerInfoNode(node, index, this.selectedCharacters[index]);
                }
            } else {
                if (node) {
                    node.active = false;
                }
            }
        });
        console.log('=== updatePlayerInfos 结束 ===');
    }

    updatePlayerInfoNode(node: Node, index: number, character: CharacterConfig) {
        console.log(`更新节点 ${index}:`, node.name, '角色:', character.characterName);
        this.nodeCharacterMap.set(node, character);
        
        const allLabels: Label[] = node.getComponentsInChildren(Label);
        console.log('  总共找到', allLabels.length, '个 Label (递归查找)');
        allLabels.forEach((label, i) => {
            console.log(`  Label[${i}]:`, label.node.name, '路径:', this.getNodePath(label.node), '当前文本:', label.string);
            label.node.active = false;
        });
        
        const allSprites: Sprite[] = node.getComponentsInChildren(Sprite);
        console.log('  总共找到', allSprites.length, '个 Sprite (递归查找)');
        allSprites.forEach((sprite, i) => {
            console.log(`  Sprite[${i}]:`, sprite.node.name, '路径:', this.getNodePath(sprite.node));
        });
        
        if (allSprites.length >= 1) {
            this.loadAvatar(allSprites[0], character);
            this.setupAvatarClick(allSprites[0].node, index, character);
        }
    }

    loadAvatar(sprite: Sprite, character: CharacterConfig) {
        const spriteFrame = this.avatarFrameMap.get(character.characterId);
        if (spriteFrame && sprite.node && sprite.node.isValid) {
            sprite.spriteFrame = spriteFrame;
            console.log('  - 头像设置成功:', character.characterName);
        } else {
            console.warn('  - 未找到头像:', character.characterName);
        }
    }

    setupAvatarClick(avatarNode: Node, index: number, character: CharacterConfig) {
        const oldHandler = this.avatarClickHandlers.get(avatarNode);
        if (oldHandler) {
            avatarNode.off(Input.EventType.TOUCH_START, oldHandler, this);
        }

        const handler = (event: EventTouch) => {
            event.propagationStopped = true;
            this.onAvatarClick(index, character);
        };
        
        avatarNode.on(Input.EventType.TOUCH_START, handler, this);
        this.avatarClickHandlers.set(avatarNode, handler);
    }

    onAvatarClick(index: number, character: CharacterConfig) {
        console.log('点击头像:', index, character.characterName);
        
        const isLord = index === 0;
        const avatarFrame = this.avatarFrameMap.get(character.characterId);
        
        if (!CardDetailUI['instance']) {
            console.warn('CardDetailUI.instance 为 null，尝试手动查找节点...');
            this.tryFindAndInitCardDetail();
        }
        
        CardDetailUI.show(index, character, isLord, avatarFrame);
    }

    tryFindAndInitCardDetail() {
        console.log('=== 开始查找 CardDetail 节点 ===');
        
        const canvas = this.node.parent;
        if (!canvas) {
            console.error('找不到 this.node.parent 为 null');
            return;
        }
        console.log('this.node.parent:', canvas.name);
        
        console.log('Canvas 的所有子节点:');
        canvas.children.forEach((child, i) => {
            console.log(`  [${i}]:`, child.name, 'active:', child.active);
        });
        
        let cardDetail = canvas.getChildByName('CardDetail');
        if (!cardDetail) {
            console.warn('在 Canvas 直接子节点中找不到 CardDetail，尝试递归查找...');
            cardDetail = this.findNodeRecursive(canvas, 'CardDetail');
        }
        
        if (!cardDetail) {
            console.error('完全找不到 CardDetail 节点！');
            console.error('请确认：');
            console.error('  1. 节点名称是否为 "CardDetail"（注意大小写！');
            console.error('  2. 节点是否在场景中');
            console.error('  3. 节点是否被隐藏没关系，只要在场景中就能找到');
            return;
        }
        
        console.log('找到 CardDetail 节点:', cardDetail.name, 'active:', cardDetail.active);
        
        let cardDetailUI = cardDetail.getComponent('CardDetailUI');
        if (!cardDetailUI) {
            console.error('CardDetail 节点上没有找到 CardDetailUI 脚本！');
            return;
        }
        
        console.log('找到 CardDetailUI 脚本，手动初始化 instance');
        CardDetailUI['instance'] = cardDetailUI;
        cardDetailUI['onLoad']();
    }

    findNodeRecursive(root: Node, name: string): Node | null {
        if (root.name === name) {
            return root;
        }
        for (const child of root.children) {
            const found = this.findNodeRecursive(child, name);
            if (found) {
                return found;
            }
        }
        return null;
    }

    setupSkillTooltip(skillNode: Node, character: CharacterConfig) {
        skillNode.on(Input.EventType.TOUCH_START, (event: EventTouch) => {
            this.showSkillTooltip(skillNode, character);
        }, this);
        
        skillNode.on(Input.EventType.TOUCH_END, () => {
            TooltipUI.hide();
        }, this);
        
        skillNode.on(Input.EventType.TOUCH_CANCEL, () => {
            TooltipUI.hide();
        }, this);
    }

    showSkillTooltip(skillNode: Node, character: CharacterConfig) {
        const uiTransform = skillNode.getComponent(UITransform);
        if (!uiTransform) return;

        const worldPos = new Vec3();
        skillNode.getWorldPosition(worldPos);
        
        const canvas = this.node.parent;
        if (canvas) {
            const localPos = canvas.getComponent(UITransform)?.convertToNodeSpaceAR(worldPos);
            if (localPos) {
                localPos.y += uiTransform.height / 2 + 20;
                
                let title = character.characterName + ' - 技能';
                let content = '';
                character.skills.forEach((skill, i) => {
                    content += `【${skill.skillName}】\n${skill.description}\n\n`;
                });
                
                TooltipUI.show(title, content.trim(), localPos);
            }
        }
    }

    getNodePath(node: Node): string {
        let path = node.name;
        let current = node.parent;
        while (current && current.name !== 'Canvas') {
            path = current.name + '/' + path;
            current = current.parent;
        }
        return path;
    }

    onConfirmClick() {
        console.log('确认开始，玩家人数:', this.playerCount);
        const gameManager = GameManager.instance;
        gameManager.setPlayerCount(this.playerCount);
        gameManager.startGame();
    }

    onBackClick() {
        console.log('返回');
        const gameManager = GameManager.instance;
        gameManager.goToMainMenu();
    }

    onDestroy() {
        this.avatarClickHandlers.forEach((handler, node) => {
            if (node && node.isValid) {
                try {
                    node.off(Input.EventType.TOUCH_START, handler, this);
                } catch (e) {
                    console.warn('移除头像点击事件失败:', e);
                }
            }
        });
        this.avatarClickHandlers.clear();

        if (this.minusButton && this.minusButton.node && this.minusButton.node.isValid) {
            try {
                this.minusButton.node.off(Button.EventType.CLICK, this.onMinusClick, this);
            } catch (e) {
                console.warn('移除减号按钮事件失败:', e);
            }
        }
        if (this.plusButton && this.plusButton.node && this.plusButton.node.isValid) {
            try {
                this.plusButton.node.off(Button.EventType.CLICK, this.onPlusClick, this);
            } catch (e) {
                console.warn('移除加号按钮事件失败:', e);
            }
        }
        if (this.confirmButton && this.confirmButton.node && this.confirmButton.node.isValid) {
            try {
                this.confirmButton.node.off(Button.EventType.CLICK, this.onConfirmClick, this);
            } catch (e) {
                console.warn('移除确认按钮事件失败:', e);
            }
        }
        if (this.backButton && this.backButton.node && this.backButton.node.isValid) {
            try {
                this.backButton.node.off(Button.EventType.CLICK, this.onBackClick, this);
            } catch (e) {
                console.warn('移除返回按钮事件失败:', e);
            }
        }
    }
}
