import { _decorator, Component, Node, Button, Label, Color, Prefab, instantiate } from 'cc';
import { ISkill, IPlayer } from '../data/Interfaces';
import { SkillTriggerType } from '../data/Enums';
import { EventManager, GameEvent } from '../utils/EventManager';

const { ccclass, property } = _decorator;

@ccclass('SkillButtonsUI')
export class SkillButtonsUI extends Component {
    @property(Node)
    buttonsContainer: Node | null = null;

    @property(Prefab)
    skillButtonPrefab: Prefab | null = null;

    private currentPlayer: IPlayer | null = null;
    private skillButtons: Map<string, Node> = new Map();

    onLoad() {
        console.log('=== SkillButtonsUI onLoad ===');
        this.setupEventListeners();
        this.logContainerInfo();
    }

    logContainerInfo() {
        console.log('[SkillButtonsUI] Buttons Container:', this.buttonsContainer);
        console.log('[SkillButtonsUI] Skill Button Prefab:', this.skillButtonPrefab);
    }

    setupEventListeners() {
        EventManager.instance.on(GameEvent.TURN_START, this.onTurnStart.bind(this));
        EventManager.instance.on(GameEvent.GAME_STARTED, this.onGameStarted.bind(this));
    }

    onGameStarted(gameState: any) {
        console.log('=== SkillButtonsUI onGameStarted ===');
        if (gameState && gameState.players && gameState.players.length > 0) {
            this.currentPlayer = gameState.players[0];
            console.log('[SkillButtonsUI] 初始玩家:', this.currentPlayer?.playerName);
            this.updateSkillButtons();
        }
    }

    onTurnStart(data: any) {
        console.log('=== SkillButtonsUI onTurnStart ===');
        console.log('[SkillButtonsUI] 收到数据:', data);
        this.currentPlayer = data.player;
        console.log('[SkillButtonsUI] 当前玩家:', this.currentPlayer?.playerName);
        this.updateSkillButtons();
    }

    setCurrentPlayer(player: IPlayer) {
        console.log('=== SkillButtonsUI setCurrentPlayer ===');
        this.currentPlayer = player;
        console.log('[SkillButtonsUI] 设置玩家:', player?.playerName);
        this.updateSkillButtons();
    }

    updateSkillButtons() {
        console.log('=== SkillButtonsUI updateSkillButtons ===');
        
        if (!this.buttonsContainer) {
            console.error('[SkillButtonsUI] buttonsContainer 为 null！');
            return;
        }
        
        if (!this.skillButtonPrefab) {
            console.error('[SkillButtonsUI] skillButtonPrefab 为 null！');
            return;
        }

        console.log('[SkillButtonsUI] 清空现有按钮');
        this.skillButtons.clear();
        this.buttonsContainer.removeAllChildren();

        if (!this.currentPlayer) {
            console.log('[SkillButtonsUI] 没有当前玩家');
            return;
        }

        if (!this.currentPlayer.character) {
            console.error('[SkillButtonsUI] 当前玩家没有角色数据！');
            console.error('[SkillButtonsUI] currentPlayer:', this.currentPlayer);
            return;
        }

        if (!this.currentPlayer.character.skills) {
            console.error('[SkillButtonsUI] 当前角色没有技能数据！');
            console.error('[SkillButtonsUI] character:', this.currentPlayer.character);
            return;
        }

        const skills = this.currentPlayer.character.skills.slice(0, 3);
        console.log(`[SkillButtonsUI] 技能数量: ${skills.length}`);
        console.log('[SkillButtonsUI] 技能列表:', skills.map(s => s.skillName));

        skills.forEach((skill, index) => {
            console.log(`[SkillButtonsUI] 创建技能按钮 ${index + 1}: ${skill.skillName}`);
            
            try {
                const buttonNode = instantiate(this.skillButtonPrefab);
                if (!buttonNode) {
                    console.error('[SkillButtonsUI] 实例化预制体失败！');
                    return;
                }

                this.buttonsContainer.addChild(buttonNode);
                this.skillButtons.set(skill.skillId, buttonNode);
                console.log('[SkillButtonsUI] 按钮已添加到容器');

                const nameLabel = buttonNode.getChildByName('SkillNameLabel');
                if (!nameLabel) {
                    console.error('[SkillButtonsUI] 找不到 SkillNameLabel 子节点！');
                } else {
                    const labelComp = nameLabel.getComponent(Label);
                    if (labelComp) {
                        labelComp.string = skill.skillName;
                        console.log(`[SkillButtonsUI] 技能名称已设置: ${skill.skillName}`);
                    } else {
                        console.error('[SkillButtonsUI] SkillNameLabel 没有 Label 组件！');
                    }
                }

                const button = buttonNode.getComponent(Button);
                if (button) {
                    const isActive = skill.triggerType === SkillTriggerType.ACTIVE;
                    
                    button.interactable = isActive;
                    
                    if (!isActive) {
                        const bgSprite = buttonNode.getComponent('cc.Sprite');
                        if (bgSprite) {
                            bgSprite.color = new Color(128, 128, 128, 255);
                        }
                    }

                    button.node.on(Button.EventType.CLICK, () => {
                        this.onSkillButtonClick(skill);
                    }, this);
                }

                buttonNode.on(Node.EventType.MOUSE_ENTER, () => {
                    console.log(`[SkillButtonsUI] 鼠标悬停: ${skill.skillName}`);
                }, this);

                buttonNode.on(Node.EventType.MOUSE_LEAVE, () => {
                    console.log(`[SkillButtonsUI] 鼠标离开: ${skill.skillName}`);
                }, this);

            } catch (e) {
                console.error('[SkillButtonsUI] 创建技能按钮出错:', e);
            }
        });

        console.log('[SkillButtonsUI] 按钮创建完成，容器子节点数量:', this.buttonsContainer.children.length);

        this.scheduleOnce(() => {
            this.forceUpdateLayout();
        }, 0.05);
    }

    forceUpdateLayout() {
        if (!this.buttonsContainer) return;
        
        const layout = this.buttonsContainer.getComponent('cc.Layout');
        if (layout) {
            console.log('[SkillButtonsUI] 强制更新Layout');
            (layout as any).updateLayout();
        }
    }

    onSkillButtonClick(skill: ISkill) {
        console.log(`=== SkillButtonsUI onSkillButtonClick: ${skill.skillName} ===`);
        
        const isActive = skill.triggerType === SkillTriggerType.ACTIVE;
        
        if (!isActive) {
            console.log('[SkillButtonsUI] 这是被动技能，不可触发');
            const playLogUI = (window as any).PlayLogUI;
            if (playLogUI && playLogUI.instance) {
                playLogUI.instance.addCustomLog('这是被动技能，不可主动触发');
            }
            return;
        }

        console.log('[SkillButtonsUI] 点击主动技能');
        
        if (this.currentPlayer) {
            const context = {
                player: this.currentPlayer
            };
            
            if (skill.canTrigger(context)) {
                skill.execute(context);
                this.updateSkillButtons();
            }
        }
    }

    clearSkillButtons() {
        this.skillButtons.clear();
        if (this.buttonsContainer) {
            this.buttonsContainer.removeAllChildren();
        }
    }

    protected onDestroy() {
        EventManager.instance.off(GameEvent.TURN_START);
        EventManager.instance.off(GameEvent.GAME_STARTED);
    }
}
