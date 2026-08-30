# 家人牌 · 网页版多人在线联机

类三国杀身份卡牌游戏的网页版重写项目（弃用 Cocos Creator，纯 Web 技术栈）。

- **设计文档**：[网页版联机-开发设计文档.md](./网页版联机-开发设计文档.md)
- **规则权威源**：[开发规范及详细规则文档.md](./开发规范及详细规则文档.md)
- **数据权威源**：[群家人卡牌.xlsx](./群家人卡牌.xlsx)（改数据 → `npm run export` 重新生成）
- **旧 Cocos 项目**：`NewProject/`（只读参考 + 图片资产来源）

## 目录结构（npm workspaces monorepo）

```
shared/  纯逻辑引擎（数据/引擎/协议类型），浏览器与服务器共用
server/  Node 权威服务端（socket.io：房间 / 网关 / 引擎托管）
web/     Vite 客户端（4 屏 UI + 网络层）
tools/   数据导出脚本（xlsx → shared/src/data/*.generated.ts）
```

## 快速开始

```bash
npm install          # 安装全部依赖（workspaces 提升到根 node_modules）
npm run export       # 从 群家人卡牌.xlsx 重新生成卡牌/角色数据
npm run dev:web      # 客户端开发服务器 http://localhost:5173
npm run dev:server   # 联机服务端 http://localhost:3000
npm test             # 全部单测（引擎/服务端/客户端）
npm run typecheck    # 全包 strict 类型检查
```

## 阶段进度

| 阶段 | 内容 | 状态 |
|---|---|---|
| P0 | 工程地基：git / monorepo / 数据管线 / 数据层（114 张 + 10 角色 + gender） | ✅ |
| P1 | 单机完整引擎（可无头跑完整局） | ⬜ |
| P2 | 联机服务端（房间 / 提示派发 / 超时托管 / 个性化视图） | ⬜ |
| P3 | 联机客户端（4 屏 UI + 倒计时提示） | ⬜ |
| P4 | 端到端联调 | ⬜ |
| P5 | 阿里云部署发布 | ⬜ |

详细进度见 `.thincoder/checklist.md`。
