# 里程碑 5 验收报告：识谱听曲

- 日期：2026-11-05（Asia/Shanghai，最终更新 2026-11-28）
- 范围：曲库、MIDI 导入、示范播放、音符条、跟弹等待模式；保留用户提供的《发如雪》《One Last Kiss》《海阔天空》MIDI。
- 结论：**曲库只保留三首用户曲目；三首均可加载、示范播放、跟弹；用户 MIDI 可导入；缺失文件灰显；3D 演奏机位已抬高，黑键在整段键盘可见。**

## 1. 曲库与用户文件

用户提供的三个 MIDI 位于：

```text
public/songs/fa-ru-xue.mid
public/songs/one-last-kiss.mid
public/songs/hai-kuo-tian-kong.mid
```

全部 `.mid` 被 `.gitignore` 排除，不进入 Git/公开仓库；`public/songs/library.json` 只保存曲目元数据。

解析结果：

| 曲目 | 时长 | BPM | 有效音符 | 音域 | 难度 | 处理 |
| --- | --- | --- | --- | --- | --- | --- |
| 发如雪（钢琴版） | 3:33 | 116 | 950 | 36–93 | 较难 | 6 轨合并；无音域外音符 |
| One Last Kiss（钢琴版） | 4:12 | 112 | 2,808 | 25–94 | 较难 | 10 个旋律轨合并；跳过 127 个 GM 打击乐音符；无音域外音符 |
| 海阔天空（钢琴版） | 3:18 | 120 | 2,093 | 27–96 | 较难 | 2 个钢琴轨合并；2,097 个原始音符；无打击乐或音域外音符 |

`src/core/midiImport.ts` 解析：合并非打击乐轨道、过滤 C1–C8 之外音符、合并同音高重叠、按密度/音域估算难度。`library.json` 加载失败时回退到这三首用户曲目的元数据。

> 2026-11-05 22:32 用户重新导出了两个 MIDI 并覆盖旧文件；结构指标与旧版几乎相同（发如雪 945→950 音、OLK 2,786→2,808 音，重叠略增），**不能修正 OMR 的音高/节奏识别错误**。

## 2. 曲库与播放器

- **曲库界面**（规格 3.3）：左侧 700 px 深色渐变、纯文字曲目三行（曲名/作者·编曲/难度·时长），选中暖金；只显示三首用户曲目。
- **导入**：`<input type=file accept=".mid,.midi">`，浏览器本地 ArrayBuffer 解析；当次会话加入曲库并立即进入学习画面，不上传网络。
- **缺失文件**：条目灰显「未找到乐谱文件，点击导入」；点击打开文件选择器，不报错。
- **播放器**：`src/core/songPlayer.ts` 只通过事件总线发 `noteOn/noteOff/transport/expect/judge`；示范播放 source 固定为 `autoplay`。
- **示范播放**：自动播放、播放/暂停、上一/下一小节、BPM 滑块（原曲 BPM 的 50%–150%，步进 1 BPM，实时显示 `♩ = xx BPM`）、±1 BPM 微调；驱动 3D/平面琴键暖金高亮。调速只改变 MIDI 事件调度速度，不使用音频 `playbackRate`，音高保持不变。
- **音符条**：`src/views/noteBar.ts` Canvas 绘制全曲时间轴、小节线、音符块、暖金播放线；自动横向跟随。
- **跟弹**：点「跟弹」进入等待模式；每个 onset 组青绿高亮，按对推进，按错只提示；完成后显示完成态。
- **五线谱/简谱**：显示「五线谱 · 即将推出」并禁用，属于规格 11.4 的后续范围。

## 3. 琴键可见性修复

用户截图中的问题不是琴键数量，而是**演奏机位太低**：黑键位于白键靠后的位置，低机位下侧翼的黑键顶面被白键/键床遮挡，左右两端看起来像“没有黑键”。

修复：

- `src/views/scene3d.ts` 的 `play` 机位从 `[0.27, 3.45, 3.2]` 调整为 `[0.27, 5.0, 4.0]`。
- 保留俯视演奏视角，同时让整段 88 键的黑键顶面进入可见范围。
- 没有修改 `piano_keys.glb` 或 `keymap.json`；没有改琴键材质/几何。

验证截图：`verification/milestone-5-black-keys.png`（1440×900，自由弹奏）。

### 镜头真实感

用户要求“环绕演示时是真实长焦透视，而不是 3D 模型感”。本轮把开场/菜单/环绕从正交投影改为**26° 长焦透视**：

- `menu` / `orbit` 使用 `PerspectiveCamera`，FOV `26°`，保持原 8.4 全景的画面尺度；
- `play` 保持 `40°` 近景；
- 相机过渡时 FOV 同步插值（26°↔40°），避免切换瞬间跳变；
- 钢琴与地板、幕布现在处于同一透视，不再出现“正交钢琴 + 透视地板”的拼贴感。

验证截图：`verification/milestone-3-menu.png`（1440×1000，长焦菜单）与 `verification/milestone-5-black-keys.png`。

> 说明：这里改的是**镜头**，不是 `piano_keys.glb` 的几何。当前模型仍是 CC BY-NC-SA 的 Grand Piano（Amatsukast，已修改）；如果要“完全真实的建模”，需要替换为有授权的更精细 GLB，并重做 88 键 `key_*` 节点映射，属于新资产接入，不在本轮镜头修复范围内。

## 4. 曲目删除

按用户要求删除内置《欢乐颂》《小星星》：

- 删除 `src/data/songs/ode-to-joy.ts`、`src/data/songs/twinkle.ts` 及空目录；
- `public/songs/library.json` 只保留三首用户曲目；
- `test:score` 改为验证三首用户曲目，不再引用内置曲目；
- 旧的内置曲目完成态截图已移除，避免报告与当前曲库不一致。

## 5. 验收结果

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test -- --reporter=dot` | **351 项 / 14 文件通过** |
| `npm run test:browser` | 15 项通过，无 console error |
| `npm run test:scene` | 16 项通过，无 console error；165.0 fps / p95 6.2 ms（headless） |
| `npm run test:experience` | 31 项通过，无 console error |
| `npm run test:cinematic` | 28 项通过，11 张截图，无 console error |
| `npm run test:focus` | 7 项通过，无 console error |
| `npm run test:score` | **12 项通过**，无 console error |
| `npm run build` | 通过；3D 分包 989.91 kB（gzip 289.40 kB），仅 Vite >500 kB 提醒 |
| `npm run build:public` | 通过；曲库为空，无 MIDI 文件或用户曲目元数据 |
| `npm run verify:assets` | 30 采样、SHA-256 通过；GLB/keymap 未变；88 节点 |
| `npm audit` | 本轮未重跑（历史记录为 0 漏洞） |

`test:score` 覆盖：

1. 曲库只剩三首用户曲目、时长/难度/编曲；
2. 海阔天空加载、原样 MIDI 解析、示范播放、双语标题与 120 BPM；
3. 发如雪加载、示范播放、音符条；
4. BPM 滑块实时读数、±1 微调、50%–150% 边界、实际调速与播放/暂停；
5. One Last Kiss 加载并动态更新 BPM 范围；
6. 跟弹等待模式、青绿色目标音；
7. 跟弹按对推进、按钮焦点不吞键盘输入；
8. 导入用户 MIDI 并立即播放；
9. 本地资源、无 console error；
10. 缺失用户 MIDI 灰显 + 文件选择器。

## 6. 截图

- `verification/milestone-5-library.png`：曲库（三首）。
- `verification/milestone-5-study.png`：发如雪示范 + 音符条。
- `verification/milestone-5-bpm-slider.png`：桌面 BPM 滑块、实时读数与 ±1 微调。
- `verification/milestone-5-study-mobile.png`：390×844 窄屏 BPM 滑块。
- `verification/milestone-5-follow.png`：发如雪跟弹等待模式。
- `verification/milestone-5-import.png`：导入 One Last Kiss 后播放。
- `verification/milestone-5-black-keys.png`：抬高机位后的整段琴键。
- `verification/milestone-3-menu.png`：26° 长焦菜单/环绕画面。

## 7. 已知限制

- 未实现 MusicXML 导入、五线谱/简谱渲染；M6 范围。
- 音符条是音高/时间条，不是五线谱；没有精确节奏计分。
- MIDI 只使用首个 tempo/time signature；多 tempo 变化未处理。
- 前两首用户 MIDI 来自 Audiveris，未逐音人工校对；One Last Kiss 跳过 127 个 GM 打击乐音符；重新导出没有修复 OMR 错音。《海阔天空》由用户直接提供并原样保留。
- 真实听感、集显、Firefox/Edge、物理键盘鬼键未测。
- 用户 MIDI 文件未提交；其他机器/部署缺文件时三首会灰显。

## 8. 版权边界

- 未从图片谱转录、默写或联网下载《发如雪》《One Last Kiss》《海阔天空》的乐谱/MIDI。
- 用户提供的 `.mid` 仅本地 `public/songs/`，`.gitignore` 排除；`library.json` 只记录元数据。
- 用户发来的五线谱图片没有复制进项目或提交。
