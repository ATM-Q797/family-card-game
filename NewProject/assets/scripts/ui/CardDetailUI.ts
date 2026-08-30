import { _decorator, Component, Node, Sprite, Label, Button, UITransform, Vec3, tween, SpriteFrame } from 'cc';
import { CharacterConfig } from '../data/CharacterData';

const { ccclass, property } = _decorator;

@ccclass('CardDetailUI')
export class CardDetailUI extends Component {
    @property(Node)
    bgNode: Node | null = null;

    @property(Sprite)
    avatarSprite: Sprite | null = null;

    @property(Label)
    playerLabel: Label | null = null;

    @property(Label)
    characterLabel: Label | null = null;

    @property(Label)
    hpLabel: Label | null = null;

    @property(Label)
    skillLabel: Label | null = null;

    @property(Label)
    lordLabel: Label | null = null;

    @property(Button)
    closeButton: Button | null = null;

    private static instance: CardDetailUI | null = null;

    onLoad() {
        console.log('CardDetailUI onLoad');
        CardDetailUI.instance = this;
        this.node.active = false;

        console.log('  bgNode:', this.bgNode);
        console.log('  avatarSprite:', this.avatarSprite);
        console.log('  playerLabel:', this.playerLabel);
        console.log('  characterLabel:', this.characterLabel);
        console.log('  hpLabel:', this.hpLabel);
        console.log('  skillLabel:', this.skillLabel);
        console.log('  lordLabel:', this.lordLabel);
        console.log('  closeButton:', this.closeButton);

        if (this.bgNode) {
            this.bgNode.on(Node.EventType.TOUCH_START, this.onBgClick, this);
        }

        if (this.closeButton && this.closeButton.node) {
            this.closeButton.node.on(Button.EventType.CLICK, this.onCloseClick, this);
        }
    }

    onDestroy() {
        if (CardDetailUI.instance === this) {
            CardDetailUI.instance = null;
        }

        if (this.bgNode && this.bgNode.isValid) {
            try {
                this.bgNode.off(Node.EventType.TOUCH_START, this.onBgClick, this);
            } catch (e) {
                console.warn('移除背景点击事件失败:', e);
            }
        }

        if (this.closeButton && this.closeButton.node && this.closeButton.node.isValid) {
            try {
                this.closeButton.node.off(Button.EventType.CLICK, this.onCloseClick, this);
            } catch (e) {
                console.warn('移除关闭按钮事件失败:', e);
            }
        }
    }

    static show(playerIndex: number, character: CharacterConfig, isLord: boolean, avatarFrame: SpriteFrame | null) {
        console.log('CardDetailUI.show 被调用');
        console.log('  instance:', CardDetailUI.instance);
        if (CardDetailUI.instance) {
            CardDetailUI.instance.showDetail(playerIndex, character, isLord, avatarFrame);
        } else {
            console.error('CardDetailUI.instance 为 null！请检查 CardDetail 节点是否挂载了 CardDetailUI 脚本，且场景已加载');
        }
    }

    static hide() {
        if (CardDetailUI.instance) {
            CardDetailUI.instance.hideDetail();
        }
    }

    showDetail(playerIndex: number, character: CharacterConfig, isLord: boolean, avatarFrame: SpriteFrame | null) {
        console.log('CardDetailUI.showDetail 被调用');
        console.log('  playerIndex:', playerIndex);
        console.log('  character:', character.characterName);
        console.log('  isLord:', isLord);
        console.log('  avatarFrame:', avatarFrame);
        console.log('  this.node:', this.node);
        console.log('  this.node.parent:', this.node.parent);
        console.log('  this.node siblingIndex:', this.node.getSiblingIndex());

        if (this.playerLabel) {
            this.playerLabel.string = `玩家${playerIndex + 1}`;
            console.log('  - 设置 playerLabel 成功');
        } else {
            console.warn('  - playerLabel 为 null');
        }

        if (this.characterLabel) {
            this.characterLabel.string = character.characterName;
            console.log('  - 设置 characterLabel 成功');
        } else {
            console.warn('  - characterLabel 为 null');
        }

        if (this.hpLabel) {
            this.hpLabel.string = `血量: ${character.hpMax}`;
            console.log('  - 设置 hpLabel 成功');
        } else {
            console.warn('  - hpLabel 为 null');
        }

        if (this.skillLabel) {
            let skillText = '';
            character.skills.forEach((skill, i) => {
                skillText += `【${skill.skillName}】\n${skill.description}\n\n`;
            });
            this.skillLabel.string = skillText.trim();
            console.log('  - 设置 skillLabel 成功');
        } else {
            console.warn('  - skillLabel 为 null');
        }

        if (this.lordLabel) {
            this.lordLabel.string = isLord ? '[主公]' : '';
            this.lordLabel.node.active = isLord;
            console.log('  - 设置 lordLabel 成功, active:', isLord);
        } else {
            console.warn('  - lordLabel 为 null');
        }

        if (this.avatarSprite && avatarFrame) {
            this.avatarSprite.spriteFrame = avatarFrame;
            console.log('  - 设置 avatarSprite 成功');
        } else {
            console.warn('  - avatarSprite 或 avatarFrame 为 null');
        }

        this.node.active = true;
        
        this.node.setSiblingIndex(999);
        console.log('  - 节点已设置为 active，siblingIndex 设为 999');
        console.log('  - 节点位置:', this.node.position);
        console.log('  - 节点缩放:', this.node.scale);
        
        this.playShowAnimation();
    }

    hideDetail() {
        this.playHideAnimation(() => {
            this.node.active = false;
        });
    }

    playShowAnimation() {
        this.node.setScale(0.5, 0.5, 1);
        this.node.setPosition(0, 0, 0);

        tween(this.node)
            .to(0.2, { scale: new Vec3(1.1, 1.1, 1) })
            .to(0.1, { scale: new Vec3(1, 1, 1) })
            .start();
    }

    playHideAnimation(callback?: () => void) {
        tween(this.node)
            .to(0.15, { scale: new Vec3(0.8, 0.8, 1) })
            .to(0.15, { scale: new Vec3(0, 0, 1) })
            .call(() => {
                if (callback) {
                    callback();
                }
            })
            .start();
    }

    onBgClick() {
        this.hideDetail();
    }

    onCloseClick() {
        this.hideDetail();
    }
}
