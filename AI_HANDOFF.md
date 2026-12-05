# 舞台钢琴项目 · AI 交接说明

更新时间：2026-11-30（Asia/Shanghai；夕阳已重做为半径 38 m 圆形无边界花海，旧云团模块、方形花海和贴图已删除；海阔天空 87 BPM 保持真实时长 4:32；423 项单元测试及主题/花海/画质/运镜/乐谱本地验收通过；手机横屏 UI 已按精确 `max-width:1024px` 断点重构，移动端 14/14、返回按钮 15/15、乐谱 14/14 通过；公开站点 `https://nocturne-piano-stage-joutm8afoz6.qoder.zone/` 最终 actionId `1bd4830b-ed99-4d01-a557-cb5f9beed23f` 发布成功；部署副本仅压缩三首 BGM，源音频与三首授权 MIDI 不变；线上 50 个静态资源哈希、1024/768 横屏布局、曲库滚动及平台水印横屏隐藏/宽屏恢复全部通过）  
项目根目录：`C:\Users\xjy\Desktop\piano\piano2\stage-piano`  
Git 状态：当前工作目录不是 Git 仓库，没有可引用的提交号。  
本地 QA：`http://127.0.0.1:5173/?qa`

## 1. 项目是什么

一个基于 Vite + TypeScript + Three.js r187 + Tone.js 15 + GSAP 3.15.1 的「舞台钢琴」网站：

- 深色剧院舞台、红幕、三角钢琴、影棚灯组、体积光与微尘；
- 打开页面后点击/按键进入，红幕拉开，进入单屏菜单；
- 两种模式：自由弹奏、识谱听曲，包含曲库、MIDI 导入、示范播放、音符条、音频时钟驱动的定时跟弹与下落发光音符；
- 3D 场景与平面钢琴可切换，共用音频、输入和设置；
- 识谱听曲的 3D 示范使用单相机、四组十镜、64.8 秒循环的电影导播；
- 音频使用本地 30 个钢琴采样，运行时不联网。

没有 React，没有后端，是纯前端静态站点。`@takram/three-clouds@0.7.6` 依赖 React 19、React Three Fiber 与 postprocessing 的完整 React 链路，因此没有为本项目引入该库；体积效果采用用户明确授权的原生 ShaderMaterial raymarching 方案，没有新增 npm 依赖。

## 2. 当前进度

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| 规格 v2 M1：核心层 + 平面钢琴 | 已完成并验证 | 85 键 C1–C8、30 采样、延音、八度、鼠标、六音和弦 |
| 规格 v2 M2：舞台与 3D 钢琴 | 已完成，集显/真机未测 | 88 独立琴键、限角、发光、画质档、3D/平面状态保持、模型 404 回退 |
| 规格 v2 M3：开场、菜单、镜头过渡 | 已完成并验证 | 舞台背景、红幕开幕、菜单、纯文字按钮、相机过渡 |
| 规格 v2 M4：自由弹奏 | 已完成并验证，真实听感未测 | 四空间混响、音量、画质、键位标签、八度/延音、自由相机、录制/电影回放 |
| 规格 v2 M5：识谱听曲 | 已完成并验证 | 内置海阔天空、发如雪、One Last Kiss，按此顺序默认加载；海阔天空初始 BPM 为 87，发如雪与 One Last Kiss 为 100，滑块 50–150、1 BPM 步进；本地导入保留原 BPM；示范、定时跟弹与完成态保留；One Last Kiss 同音高前瞻漏弹已修复，密集段实测 78/78 发声且与 3D 按下键一致 |
| 跟弹音游玩法 | 已完成并公开发布 | 普通方块与长条光柱/头部分离、±180ms 实时音频时钟判定、长条尾端计分、提前松开立即断音、Combo/Max Combo/Accuracy/S-A-B-C、Combo 灯光与粒子增强、磨砂结算和重玩；415 项单元测试、11 项音游 QA、12 项下落 QA 与 6 项生产烟测通过 |
| 跟弹视觉方向与倒影 | 已完成本地验收 | 跟弹根对象全部位于 layer 1，主相机启用该层而 Reflector 虚拟相机仍只看 layer 0；钢琴/琴凳倒影保留，音符、长条与命中光尘不进入地板反射。长条由贴地 Z 轴尾迹改为世界 Y 轴竖直光柱，命中后头部钳制在琴键平面、尾端向上收缩；`FALL_SPEED=0.86`、判定、发声、粒子和输入不变 |
| 平面跟弹下落光柱 | 已完成并公开发布 | `flatFallingNotes.ts` 使用独立 Canvas 2D 与同一音频时钟；真实白/黑键矩形对齐、1.8 秒垂直匀速下落、判定线/粒子、长条收尾、暂停冻结、BPM 联动、低画质与 3D/曲库清理均通过。Canvas/钢琴/谱面层级为 3/4/7；窄屏压缩面板并保证至少 72 px 下落净空。`npm run test:flat-falling-notes` 11/11 通过 |
| 移动端竖屏引导与全屏 | 已完成并公开发布 | 窄屏粗指针竖屏显示磨砂旋转手机遮罩，主体验 inert/ARIA 隐藏、输入清空、跟弹暂停；横屏自动恢复。开始点击的手势内请求 Fullscreen，不支持时静默回退；`100dvh`、安全区、全屏深色根背景消除白边。`npm run test:mobile` 现为 14/14 通过 |
| 手机横屏 UI 避让与曲库滚动 | 已完成并公开发布 | 使用精确 `@media (max-width: 1024px) and (orientation: landscape)`；Home 模式标题 24px、间距压缩且可滚动，曲库 `max-height:50vh` 独立触摸滚动，主题栏底部居中并避开安全区，Guide 收进更多菜单。平台水印通过文档级 MutationObserver 在横屏临时移除、离开横屏恢复。最终 actionId `1bd4830b-ed99-4d01-a557-cb5f9beed23f` 发布成功；线上 50 个静态资源哈希、1024×600/768×375 布局、三首曲目与水印行为全部通过 |
| 规格 v2 M6：五线谱/简谱 | 未开始 | 必须先获得用户明确确认，不要顺手添加 |
| 写实视觉 V1–V5 | 已完成多轮迭代并验证 | HDRI、VSM、GTAO/Bloom/SMAA/Output/Grade、体积光、材质、极简界面 |
| Studio Lighting | 已完成并验证 | 柔化主光、左右轮廓光、低位冷补光、暖色地面反弹；普通辅灯不投影 |
| 简易谱架灯 | 已移除并验证 | 模型、局部暖光、发光材质、加载器、测试与 GLB 全部删除；仅主光基础强度由 260 补偿至 312，场景只保留一盏投影灯 |
| 地板边缘与 PBR | 已完成并验证 | 夕阳哑光深石、赛博湿沥青，程序化 color/normal/roughness/AO 与远端 alpha 渐变 |
| 旧贴地薄雾与旧云海 | 已彻底删除 | 三层雾平面、旧云纹 fog 平面、雾团 Sprite、FBM/cellular 云面、`cloudSea.ts` 与 `sunset-cloud-puff-v1.png` 均已删除；不得恢复。仅保留深度感知体积雾与当前花海地形 |
| 动态体积雾 | 已完成并验证 | 3D value noise、domain warp、AABB 求交、Beer–Lambert 透射率、夕阳前向散射和近似自阴影；高/中/低 24/12/0 步，流动时间与主题色 1.5 秒过渡 |
| 夕阳圆形无边界花海 | 已完成并公开发布 | `meadow.ts` 使用半径 38 m、92 环 ×160 段圆形径向地形，世界半径 27–38 m shader 渐隐；36,000/16,000/6,000 个弯曲实例草叶（16 三角形）、1,800/800/320 个低面数花苞（20 三角形）、180/90/40 个程序化花瓣；暗绿/枯黄/夕阳红/深紫色板、72 花簇、1.55/0.72 rad/s 麦浪风动；外围体积雾环与扩大雾盒消除边界。主题/画质/减少动态/dispose/净空均已接入，旧平整地板、反射与 cloud glow 关闭 |
| 夕阳侧光与连续天空 | 已完成并验证 | 保留左前侧暖金 SpotLight 与体积 pass 的柔和屏幕空间散射；4 道几何 Tyndall Cone 已彻底删除，`sideBeamsVisible=0`。天空仅保留球面天空盒，使用无噪波、无贴图的解析渐变与极慢时间动画；仅中央主光投影 |
| 夕阳贴地电影镜头 | 已完成并验证 | 第六镜改为 `stage-low-flight`，eye `[0.15,0.58,10.8] → [0.15,1.05,6.4]`，FOV 44→46，10 秒贴地穿越花海；总循环 64.8 秒。花海淹没脚轮/琴腿下半部，琴键、谱架和琴凳保持可见 |
| 真实比例主题琴凳 | 已完成本地验收 | 古典/夕阳为纯黑烤漆结构、黑色天鹅绒坐垫与黑色嵌边；赛博保留石墨金属和青/洋红灯条；约 78.92 cm 宽、25.80 cm 深、46.10 cm 高，距键盘前缘约 13.32 cm，中心 Z=1.472643；四腿、PBR、全网格投影/受影；复用 1.5 秒主题插值；40 个十镜净空采样通过 |
| 首帧就绪 | 已完成并验证 | 黑幕遮挡至 HDRI、PBR、shader 与后期预热完成；Home 电影灯光在 intro/audio-loading 前初始化 |
| GSAP 十机位导播 | 已完成并验证 | 单相机、四组十镜、硬切、真实 45° 环绕、末镜呼吸；第四镜已从琴体内部起点改为开放侧上方安全路径，第五镜保持外部拉远 |
| 十镜独立景深 | 已完成并验证 | 每镜 focusDistance/aperture/maxBlur，2/5 镜焦点转移，9 镜运动模糊 |
| 四模式镜头对焦 | 已完成并验证 | 动态跟焦、全局清晰、氛围模糊、手动调节；设置持久化与刷新恢复 |
| 互动舞台灯光 | 已完成并验证 | 五预设、自定义颜色/强度/光束宽度，实时同步与持久化 |
| 全场景主题联动 | 已完成并验证 | 古典剧院/夕阳花海/赛博朋克，1.5 秒同步灯光、背景、地形、雾与粒子；夕阳不再使用石地板、云团、旧噪声云面或贴图雾 |
| 赛博合成器与夜店道具 | 已完成并公开发布 | Cyber 使用原创程序化合成器替换三角钢琴；52 白键/36 黑键独立 Mesh，复用原 MIDI/输入/高亮/标签/跟弹；两侧原创黑胶机与 CDJ；Hall/Sunset 保留钢琴；1.5 秒交叉淡化、中点切换活动乐器、独立延音控制、快速反向与 88 锚点验收通过 |
| 内存生命周期与画质 | 已完成并公开发布 | 本地曲目 LRU 上限 8；音频失败/加载中 dispose 完整清理且可重试；画质选择持久化；低档强制关闭 Bloom/AO，实际后期状态可诊断 |
| 动态受光灰尘与主光呼吸 | 已完成并公开发布 | 384/192/64 粒布朗微尘严格遮罩于中央聚光、夕阳侧光/光柱与 6 根共享赛博霓虹柱；减少动态效果冻结；主光在 95%–105% 间缓慢正弦呼吸 |
| 大厅实时木纹倒影 | 已完成并公开发布 | 平面 Reflector 叠加木纹颜色/法线/粗糙度、9 tap 模糊、Fresnel 与距离淡出；高/中 768×512 / 512×320，低档关闭；钢琴、琴凳、脚轮和琴键亮光实时倒影 |
| 场景专属 BGM | 已完成并验证 | Hall《月光》、Sunset 莫扎特 K.331 第一乐章项目渲染、Cyber Electronic Synth；进入房间/曲库不淡出，实际 `noteOn` 或 `transport: play` 才触发 1.5 秒渐弱，返回菜单按当前主题渐强；旧曲归零停止/暂停、快速切换单层、直连 Limiter、刷新恢复 |
| 独立场景快速切换器 | 已完成并验证 | 页面根层玻璃 Pill；菜单底部居中、演奏右下避让；设置双向同步、键盘/移动端可用、平面视图隐藏 |
| 四空间卷积混响 | 已完成并验证 | 录音棚/大教堂/山谷/音乐厅，本地 IR、并行湿声交叉淡化；主观听感未测 |
| 演奏录制与电影回放 | 已完成并验证 | MIDI/时间/力度录制、自动十镜回放、输入锁定与恢复、内存数据 |
| 全局交互文字化 | 已完成并验证 | 无下划线、颜色反馈、四个弹窗独立玻璃、九个纯文字返回控件；四个信息弹窗文案为 Close，实际导航保持 Back |
| 设置面板极简清理 | 已完成并验证 | 仅保留双语标题与控件；62px 行高、暗色半透明下拉、Chromium 磨砂展开列表 |
| 真实延音踏板与 Space 标识 | 已完成并公开发布 | 右侧踏板绕后铰链下压 6.5°、前端下降约 6.3 cm；Space/鼠标多来源仲裁、pointer capture、独立暖金发光；悬浮牌在自由弹奏、稳定 Music Study 和手机窄屏可见且零重叠；默认演奏机位已完整容纳踏板/标识/琴凳 |
| 静止全景手持呼吸 | 已完成并验证 | 仅稳定 `menu`/`orbit`、幕布停稳且无接管时启用；X/Y/Z ±6/4/3 mm、Roll ±0.1°，逐帧还原基础姿态，无累计漂移 |
| 加载与移动端降级 | 已完成并验证 | keymap/GLB 并行请求、分阶段进度；受限设备起始低档并封顶，HDRI 与昂贵后期按需关闭，持续慢帧逐级降档 |
| 新手引导与文案润色 | 已完成并验证 | 首次进入 3D 自由弹奏显示两条非阻塞浮动提示，14 秒或操作后消失并持久化；统一 Music Study、自然英文与友好错误文案 |

## 3. 当前视觉架构

### 3.1 渲染与舞台

- `src/scene/lights.ts`：中央主光是唯一投影灯；左右顶部轮廓光、左右低位冷色补光、暖色地面反弹光均不投影。移除谱架灯后主光基础强度由 260 调整至 312，电影态仍为 212，其他灯组参数未变。主光使用 `1 + sin(time * 0.42) * 0.05` 在 95%–105% 间缓慢呼吸，可见主光锥同步变化；减少动态效果时固定为 1。夕阳另有 `sunset-side-light`，位置 `(-3,3.5,3)`、目标 `(0,1.2,-0.3)`、颜色 `#ffc49a`、光锥角 0.65 rad、强度 180、`castShadow=false`；Hall/Cyber 强度为 0。左侧 4 根几何 Tyndall Cone、`sunset-tyndall-beams` 与对应材质/目标点/逐帧逻辑已全部删除，禁止恢复；真实侧光照明和体积屏幕空间散射保留。
- `src/scene/bench.ts`：程序化双主题琴凳，根节点 `stage-piano-bench`，中心 `(0.2672565,0,1.472643)`。键盘视觉尺度为 1.843099 单位 = 0.72 m，因此座面 1.18 单位约 46.10 cm、宽 2.02 单位约 78.92 cm、深 0.66 单位约 25.80 cm、键盘前缘净距 0.34 单位约 13.32 cm。古典/夕阳使用 `#050506` 黑色烤漆结构、`#020203` 黑色天鹅绒和 `#0b0b0d` 嵌边，无木纹贴图；赛博为石墨金属 + 青/洋红自发光灯条。所有网格投影并受影，不新增灯；GLB 的 `chair` 保持隐藏。`setTheme(cyberpunkBackground)` 复用 1.5 秒插值，端点恢复不透明写深度；视图隐藏/dispose 与阴影贴图刷新由 Scene3D 接入。
- `src/scene/cyberSynth.ts`：原创程序化赛博合成器、黑胶打碟机、CDJ 与霓虹支架，无外部模型/贴图。合成器严格复用 `key_A0`–`key_C8` 名称和 MIDI，88 个独立 Mesh（52 白/36 黑），几何相对后铰链，合成器 `maxDeg=2`。`setOpacity()` 遍历当前材质以覆盖 KeyAnimator 克隆键材质；延音按钮订阅同一 `sustain` 事件并提供 Raycaster 拾取。`Scene3D.applyInstrumentTheme()` 复用 1.5 秒 `cyberpunkBackground`，blend≥0.5 切换活动键集合、animator、踏板、标签和 FallingNotes 锚点；Hall/Sunset 保持 GLB 钢琴。
- `src/scene/hdri.ts`：本地 CC0 `public/hdri/brown_photostudio_01_1k.hdr`，PMREM 后赋给 `scene.environment`；程序化环境仅作失败兜底。
- `src/scene/floor.ts`：大厅木地板与赛博沥青使用程序化 PBR 贴图；夕阳石材平面、`createStoneMaps()`、cloud glow 与地板反射均已彻底删除。`sunsetFloor>0.002` 时不渲染共享地板和光斑，只保留贴近地形的柔和接触阴影。共享 alphaMap 柔化大厅/赛博远端边缘，完成态仍写深度。大厅 Reflector 使用木纹颜色/法线/粗糙度调制、9 tap 模糊、Fresnel 和距离淡出，高/中目标为 768×512 / 512×320、透明度 0.22 / 0.165，低档关闭。
- `src/scene/atmosphere.ts`：只保留环境微尘 Points；旧雾平面、云纹平面、雾团 Sprite 及其质量/动画分支已全部删除，快照中 `layers=0`、`puffs=0`、`technique=raymarched`。
- `src/scene/beamDust.ts`：固定 384 容量、高/中/低 384/192/64 粒的受光布朗微尘。GPU 按中央聚光锥、夕阳侧光锥与共享赛博霓虹柱生成位置和遮罩，CPU 仅更新有界漂移；加色圆点、深度测试、不写深度，减少动态效果冻结。快照暴露 count、motion、lightMasked、主题级别和 time。
- `src/scene/meadow.ts`：半径 38 m、92 环 ×160 段的圆形径向起伏地形，暗绿/泥土顶点色；草叶为 36,000/16,000/6,000 个交叉弯曲 ribbon InstancedMesh（16 三角形/实例），花头为 1,800/800/320 个低面数花苞（20 三角形/花头），花瓣为 180/90/40 个程序化 Points。`onBeforeCompile` 注入统一 `aPhase` 的 1.55 rad/s 空间传播主波和 0.72 rad/s 次波；片段按世界半径 27–38 m 渐隐，地形始终不写深度，植物完全显现后恢复深度写入。键盘、谱架/踏板通道和琴凳为净空，钢琴足迹仅允许极矮草。`setTheme` 按 `sunsetFloor` 淡化；`setQuality` 只改 count/draw range；减少动态效果冻结时间，dispose 释放全部 geometry/material。旧 `cloudSea.ts`、方形花海与云纹已删除，禁止恢复。
- `src/scene/volumetricFog.ts`：32³ 周期 3D value noise、domain warp、Ray/AABB 求交、深度重建与体积积分。AABB 为 `(-18,0,-16)` 至 `(18,3.4,10)`；夕阳 0.38–1.15 m 为贴地暖雾，上方为轻雾，`cloudSea` 参数只保留为主题兼容诊断，不再渲染云海。背景像素 `depth >= 0.99` 直接返回，避免向上射线把晚霞染成橙雾。前向散射叠加朝光方向单次密度采样近似自阴影，最终雾量上限为 1.0。
- `src/scene/themeBackdrops.ts`：夕阳仅保留一个连续球面天空盒，片元使用视线方向高度构成的多段平滑解析渐变、地平线辉光、太阳柔光与极慢呼吸；不含 noise、FBM、atan 或纹理采样。山脊 ShapeGeometry 与城市 BoxGeometry 已删除。赛博背景仍保留建筑与 6 根 `CYBER_NEON_COLUMNS`，同时驱动可见霓虹柱和 `BeamDust` 的赛博灰尘区域，保证粒子不会出现在光柱外；每根柱使用独立 Additive ShaderMaterial 的柔和平面光柱。
- `src/scene/post.ts`：`Render → VolumetricFog → VolumetricSpot → Bokeh → MotionBlur → GTAO → Bloom → SMAA → Output → Grade`。`bindCurrentDepth()` 在每个深度采样 pass 实际 render 时绑定当前 `readBuffer.depthTexture`，避免 EffectComposer 交换缓冲后形成 framebuffer/texture 反馈回路。VolumetricSpot 同样跳过背景深度像素，主光柱在 3.4–5.0 m 淡出、侧光柱在 0.9–2.3 m 淡出，不再覆盖上方天空；复用深度重建与 14/7 个高/中画质步数，不增加全屏 pass。天空仍沿用 OutputPass 的最终色彩转换；花海使用标准 PBR shader，不增加全屏 pass。
- 高/中/低体积步数为 24/12/0；低档禁用体积 raymarch、反射和体积聚光，但保留花海地形、6,000 草、320 花和 40 花瓣。夕阳体积雾盒扩大到 `[-40,0,-38] → [40,4.6,38]`，并在 24–40 m 增加外围雾环。`scene.post.volumeFog` 暴露 active、technique=`raymarched-3d`、steps、density、groundFog、cloudSea、time 与颜色；`scene.meadow` 暴露 technique=`instanced-low-poly-meadow`、圆形地形半径/环段/高度/edgeFade、草/花/花瓣数量与容量、风时间、净空和画质。
- 高/中/低画质分别控制阴影、AO、反射、体积光、粒子、景深和运动模糊。景深与运动模糊仅高档启用。
- `detectDeviceProfile()` 用粗指针、多点触控、`deviceMemory` 与 `hardwareConcurrency` 识别受限设备；受限设备直接低档且自动模式封顶低档，跳过 HDRI 请求并关闭 AO/Bloom/DOF/体积 raymarch。普通设备在幕布停稳且场景 ready 后测 2 秒，之后每 4 秒慢帧窗口逐级降档；手动选择始终优先。
- keymap 与 GLB 使用 `Promise.allSettled` 并行加载并显式观察两路结果；模型流式下载进度至 85%，下载完成 90%，运行时几何/材质/踏板准备 97%，ready 为 100%。ready 前等待本地 HDRI（失败可回退）、转换钢琴 MeshPhysicalMaterial、应用最终主题/灯光/后期、`compileAsync` 并隐藏预热渲染；HDRI 等待支持 abort。
- 首帧灯光直接初始化最终值，Home 电影状态在 loading/intro/audio-loading 期间即为 true；`.scene-host.is-loading` 保持透明且 `aria-hidden=true`，直到首帧就绪。
- 最终精确灯光、材质、后期和十镜 DOF 数值见 `docs/look-dev.md`。

### 3.2 电影导播与景深

- `src/views/cinematicCamera.ts` 的 `CINEMATIC_SHOTS` 定义十镜机位、时长、缓动和 DOF。
- 只复用 Scene3D 的一个 `PerspectiveCamera`；组内用 GSAP `.set()` 硬切，镜内用 `.to()` 做非线性运动。
- 每镜包含 `focusDistance`、`aperture`、`maxBlur` 及可选末值；这些值由同一时间线确定性插值。第四镜起点为 `(1.9,3.15,-0.65)`、终点 `(0.55,2.8,-0.25)`，从开放侧上方进入，不再起始于 `piano_body` 内；第五镜保持原外部路径。
- `focusDistance` 是相机视空间深度（米）；`aperture` 是 BokehPass 无量纲系数，不是 f-stop。
- 导播激活时直接将参数应用到 BokehPass，amount 固定 1，避免与全局 `dofAmount` 重复缩放。
- 第二镜琴头到琴尾跟焦，第五镜谱架到键盘焦点转移；第九镜使用深度加权的相机速度运动模糊，其他镜关闭。
- `src/views/cameraFocus.ts` 定义四种对焦模式与归一化；设置页事件写入 `piano.cameraFocus`，Scene3D 每帧路由到 BokehPass。动态模式保留十镜关键帧；全局清晰关闭 DOF；氛围模糊固定 maxBlur 0.008/aperture 0.0022；手动模式距离 1–20 m、模糊 0–1。
- 未选择覆盖模式时，Home、过渡、手动相机保持原 DOF；退出导播时用最后一镜模糊上限平滑恢复，不持久化导播 DOF。
- `src/views/cameraBreathing.ts` 为稳定 `menu`/`orbit` 提供确定性手持呼吸；每帧先撤销上一帧偏移与旋转，再应用当前 ±6/4/3 mm 和 ±0.1° Roll，避免进入 free camera 后累积漂移。导播、相机 tween、控制器交互、幕布未停、动态关闭和减少动态效果均禁用；第十镜原有 ±1.5 cm Y 呼吸保持不变。

### 3.3 交互与界面

- **跟弹时间轴：** `SongPlayer` 统一定时示范/跟弹，使用 `AudioContext.currentTime` 与 25 ms 前瞻；`scoreTimeline` 把 origin/offset/speed/mode/active 发给视图。每帧先释放已结束声部，再调度新音符；`startNote()` 在新 `noteOn` 前显式释放同一 MIDI 音高的 active 声部，避免前瞻重叠被 `VoiceState` 按音高去重吞掉。`src/views/fallingNotes.ts` 用 InstancedMesh 分别绘制普通方块、长条光柱与长条头部；duration≥0.45s 的音符进入长条组，柱长按 duration 的世界 Y 轴距离延伸；命中保持时头部钳制在琴键命中平面，尾端继续接近并收缩，不能穿到琴键下方。根对象为 `falling-notes`、`falling-hold-columns`、`falling-hold-heads` 与 `falling-note-impact-dust`，全部位于 `FALLING_NOTES_LAYER=1`；`Scene3D` 主相机启用 layer 1，Reflector 克隆的虚拟相机保持默认 layer 0，因此只排除跟弹对象的地板倒影，保留钢琴与琴凳倒影。禁止恢复背景 `falling-note-guides`。方块位置与音频 onset 来自同一时钟，用户输入只判定、不阻塞播放。跟弹播放支持暂停/续播，暂停冻结时间轴并保留目标组与专用取景；560 px 以下自动收起乐谱面板。
- **音游判定与结算：** `RhythmGame` 在 `noteOn`/`noteOff` 中读取 `songPlayer.snapshot().time` 的实时歌曲时钟，不能使用上一帧 rAF 时间。±180ms 内匹配同音高 Pending 音符；≥0.45s 音符命中头部后进入 `holding`，不提前加分，按住至尾端才计一次 Perfect/Combo，尾端前松开发出 `noteCut`。`VoiceState` 订阅 `noteCut`，用 `forceRelease()` 绕过延音踏板立即释放。普通音符与长条尾端完成才累加 `perfect`/`combo`/`maxCombo`；Miss 重置当前 Combo，Accuracy 按已完成判定计算。`scoreTimeline` 向后跳转时自动重开本曲；曲终由 `main.ts` 调用 `finish()` 补齐未判定项并打开结算。Combo 能量以 50 为满值传入主光、辉光和粒子，Miss 立即归零；`rhythmSnapshot` 驱动 HUD，`rhythmJudge` 驱动判定字和命中粒子。公开生产不暴露 `__pianoQA`；本地精确输入、长条与 Combo 验收用 `npm run test:rhythm-game`。当前公网已包含三首内置 MIDI，线上验收见 `verification/public-live-meadow-bpm-results.json`；`npm run test:public-rhythm-game` 仍会构建历史隐私模式并验证空曲库/本地导入，不代表当前线上曲库。
- 普通按钮：无边框、无底色、纯文字，颜色过渡 0.3 秒，禁止交互下划线。
- BackButton：透明纯文字，仅悬停/按下/聚焦变暖金，允许微弱文字阴影，不得恢复金边、玻璃底、圆角或盒投影。
- 仅声音与画质、相机、关于与致谢、玩家指南四个根容器使用 `.glass-panel`；独立主题快速切换器与曲终磨砂结算面板是用户明确要求的玻璃控件例外。
- 普通交互触控高度至少 44 px；符号按钮必须有 `aria-label`。
- 设置面板不显示状态复述、参数说明或帧时间文案，只保留中英双语标题和实际控件；桌面行高至少 62 px，窄屏加大纵向留白。五个下拉框闭合态为 58% 暗色底 + 12 px 模糊；Chromium 的 `base-select` 展开列表为 78% 暗色底 + 18 px 模糊，其他浏览器至少回退到显式暗色选项。
- `src/ui/themeSwitcher.ts` 生成 Sunset / Cyber / Hall 三个内联 SVG 按钮，点击复用 `setSceneTheme`；`syncLightingControls()` 同步设置与 `aria-pressed`。仅 3D 菜单/演奏显示，过渡与平面视图隐藏。
- `src/core/backgroundMusic.ts` 用 `BGM_TRACK_URLS` 显式配置三主题本地 URL，以 `Tone.Player → Tone.Gain` 多播放层实现 BGM；主题切换使用 1.5 秒 64 点等功率曲线，旧曲渐弱至 0 后停止并保留 paused 诊断态，新曲同步从 0 渐强。activation token 防止快速切换加载竞态，最终只有一个活动层；QA 快照暴露 URL、预加载主题与 playing/pausing/paused 状态。BGM 直连 `Tone.Limiter`，绕过钢琴增益与混响，独立电平 0.23 但跟随全局音量。`src/main.ts` 在主菜单和房间待机/曲库都保持 BGM active；`src/core/audio.ts` 只在真实 `noteOn` 或 `transport: play` 时暂停 BGM，因此首个琴键、示范或跟弹才触发 1.5 秒淡出，返回菜单重新激活。停止淡出期间 master 保持增益，避免 30ms 归零截断渐弱。刷新按 `piano.sceneTheme` 恢复。音频文件与许可见 `CREDITS.md`。
- 玩家/示范音符为暖金，目标音符为青绿。
- 互动灯光通过 `lightingSettings` 事件更新主 SpotLight、体积光颜色和光锥；四个全局弹窗统一支持遮罩点击与 Esc 关闭，内部点击/滑块拖动不会误关闭，并复用 200 ms 淡出缩小动画；四空间混响用四个 Tone.Convolver 湿声分支并行交叉淡化；录制器只记录非 autoplay 音符，回放通过同一 EventBus 发 autoplay 事件并临时接管十镜导播。
- `src/scene/pedal.ts` 订阅既有 `sustain` 事件，将右侧金色踏板从合并网格中分离并从原网格移除对应三角形，绕 `(0.463,0.205,-0.228)` 后铰链下压 6.5°。GLB 仅有联动杆/支撑结构，没有可独立运动的制音器，`damperLinked` 固定为 `false`；不修改源 GLB。`src/views/keyBindings3d.ts` 将 `Space` 牌投影到稳定锚点并进行模型遮挡与 UI 命中检测；`Scene3D` 提供遮挡感知的真实踏板拾取、pointer capture 与 `sustainPointers` 清理，`input.ts` 用来源集合仲裁键盘、鼠标和手动延音。默认 play 为 eye `(0.27,3.3,4.4)`、target `(0.27,1.25,0.28)`、FOV 40°；目标半径运行时与存储校验统一为 1.25 m。十镜和跟弹专用相机坐标未改。
- 首次进入 3D 自由弹奏且场景 ready 时显示两条半透明、`pointer-events:none` 的浮动提示：点击琴键/键盘弹奏、点击视角入口切换视角。首次操作、离开适用状态或 14 秒后消失，两项均完成后写 `piano.onboardingSeen=1`；存储不可用时不影响演奏。
- 模式术语统一为「识谱听曲 / Music Study」，不用 Score Study、Sheet Music 或 Sight-Reading；导入 MIDI、音符条面板、Follow 操作与四个信息弹窗 Close 文案已统一。普通可见错误不再暴露 HTTP/解析技术细节，并保留可用的平面钢琴回退。

## 4. 运行与测试

环境：Node.js 24.22.1（当前已验证）。

```bash
npm install
npm run dev -- --port 5173 --strictPort
```

完整验证：

```bash
npm run typecheck
npm test
npm run test:cinematic
npm run test:focus
npm run test:lighting
npm run test:theme
npm run test:cyber-synth
npm run test:lifecycle-quality
npm run test:floor-atmosphere
node scripts/public-sunset-overhead-qa.mjs
npm run test:reverb
npm run test:replay
npm run test:scene
npm run test:browser
npm run test:experience
npm run test:camera-audio
npm run test:score
npm run test:falling-notes
npm run test:flat-falling-notes
npm run test:mobile
npm run test:rhythm-game
npm run test:public-rhythm-game
npm run test:immersion
npm run test:back
npm run verify:visual
npm run build
npm run build:public
npm run verify:assets
```

2026-11-29 最终结果（Space 标识与踏板修正版；琴凳回归继续保留）：

- `npm test`：20 文件 / 375 项通过；`typecheck` 通过；- `test:cinematic`：30 项通过，18 张截图，0 console error；新增古典/赛博各十镜切点与采样点共 40 次净空审计，相机不进入琴凳 AABB、无可见琴键被琴凳遮挡；原十镜坐标未改；
- `test:theme`：15 项通过，9 张截图；三主题、1.5 秒过渡、BGM 与响应式回归通过，琴凳随主题正确交叉淡化；
- `test:floor-atmosphere`：4 项通过；覆盖无旧雾平面/Sprite、体积与云面时间推进、夕阳/赛博材质、云海高度/层数/不透明底层/depthWrite、踏板完全淹没、中画质 cyber 贴地雾与低画质必要云面、移动端；主题测试先在低画质启动，避免体积 shader 首次编译阻塞 1.5 秒 BGM 过渡的轮询窗口；
- `test:reverb`：5 项通过，3 张截图；
- `test:replay`：5 项通过，3 张截图；
- `test:scene`：16 项通过；
- `test:browser`：15 项通过；
- `test:experience`：31 项通过；
- `test:camera-audio`：13 项通过；覆盖房间待机/识谱曲库保持 BGM、首个真实琴键触发 1.5 秒渐弱、示范开始淡出、返回菜单恢复、菜单 BGM 开关与 Limiter 直连；
- `test:score`：12 项通过；
- `test:falling-notes`：12 项通过，无 console error；覆盖音频时钟、无旋转竖直下落、Y 轴长条、命中钳制、±180ms 命中粒子、和弦、layer 1 反射隔离、响应式与清理。结果为 `verification/falling-notes-results.json`，截图为 `verification/falling-notes-follow.png`、`falling-notes-vertical-hold.png`；
- `test:rhythm-game`：11 项通过，无 console error；覆盖长条、提前松开断音、Combo/Max Combo、Combo 灯光与灰尘、结算与重玩、减少动态效果及移动端，结果为 `verification/rhythm-game-results.json`；
- `test:public-rhythm-game`：6 项生产烟测通过；验证公开音游构建、空曲库、本地内存 MIDI 导入、跟弹启动、真实 X 键长条头部 Perfect、播放中竖直光柱截图、提前松开后的全 Miss 结算与重玩焦点、0 console error 和 0 第三方运行请求。公网截图见 `verification/public-live-falling-notes.png`，结果为 `verification/public-live-rhythm-results.json`；
- `test:back`：15 项通过；九个纯文字返回控件与四个信息弹窗 Close 回归、零说明段落、双语标题/控件、62px 行高、五个下拉框暗色半透明、Chromium 展开列表 78% 暗色底/18px 模糊、ARIA 与桌面/390×844 无溢出通过；
- `test:immersion`：9 项通过，桌面/移动端 0 console error；覆盖并行加载、首次引导、真实 Space/鼠标踏板联动与多来源仲裁、Music Study 标签、呼吸、移动端 Space 标识和低画质降级；
- `verify:visual`：24 项通过；逐帧确认所有可见 opening 帧均 `firstFrameReady && hdriReady`，当前主光位于 225–232 最终区间，1.2% 呼吸的峰峰差小于 2.5%；加载时 3D 透明且 `aria-hidden=true`；
- `verify:assets`：30 采样、2,012,677 字节、SHA-256 全通过，88 键节点，GLB/keymap 未变。

2026-11-29 赛博合成器最新结果：`npm test` 22 文件 / 386 项通过，`typecheck` 通过；`test:cyber-synth` 8 项通过，覆盖 1.5 秒淡化、键盘与白/黑键点击、85 标签、延音、88 跟弹锚点、Hall/Sunset 恢复与快速反向。`test:theme` 15、`test:score` 14、`test:falling-notes` 10、`test:cinematic` 30、`test:back` 15 项通过；普通/公开构建与资源校验通过。随后 BGM 基准音量由 `0.26` 调至 `0.23`，类型检查、背景音乐单元测试和 13 项 camera/audio 浏览器验收通过，公开构建主分包更新为 `assets/index-BRy4DD6Z.js`。公开产物仍未发布：历史 actionId `39ff957a-2f1e-42ab-966e-0fd499cd5007` 的 33,214,978 字节上传在 45 秒上限超时，`artifactReady=false`、`preparation.state=uploading`、`published=false`；因后续源码继续变化，上述 action 仅保留为历史记录；当前版本已由 actionId `642167b3-d390-4361-afac-7ee2a4c15348` 新建并发布，不得新建站点。此前 actionId `92fb9653-58cb-4522-872c-23ddd7dffc29` 同为历史未完成记录。

2026-11-29 内存与画质更新：`npm test` 23 文件 / 388 项通过，新增音频初始化失败重试、部分节点/上下文清理和加载中 dispose 两项回归；`typecheck`、普通/公开构建与资源校验通过。本地导入 Map/曲库按最近使用最多保留 8 首；`piano.sceneQuality` 持久化自动/高/中/低选择；低档通过 `PostPipeline.setQuality/setEffect` 强制关闭 Bloom/AO，快照增加实际 active 状态。专项浏览器脚本 6 项通过，覆盖三档阴影/体积/泛光/反射、低档防覆盖、刷新恢复、连续导入 10 首后仅保留最近 8 首，以及重新打开旧曲后的 LRU 淘汰顺序；结果见 `verification/lifecycle-quality-results.json`，三档截图为 `verification/lifecycle-quality-{high,medium,low}.png`。完整审计与证据见 `report.md` 第 47 节。该历史阶段公开版本由 actionId `642167b3-d390-4361-afac-7ee2a4c15348` 发布，旧 actionId `39ff957a-2f1e-42ab-966e-0fd499cd5007` 与 `92fb9653-58cb-4522-872c-23ddd7dffc29` 均为历史未完成记录。

生产构建仅保留既有 >500 kB 分包提醒。内存与画质修正版的普通构建 `dist` 为 51 文件、38,656,071 字节，包含三首内置 MIDI；其公开模式构建 `dist-public-latest` 为 48 文件、38,614,945 字节，继续无 MIDI、source map、旧 WAV 或用户曲目元数据，曲库为 `[]`。该历史公开产物已由 actionId `642167b3-d390-4361-afac-7ee2a4c15348` 发布；线上 47 个非 HTML 文件逐字节哈希一致，公开 Chromium 强制刷新后加载 `assets/index-CYVld6mG.js`，自由弹奏、低档选择与刷新恢复通过，0 console error，`window.__pianoQA` 未暴露。截图见 `verification/public-live-quality.png`。

2026-11-29 物理反馈更新：`npm test` 24 文件 / 393 项通过，`typecheck`、`test:physical-feedback` 4 项、`test:camera-audio` 13 项与 `test:cyber-synth` 8 项通过。GLB 没有独立制音器，古典踏板新增 0.012 m 局部 Y 轴下压；真实 `noteAttack` 驱动最多 50 ms、幅度不超过 0.0028 m 的相机微震，以及每键 3–5 个、0.75–0.99 秒寿命的金白粒子。粒子使用 256 固定池，钢琴/合成器独立锚点，减少动态效果时立即清空。普通/公开构建分别为 51 文件 / 38,662,608 字节和 48 文件 / 38,621,482 字节，公开版本无 MIDI/source map、曲库 `[]`。该版本由 actionId `03e24f11-f02e-4099-8a2a-3c461ef2b265` 发布，线上 47/47 非 HTML 文件哈希一致，公开 Chromium 的开始、自由弹奏、Space 与 Z/X/C 和弦通过，0 console error，开发接口未暴露。完整证据见 `report.md` 第 48 节。

2026-11-29 微观光影更新：`npm test` 24 文件 / 396 项通过，`typecheck`、`test:floor-atmosphere` 6 项、普通/公开构建与资源校验通过。新增 384/192/64 粒严格受光遮罩的布朗微尘，覆盖中央聚光、夕阳侧光/光柱和共享赛博霓虹柱；大厅 Reflector 加入木纹颜色/法线/粗糙度、9 tap 模糊、Fresnel 与距离淡出，高/中目标 768×512 / 512×320；主光在 95%–105% 间正弦呼吸，减少动态效果冻结灰尘与呼吸。普通构建 51 文件 / 38,672,931 字节，公开构建 48 文件 / 38,631,805 字节，公开版本无 MIDI/source map、曲库 `[]`。该历史公开产物由 actionId `cab4050e-d31e-4300-8769-66bc8742e2c8` 发布，主分包 `assets/index-Kz7iHiEh.js`、3D 分包 `assets/scene3d-D4v2O-nq.js`；线上 47/47 非 HTML 文件哈希一致，公开 Chromium 6 项验收通过，0 console error、0 第三方运行请求，开发接口未暴露。完整证据见 `report.md` 第 49 节。

2026-11-29 后续本地曲库更新：三首指定附件已复制到 `public/songs/` 并与附件 SHA-256 一致；曲库和 fallback 固定为海阔天空、发如雪、One Last Kiss。仅 `builtin` 条目应用各自 `initialBpm`，播放器、音符条和 UI 共享同一基础 BPM；本地导入仍使用文件原始 BPM。`npm test` 现为 21 文件 / 380 项通过，`typecheck`、普通构建和公开模式构建通过，`test:score` 12 项通过。普通 `dist` 的生产预览另完成 5 项验收：固定顺序、当时三首 100 BPM、50–150 边界与 0 console error，结果见 `verification/production-builtin-results.json`。截图 `verification/milestone-5-library.png`、`verification/milestone-5-bpm-slider.png` 与 `verification/production-builtin-library.png` 已目视检查：顺序正确、`♩ = 100 BPM`、滑块和曲库无重叠。

2026-11-29 单曲初始速度调整：海阔天空改为 82 BPM，发如雪与 One Last Kiss 保持 100 BPM。MIDI 附件未改，滑块范围、步进和本地导入原速行为未改。380 项单元测试、12 项曲库浏览器验收、typecheck 与普通构建通过；浏览器确认海阔天空实际 `player.bpm=82`、速度比 1、UI 显示 `♩ = 82 BPM`，0 console error。截图见 `verification/hai-kuo-tian-kong-82-bpm.png`，记录见 `report.md` 第 43 节；本次未重新发布公开站点。

2026-11-29 漏弹修复：检查确认 One Last Kiss 全部轨道正常解析，没有弯音/控制器/SysEx/打击通道或轨道静音导致漏声。根因是 25 ms 前瞻让同音高前后音符短暂重叠，`VoiceState` 按音高去重拒绝新 attack；`SongPlayer` 现先释放结束声部，并在每次新 `noteOn` 前释放同音高 active 声部。最终普通段 38/38、零时值密集段（187.2–191.19 秒）78/78 实际发声，峰值 0.056422，`audio.held`/`player.active` 和 3D 按下键集合一致；先前同段曾测得 87 调度仅 80 attack。21 文件 / 382 项单元测试、14 项 score 验收、typecheck、普通/公开构建与资源校验全部通过；公开构建 0 MIDI、曲库 `[]`。截图为 `verification/one-last-kiss-no-drop.png`、`verification/one-last-kiss-zero-duration.png`，数值为 `verification/score-results.json`，完整记录见 `report.md` 第 44 节。最新普通 `dist` 为 51 文件 / 38,645,608 字节；公开 `dist-public-latest` 为 48 文件 / 38,604,482 字节；未修改用户 MIDI，未发布站点。

最新修正版由公开 Chromium 实际执行“开始 → 自由弹奏 → Space 按下/松开 → 返回菜单 → Music Study 曲库”：Space 牌在视口内可见，真实键盘操作同步激活/取消，0 console error、0 第三方运行请求，且 `window.__pianoQA` 未暴露；仅有 2 条用户手势前 autoplay warning。截图见 `verification/public-live-sustain-free.png`、`public-live-sustain-pressed.png` 与 `public-live-sustain-music-study.png`，结果见 `verification/public-live-sustain-results.json`。HTML 会由发布平台注入运行标记，因此以 47 个非 HTML 文件逐字节哈希作为产物一致性依据。双主题琴凳、夕阳云海/侧光、第四镜安全路径、BGM 时机和跟弹去竖线等既有功能继续保留；跟弹专用相机保持下落音符优先，标签层在跟弹/电影导播期间仍按原策略隐藏。

正常视觉/导播流程无 console error，无远程运行资源；用户手势前仍有 Chromium autoplay warning。最新视觉脚本高低档事件到音频 attack 近似中位数为 21.1 / 10.4 ms，仅代表本次无头 Chromium 宿主，不宣称真实设备性能。

2026-11-29 跟弹音游化更新：`npm test` 26 文件 / 409 项通过，`typecheck`、11 项 `test:rhythm-game`、10 项 `test:falling-notes`、普通/公开构建与资源校验通过。duration≥0.45s 的音符渲染为独立长条光柱/头部，按真实 duration 延伸；判定读取实时音频时钟，±180ms 命中，长条尾端才计一次 Perfect/Combo，提前松开通过 `noteCut` 绕过延音立即断音并记 Miss。新增 Combo/Max Combo/Accuracy/S-A-B-C、金色衬线 Combo HUD、按 Combo 增强的主光/辉光/受光灰尘，以及磨砂结算与重玩；低帧率旧时间戳误判已由实时时钟回归测试覆盖。普通构建 51 文件 / 38,682,556 字节，主分包 `assets/index-DJFPMldR.js`、3D 分包 `assets/scene3d-BFTXDIAu.js`；公开构建 48 文件 / 38,641,430 字节，0 MIDI、0 source map、曲库 `[]`，主分包 `assets/index-CnFcK-lu.js`、3D 分包 `assets/scene3d-BmO__5E5.js`。当时公开版本由 actionId `510265d9-5d95-448b-80b3-2a039892c502` 发布，线上 47/47 非 HTML 文件哈希一致。公开 Chromium 5 项生产烟测通过，0 console error、0 第三方运行请求，开发接口未暴露；该烟测不发送合成按键，只验证部署、隐私、导入、跟弹启动和曲终结算，精准输入/长条/Combo 以本地 QA 为准。完整证据见 `report.md` 第 50 节。

2026-11-29 夕阳修复更新：`npm test` 26 文件 / 411 项通过，`typecheck`、定向 40 项、`test:floor-atmosphere` 6 项、`test:theme` 15 项、`test:cinematic` 30 项、普通/公开构建与资源校验全部通过。夕阳 4 根几何 Tyndall Cone 已删除，保留真实侧光与体积屏幕空间散射；云层改为连续 3D 方向噪声/FBM，删除山脊和城市几何层，消除天空接缝。琴凳改纯黑 PBR，约 85.95×28.13×46.10 cm，距键盘前缘约 22.66 cm，中心 Z=1.742643；桌面/移动端构图保持居中。普通构建 51 文件 / 38,667,227 字节，主分包 `assets/index-D0V9Ej3Z.js`、3D 分包 `assets/scene3d-DwGIjssw.js`；公开构建 48 文件 / 38,626,101 字节，0 MIDI、0 source map、曲库 `[]`，主分包 `assets/index-D3dAEa0l.js`、3D 分包 `assets/scene3d-DC_4aEB3.js`。当前公开版本由 actionId `f32a23c0-0998-4906-a6e8-3c3c92154d9a` 发布，线上 47/47 非 HTML 文件、38,582,751 字节哈希一致。公开 Chromium 禁用缓存后 3 项夕阳专项验收通过，0 console error、0 第三方运行请求，开发接口未暴露。完整证据见 `report.md` 第 51 节与 `verification/public-live-sunset-seamless-bench.{png,json}`。

2026-11-29 跟弹反向倒影修复：`npm test` 26 文件 / 415 项通过，`typecheck`、5 项 FallingNotes 单测、12 项 `test:falling-notes`、11 项 `test:rhythm-game`、7 项 `test:floor-atmosphere`、15 项 `test:theme`、公开构建与资源校验全部通过。首次全套与两套浏览器回归并行时，一项既有 Scene3D 运镜用例因宿主负载超过 5 秒；该文件单独 64/64 及随后完整独立复跑均通过，未改测试超时或源码。全部跟弹对象移到 layer 1，主相机启用 layer 1，Reflector 虚拟相机保持 layer 0；大厅钢琴倒影保留，音符、长条与命中光尘不再映到地板。长条由 Z 轴贴地尾迹改为 Y 轴竖直光柱，命中后头部钳制在琴键平面、尾端收缩。速度、判定、发声、输入和粒子未改。公开构建 48 文件 / 38,624,867 字节，0 MIDI、0 source map、曲库 `[]`，主分包 `assets/index-D6Caq1Mf.js`（SHA-256 `9aab0075296f3dfa72520395d0c22747c3326d7ffe9ad35472140cf3aea7b348`）、3D 分包 `assets/scene3d-Bdv_TUms.js`（SHA-256 `54659178f0935d91636d73f7e5b86fa38a2d42f8cc8317f8793f19fce188625f`）。当时公开版本由 actionId `ed3a4c85-3f68-4540-90c8-bf20ea8c181b` 发布，状态 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`；线上 47/47 非 HTML 文件 SHA-256 一致。公网 Chromium 禁用缓存后 6 项验收通过，包含真实 X 键长条头部 Perfect 与播放中截图，0 console error、0 第三方运行请求，开发接口未暴露；已目视确认单一竖直光柱、琴键下方无青色倒影且大厅既有倒影保留。完整证据见 `report.md` 第 53 节与 `verification/public-live-falling-notes.png`、`public-live-rhythm-results.{png,json}`。

2026-11-29 无缝云海天空之城更新：`npm test` 26 文件 / 415 项通过，`typecheck`、定向 41 项、7 项 `test:floor-atmosphere`、15 项 `test:theme`、30 项 `test:cinematic`、公开构建与资源校验全部通过。夕阳已删除石地板、远山、城市轮廓和平面贴图；180×180 m 世界坐标程序化云海以 44–82 m 半径渐隐，世界坐标 FBM/domain warp/cellular 与导数法线形成柔软云团，高/中/低为 5/4/3 层且 `depthWrite=false`；无贴图解析渐变天空带极慢呼吸、日盘与柔光，体积雾限制在舞台高度并跳过背景像素。琴凳纯黑、模型宽度 2.02（约 78.92 cm）、深度 0.66（约 25.80 cm），距键盘前缘 0.34（约 13.32 cm）。公开构建 48 文件 / 38,624,714 字节，0 MIDI、0 source map、曲库 `[]`，主分包 `assets/index-C2MlbigZ.js`、3D 分包 `assets/scene3d-CPr_mjDI.js`。当时公开版本由 actionId `eaaf112d-f037-4a71-8496-32f82fbfe502` 发布；该历史版本的 FBM/cellular 云面现已被第 59 节实例化云团取代。其当时线上 47/47 非 HTML 文件 SHA-256 一致，公网 7 项夕阳与 6 项音游验收通过，0 console error、0 第三方运行请求，开发接口未暴露。完整证据见 `report.md` 第 54 节、`verification/public-live-cloud-sea-hashes.json` 与 `verification/public-live-sunset-overhead-results.json`。

2026-11-29 内置曲目速度统一：三首内置 MIDI 与用户附件 SHA-256 逐一一致，固定顺序保持海阔天空、发如雪、One Last Kiss；`public/songs/library.json` 与 `src/main.ts` fallback 的 `initialBpm` 全部为 100。实际播放器 BPM、UI 读数、音符条和跟弹计时统一，50–150 滑块微调与本地导入原 BPM 行为保留。`typecheck`、415 项单元测试、14 项 score 验收、12 项 falling-notes 验收和普通/公开构建通过。普通 `dist` 为 51 文件并包含三首 MIDI；公开 `dist-public-latest` 仍为 48 文件、0 MIDI、曲库 `[]`，公开包内容未因本次隐私安全调整而改变，因此未重新发布站点。完整记录见 `report.md` 第 55 节。

2026-11-29 半透明云团公开发布：未验证到合适的 CC0 半透明体积云 GLB，`src/scene/cloudSea.ts` 使用本地原创透明 PNG 与两层 InstancedMesh。底层不透明、alpha cutoff 与深度写入形成承托层；上层透明混合形成柔软轮廓；视图空间 billboarding 与独立实例属性提供位置、尺寸、旋转、透明度、翻转和缓慢漂移。高/中/低 400/220/108 个，旧 FBM/cellular 云面已删除。`npm test` 27 文件/422 项、`test:floor-atmosphere` 7 项、`test:theme` 15 项、`test:lifecycle-quality` 6 项、普通/公开构建与资源校验全部通过。当前公开产物由 actionId `26d99e83-7ced-4de3-8c97-cefeb5687639` 发布，`published=true`、`readiness=publication_completed`、Operation succeeded/committed，Site active/public；公开目录 49 文件、约 39.06 MB，0 MIDI、0 source map，曲库继续为 `[]`。公网加载 `assets/index-Do6N5qbt.js`、`assets/index-CqG1T2wb.css`、`assets/scene3d-DjUhLEtm.js` 与新云纹；Qoder 内置浏览器完成 Cyber → Hall → Sunset 往返，曲库 0 条、0 MIDI 请求、0 外部请求、0 失败请求、0 console error，`window.__pianoQA` 未暴露。证据见 `report.md` 第 59 节、`verification/public-live-instanced-clouds.png` 与 `verification/public-live-instanced-clouds.json`；本次发布也包含第 57 节平面下落光柱和第 58 节 87 BPM 等本地改动。

2026-11-29 圆形花海公开发布：普通完整构建包含三首用户明确授权公开的 MIDI，actionId `818b642e-cc63-4151-95a9-8f11adcec04e`，发布 Operation `01a2279d-7c57-7c05-a13d-803b9657011c` succeeded/committed，`published=true`、`readiness=publication_completed`、无 blockers，Site active/public。线上 `assets/index-DbK1oYAW.js`、`assets/index-CqG1T2wb.css`、`assets/scene3d-BcvY8ugw.js` 与三首 MIDI 的 SHA-256 均和本地 `dist` 一致。公网 Chromium 禁用缓存后 5 项验收通过：构建加载且无 QA 接口、三首 MIDI 字节一致、夕阳圆形花海菜单、海阔天空 4:32 且 87 BPM、0 console error/0 失败请求/0 第三方运行请求。截图 `verification/public-round-meadow-menu.png`、`public-round-meadow-score.png` 已目视检查，结果为 `verification/public-round-meadow-results.json`；详见 `report.md` 第 62 节。

## 5. 关键文件

```text
src/
  main.ts                    组合根：DOM、事件、模式、曲库、HUD、设置
  style.css                  全部界面样式
  core/
    events.ts                事件总线类型
    audio.ts                 Tone.js 音频、混响、采样、主题事件与 BGM 隔离
    backgroundMusic.ts       三主题本地 BGM、1.5 秒等功率交叉淡化、预取与竞态保护
    flow.ts                  状态机
    input.ts                 键盘/鼠标输入、八度、延音
    keyboardMap.ts           85 键映射
    midiImport.ts            MIDI 解析
    performanceRecorder.ts  演奏音符录制、内存回放与十镜接管
    reverb.ts                四空间参数、归一化与本地立体声 IR 生成
    rhythmGame.ts             实时音频时钟判定、长条计分、Combo/Accuracy/评级与 noteCut
    songPlayer.ts            示范/定时跟弹播放器；25ms 前瞻、先释放结束声部、同音高 off→on 交接
    voiceState.ts            声部仲裁、延音延迟释放与 noteCut 强制释放
  ui/
    themeSwitcher.ts         独立场景氛围切换器：SVG、选中状态、可见性与主题回调
    viewTransition.ts        3D/平面镜头与淡入淡出
  views/
    scene3d.ts               Three.js 舞台、相机、后期、模型、点击琴键、加载进度与设备画质
    cinematicCamera.ts       十镜 GSAP 时间线、DOF 和运动模糊状态
    cameraBreathing.ts       稳定全景的确定性手持呼吸
    keyAnimator.ts           88 键旋转/发光
    keyImpactFeedback.ts      真实 attack 同步的 50ms 相机微震与 3–5 个金白粒子（256 固定池）
    keyBindings3d.ts         3D 键位与 Space 踏板悬浮牌、投影/遮挡与激活态
    fallingNotes.ts          InstancedMesh 普通方块、长条光柱/头部与命中粒子（无背景引导柱）
    flatPiano.ts             平面钢琴 DOM
    noteBar.ts               音符条 Canvas
  scene/
    lights.ts                影棚灯组与互动主光参数
    lighting.ts              五组灯光预设与归一化
    themes.ts                三套全场景主题配置
    themeTransition.ts       1.5 秒可中断主题插值
    themeBackdrops.ts        程序化晚霞、赛博背景与 6 根共享霓虹柱
    floor.ts                 大厅木地板/赛博湿沥青、边缘渐变、木纹调制实时反射；夕阳石地板已删除
    bench.ts                  双主题真实比例琴凳、PBR、阴影、交叉淡化与净空诊断
    cyberSynth.ts             原创赛博合成器、88 独立键、DJ 黑胶机/CDJ、延音与淡化
    atmosphere.ts            环境微尘；旧雾平面/云纹/雾团 Sprite 已删除
    beamDust.ts              384/192/64 粒受光布朗微尘、三主题光区遮罩与减少动态效果冻结
    meadow.ts                起伏花海地形、实例化低面数花草、shader 风动、程序化花瓣与净空
    volumetricFog.ts         3D 噪声、Ray/AABB、深度重建、下浓上淡体积积分、前向散射与近似自阴影
    curtain.ts               后幕/侧幕/横幔
    curtainCloth.ts          Verlet 前幕
    hdri.ts                  本地 CC0 HDRI
    post.ts                  Bokeh、运动模糊及完整后期链
    quality.ts               设备识别、高/中/低档与持续慢帧降级
    pedal.ts                 右侧延音踏板运行时分离与铰链动画
public/
  models/piano_keys.glb      禁止修改
  models/keymap.json         禁止修改
  samples/*.mp3              30 个钢琴采样
  hdri/*.hdr                 CC0 HDRI
  audio/bgm/clair-de-lune.mp3          古典剧院专属 BGM（项目本地渲染，128 kbps MP3）
  audio/bgm/sunset-mozart-k331.mp3      夕阳余晖专属 BGM（莫扎特 K.331 项目本地渲染，128 kbps MP3，CC0）
  audio/bgm/cyberpunk-electronic-synth.mp3 赛博朋克专属 BGM（CC0）
  songs/library.json         曲库元数据（三首用户曲）
  songs/*.mid                用户提供的 MIDI，仅本地使用
scripts/
  cinematic-qa.mjs           十镜/DOF/运动模糊/第四镜模型间隙验收
  cinematic-path-audit.mjs   第四、第五、第八镜逐帧画面与射线审计
  camera-focus-qa.mjs        四模式对焦、持久化与移动端验收
  lighting-qa.mjs            灯光预设、自定义、持久化与移动端验收
  theme-qa.mjs               三主题联动、1.5 秒 BGM 交叉淡化、快速切换、持久化与移动端验收
  cyber-synth-qa.mjs        赛博合成器/DJ 道具、88 独立键、淡化、输入、延音与跟弹验收
  lifecycle-quality-qa.mjs   音频生命周期、画质档位/持久化/低档硬限制与本地曲库上限验收
  physical-feedback-qa.mjs   踏板 Y 行程、真实 attack 和弦粒子、50ms 微震、合成器锚点与减少动态效果验收
  floor-atmosphere-qa.mjs   地板 PBR、无旧雾平面/Sprite、体积流动、主题与低画质验收
  public-micro-detail-qa.mjs 公开产物哈希配套的运行时验收：三场景、弹奏、隐私边界与零第三方请求
  reverb-qa.mjs              四空间混响、交叉淡化、持久化与移动端验收
  replay-qa.mjs              录制、十镜回放、输入恢复与移动端验收
  browser-qa.mjs             音频/输入/设置
  scene-qa.mjs               3D 场景/琴键
  experience-qa.mjs          全流程
  camera-audio-qa.mjs        自由相机、菜单 BGM 生命周期与 Limiter 直连验收
  score-qa.mjs               曲库/MIDI/定时跟弹、零漏弹与 3D/音频持有集合一致性
  falling-notes-qa.mjs       下落音符、长条实例、命中时序、暂停/BPM/窄屏验收
  rhythm-game-qa.mjs         长条/断音、Combo、动态灯光、结算、重玩与移动端验收
  public-rhythm-game-qa.mjs  公开生产音游构建、空曲库、本地导入、启动与结算烟测
  immersion-qa.mjs           踏板、呼吸、加载、新手引导、移动端降级与文案验收
  back-button-qa.mjs         全局返回控件、弹窗 Close、设置极简布局与暗色磨砂下拉验收
  look-dev-qa.mjs            视觉参数与画质验收
  verify-assets.mjs          资源完整性
tests/                       Vitest 单元/集成测试
verification/                验收截图和结果 JSON
docs/SPEC.md                 原始规格 v2 + 后续明确增强
docs/VISUAL_UPGRADE.md       写实视觉与极简界面补充文档
docs/look-dev.md             最终视觉参数记录
report.md                    里程碑验收报告
CREDITS.md                   素材许可
```

## 6. 必须遵守的约束

1. **不要修改** `public/models/piano_keys.glb` 和 `public/models/keymap.json`。
2. 《发如雪》《One Last Kiss》《海阔天空》的 MIDI 是用户提供的本地文件：不要联网下载、不要从图片谱转录、不要修改字节。用户已明确授权将这三首 MIDI 与对应曲库元数据发布到现有公网站点；该授权不覆盖 MXL/MusicXML、source map、凭证或其他本地文件。运行时资源必须全部本地或来自本站。
3. 新增视觉素材只用 CC0，并在 `CREDITS.md` 登记；来源或许可不清时停止并询问用户。
4. 音频与输入延迟优先于画质；卡顿时降档，不得为特效牺牲发声。
5. 不要重写 EventBus 架构；`main.ts` 保持组合根。
6. 视觉修改必须在本地浏览器运行、目视检查并更新验收文档；未测环境不得写通过。
7. M6 五线谱/简谱尚未开始，只有用户明确同意后才能实施。
8. `src/scene/lights.ts` 的中央主光是场景唯一投影灯；普通辅灯保持 `castShadow=false`。简易谱架灯及其局部光源已按用户要求彻底移除，不得重新引入；主光基础强度补偿为 312、电影态 212，高/中/低场景投影灯数为 1/1/0。
9. 导播默认用于识谱听曲 3D 示范；自由弹奏、跟弹和减少动态效果偏好保持手动。用户主动发起的演奏回放是明确例外：回放期间强制启用十镜导播并锁定手动输入，结束后恢复。
10. 不要改动任何用户 MIDI 内容；只允许把三首已授权 MIDI 与对应曲库元数据上传到既有 Qoder Site，不得上传其他用户本地文件或凭证。
11. 当前公开发布使用包含三首 MIDI 的普通 `dist`。`npm run build:public` 仅保留为历史隐私模式，不是当前发布路径；不得把 MXL/MusicXML、source map 或其他本地文件加入 `dist`。
12. 旧雾平面、云纹 fog 平面、雾团 Sprite、FBM/cellular 云面、`cloudSea.ts` 与 `sunset-cloud-puff-v1.png` 均已删除，禁止恢复。夕阳当前地形由 `meadow.ts` 提供；低画质必须继续关闭体积 raymarch，但保留实例化花海，不得重新露出夕阳石地板或踏板。
13. BGM 不能在进入自由弹奏/识谱听曲房间时淡出；只有真实 `noteOn` 或 `transport: play` 才触发 1.5 秒渐弱，返回主菜单恢复。不要恢复 30ms master 归零或 2.2 秒停止淡出。
14. 第四镜必须保持从开放侧上方进入的安全路径：起点 `(1.9,3.15,-0.65)`、终点 `(0.55,2.8,-0.25)`，不得把起点移回 `piano_body` 内部；near 保持 0.01。修改该镜后必须运行 `npm run test:cinematic` 和 `node scripts/cinematic-path-audit.mjs after`，核对 9 射线间隙、中心距离和画面亮度。第五镜当前路径安全，不要无理由改动。
15. **不要恢复旧背景竖线**：`FallingNotes.root` 仅保留下降方块、长条光柱、长条头部和命中粒子。禁止恢复 `falling-note-guides` 或等效的整高背景引导线；当前长条光柱与头部是用户明确要求的玩法对象，必须保持世界 Y 轴竖直、X/Z 固定，命中后不得穿到琴键下方。全部跟弹对象保持 layer 1，主相机启用该层，禁止把它们移回 Reflector 可见的 layer 0；不得通过关闭大厅 Reflector 来消除音符倒影。
16. 夕阳侧光固定为左前侧暖金 `#ffc49a`，不得改为背光或开启第二盏投影灯。左侧 4 根几何 Tyndall Cone 已按用户最新要求彻底删除，**禁止恢复** `sunset-tyndall-beams`、ConeGeometry 侧光柱或等效硬边几何光束；可保留实体侧光与体积 pass 的柔和屏幕空间散射。夕阳天空必须保持无贴图的连续球面解析渐变与极慢呼吸，不得恢复 `atan` 投影、山脊、城市几何或大平面拼接。当前地面是 `meadow.ts` 的起伏花海，不得恢复云团、云纹、石地板、透明棋盘格或反射。低画质关闭体积 raymarch/散射但保留实体侧光和实例化花海。修改后运行 `npm run test:floor-atmosphere`、`npm run test:theme`、`npm run test:cinematic` 并检查夕阳专项截图。
17. Cyber 乐器必须保持 88 个独立键和原 MIDI 映射；Hall/Sunset 使用三角钢琴，Cyber 使用合成器，主题切换复用 1.5 秒插值并在中点切换活动拾取/踏板/跟弹锚点。不得用古典三角钢琴替代赛博合成器，也不得引入许可非 CC0 的外部 DJ 模型。修改后运行 `npm run test:cyber-synth` 并目视检查 `verification/cyber-synth-*.png`。

2026-11-29 移动端更新：`MobileExperience` 已接入 `main.ts`。窄屏粗指针竖屏显示磨砂旋转手机遮罩并锁定主体验；横屏自动恢复，开始点击手势内请求 Fullscreen，不支持时静默回退。`100dvh`、viewport-fit、安全区与全屏深色根背景完成适配。`test:mobile` 9/9 通过，包含演奏中回到竖屏暂停/清空输入；`typecheck`、422 项单元测试、15 项 desktop browser、11 项 Flat 下落、14 项 score、12 项 falling-notes、普通/公开构建和资源校验通过。旧 `test:browser` 将 3 个 BGM 误计为钢琴采样，已改为仅匹配 `/samples/` 的 30 个采样。截图与结果见 `verification/mobile-{portrait-gate,landscape-fullscreen}.png`、`verification/mobile-experience-qa.json`，完整记录见 `report.md` 第 57 节。该更新当时未单独发布，现已随 actionId `26d99e83-7ced-4de3-8c97-cefeb5687639` 同步公网；横屏短屏 UI 缩放与固定元素重排按用户要求暂缓。

2026-11-29 单曲 BPM 再调整：海阔天空固定初始 BPM 从 100 改为 87，`public/songs/library.json` 与 `src/main.ts` fallback 同步；发如雪、One Last Kiss 保持 100，用户导入仍保留原 BPM。`typecheck`、普通构建与 14 项 score 浏览器验收通过，实际播放器 BPM、UI 数字和滑块均为 87；截图见 `verification/hai-kuo-tian-kong-87-bpm.png`。MIDI 内容未改，本次调整当时未单独发布公网，现已随 actionId `26d99e83-7ced-4de3-8c97-cefeb5687639` 同步；公开曲库仍为空，用户 MIDI 未上传。

2026-11-29 花海与真实 BPM 修复：`src/core/midiImport.ts` 对内置曲目按 `60 / targetBpm / ppq` 重新计算 tick→seconds，海阔天空实际时长变为 272.446839 秒（4:32），本地导入原速不变；`npm test` 27 文件/423 项通过。夕阳已由 `meadow.ts` 的起伏地形、实例化花草、shader 风动与程序化花瓣取代，旧 `cloudSea.ts` 和云纹删除；第六镜为贴地 `stage-low-flight`。`test:score` 14、`test:floor-atmosphere` 7、`test:theme` 15、`test:lifecycle-quality` 6、`test:mobile` 9、`test:cinematic` 31 项与生产烟测 3 项全部通过。首版花海 actionId `65763089-91e5-485b-a5ae-78d8b6015bb4` 已发布；随后按桌面目视反馈加密花海，当前 actionId `5ab7502e-08d8-4c0a-a893-c7f016d587ca` 已发布并完成线上 87 BPM、曲库、截图、控制台与外部请求检查，三首 MIDI 已按用户明确授权公开；完整记录见 `report.md` 第 60 节。

## 7. 已知限制与未测项

- 实体手机、真实 GPU/集显、真实扬声器、物理键盘鬼键、Safari/Firefox/Edge、真实显示器均未测。
- 下拉框的磨砂展开列表仅在支持 `appearance: base-select` 的无头 Chromium 验证；其他浏览器使用显式暗色选项回退，未验证其原生展开外观。
- 无头 Chromium 的 fps 与音频延迟只能代表当前宿主，不能替代真实设备验收。
- 体积雾采用实时单次前向散射与单次朝光密度采样，是性能折中而非完整体积云物理模拟；侧光在同一循环中增加第二光源近似散射。夕阳地面为程序化起伏地形与实例化低面数花草，不是真实植被扫描或 VDB；低画质关闭体积 raymarch/散射，但保留花海与实体侧光照明，不得以几何侧光柱替代。
- GLB 没有独立制音器；踏板联动杆/支撑杆不能作为制音器运动证据。当前只实现并验证右侧延音踏板本体下压。
- 移动端低档、竖屏遮罩和 Fullscreen 仅由 Chromium 触屏模拟与设备提示验证，未测实体手机发热、续航、GPU 降频、实际帧率或 iPhone Safari；不支持页面全屏的浏览器会静默回退到 `100dvh` 与安全区布局。
- 3D 分包仍超过 500 kB，已有 Vite 提醒，不影响构建。
- M6 五线谱/简谱未实现。
- 用户 MIDI 的历史 OMR 准确性未逐音校对；不要擅自“修复”或替换曲目。
- 下落音符命中时序只在本机无头 Chromium 验证，不能代表真实扬声器、手机或真实 GPU；未测这些环境。平面 Canvas 光柱与移动端竖屏/全屏改动已随当前公开版本发布；线上完成开始、花海、三首 MIDI、87 BPM 与主题往返 5 项验收，完整音游专项仍以本地无头 Chromium 为准。
- 公网 Qoder Site 当前发布 actionId 为 `5ab7502e-08d8-4c0a-a893-c7f016d587ca`，状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。该版本包含起伏花海、贴地第六镜、海阔天空真实 87 BPM 和三首用户明确授权公开的 MIDI。加密版 `dist` 主 JS 为 `assets/index-zd-0L0-t.js`、3D 分包为 `assets/scene3d-CfLQHrl9.js`，CSS 保持 `assets/index-CqG1T2wb.css`，0 source map、0 云纹。公网 Chromium 复查通过：加载最新 JS/CSS/3D 分包，三首曲库可见，海阔天空学习页为 87 BPM，0 console error、0 外部运行请求，`window.__pianoQA` 未暴露。证据见 `verification/public-live-meadow-dense-menu.png` 与 `verification/public-live-meadow-dense-score-87.png`。
- 历史 actionId `39ff957a-2f1e-42ab-966e-0fd499cd5007`、`92fb9653-58cb-4522-872c-23ddd7dffc29`、`03e24f11-f02e-4099-8a2a-3c461ef2b265`、`cab4050e-d31e-4300-8769-66bc8742e2c8`、`510265d9-5d95-448b-80b3-2a039892c502`、`f433c84d-a14d-4c21-afe0-d782a24ab5c8`、`f32a23c0-0998-4906-a6e8-3c3c92154d9a`、`ed3a4c85-3f68-4540-90c8-bf20ea8c181b`、`eaaf112d-f037-4a71-8496-32f82fbfe502`、`26d99e83-7ced-4de3-8c97-cefeb5687639` 与 `d3645799-5e63-4dc6-87e1-90347e4557ae`、`65763089-91e5-485b-a5ae-78d8b6015bb4` 均为过时记录，不得恢复为新版本。下一次内容变化必须创建新 action，复用既有 Site/Project。

## 8. 下一步

先运行 `npm run dev` 并打开 `http://127.0.0.1:5173/`。当前公开产物已由 actionId `5ab7502e-08d8-4c0a-a893-c7f016d587ca` 发布并完成线上验收，不需要恢复任何历史 action。若继续开发，先明确用户目标；内容变化后重新运行 `npm test`、相关浏览器验收（花海/夕阳必须包含 `test:floor-atmosphere`、`test:theme`、`test:cinematic`，BPM/曲目包含 `test:score`，音游包含 `test:rhythm-game`、`test:falling-notes` 与 `test:flat-falling-notes`，移动端包含 `test:mobile`）、`npm run build` 和 `npm run verify:assets`，为新的公开产物创建新 actionId，并复用既有 Project ID、`projectRoot=C:\Users\xjy\Desktop\piano\piano2\stage-piano`、`webDirectory=dist`、`spa=true`。在未获得确认前，不要开始 M6，不要替换素材，不要改 GLB/keymap；只可继续公开已授权的三首 MIDI，不得加入其他用户文件。用户已明确暂缓横屏短屏幕的 UI 缩放与固定元素重排，待其要求后再实施。
