# 里程碑 4 验收报告：自由弹奏完整版

- 日期：2026-11-04（Asia/Shanghai）
- 范围：接通琴房/音乐厅两档混响，补齐声音与设置，验证两种呈现共用同一套控制；修复验收中发现的采样错误信息竞态。
- 结论：**M4 的功能和设置即时生效已通过 Chromium 自动化验收；真实听感、集显和 Firefox/Edge 仍未验收。** 等待用户确认后再进入 M5。

## 1. 本轮改动

### 1.1 两档混响

`src/core/audio.ts`、`src/core/events.ts`、`index.html`、`src/main.ts`

音频图从：

```text
Sampler → Gain → Limiter
```

改为：

```text
Sampler → Gain → Reverb → Limiter
```

`Tone.Reverb` 参数：

| 档位 | decay | preDelay | wet | 说明 |
| --- | --- | --- | --- | --- |
| 音乐厅（默认） | 2.8 s | 0.02 s | 0.22 | 较长的空间尾音，默认档 |
| 琴房 | 1.0 s | 0.005 s | 0.12 | 更短、更干的近场空间 |

- 采样全部解码后创建混响并 `await reverb.generate()`，完成后再进入 `audioStatus: ready`。
- 设置里的混响下拉从 `disabled` 改为可用；默认「音乐厅 · 默认」。
- 切换时通过事件总线发 `reverb: 'hall' | 'room'`，音频层 `setReverb()` 立即把 `wet` 在 0.2 s 内 ramp 到目标值，并更新 decay / preDelay。
- 主导航、HUD、设置都只走事件总线，音频层不引用视图。

### 1.2 声音与设置

- 总音量：继续走 `Gain`，0.02 s ramp，立即生效。
- 混响：两档，立即生效；设置说明文字同步更新。
- 舞台画质：高/中/低/自动，原有逻辑保留，设置立即生效。
- 声音开关、键位标签开关、八度状态、延音状态在 3D 与平面两种呈现下共用同一套状态；键位标签只影响平面琴键，符合规格 10。

### 1.3 验收中修复的竞态

`#intro-audio-message` 曾出现「flow 已经是 audio-error，但文字仍是 正在解码 13/30」。原因是采样失败后，仍在解码的 worker 继续发出 `audioStatus: loading`，main.ts 的全局监听器无条件覆盖了错误文案。

修复：删除 main.ts 中重复的 `audioStatus` 文案监听，统一由 `renderFlow(state)` 按 flow 状态写文案；flow 在 `audio-error` 后忽略迟到的 loading 事件。现在错误页会稳定显示「不替换为合成音色」并禁用输入。

### 1.4 测试补充

- `scripts/browser-qa.mjs`：设置检查扩展为音量 + 混响两档，验证 `audio.volume`、`audio.reverb` 立即变化。
- `scripts/experience-qa.mjs`：新增「settings apply immediately in 3D presentation」；异常页改用独立 browser context，避免缓存和路由互相干扰；先等 flow 进入 `audio-error` 再断言文案。
- 音频快照新增 `volume`、`reverb`、`reverbWet`，仅供 DEV 诊断。

## 2. 验收结果

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test -- --reporter=dot` | 267 项 / 7 文件通过 |
| `npm run build` | 通过；index 9.91 kB、CSS 15.41 kB、主 JS 270.17 kB、3D 分包 660.71 kB（gzip 169.63 kB），仅 >500 kB 提醒 |
| `npm run test:browser` | **15 项通过**，无 console error |
| `npm run test:scene` | **11 项通过**，无 console error；约 165.0 fps / p95 6.3 ms（headless） |
| `npm run test:experience` | **20 项通过**，无 console error |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变；88 节点 |
| `npm audit` | 0 漏洞 |

设置实测：

- 默认 `audio.reverb = hall`，`reverbWet = 0.22`。
- 切到琴房：`audio.reverb = room`，`reverbWet = 0.12`。
- 音量从 0.72 改到 0.4：`audio.volume = 0.4`。
- 3D 呈现下打开设置并切换混响/音量通过；平面呈现下同样通过（同一音频引擎）。
- 采样 404：flow 进入 `audio-error`，文案包含「不替换为合成音色」，输入禁用，不进入菜单。

## 3. 截图

- `verification/milestone-4-settings-hall.png`：默认音乐厅混响设置。
- `verification/milestone-4-settings-room.png`：切换到琴房混响。
- M3 的 HUD/舞台截图仍可复用：`milestone-3-menu.png`、`milestone-3-play-3d.png`、`milestone-3-flat-room.png`。

## 4. 已知限制 / 未测项

- 真实扬声器/耳机听感未测；混响参数只通过状态和浏览器音频图验证，没有做主观听感验收。
- 笔记本集显、Firefox/Edge、物理键盘鬼键、全部混合限角组合未测。
- 设计截图仍缺失，无法做像素级设计对照。
- 3D 分包约 660 kB，仍有 Vite >500 kB 提醒。
- `Tone.Reverb` 的 impulse 在进入时生成；低端设备上的首次进入耗时没有单独测量。
- M5 的曲库/MIDI/播放器/跟弹/音符条未开始；《发如雪》《One Last Kiss》只能由用户提供，不能默写或联网下载。
- 未修改 `piano_keys.glb`、`keymap.json`；未新增或下载受版权保护的乐谱。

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
