# 里程碑 3 验收报告：开场、菜单与镜头过渡

> 2026-11-04 更新：M4 已完成两档混响和设置收尾，见 `report-m4.md`；本报告中“M4 混响仍是占位”的备注已不再适用。

- 日期：2026-11-04（Asia/Shanghai）
- 范围：按新版规格 3.1 / 3.2 / 4 / 2.2 / 3.3 重构全站界面；把旧版长页面改成“舞台背景 + 文字 HUD”。
- 结论：**M3 的流程、布局、纯文字按钮、焦点下划线和镜头过渡已通过 Chromium 自动化验收；集显、Firefox/Edge、真实扬声器仍未验收。** 等待用户确认后再进入 M4。

## 1. 本轮改动

### 1.1 舞台成为全站背景

- `index.html` 重写为单屏舞台结构：`#instrument-stage` 固定满屏，`#scene-host` 与 `#piano` 作为同一舞台的两个呈现层。
- 删除旧版 hero、乐器卡片、键盘指南、仪表盘、页脚长页面；`src/style.css` 重写为单屏舞台样式。
- `src/main.ts` 不再把 scene canvas 搬到旧卡片里；返回菜单、进入模式、切换视图都复用同一个 renderer。
- 平面钢琴以底部覆盖层出现，3D 场景变暗并暂停渲染；切回 3D 时复用原 canvas 和全部持有状态。

### 1.2 加载与开场

- `src/scene/curtain.ts` 新增前幕（`stage-curtain-front-*`）：加载时合拢遮住舞台，点击后向两侧滑出。
- 前幕/后幕/边幕使用轻微的红色自发光，使聚光灯为 0 时红幕仍可见；灯光亮度仍由 `modelProgress` 从 0 渐亮到 1。
- 加载页显示 `STAGE PIANO / 钢琴舞台` 和灯光进度；模型就绪后出现居中的纯文字「点击进入」。
- 点击进入才初始化 AudioContext；采样解码期间显示纯文字状态，不再画独立进度条。

### 1.3 菜单（规格 3.1）

- 左上：`STAGE PIANO` 暖金小标签、衬线 44 px「钢琴舞台」、副标题。
- 右上：纯文字「声音」「设置」。
- 右侧模式列：距右 96 px、距上 290 px、宽 400 px（1440×900）；「选择模式」+ 两个三行模式项，悬停/键盘选中变暖金、整项左移 16 px、出现 ›。
- 底部居中提示；左下模型署名可打开关于/署名对话框。
- 菜单不再有视图切换按钮；视图切换只在演奏 HUD 里。

### 1.4 演奏 HUD（规格 3.2）

- 左上 `‹ 菜单`；顶部居中模式名「自由弹奏」；右上「3D 场景 | 平面钢琴 | 声音 设置」，当前视图暖金。
- 左侧状态条：`八度 C3–E5 ← →`、`延音 Space 未踩下`、`键位标签 开/关`。
- 状态条在 3D 下位于 `left:56px / top:620px`（1440×900），在平面钢琴下上移到键盘上方（`top:540px`），避免遮挡琴键。
- 平面钢琴 85 键、可横向滚动，玩家按下暖金、目标键青绿；3D 键同样暖金。
- 删除旧版镜头下拉、琴凳开关、音域全景、顶部「暂停环绕」等不在规格 HUD 里的控件。

### 1.5 按钮与焦点（规格 2.2）

- 所有 UI 按钮改为纯文字：无背景、无边框、无圆角；`min-height: 44px`；文字带 `0 1px 10px rgba(0,0,0,.85)` 阴影。
- 悬停提亮并向内移 4 px；`:focus`/`:focus-visible` 统一为文字下方 2 px 暖金下划线，不再出现白色矩形焦点框。
- `#labels-toggle`、视图切换、声音均使用 `aria-pressed` 表达状态。
- 按钮审计（1440×900，菜单 15 个 + 演奏 12 个可见按钮）：背景/边框/圆角/点击区违规 **0**；焦点下划线实测 `2px`、颜色 `#E6B566`。

### 1.6 品牌与文案

- `title`、meta、`STAGE PIANO` 区域全部改为「钢琴舞台」，不再使用 NOCTURNE / 夜奏。
- 页脚旧文案随长页面一起移除；署名保留在菜单左下和关于对话框。

### 1.7 过渡

- 菜单 → 演奏：相机 1800 ms、幕布 1800 ms、聚光灯 1200 ms；菜单文字先淡出，HUD 1.2 s 后 600 ms 淡入。
- 返回菜单：相机 1400 ms，HUD 立即退出，菜单淡入。
- 3D ↔ 平面：相机 900 ms + 交叉淡入淡出 500 ms（已从旧的 650/360 对齐规格 4.3）。
- 返回菜单后再进入模式，默认重新从 3D 舞台视角开始，不继承上一次的平面呈现。
- 过渡中再次点击只响应最后一次；持键、八度、延音不因切换丢失。

### 1.8 测试同步

- `scripts/browser-qa.mjs`、`scripts/scene-qa.mjs`、`scripts/experience-qa.mjs` 全部改为新 DOM/新流程；`window.__pianoQA.setCamera()` 作为 DEV 只读 QA 钩子，生产构建不暴露。
- `src/core/flow.ts` 的 `returnMenu()` 重置 `view` 到 3D（场景错误时保持 flat）。
- 单元测试保持 **267 项通过**。

## 2. 验收结果

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test -- --reporter=dot` | 267 项 / 7 文件通过 |
| `npm run build` | 通过；index 9.95 kB、CSS 15.41 kB、主 JS 263.75 kB、3D 分包 660.71 kB（gzip 169.63 kB），仅 Vite >500 kB 提醒 |
| `npm run test:browser` | **15 项通过**，无 console error |
| `npm run test:scene` | **11 项通过**，无 console error；约 160.5 fps / p95 6.2 ms（headless，不是集显验收） |
| `npm run test:experience` | **19 项通过**，无 console error |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变；88 节点 |
| `npm audit` | 0 漏洞 |

布局实测：

- 1440×900：`document.scrollHeight = 900`，无滚动；菜单列 `x=944, y=290, w=400`；状态条 `x=56, y=620`（3D）/ `y=540`（平面）；平面钢琴 `y=600, h=300`。
- 1280×720：`scrollHeight = 720`，无滚动；菜单列 `x=784, y=210, w=400`；3D 状态条 `y=440`，平面状态条 `y=360`，平面钢琴 `y=420, h=300`。
- 菜单按钮审计：背景/边框/圆角违规 0；演奏按钮审计：违规 0；焦点下划线 2 px 暖金。

## 3. 截图

- `verification/milestone-3-loading.png`：红幕合拢的加载页。
- `verification/milestone-3-intro.png`：红幕合拢、居中「点击进入」。
- `verification/milestone-3-menu.png`：1440×900 菜单。
- `verification/milestone-3-menu-focus.png`：键盘焦点下划线。
- `verification/milestone-3-play-3d.png`：3D 演奏 HUD。
- `verification/milestone-3-flat-room.png`：平面钢琴 + HUD。
- `verification/milestone-3-transition.png`：3D→平面的镜头/交叉淡入。
- `verification/milestone-3-menu-1280.png`、`milestone-3-play-1280.png`、`milestone-3-flat-1280.png`：1280×720。

## 4. 已知限制 / 未测项

- 笔记本集显、Firefox/Edge、真实扬声器听感、物理键盘鬼键未测；headless 的 160 fps 不代表目标设备。
- 全部混合限角组合未做碰撞复验。
- 设计截图仍缺失；`docs/design/` 没有文件，claude.ai 样板链接返回 404，因此没有做设计稿像素级对照。
- 3D 分包约 660 kB，仍有 Vite >500 kB 提醒。
- M4 的混响两档仍是禁用占位；音量/画质已可用。
- `test:experience` 的 sample-404 用例有一次等待超时（卡在 13/30），立即重跑通过；建议后续给异常页使用独立 context 并关闭缓存，消除偶发。
- 未修改 `piano_keys.glb`、`keymap.json`；未新增或下载《发如雪》《One Last Kiss》乐谱。

## 5. 运行命令

```bash
npm install
npm run dev
npm run typecheck
npm test
npm run test:browser
npm run test:scene
npm run test:experience
npm run build
npm run verify:assets
npm audit
```
