# V1 验收报告：渲染管线

- 日期：2026-11-06（Asia/Shanghai）
- 依据：`docs/SPEC.md` + `docs/VISUAL_UPGRADE.md`
- 范围：V1 渲染管线（色调映射、色彩管理、HDRI 反射、阴影、后期骨架、画质分档与自动选档）
- 结论：**V1 管线已接入并通过现有浏览器/全流程测试；视觉仍是 V1 起点，材质/灯光/氛围留到 V2/V3。等待确认后再做 V2。**

## 1. 做了什么

- **色彩与色调映射**：保持 `SRGBColorSpace` + `ACESFilmicToneMapping`，曝光从 `1.0` 调到 `0.75`（白键/琴盖高光过亮）。
- **HDRI 反射**：新增本地 CC0 HDR `public/hdri/brown_photostudio_01_1k.hdr`，用 `HDRLoader` + PMREM 生成环境反射；程序化环境继续作为兜底。运行时只读本地文件。
- **阴影**：`VSMShadowMap`，高 2048 / 中 1024 / 低关闭；保留 `bias`/`normalBias`。
- **后期骨架**：`EffectComposer` 链：
  `RenderPass → GTAO → UnrealBloom → SMAA → OutputPass → 自定义 GradePass`
  - GTAO 力度轻（高 0.5 / 中 0.35 / 低关）
  - Bloom threshold 1.1，strength 0.06/0.04
  - 自定义 pass：暖高光、暗部微红、饱和度 0.95、对比 1.03、渐晕 0.2、颗粒 0.008
  - SMAA 在 OutputPass 前（three 要求线性输入）；分级在输出后，避免线性颗粒过重
- **画质档**：高/中/低自动选档沿用原阈值；后期随档位切换，低档只保留分级/渐晕。
- **独立开关**：`StagePost.setEffect('ao'|'bloom'|'grade'|'smaa', enabled)`；`__pianoQA.setPostEffect(...)` 可用于定位性能问题。
- **资源与记录**：`CREDITS.md` 登记 HDRI（CC0），`docs/look-dev.md` 记录起点/当前值/原因。

## 2. 怎么运行和验证

```bash
npm install
npm run dev        # http://127.0.0.1:5173/
npm run typecheck
npm test
npm run test:browser
npm run test:scene
npm run test:experience
npm run test:score
npm run build
```

## 3. 验证结果

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 267 项通过 |
| `npm run test:browser` | 15 项通过，无 console error |
| `npm run test:scene` | 11 项通过；headless 约 144.0 fps / p95 7.2 ms；仅剩 2 条 AudioContext autoplay 警告 |
| `npm run test:experience` | 20 项通过，无 console error |
| `npm run test:score` | 9 项通过，无 console error |
| `npm run build` | 通过；主 JS 317.84 kB，3D 分包 782.61 kB（gzip 224.08 kB），仅 Vite >500 kB 提醒 |
| HDRI 本地请求 | 通过；无外网运行时请求 |

截图：

- `verification/v1-menu.png`：V1 菜单（HDRI + 后期）
- `verification/v1-play.png`：V1 演奏视角

## 4. 遇到的问题 / 未完成

- **白键仍偏白、琴盖偏灰**：曝光先压到 0.75；V2 的 clearcoat、象牙色琴键和主光/补光会继续处理。
- **主光仍是旧参数**（约 39° 宽锥角）；文档要求约 20° + penumbra 0.8，放在 V2/V3。
- **体积光/灰尘/地板反射/接触阴影/景深**尚未实现（V2/V3）。
- **后期视觉仍是起点**：AO/Bloom/分级需要 V5 按最终材质再调；当前先保证链路正确、可开关、可降档。
- **FOV 冲突**：补充文档写 35–45°，当前菜单/环绕保留上一轮用户选的 26° 长焦。V3 镜头阶段前需要确认采用 26°、35° 还是 40°。
- **音画延迟**：未按文档方法正式测量；V5 补测并写结果。
- **三档画质**：测试覆盖了低档/自动档；高/中/低手动切换的视觉截图未逐张保存，V5 补齐。

## 5. 需要你决定

1. **FOV**：菜单/环绕用 26°（当前，电影长焦但更远）还是改到文档的 35–45°？
2. **V1 是否通过**：确认后我再做 V2（红幕、木地板、钢琴 clearcoat、接触阴影、地板反射）。
3. 如果 V1 的视觉方向不对（太暗/太灰/太糊），请指出具体画面，我先调 V1 再进 V2。
