import { IPlayer, ICard, ISkill, SkillContext } from '../data/Interfaces';
import { SkillTriggerType, SkillPhase, CardSuit, CardType, BasicCardSubType, JinangCardSubType } from '../data/Enums';
import { DataManager } from './DataManager';
import { TurnManager } from './TurnManager';
import { EventManager, GameEvent } from '../utils/EventManager';
import { Utils } from '../utils/Utils';

export class SkillImplementations {
    private static _instance: SkillImplementations | null = null;

    public static get instance(): SkillImplementations {
        if (!this._instance) {
            this._instance = new SkillImplementations();
        }
        return this._instance;
    }

    private constructor() {}

    public createSkill(skillId: string, skillName: string, triggerType: SkillTriggerType, triggerPhase: SkillPhase[], description: string): ISkill {
        const skillImpl = this.getSkillImplementation(skillId);
        
        return {
            skillId,
            skillName,
            triggerType,
            triggerPhase,
            description,
            canTrigger: skillImpl.canTrigger,
            execute: skillImpl.execute
        };
    }

    private getSkillImplementation(skillId: string): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        switch (skillId) {
            case 'skill_keqindong_1':
                return this.keqindongSkill1();
            case 'skill_keqindong_2':
                return this.keqindongSkill2();
            case 'skill_cengdezhong_1':
                return this.cengdezhongSkill1();
            case 'skill_cengdezhong_2':
                return this.cengdezhongSkill2();
            case 'skill_xiaoting_1':
                return this.xiaotingSkill1();
            case 'skill_xiaoting_2':
                return this.xiaotingSkill2();
            case 'skill_qiujinli_1':
                return this.qiujinliSkill1();
            case 'skill_qiujinli_2':
                return this.qiujinliSkill2();
            case 'skill_ziqi_1':
                return this.ziqiSkill1();
            case 'skill_ziqi_2':
                return this.ziqiSkill2();
            case 'skill_meimei_1':
                return this.meimeiSkill1();
            case 'skill_meimei_2':
                return this.meimeiSkill2();
            case 'skill_meimei_3':
                return this.meimeiSkill3();
            case 'skill_xiaocaicai_1':
                return this.xiaocaicaiSkill1();
            case 'skill_xiaocaicai_2':
                return this.xiaocaicaiSkill2();
            case 'skill_ahua_1':
                return this.ahuaSkill1();
            case 'skill_ahua_2':
                return this.ahuaSkill2();
            case 'skill_daju_1':
                return this.dajuSkill1();
            case 'skill_daju_2':
                return this.dajuSkill2();
            case 'skill_zengda_1':
                return this.zengdaSkill1();
            case 'skill_zengda_2':
                return this.zengdaSkill2();
            case 'skill_zengda_3':
                return this.zengdaSkill3();
            default:
                return this.defaultSkill();
        }
    }

    private defaultSkill(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return false;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 默认技能，无效果');
            }
        };
    }

    private keqindongSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 可钦董 - 理解能力0分');
                const dataManager = DataManager.instance;
                const judgeCard = dataManager.drawCard();
                if (judgeCard) {
                    if (judgeCard.suit === CardSuit.HEART) {
                        console.log('判定为红桃，无视锦囊效果！');
                        context.ignoreEffect = true;
                    }
                    dataManager.discardCard(judgeCard);
                }
            }
        };
    }

    private keqindongSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                const player = context.player;
                return player && player.handCards.some(card => 
                    card.suit === CardSuit.HEART || card.suit === CardSuit.DIAMOND
                );
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 可钦董 - 烤肠真好吃');
                const player = context.player;
                if (!player) return;

                const redCardIndex = player.handCards.findIndex(card => 
                    card.suit === CardSuit.HEART || card.suit === CardSuit.DIAMOND
                );
                if (redCardIndex !== -1) {
                    const redCard = player.handCards[redCardIndex];
                    player.handCards.splice(redCardIndex, 1);
                    
                    const dataManager = DataManager.instance;
                    dataManager.discardCard(redCard);
                    
                    if (player.hpCurrent < player.hpMax) {
                        player.hpCurrent = Math.min(player.hpMax, player.hpCurrent + 1);
                        EventManager.instance.emit(GameEvent.PLAYER_HEALED, { player, healAmount: 1 });
                    }
                    
                    EventManager.instance.emit(GameEvent.HAND_CARDS_UPDATED, player.playerId);
                }
            }
        };
    }

    private cengdezhongSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] Ceng德忠 - 杠精本杠');
            }
        };
    }

    private cengdezhongSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] Ceng德忠 - 嘴臭大王');
                const player = context.player;
                const dataManager = DataManager.instance;
                const gameState = dataManager.getGameState();
                if (!gameState) return;

                gameState.players.forEach(target => {
                    if (target.alive && target.playerId !== player?.playerId) {
                        const judgeCard = dataManager.drawCard();
                        if (judgeCard) {
                            if (judgeCard.suit === CardSuit.CLUB) {
                                console.log(`${target.playerName} 判定为梅花，弃置一张手牌`);
                                if (target.handCards.length > 0) {
                                    const discardIndex = Math.floor(Math.random() * target.handCards.length);
                                    const discardedCard = target.handCards[discardIndex];
                                    target.handCards.splice(discardIndex, 1);
                                    dataManager.discardCard(discardedCard);
                                    EventManager.instance.emit(GameEvent.HAND_CARDS_UPDATED, target.playerId);
                                }
                            }
                            dataManager.discardCard(judgeCard);
                        }
                    }
                });
            }
        };
    }

    private xiaotingSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return context.player && context.player.hpCurrent > 1;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 晓婷 - 一个巴掌一颗糖');
                const player = context.player;
                if (!player) return;

                player.hpCurrent = Math.max(1, player.hpCurrent - 1);
                EventManager.instance.emit(GameEvent.PLAYER_DAMAGED, { player, damage: 1, source: null });

                const dataManager = DataManager.instance;
                const judgeCard = dataManager.drawCard();
                if (judgeCard) {
                    switch (judgeCard.suit) {
                        case CardSuit.HEART:
                            console.log('判定为红桃，恢复2点血');
                            player.hpCurrent = Math.min(player.hpMax, player.hpCurrent + 2);
                            EventManager.instance.emit(GameEvent.PLAYER_HEALED, { player, healAmount: 2 });
                            break;
                        case CardSuit.DIAMOND:
                            console.log('判定为方块，摸2张牌');
                            dataManager.drawCards(2, player.playerId);
                            break;
                        case CardSuit.SPADE:
                            console.log('判定为黑桃，弃置任意一名玩家一张手牌');
                            const gameState = dataManager.getGameState();
                            if (gameState) {
                                const otherPlayers = gameState.players.filter(p => p.alive && p.handCards.length > 0);
                                if (otherPlayers.length > 0) {
                                    const target = Utils.randomPick(otherPlayers);
                                    const discardIndex = Math.floor(Math.random() * target.handCards.length);
                                    const discardedCard = target.handCards[discardIndex];
                                    target.handCards.splice(discardIndex, 1);
                                    dataManager.discardCard(discardedCard);
                                    EventManager.instance.emit(GameEvent.HAND_CARDS_UPDATED, target.playerId);
                                }
                            }
                            break;
                        case CardSuit.CLUB:
                            console.log('判定为梅花，再扣1点血');
                            player.hpCurrent = Math.max(1, player.hpCurrent - 1);
                            EventManager.instance.emit(GameEvent.PLAYER_DAMAGED, { player, damage: 1, source: null });
                            break;
                    }
                    dataManager.discardCard(judgeCard);
                }
            }
        };
    }

    private xiaotingSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 晓婷 - 我家JW会帮我');
                const player = context.player;
                if (!player) return;

                const dataManager = DataManager.instance;
                const judgeCard = dataManager.drawCard();
                if (judgeCard) {
                    if (judgeCard.cardType === CardType.JINANG) {
                        console.log('牌顶为锦囊牌，自动打出');
                        judgeCard.ownerPlayerId = player.playerId;
                        const cardManager = (window as any).CardInteractionManager;
                        if (cardManager && cardManager.instance) {
                            cardManager.instance.useCard(judgeCard, []);
                        }
                    } else {
                        dataManager.discardCard(judgeCard);
                    }
                }
            }
        };
    }

    private qiujinliSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return context.player && context.player.hpCurrent === 1;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 邱锦鲤 - 脚底抹油');
                if (context.card && context.card.cardType === CardType.BASIC && 
                    (context.card.subType === BasicCardSubType.SHA)) {
                    console.log('血量为1，免疫基础牌攻击！');
                    context.ignoreDamage = true;
                }
            }
        };
    }

    private qiujinliSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 邱锦鲤 - 鸽子王');
            }
        };
    }

    private ziqiSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 子琪 - 我只爱纸片人老婆');
            }
        };
    }

    private ziqiSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 子琪 - 加特林输出');
                const player = context.player;
                if (!player) return;

                const dataManager = DataManager.instance;
                const judgeCard = dataManager.drawCard();
                if (judgeCard) {
                    if (judgeCard.suit === CardSuit.HEART) {
                        console.log('判定为红桃，此回合可出任意张杀！');
                        player.unlimitedSha = true;
                    }
                    dataManager.discardCard(judgeCard);
                }
            }
        };
    }

    private meimeiSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 梅梅 - 共产主义战士');
            }
        };
    }

    private meimeiSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 梅梅 - 新闻学大佬');
            }
        };
    }

    private meimeiSkill3(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 梅梅 - 刘氏家族');
            }
        };
    }

    private xiaocaicaiSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 小彩彩 - 真性情');
            }
        };
    }

    private xiaocaicaiSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 小彩彩 - 女汉子');
                const player = context.player;
                if (!player) return;

                const dataManager = DataManager.instance;
                const judgeCard = dataManager.drawCard();
                if (judgeCard) {
                    if (judgeCard.suit === CardSuit.HEART) {
                        console.log('判定为红桃，恢复1点血！');
                        player.hpCurrent = Math.min(player.hpMax, player.hpCurrent + 1);
                        EventManager.instance.emit(GameEvent.PLAYER_HEALED, { player, healAmount: 1 });
                    }
                    dataManager.discardCard(judgeCard);
                }
            }
        };
    }

    private ahuaSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 阿花 - 发癫');
            }
        };
    }

    private ahuaSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 阿花 - 男人只有挂在墙上才会老实');
            }
        };
    }

    private dajuSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 大橘 - 股神附体');
                const player = context.player;
                if (!player) return;

                const dataManager = DataManager.instance;
                const judgeCard = dataManager.drawCard();
                if (judgeCard) {
                    if (judgeCard.suit === CardSuit.HEART) {
                        console.log('判定为红桃，摸4张牌！');
                        dataManager.drawCards(4, player.playerId);
                        context.skipDrawPhase = true;
                    } else if (judgeCard.suit === CardSuit.SPADE) {
                        console.log('判定为黑桃，跳过摸牌阶段！');
                        context.skipDrawPhase = true;
                    }
                    dataManager.discardCard(judgeCard);
                }
            }
        };
    }

    private dajuSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 大橘 - 养生大师');
                const player = context.player;
                if (!player) return;

                const dataManager = DataManager.instance;
                const judgeCard = dataManager.drawCard();
                if (judgeCard) {
                    if (judgeCard.suit === CardSuit.HEART) {
                        console.log('判定为红桃，摸1张牌！');
                        dataManager.drawCards(1, player.playerId);
                    }
                    dataManager.discardCard(judgeCard);
                }
            }
        };
    }

    private zengdaSkill1(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 曾大 - 你怎么穿着品如的衣服？');
            }
        };
    }

    private zengdaSkill2(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 曾大 - 油腻先生');
            }
        };
    }

    private zengdaSkill3(): { canTrigger: (context: SkillContext) => boolean; execute: (context: SkillContext) => void } {
        return {
            canTrigger: (context: SkillContext) => {
                return true;
            },
            execute: (context: SkillContext) => {
                console.log('[Skill] 曾大 - 曾氏家族');
            }
        };
    }
}
