# 家人牌（family-card-game）规则场景抽测报告

- 测试时间：2026-12-23
- 代码基线：`c837e5e`（P4 信息安全修复）+ `P0 修复补丁`（/home/trae/family-card-game-p0-fix.patch，已 `git apply`，**未提交**）
- 环境：Node 20+ / Linux；服务端 `npm run dev:server`（3000）、前端 `npm run dev:web`（5173）
- 结论：**规则主链路与 P0 修复均通过**；发现 2 个 UI/视图层缺陷（1 个影响玩法体验，1 个显示陈旧），另有 3 类「已知未实现」按约定不计缺陷。

---

## 一、修复确认（先查代码再决定是否打补丁）

| 检查项 | 结果 |
| --- | --- |
| `GameEngine.ts` 弃牌请求是否已是 `onTimeout: 'decline'` | 否，原为 `'none'` → 按指示应用补丁 |
| `git apply --check` | 通过（10 文件 +261/−64，新增 `server/tests/SocketInputProvider.test.ts`） |
| `npm run typecheck` | 通过（shared / server / web） |
| `npm test` | shared 75/75 通过；server 15/15 通过（原「2 个失败」已随补丁清零） |
| 补丁生效点 | [GameEngine.ts](file:///workspace/family-card-game-68wc548k/shared/src/engine/GameEngine.ts#L427-L470) 弃牌 `onTimeout: 'decline'` + 随机兜底；[rooms.ts](file:///workspace/family-card-game-68wc548k/server/src/rooms.ts#L448-L478) 90s 看门狗；[SocketInputProvider.ts](file:///workspace/family-card-game-68wc548k/server/src/SocketInputProvider.ts#L82-L96) `cancelAllOf/cancelAll` |

---

## 二、测试方法（4 个独立上下文）

1. **4 个独立 socket 客户端**经真实服务端打完整局：建房/加入/准备/开局 → 选角 → 多回合 → 结算（含 1 次断线重连）。脚本 [e2e-4p.mjs](file:///workspace/family-card-game-68wc548k/qa/e2e-4p.mjs)。
2. **确定性规则抽测**：固定手牌/牌堆/身份/判定区，4 座脚本驱动引擎，逐条断言。脚本 [rule-scenarios.ts](file:///workspace/family-card-game-68wc548k/qa/rule-scenarios.ts)。
3. **真实浏览器（VNC 桌面 Chrome，含无痕窗口隔离会话）**：加入房间 → 选角页 → 对局页 → 出牌/装备/技能说明。辅助脚本 [room-for-browser.mjs](file:///workspace/family-card-game-68wc548k/qa/room-for-browser.mjs)。
4. 说明：浏览器自动化在本环境受工具限制（单次只读一个页面状态），因此「4 人同时开一局」由 4 个 socket 上下文承担，浏览器承担真人 UI 侧验证。

运行方式：

```bash
npx tsx qa/rule-scenarios.ts     # 引擎规则抽测（109 项断言）
node qa/e2e-4p.mjs               # 4 客户端端到端（16 项断言）
node qa/room-for-browser.mjs     # 起 3 bot + 1 真人机位，打印房间码
```

---

## 三、通过项

### 3.1 引擎规则抽测（108 / 109 通过）

| 场景 | 关键结论 |
| --- | --- |
| 无懈可击嵌套链 | 1 层抵消、2 层恢复、3 层再抵消（奇偶语义正确）；嵌套日志 `无懈可击(无中生有)` 正确；单目标锦囊（顺手牵羊）被无懈后目标手牌与使用者收益均为 0 |
| 濒死求桃 | 他人救（丙出桃救乙）、自救、无人救阵亡三条分支均正确；阵亡亮身份、清空手牌/装备/判定区 |
| 南蛮 / 万箭 | 按逆时针逐目标结算，出杀/出闪者免伤，无牌或主动放弃者各受 1 点；不含使用者本人 |
| 五谷丰登 | 亮牌数 = 存活人数；四人各得 1 张，牌堆 −4，无残留；整张被无懈则全体无效且不翻牌；放弃选择走随机兜底 |
| 装备 / 距离 / 马 | 距离 2 + 射程 1 被拒；−1 马后命中；目标 +1 马后又被拒；青龙偃月刀（射程 3）命中距离 2；诸葛连弩连出 2 杀均生效且 `unlimitedSha=true`；默认每回合第 2 张杀被拒；同槽位替换并弃旧；仁王盾免疫黑杀、青釭剑无视防具 |
| 延时锦囊 | 乐不思蜀非红桃跳过出牌、红桃无效；兵粮寸断非梅花跳过摸牌、梅花无效；闪电黑桃 2 生效造成 3 点雷伤、未命中流转下家；判定可被无懈且不消耗判定牌；后放置先判定（兵粮→乐）；乐不思蜀距离 2 不可放置 |
| 死亡奖惩 / 胜负 | 忠臣杀反贼摸 3；主公误杀忠臣弃光手牌装备；主公阵亡→反贼胜；主公阵亡且仅剩内奸→内奸胜；反贼全灭但内奸在→继续；反贼+内奸全灭→主忠胜 |
| 弃牌阶段（P0） | 请求 `onTimeout='decline'` 且带 `deadlineMs`；超时/无效选择随机弃满额（6→3）并记录日志；正常弃牌不触发兜底；未超上限不询问 |
| 选角 / 视图隐私 | 4 人各 1 次提示、主公先选、候选 3 名且带技能说明文本、角色不重复、主公体力 +1；他人 `handCards=null`、非主公身份为 `null` |

### 3.2 端到端（16 / 16 通过，最后一轮数据）

- 建房/加入/准备/开局、选角提示（3 候选 + 技能说明 + 身份）全部正常。
- 断线重连：掉线座位进入托管并 `cancelAllOf` 挂起提示，凭 token 重连后恢复视图与提示，对局继续。
- 全程无卡死：4 名 bot 共 98 次提示、41 次出牌请求，对局正常收束；「系统随机弃置」兜底触发（P0 路径）。
- 覆盖到的规则事件：无懈 3 次、濒死 6 次、阵亡 6 次、南蛮 12 次、万箭 6 次、判定 72 次；结算 = **「主公与忠臣获胜：反贼与内奸全部阵亡」**，身份揭晓 4 人。
- 隐私：全部视图中他人 `handCards` 100% 为 `null`（泄漏 0 次）。

### 3.3 浏览器 UI

| 检查项 | 结果 |
| --- | --- |
| 大厅页（建房/加入/自动回填上次房间码） | 正常 |
| 房间页（房间码、座位、准备状态、离线标记） | 正常 |
| **选角页技能说明** | 正常：身份徽章+身份说明、`👑 主公公开选角`、3 张候选卡显示「角色名 / ❤血量 +1（主公） / 【技能名】+ 完整说明」、确认按钮禁用+提示、60s 倒计时 |
| 对局页 | 正常：手牌、体力条、装备栏、判定区、技能按钮、日志、提示条与倒计时、出牌（选牌→点目标→出牌） |
| 技能说明栏 | 正常：点【真性情】后固定栏显示「可以把攻击当格挡，格挡当攻击使用。」 |
| 出牌/装备链路 | 正常：装备诸葛连弩 → 装备栏出现、手牌 −1；对阿甲出杀 → 阿甲体力 3→2、日志三条（使用/出杀/受伤） |
| 选角 60s 超时 | 观察到：机器人未应答时主公/忠臣被服务端按「第一候选」自动选中（决策 #12 生效） |

---

## 四、失败项 / 缺陷

### F1（P1，可用性阻断）五谷丰登「亮牌区」为空，玩家无法选牌，只能等超时随机分配

- 现象：出五谷丰登后，中央区仍显示「最近打出的牌」，没有任何可点的亮出牌；提示条虽给出选牌请求，但点击无有效目标，20s 后日志出现「系统随机分配一张」。
- 根因（两处叠加）：
  1. 视图层只从弃牌堆里筛 `location==='processing'`，而五谷亮牌由 `drawCard()` 从牌堆取出、只存在于引擎局部数组，从不进入 `discardCards` → `processingCards` 恒为空：[view.ts](file:///workspace/family-card-game-68wc548k/shared/src/engine/view.ts#L117-L121)
  2. 客户端中央区渲染 `recentDiscards` 时未传 `cardId`，元素无 `data-card-id`；选牌分支又只认带 `data-card-id` 的元素 → 必然点不中：[GameScreen.ts](file:///workspace/family-card-game-68wc548k/web/src/screens/GameScreen.ts#L136-L139)、[GameScreen.ts](file:///workspace/family-card-game-68wc548k/web/src/screens/GameScreen.ts#L602-L628)
- 复现（引擎层，稳定复现）：

```bash
npx tsx qa/rule-scenarios.ts
# S3 最后一项失败：五谷：选牌期间视图 processingCards 数量 — processingCards=0
```

- 复现（服务端/UI）：任一局出现五谷 → 中央无亮牌可点 → 等待约 20s → 日志「XXX 超时未选择，系统随机分配一张」。
- 影响：五谷的「按行动顺序自选」体验完全失效（规则仍能推进，不会卡死——依赖超时兜底）。

### F2（P2，显示陈旧）中央牌堆/弃牌计数不随对局刷新

- 现象：顶栏「牌堆 83 · 弃牌 13」，中央仍是「牌堆 114 · 弃牌 0」（首帧数值）。
- 根因：局部刷新只更新顶栏与中央牌面，未更新 `.pile-title`：[GameScreen.ts](file:///workspace/family-card-game-68wc548k/web/src/screens/GameScreen.ts#L216-L241)
- 复现：浏览器开一局，摸牌/出牌数回合后对比顶栏与中央计数。

---

## 五、按约定「已知未实现」（记录，不计缺陷）

1. **多牌组合出牌**：客户端只能 `cardId + targets`，无法表达 `extraCardIds`（丈八蛇矛 2 牌当杀）与 `asSubType`；[GameScreen.ts](file:///workspace/family-card-game-68wc548k/web/src/screens/GameScreen.ts#L565-L580)。
2. **以自己为目标**：出牌阶段目标只能点「对手面板」，无法选自己（`无中生有` 走 `targets: []` 可用，但需指向自己的技能/牌不可选）。
3. **方天画戟**：卡在牌表但引擎无「最后 1 张杀额外 2 目标」逻辑；**麒麟弓 / 古锭刀**卡表内不存在。

---

## 六、未覆盖 / 建议补测

- 90s 房间看门狗仅在补丁自带单测（fake timers）中验证，本轮未跑真实 90s 空转（成本高）。
- 选角 60s 超时仅在浏览器侧被动观察到，未做精确计时断言。
- 五谷修复后建议回归：`processingCards` 非空 + 中央亮牌可点选 + 选后牌进入手牌。
- 建议顺手修 F1/F2：五谷亮牌写入处理区（或视图单独暴露 `processingCards` 数据源），并把 `.pile-title` 纳入局部刷新。

---

## 七、工作区状态

- 补丁改动保留在工作区，**未提交任何 commit**；`package-lock.json` 的 npm 安装噪音已还原。
- 新增仅测试资产：`qa/rule-scenarios.ts`、`qa/e2e-4p.mjs`、`qa/room-for-browser.mjs`、本报告。
- 服务仍在运行：服务端 3000、前端 5173；桌面浏览器已打开预览页（普通窗口 + 无痕窗口各一个会话）。
