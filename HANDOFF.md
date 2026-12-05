# 项目交接

更新时间：2026-11-06 12:40（Asia/Shanghai）

## 当前所在里程碑

**视觉升级 V1「渲染管线」已完成；红幕开合（补充文档 3.5 的替换项）已完成第一版：高/中档 40×24 Verlet 布 + 14 滑环，低档顶点着色器；逐帧图在 `verification/curtain-*.png`。等待确认后再做 V2 材质与 V3 氛围/灯光联动。**

- 视觉升级补充文档：`docs/VISUAL_UPGRADE.md`
- Look dev 参数：`docs/look-dev.md`
- V1 报告：`report-v1.md`
- 红幕报告：`report-curtain.md`
- M5 报告：`report-m5.md`

## 规格第 13 节各里程碑状态

| 里程碑 | 状态 | 依据 / 未完成项 |
| --- | --- | --- |
| 1：核心层 + 平面钢琴 | **已完成并验证** | 85 键 C1–C8、A0–B0 不发声、30 采样、延音、八度、鼠标、六音和弦；15 项浏览器检查通过。 |
| 2：舞台与 3D 钢琴 | **部分完成（仅集显/真实设备未测）** | 88 独立琴键、限角、发光、画质、3D/平面状态保持、模型 404 回退；`report.md` 已交付。 |
| 3：开场、菜单与镜头过渡 | **已完成并验证（仅集显/真实设备未测）** | 历史 M3 验收时采用焦点下划线；当前全局规则已改为纯颜色反馈。单屏舞台 + 文字 HUD、红幕开场、3.1 菜单、纯文字按钮、900/500 视图过渡；开场/菜单/环绕已改为 26° 长焦透视；`report-m3.md` 已交付。 |
| 4：自由弹奏完整版 | **已完成并验证（仅真实听感/设备未测）** | 音乐厅/琴房两档混响、音量、画质、键位标签、八度/延音；`report-m4.md` 已交付。 |
| 5：识谱听曲 | **已完成并验证（只保留三首用户曲目）** | 曲库、MIDI 导入、示范播放、音符条、跟弹等待模式/判定、完成态；《欢乐颂》《小星星》已按用户要求删除；本地曲库为《发如雪》《One Last Kiss》《海阔天空》；`report-m5.md` 已交付。 |
| 6：五线谱视图和后续打磨 | **未开始** | 规格要求在 M5 后先询问用户。 |
| 视觉升级 V1：渲染管线 | **已完成，待确认** | ACES、HDRI（CC0 `brown_photostudio_01_1k.hdr`）、VSM 阴影、GTAO/Bloom/SMAA/Output/Grade、画质档；`report-v1.md` 已写。 |
| 视觉升级 V2–V5 | **未开始** | 等 V1 确认后做材质 → 氛围/开场 → 极简界面 → 调参验收。 |

## 本轮完成的工作

1. **曲库**：`public/songs/library.json` 描述三首用户曲目；左侧 700 px 渐变、三行曲目、难度/时长、选中暖金、导入按钮；缺失文件灰显并可点击导入。
2. **MIDI 解析**：`src/core/midiImport.ts` 使用 `@tonejs/midi`，合并非打击乐轨道、过滤 C1–C8 外音符、合并同音高重叠、估算难度。
3. **用户文件**：`public/songs/fa-ru-xue.mid`、`one-last-kiss.mid`、`hai-kuo-tian-kong.mid` 已按用户附件原样复制；全部 `.mid` 被 `.gitignore` 排除，不进入 Git 或公开构建。
4. **播放器**：`src/core/songPlayer.ts` 只走事件总线；示范播放 source 为 autoplay；支持播放/暂停、上一/下一小节、BPM 滑块（原曲 50%–150%，1 BPM 步进）、±1 微调、完成/重新开始。调速只改变事件调度速度，不改变采样音高。
5. **音符条**：`src/views/noteBar.ts` Canvas 绘制全曲时间轴、小节线、音符块、暖金播放线；自动横向跟随。
6. **跟弹**：按 onset 分组青绿高亮，按对推进、按错只提示；结束后「完成 / 再来一次 / 回到曲库」。
7. **删除内置曲目**：删除《欢乐颂》《小星星》的数据文件与曲库条目；score QA 验证三首用户曲目。
8. **3D 琴键可见性**：演奏机位由 `(0.27, 3.45, 3.2)` 抬高到 `(0.27, 5.0, 4.0)`；低机位下侧翼黑键顶面被白键/键床遮挡的问题消失。
9. **真实长焦镜头**：开场/菜单/环绕由正交改为 26° 透视（`MENU_FOV=26`），自由弹奏保持 40°（`PLAY_FOV=40`），过渡时 FOV 同步插值；钢琴与地板/幕布透视一致。
10. **测试**：`scripts/score-qa.mjs` 11 项；`test:score` 已加入 `package.json`；experience QA 的 canvas 选择器已区分 3D 画布与音符条。

## 接下来的 3 个步骤

1. **等待 V1 确认**：检查 `report-v1.md`、`verification/v1-menu.png`、`verification/v1-play.png`；确认前不开始 V2。
2. **V2 材质**：红幕 sheen、木地板 PBR、钢琴 clearcoat、接触阴影、地板反射；同时把主光调到约 20° + penumbra 0.8。
3. **V3 氛围**：体积光、灰尘、加载即开幕时间线、镜头运动与景深；V3 前确认 FOV 用 26° 还是文档的 35–45°。

## 运行与验证命令

```bash
npm install
npm run dev
npm run typecheck
npm test
npm run test:browser
npm run test:scene
npm run test:experience
npm run test:score
npm run build
npm run verify:assets
npm audit
```

开发预览：`http://127.0.0.1:5173/`。

## 本次交接时的验证结果

- `npm run typecheck`：通过。
- `npm test -- --reporter=dot`：**267 项通过，7 个测试文件通过**。
- `npm run test:browser`：15 项通过，无 console error。
- `npm run test:scene`：11 项通过，无 console error；headless 约 144.0 fps / p95 7.2 ms。
- `npm run test:experience`：20 项通过，无 console error。
- `npm run test:score`：**9 项通过**，无 console error。
- `npm run build`：通过；主 JS 317.84 kB，3D 分包 782.61 kB（gzip 224.08 kB），仅 Vite >500 kB 提醒。
- `npm run verify:assets`：30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 字节一致；88 节点。
- `npm audit`：0 漏洞。

## 已知问题 / 需要用户决定

- 未实现 MusicXML 导入、五线谱/简谱渲染；M6 前必须问用户。
- 音符条是音高/时间条，不是五线谱；没有精确节奏计分，只有等待模式对错。
- MIDI 只使用首个 tempo/time signature；多 tempo 变化未处理。
- 前两首用户 MIDI 来自 Audiveris，未逐音人工校对；One Last Kiss 跳过 127 个 GM 打击乐音符。2026-11-05 22:32 用户重新导出的版本已覆盖旧文件，但结构指标与旧版基本相同（发如雪 945→950 音、OLK 2,786→2,808 音），不能解决音高/节奏识别错误。《海阔天空》由用户直接提供并原样保留。
- 真实听感、集显、Firefox/Edge、物理键盘鬼键、全部混合限角组合未测。
- 设计截图仍缺失，无法做像素级设计对照。
- 用户 MIDI 文件未提交；其他机器/部署缺文件时三首会灰显。
- 真实建模：当前仍是 CC BY-NC-SA 的 Grand Piano（Amatsukast，已修改）；若要“完全真实”的几何/材质，需要用户提供有授权的更精细 GLB，并重做 88 键 `key_*` 节点映射；本轮只改了镜头与机位。

## 版权边界

- 未从图片谱转录、默写或联网下载《发如雪》《One Last Kiss》《海阔天空》数据。
- 用户提供的 `.mid` 仅本地 `public/songs/`，`.gitignore` 排除；`library.json` 只记录元数据。
- 用户发来的五线谱图片没有复制进项目或提交。
- 两首内置曲目《欢乐颂》《小星星》已按用户要求删除，不在曲库/代码中。

## Git 提交范围

- 已提交：`66dc817` 盘点、`338a172` 规格文档、`bd8b21c` M2 WIP、`e5cf816` M2、`0d26bcd` M3、`2a11113` M4、`c21db8d` M5、`389986e` 重新导入用户 MIDI、`bd2248d` 删除内置曲目并抬高 3D 机位；26° 长焦镜头提交见 `git log`。
- 用户 `.mid` 仍被 gitignore，不在提交中。
- `.gitignore` 排除 `node_modules/`、`dist/`、构建输出、本地 `.workbuddy-ai/`、失败截图、用户 MIDI；用户曲谱不会进入提交。
