# 项目进度盘点（接手时）

> **2026-11-06 13:56 更新：** 红幕开合第一版完成：高/中档 40×24 Verlet 布 + 14 滑环、左右错开 170 ms、底边滞后、低档顶点着色器；逐帧图在 `verification/curtain-*.png`，详见 [report-curtain.md](report-curtain.md)。等待确认后做 V2 材质。

> **2026-11-06 13:35 更新：** 视觉升级 V1 已完成：ACES、CC0 HDRI 反射、VSM 阴影、GTAO/Bloom/SMAA/Grade 后期链、画质档；M1–M5 测试通过。详见 [report-v1.md](report-v1.md)。等待确认后做 V2 材质。

> **2026-11-06 12:40 更新：** 开场/菜单/环绕镜头改为 26° 长焦透视，自由弹奏保持 40°，钢琴与地板透视一致；详见 [report-m5.md](report-m5.md)。里程碑 5 曲库只保留用户两首 MIDI；两首内置曲目已删除。M6 须先询问用户。

> **2026-11-06 00:35 更新：** 里程碑 5 曲库只保留用户两首 MIDI；两首内置曲目已删除；3D 演奏机位抬高，黑键整段可见。详见 [report-m5.md](report-m5.md)。M6 须先询问用户。

> **2026-11-05 19:33 更新：** 里程碑 5 已完成曲库、MIDI 导入、示范播放、音符条、跟弹等待模式和完成态；两首内置公版完整通过，用户 MIDI 可加载/导入/播放。详见 [report-m5.md](report-m5.md)。M6 须先询问用户。

> **2026-11-04 13:40 更新：** 里程碑 4 已完成两档混响（音乐厅/琴房）和设置收尾，详见 [report-m4.md](report-m4.md)；20 项全流程检查通过。M5 尚未开始。

> **2026-11-04 13:25 更新：** 里程碑 3 已按规格重构为单屏舞台 + 文字 HUD，并完成浏览器验收；详见 [report-m3.md](report-m3.md)。本文件下方保留接手时的基线记录；“P0-2 舞台构图”“P0-3 颜色语义”已在 M2 解决，M3 的加载/菜单/演奏页布局也已在 M3 解决；集显、Firefox/Edge 等仍未验收。

> **2026-11-03 23:36 更新：** 里程碑 2 的幕布构图、弹奏机位、光柱方向和键位颜色已修复，并重新跑过浏览器验收；详见 [report.md](report.md)。

- 更新时间：2026-11-03 17:15（Asia/Shanghai）
- 基线提交：`0014683 Checkpoint v2 milestone 2 stage work and handoff`
- 盘点原则：以实际运行结果和当前截图为准；旧报告、旧截图和旧测试结果不作为通过依据。
- 资源边界：本次盘点未修改 `piano_keys.glb`、`keymap.json`；未新增任何《发如雪》《One Last Kiss》的乐谱或 MIDI 数据，也未联网下载这两首曲子的乐谱。

## 一、结论摘要

1. **里程碑 1（核心层 + 平面钢琴）已完成并验证**：85 键、C1–C8 边界、30 个本地采样、延音、八度、鼠标、失焦/隐藏清理、六音和弦均通过真实 Chromium 检查。
2. **里程碑 2（舞台与 3D 钢琴）功能已写且自动化 3D 检查通过，但视觉验收不通过**：88 个独立琴键、限角、发光、画质分档均可运行；实际画面中两侧幕布大面积遮挡钢琴，弹奏机位是钢琴正前方全景而不是“琴凳上方俯看键盘”，钢琴整体过暗。
3. **里程碑 3（开场、菜单与镜头过渡）流程已跑通，但视觉与布局未达 v2 规格**：加载页没有闭合并被聚光灯照亮的红幕；菜单缺少规格规定的左上暖金小标签 `STAGE PIANO` 与副标题布局，头部按钮跑到左上角；演奏页仍是旧版长页面，而不是“舞台为背景 + 纯文字 HUD”。
4. **里程碑 4（自由弹奏完整版）部分完成**：音量、键位标签、画质、八度状态可用；混响两档仍是禁用占位。
5. **里程碑 5（识谱听曲）未开始**；**里程碑 6（五线谱）未开始**，且按规格必须先询问用户。
6. **未发现违反规格第 6 节（玩法与呈现解耦）的架构问题**：核心层只通过事件总线通信，视图不反向引用音频/输入。当前问题主要在呈现层、布局和流程命名，不需要推倒重来。
7. **规格文档本身不完整**：项目内没有 `docs/SPEC.md`、`docs/design/`、`integration_notes.md`；`docs/SPEC.md` 只在 Downloads 找到，`integration_notes.md` 在 Desktop。没有设计截图，无法做逐像素设计对照。

## 二、实际执行结果

在 `E:\Workbuddy AI工作空间\2026-11-02-19-37-25` 执行：

| 命令 | 结果 |
| --- | --- |
| `npm install` | 成功；51 个包，移除 1 个多余包，`npm audit` 0 漏洞 |
| `npm run typecheck`（`tsc --noEmit`） | 通过，无输出 |
| `npm test -- --reporter=dot` | **267 项通过 / 7 个测试文件** |
| `npm run build` | 产物生成成功：主 JS 265.02 kB、CSS 31.94 kB、3D 分包 659.96 kB（gzip 169.48 kB）；仅有 Vite 的 >500 kB chunk 提醒。PowerShell 因 Vite 把警告写到 stderr 而显示退出码 1，构建本身完成 |
| `npm run dev -- --port 5173` | 启动成功，`http://127.0.0.1:5173/` |
| `npm run test:browser` | **14 项通过**；无控制台 error；30 个本地采样，无外网请求 |
| `npm run test:scene` | **11 项通过**；无控制台 error；headless Chromium 约 165 fps / p95 6.5 ms（不能当作集显验收） |
| `npm run test:experience` | 前 11 项通过，随后在 `scripts/experience-qa.mjs:154` 失败：返回菜单瞬间断言 `scene.cameraMoving === false`，实际为 `true`。将断言改为等待镜头结束后，**18 项全流程检查通过**。这是测试未跟上 1.4 秒返回过渡，不先判定为产品阻断 |
| `npm run verify:assets` | 通过：30 个采样、2,012,677 字节、SHA-256 全部匹配；88 个模型节点；原 GLB/keymap 字节一致 |
| `npm audit` | 0 漏洞 |

补充：
- `verification/experience-results.json` 仍是 13:18 的旧文件，检查项里还有“四张卡片”等旧版内容；17:10 的失败运行没有更新它。**不要把这个旧 JSON 当作当前 v2 的通过证据。**
- 当前浏览器验收全部为 headless Chromium；Firefox/Edge、真实扬声器、笔记本集显、物理键盘鬼键、全部混合限角组合仍未测。

## 三、第 13 节里程碑逐项状态

| 里程碑 | 状态 | 依据 / 未完成项 |
| --- | --- | --- |
| 1：核心层 + 平面钢琴 | **已完成并验证** | 85 键 C1–C8；A0–B0 不映射/不发声/不高亮；C8 以上忽略；30 个真实采样；延音；八度 -2..+4；鼠标；六音和弦 6 次 attack；失焦/隐藏清音；平面 85 键。14 项浏览器检查通过 |
| 2：舞台与 3D 钢琴 | **部分完成（仅集显/真实设备未测）** | 功能：88 独立琴键、独立材质、`maxDeg` 限角、0° 键只发光、6 音和弦、3D/平面切换保持状态、画质低档关闭阴影/光柱/动态褶皱、模型 404 回平面，11 项 3D 检查通过。视觉修复：翼幕移出镜头路径、play 机位改为 `(0.27, 3.45, 3.2)`、光柱锥体方向修正、玩家/示范键改为暖金/目标键改为青绿；1440×900 与 1280×720 截图已保存。剩余：集显低档未验收；低档幕布仍是静态几何而非静态贴图；景深/粒子未实现 |
| 3：开场、菜单与镜头过渡 | **已完成并验证（仅集显/真实设备未测）** | 历史 M3 验收时采用暖金焦点下划线，当前已由全局纯颜色反馈替代；其余记录为：单屏舞台 + 文字 HUD；加载时前幕合拢、点击进入后打开；菜单按 3.1（左上品牌、右上声音/设置、右侧 96/290/400 模式列、底部提示/署名）；HUD 按 3.2；纯文字按钮/44 px；3D↔平面 900/500 ms；开场/菜单/环绕已改为 26° 长焦透视。15 项浏览器 + 11 项 3D + 20 项全流程检查通过；`report-m3.md` 已写 |
| 4：自由弹奏完整版 | **已完成并验证（仅真实听感/设备未测）** | 音乐厅/琴房两档混响（`Tone.Reverb`，默认音乐厅）、音量、画质、键位标签、八度/延音状态；3D 与平面共用音频/设置；设置立即生效；20 项全流程检查通过；`report-m4.md` 已写 |
| 5：识谱听曲 | **已完成并验证（只保留两首用户曲目）** | 曲库只保留两首用户 MIDI；MIDI 导入、示范播放、音符条、上一/下一小节、BPM 滑块（50%–150%，1 BPM 步进与 ±1 微调）、跟弹等待模式/判定；3D 机位改为 `(0.27, 5.0, 4.0)` 让黑键整段可见；两首内置曲目已删除；`report-m5.md` 已写。未实现 MusicXML/五线谱 |
| 6：五线谱视图与后续打磨 | **未开始** | 规格要求里程碑 5 完成后先询问用户，当前不应开始 |

## 四、与规格不一致的地方

### P0：结构/视觉上直接影响验收

1. **演奏页仍是旧版长页面，不是“舞台背景 + 纯文字 HUD”**
   - `src/main.ts:154-159` 进入 room 后隐藏 `#experience`、显示 `.room-section`；`src/main.ts:200` 把 `sceneHost` 塞进 `#instrument-stage`（`.instrument-card` 内 520 px 高的卡片）。
   - 结果：`index.html:66-112` 的 hero、乐器卡片、键盘指南、页脚全部出现，页面高度 1083–1336 px，需要滚动；规格 3.2 要求背景始终是舞台，HUD 是纯文字覆盖层。截图：`04-play-flat-full-1440.png`、`03-play-3d-1440x900.png`。
   - 这不是小的样式差异，需要重排演奏页结构，但仍可复用现有 `FlatPiano`/`Scene3D`/HUD 控件。

2. **3D 舞台构图不合格：两侧幕布挡住钢琴，弹奏机位不是琴凳视角**
   - `src/scene/curtain.ts:43-54` 的 wing 幕布在 `x = ±5.15`、`z = -0.15`，尺寸 8×7.5，旋转后沿 z 方向很长；从 `scene3d.ts:16-18` 的 `play` 机位 `(0.27, 4.5, 4.8)` 看过去会挡在镜头与钢琴之间。
   - 实拍：`milestone-2-stage.png`、`milestone-2-chord.png`、`03-play-3d-1440x900.png` 中左右各有一大块红幕，键盘只剩中间一条；菜单 `02-menu-1440x900.png` 中同一块幕布切过画面中央。
   - 规格 5 要求红幕“居两侧与后方”，3.2/4.2 要求落到琴凳上方俯看键盘；当前 `play` 机位是钢琴正前方全景，且钢琴主体几乎全黑。`integration_notes.md` 的该机位本身也注明是“建议起点，未做浏览器镜头验收”，不能直接当最终构图。

3. **按下/目标颜色语义反了**
   - 规格 2.1/3.2/11.1：玩家按下的键是**暖金色** `#E6B566`；接下来该按的目标键是**青绿色** `#7FD6C9`。
   - 当前 `src/views/keyAnimator.ts:138-141`：`PLAYER` 是绿色 `#04f0a0`，`EXPECTED` 是金色 `#e5ba70`；`src/style.css:175-179` 平面钢琴 `.is-player` 用 mint，`.is-expected` 用 gold。正好相反。
   - 示范播放的 `AUTOPLAY` 是金色，这一点是对的；但“玩家按下”和“目标提示”需要对调。

### P1：规格明确的布局/按钮/过渡

4. **加载页不是“红幕合拢、聚光灯随进度渐亮”**
   - `milestone-3-loading.png` 实际是黑底 + 左上 `STAGE PIANO/钢琴舞台` + 一段加载文字；看不到红幕，也没有“进度就是灯光亮度”的视觉反馈。
   - 规格 4.1：加载完成后再出现居中的纯文字「点击进入」；当前是 `#start-button` 文案「进入」，位置在左侧面板（`index.html:34-40`），且 `milestone-3-intro.png` 中按钮出现了矩形焦点框。
   - 采样解码阶段又用了一条 `#intro-audio-progress` 进度条（`index.html:39`），与“进度条本身就是灯光亮度，不另画进度条”不一致。

5. **菜单布局与 3.1 不符**
   - `index.html:22` 把「声音 设置 暂停环绕 关于与署名」放在 `.header-actions`；`style.css:40-53` 的 header 从左侧开始，实测 x=42/94/146/236，全部在左上。规格只要求右上「声音」「设置」。
   - 菜单左上是「选择模式」+「钢琴舞台」（`index.html:43-46`），没有规格的 `STAGE PIANO` 小标签和「用电脑键盘，弹一架真正的三角钢琴」副标题；`hasStagePianoEyebrow=false`、`subtitle=null`。
   - 「选择模式」应在右侧模式列上方；当前在左上标题区。模式列实测 `top=248px`（规格 290px），右侧/宽度 400 px 基本正确。
   - 菜单里多了 `#menu-view-3d / #menu-view-flat` 视图切换（`index.html:56-58`），规格 3.1 菜单没有这个控件。
   - 1440×900 下 `scrollHeight=1000`，页脚署名在首屏之外；规格要求左下角 11 px 模型署名在菜单可见。1280×720 下底部提示被裁掉（`06-menu-1280x720.png`），`scrollHeight=1000`。
   - `HANDOFF.md` 说“菜单仍有带底色/边框的卡片”，实测 `.mode-card` 计算样式是 `background: transparent; border: 0; border-radius: 0`，这条旧结论不成立；真正可见的问题是**默认焦点矩形**。

6. **按钮/焦点规范（2.2）未完全满足**
   - `style.css:31-32` 只加了 `:focus-visible` 下划线，没有处理浏览器默认焦点环；`02-menu-1440x900.png` 中「自由弹奏」被一圈白色矩形框住，规格只允许文字下方 2 px 暖金下划线。
   - `#range-toggle` 高 29 px、`border-radius: 4px`；`#octave-down/up` 高 32 px，均小于 44 px 最小点击区（`style.css:137-154`）。
   - `#labels-toggle` 是 checkbox + 自定义 toggle track，没有用 `aria-pressed` 表达开关状态（规格 2.2）；`#chair-toggle` 同类。
   - `index.html:96-98` 还保留一个永远 `hidden` 的 `#audio-gate`，其 `.enter-button` 是金色底 + 边框（`style.css:192-195`），与“无底色/无边框”冲突，属于旧版死代码。

7. **镜头过渡时序与规格不一致**
   - `src/ui/viewTransition.ts:88-89`：相机 650 ms、交叉淡入淡出 360 ms；规格 4.3 是 900 ms + 500 ms。
   - 菜单→演奏有 1800 ms 相机和 1200 ms 聚光灯，但规格 4.2 还要求菜单文字前 0.4 s 淡出、HUD 1.2 s 后 0.6 s 淡入；当前 HUD 没有淡入，菜单文字也没有单独的淡出。
   - 返回菜单的 1400 ms 相机是符合规格的；`experience-qa.mjs:154` 要求立刻 `cameraMoving=false` 是旧断言。

8. **画质分档缺少规格要求的项，`report.md` 未写**
   - `scene3d.ts:359-374`：低档关阴影、关光柱、幕布静态褶皱、像素比 1；中档 1024 阴影、光柱开、静态褶皱；高档 2048 阴影、动态褶皱。
   - 规格 5 还要求低档关景深、关粒子、幕布用静态贴图；当前没有景深和粒子实现（任何档位都没有），因此“关掉”无从谈起。
   - `report.md` 不存在，规格 5 要求每档具体开关、自动分档依据、测量环境；目前只在 HANDOFF 里有零散描述。

### P2：功能缺口/结构

9. **混响两档未实现**
   - `index.html:122-123` 的 `#reverb-mode` 是 `disabled`，只有「音乐厅 · 默认」和「琴房 · 即将开放」占位；音频图里没有 Reverb 节点（`src/core/audio.ts` 只有 Sampler → Gain → Limiter）。
   - 规格 8 与里程碑 4 要求琴房/音乐厅两档，默认音乐厅。

10. **里程碑 5 完全未开始**
    - 没有 `public/songs/`、`library.json`、`src/core/songPlayer.ts`、`src/core/midiImport.ts`、`src/views/noteBar.ts`、`@tonejs/midi` 依赖。
    - `src/main.ts:150-152` 点击识谱听曲只改一行提示文字。
    - 规格 6 要求的事件总线里 `transport`、`songLoaded` 也不存在（`events.ts:9-38` 只有 `expect`/`judge` 预留）。这不是要现在实现，只是记录缺口。

11. **流程状态名与第 4 节不一致**
    - 规格：`loading`、`intro`、`menu`、`toMode`、`mode`（`freePlay`/`scoreLibrary`/`scoreStudy`）、`toMenu`、`toFlat`、`toStage`。
    - 当前 `src/core/flow.ts:3`：`loading`、`intro`、`audio-loading`、`audio-error`、`menu`、`room`；过渡由 `ViewTransition` 单独管理，没有 `toMode`/`toMenu`/`toFlat`/`toStage` 状态。
    - 功能上跑得通，但状态机与规格文档不一致，后续 M5 扩展时会更明显。

12. **目录结构未按第 12 节落地**
    - 缺少 `src/modes/`、`src/state/`、`src/ui/{loading,menu,hud,library,credits,textButton}.ts`、`src/views/noteBar.ts`、`src/data/songs/`；当前 UI 主要在 `index.html` + `main.ts` + `style.css`，`ui/` 只有 `viewTransition.ts`。
    - 第 6 节的解耦本身没有违反：`core/*` 不引用 `views/*`，`views/*` 不引用 `audio.ts`/`input.ts`，`main.ts` 作为组合根传回调；这一点可以继续沿用，不需要推倒重来。

13. **品牌/标题仍是旧版**
    - `index.html:8-9` 的 title/meta 仍是「NOCTURNE / 夜奏 — 3D 舞台钢琴」，hero 文案仍是旧版；规格 3.1 的标题是「钢琴舞台」。如果 NOCTURNE 是刻意保留的品牌，需要用户确认；否则按规格改。

14. **文档与验收产物问题**
    - 盘点开始时项目内没有 `docs/SPEC.md`、`docs/design/`、`integration_notes.md`、`PROGRESS.md`、`report.md`；本次已新增 `PROGRESS.md`。规格 v2 在 `C:\Users\xjy\Downloads\舞台钢琴网站：雏形开发规格 v2（给电脑端 Agent）.md`，集成说明在 `C:\Users\xjy\Desktop\piano\output\integration_notes.md`。
    - 设计样板 `https://claude.ai/artifact/5JcQ1MoUgPj6Wp1HDDx1Ks` 已尝试访问，跳到 `claude.com` 后返回 404，无法取得设计截图；`docs/design/` 也没有本地副本。因此本次无法做设计稿像素级对照。
    - `verification/experience-results.json` 是 13:18 的旧结果；`milestone-3-flat-room.png` 等旧截图也来自旧版布局。17:09–17:10 的新截图在 `verification/` 和本次盘点的 `inventory-shots/` 中，但 `experience-results.json` 未更新。

## 五、本次没有改动的内容

- 未修改 `piano_keys.glb`、`keymap.json`；`verify:assets` 已比对原文件字节一致。
- 未新增任何曲谱/MIDI；未联网下载《发如雪》《One Last Kiss》相关内容。
- 未改任何产品源码；只新增了本盘点文档，运行测试产生的截图/结果属于验收产物。
- 未删除 `dist`、`node_modules` 或旧验收文件。

## 六、建议的下一步（等待确认）

**建议从里程碑 2 的舞台视觉修复开始，而不是直接跳里程碑 5。**

1. **M2 视觉修复（优先）**：先把 `StageCurtain` 的翼幕移出镜头路径/缩放，按规格 5 让红幕位于两侧和后方；把 `play` 机位从“正前方全景”调到“琴凳上方俯看键盘”（可参考旧版已调过的 `[0.27, 3.4, 2.95]` 方向，但需重新截图验证）；补主光/键面亮度；在 1440×900 与 1280×720 下重跑 `test:scene` 并保存新截图。
2. **M3 布局修复**：把 room 从旧长页面改成“舞台背景 + 文字 HUD”；按 3.1 修加载/菜单；把焦点矩形改成下划线；统一 44 px 点击区；补菜单左下署名。
3. **M2/M3 验收**：先给用户看新截图和命令结果，确认后再进入 M4。
4. **M4**：接混响两档、HUD 收尾。
5. **M5**：在实现曲库前，先请用户提供《发如雪》《One Last Kiss》的 MIDI；内置只做公版《欢乐颂》《小星星》，不默写、不下载。

需要用户先确认的事项：
- 是否同意先修 M2 舞台视觉，再修 M3 演奏页/HUD？
- 是否允许把 Downloads 里的规格 v2 复制为项目 `docs/SPEC.md`、把 Desktop 的 `integration_notes.md` 复制进项目？（设计截图仍缺失，需要用户补充或确认跳过像素级对照。）
- 是否确认 NOCTURNE / 夜奏品牌保留，还是完全按规格改成「钢琴舞台」？
