# Tooltip 悬浮提示配置指南

## 功能说明
- 技能描述只显示技能名称
- 点击或触摸技能Label时，显示悬浮提示框展示完整技能描述
- 松开时隐藏提示框

## 配置步骤

### 1. 创建 Tooltip 节点

在场景的 Canvas 下创建一个名为 `Tooltip` 的节点，结构如下：

```
Canvas
└── Tooltip (挂载 TooltipUI 脚本)
    ├── Background (Sprite, 作为背景)
    │   ├── TitleLabel (Label, 显示标题)
    │   └── ContentLabel (Label, 显示内容)
```

### 2. 详细配置

#### Tooltip 节点
- 名称：`Tooltip`
- 位置：(0, 0, 0)
- 初始状态：隐藏（active = false）
- 挂载脚本：`TooltipUI`

#### Background 节点
- 名称：`Background`
- 大小：宽度 300，高度 200（可根据需要调整）
- 添加 Sprite 组件：设置背景图片或颜色

#### TitleLabel 节点
- 名称：`TitleLabel`
- 位置：(0, 80, 0)
- 添加 Label 组件：
  - 字体大小：20
  - 对齐方式：居中
  - 文本颜色：白色

#### ContentLabel 节点
- 名称：`ContentLabel`
- 位置：(0, -20, 0)
- 大小：宽度 280，高度 150
- 添加 Label 组件：
  - 字体大小：14
  - 对齐方式：左对齐
  - 文本颜色：白色
  - 换行：开启
  - 溢出：隐藏

### 3. 配置 TooltipUI 脚本属性

在 Tooltip 节点的 TooltipUI 组件中：
- `Title Label`：拖拽 TitleLabel 节点
- `Content Label`：拖拽 ContentLabel 节点
- `Background Transform`：拖拽 Background 节点的 UITransform 组件

### 4. 测试

1. 保存场景
2. 点击预览
3. 点击任意角色的技能Label
4. 应该会显示悬浮提示框，展示完整技能描述

## 注意事项

- Tooltip 节点必须放在 Canvas 下，且层级较高（确保在最上层显示）
- 可以根据需要调整背景大小和Label样式
- 如果提示框超出屏幕边界，代码会自动调整位置
