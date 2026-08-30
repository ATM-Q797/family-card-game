# UI界面创建详细指南

## 📋 概述
本文档详细说明如何在Cocos Creator编辑器中创建4个核心界面：
1. 开始界面 (StartScene)
2. 玩家选择界面 (PlayerSelectScene)
3. 主游戏界面 (GameScene)
4. 游戏结束界面 (EndScene)

---

## 🎯 一、开始界面 (StartScene)

### 节点结构
```
StartScene
├── Canvas
│   ├── Background (Sprite)
│   ├── Title (Label)
│   ├── StartButton (Button)
│   ├── RulesButton (Button)
│   └── SettingsButton (Button)
└── Camera
```

### 创建步骤

#### 1. 背景图
- 在Canvas下创建一个空节点，命名为 `Background`
- 添加 `Sprite` 组件
- 将 `背景图.png` 拖到 Sprite Frame 属性中
- 设置 UITransform 组件：
  - Content Size: 1280 x 720
  - Anchor Point: (0.5, 0.5)
  - Position: (0, 0)

#### 2. 标题
- 在Canvas下创建一个空节点，命名为 `Title`
- 添加 `Label` 组件
- 设置 Label 属性：
  - String: "家人杀"
  - Font Size: 80
  - Color: 白色 (255, 255, 255)
  - Position: (0, 200)

#### 3. 开始游戏按钮
- 在Canvas下创建一个空节点，命名为 `StartButton`
- 添加 `Button` 组件
- 添加 `Sprite` 组件（用于按钮背景）
- 添加 `Label` 组件（用于按钮文字）
- 设置属性：
  - Position: (0, 50)
  - Content Size: 200 x 60
  - Label String: "开始游戏"
  - Label Font Size: 32

#### 4. 游戏规则按钮
- 参考开始游戏按钮，命名为 `RulesButton`
- Position: (0, -30)
- Label String: "游戏规则"

#### 5. 设置按钮
- 参考开始游戏按钮，命名为 `SettingsButton`
- Position: (0, -110)
- Label String: "设置"

#### 6. 挂载脚本
- 选中 Canvas 节点
- 添加 `StartSceneUI` 脚本组件
- 将各个节点拖拽到对应的属性槽中：
  - bgSprite → Background 节点
  - startButton → StartButton 节点
  - rulesButton → RulesButton 节点
  - settingsButton → SettingsButton 节点
  - titleLabel → Title 节点

---

## 🎮 二、玩家选择界面 (PlayerSelectScene)

### 节点结构
```
PlayerSelectScene
├── Canvas
│   ├── Background (Sprite)
│   ├── PlayerCountLabel (Label)
│   ├── MinusButton (Button)
│   ├── PlusButton (Button)
│   ├── CharacterList (Node)
│   ├── ConfirmButton (Button)
│   └── BackButton (Button)
└── Camera
```

### 创建步骤

#### 1. 背景图
- 同开始界面，设置 Background 节点

#### 2. 玩家人数标签
- 创建节点 `PlayerCountLabel`
- 添加 Label 组件
- Position: (0, 200)
- Font Size: 40
- String: "玩家人数: 4"

#### 3. 减号按钮
- 创建节点 `MinusButton`
- Position: (-100, 150)
- Content Size: 60 x 60
- Label String: "-"
- Font Size: 48

#### 4. 加号按钮
- 创建节点 `PlusButton`
- Position: (100, 150)
- Content Size: 60 x 60
- Label String: "+"
- Font Size: 48

#### 5. 角色选择区域
- 创建空节点 `CharacterList`，Position: (0, 0)
- 在此节点下预留位置，后续添加角色选项

#### 6. 确认按钮
- 创建节点 `ConfirmButton`
- Position: (0, -150)
- Content Size: 200 x 60
- Label String: "确认开始"

#### 7. 返回按钮
- 创建节点 `BackButton`
- Position: (0, -220)
- Content Size: 200 x 60
- Label String: "返回"

#### 8. 挂载脚本
- 选中 Canvas 节点
- 添加 `PlayerSelectUI` 脚本组件
- 连接各个节点到对应属性槽

---

## 🎴 三、主游戏界面 (GameScene)

### 节点结构
```
GameScene
├── Canvas
│   ├── Background (Sprite)
│   ├── PlayerArea (Node)
│   │   ├── Player1 (Node)
│   │   ├── Player2 (Node)
│   │   ├── ... (最多10个玩家)
│   ├── HandCards (Node)
│   ├── Deck (Node)
│   ├── Discard (Node)
│   ├── TurnInfo (Label)
│   ├── PhaseInfo (Label)
│   └── EndTurnButton (Button)
└── Camera
```

### 创建步骤

#### 1. 背景图
- 同开始界面，设置 Background 节点

#### 2. 玩家区域
- 创建空节点 `PlayerArea`，Position: (0, 0)
- 在 PlayerArea 下创建10个玩家节点（Player1 到 Player10），按环形分布在屏幕四周

#### 3. 手牌区域
- 创建空节点 `HandCards`
- Position: (0, -280)
- 后续在此节点下显示手牌

#### 4. 牌堆
- 创建节点 `Deck`
- Position: (-200, 0)
- 添加 Sprite 组件作为牌堆显示

#### 5. 弃牌堆
- 创建节点 `Discard`
- Position: (200, 0)
- 添加 Sprite 组件作为弃牌堆显示

#### 6. 回合信息
- 创建节点 `TurnInfo`
- Position: (-400, 300)
- 添加 Label 组件
- Font Size: 28
- String: "回合 1"

#### 7. 阶段信息
- 创建节点 `PhaseInfo`
- Position: (400, 300)
- 添加 Label 组件
- Font Size: 28
- String: "准备阶段"

#### 8. 结束回合按钮
- 创建节点 `EndTurnButton`
- Position: (500, -250)
- Content Size: 150 x 50
- Label String: "结束回合"

#### 9. 挂载脚本
- 选中 Canvas 节点
- 添加 `GameSceneUI` 脚本组件
- 连接各个节点到对应属性槽

---

## 🏁 四、游戏结束界面 (EndScene)

### 节点结构
```
EndScene
├── Canvas
│   ├── Background (Sprite)
│   ├── ResultLabel (Label)
│   ├── PlayerInfoList (Node)
│   ├── RestartButton (Button)
│   └── MainMenuButton (Button)
└── Camera
```

### 创建步骤

#### 1. 背景图
- 同开始界面，设置 Background 节点

#### 2. 结果标签
- 创建节点 `ResultLabel`
- Position: (0, 200)
- 添加 Label 组件
- Font Size: 72
- String: "游戏结束"

#### 3. 玩家信息列表
- 创建空节点 `PlayerInfoList`，Position: (0, 50)
- 后续在此节点下显示所有玩家的身份揭晓

#### 4. 再来一局按钮
- 创建节点 `RestartButton`
- Position: (0, -100)
- Content Size: 200 x 60
- Label String: "再来一局"

#### 5. 返回主菜单按钮
- 创建节点 `MainMenuButton`
- Position: (0, -180)
- Content Size: 200 x 60
- Label String: "返回主菜单"

#### 6. 挂载脚本
- 选中 Canvas 节点
- 添加 `EndSceneUI` 脚本组件
- 连接各个节点到对应属性槽

---

## 📌 通用设置建议

### 1. 分辨率设置
- 项目设置 → 项目预览 → 设计分辨率: 1280 x 720
- 适配策略: Fit Width 或 Fit Height

### 2. 按钮美化（可选）
- 可以使用 Sprite 组件为按钮添加背景图片
- 设置按钮的 Transition 属性为 Color，可以添加按下效果

### 3. 字体设置
- 建议使用清晰易读的中文字体
- 可以导入自定义字体文件（.ttf 或 .otf）

### 4. 颜色建议
- 主色调：深色背景 + 金色/红色文字（符合桌游风格）
- 按钮：正常状态浅色，按下状态深色

---

## ✅ 验收清单

### 开始界面
- [ ] 背景图正常显示
- [ ] 标题文字清晰可见
- [ ] 三个按钮可以点击
- [ ] 按钮点击有响应（控制台有日志）

### 玩家选择界面
- [ ] 背景图正常显示
- [ ] 玩家人数可以加减（2-10人）
- [ ] 确认和返回按钮可以点击
- [ ] 按钮点击有响应

### 主游戏界面
- [ ] 背景图正常显示
- [ ] 玩家区域布局合理
- [ ] 回合和阶段信息正常显示
- [ ] 结束回合按钮可以点击

### 游戏结束界面
- [ ] 背景图正常显示
- [ ] 结果文字清晰可见
- [ ] 两个按钮可以点击
- [ ] 按钮点击有响应

---

## 💡 小技巧

1. **节点对齐**：使用工具栏的对齐工具，快速对齐多个节点
2. **复制节点**：创建好一个按钮后，可以 Alt+拖拽复制，然后修改属性
3. **保存场景**：频繁使用 Ctrl+S 保存场景，避免丢失工作
4. **预览测试**：随时点击预览按钮，查看界面效果

准备好了吗？按照这个指南在 Cocos Creator 编辑器中创建界面吧！🎮
