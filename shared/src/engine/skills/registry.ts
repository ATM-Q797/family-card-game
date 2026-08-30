/**
 * 技能注册表。
 *
 * 全部 22 个技能在此注册（skillId 与 characters.generated.ts 一致）。
 * 引擎核心规则（P1 引擎批次）已就绪；技能实现按"每个技能一个实现 + 专属测试"逐批接入，
 * 接入前先在此登记 TODO 清单，避免遗漏。
 */
import type { SkillDefinition } from './SkillManager';

/**
 * TODO 技能实现批次（22 个）：
 *  可钦董_s1 理解能力0分   可钦董_s2 烤肠真好吃
 *  Ceng德忠_s1 杠精本杠    Ceng德忠_s2 嘴臭大王
 *  晓婷_s1 一个巴掌一颗糖   晓婷_s2 我家JW会帮我
 *  邱锦鲤_s1 脚底抹油      邱锦鲤_s2 鸽子王
 *  子琪_s1 我只爱纸片人老婆  子琪_s2 加特林输出
 *  梅梅_s1 共产主义战士    梅梅_s2 新闻学大佬   梅梅_s3 刘氏家族
 *  小彩彩_s1 真性情       小彩彩_s2 女汉子
 *  阿花_s1 发癫           阿花_s2 男人只有挂在墙上才会老实
 *  大橘_s1 股神附体        大橘_s2 养生大师
 *  曾大_s1 你怎么穿着品如的衣服？  曾大_s2 油腻先生  曾大_s3 曾氏家族
 */
export const SKILL_REGISTRY: ReadonlyMap<string, SkillDefinition> = new Map();
