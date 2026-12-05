# V2–V6 视觉、自由视角、首页 BGM、双语、红幕修复、剧院氛围、厚幕灯光、Home 精确电影感、Home 过曝柔化、全局 BackButton、GSAP 十机位导播、无下划线交互、四弹窗玻璃、BackButton 纯文字化、Studio Lighting 与设置面板极简清理验收报告

日期：2026-11-29  
范围：`docs/VISUAL_UPGRADE.md` 的 V2–V5，以及自由弹奏机位、3D 键位标签生命周期、OrbitControls 设置面板、首页程序化 BGM、全局中英双语、左上角极简主标题与衬线菜单、右下角全站使用说明、按键提示偏好、自定义演奏相机持久化、红幕开幕防穿模、包裹式天鹅绒背景墙与缓慢上浮微光粒子；V6 第一批仅升级厚幕微褶皱/加权流苏、舞台填光/轮廓光、模糊地板反射和深度体积聚光；Player's Guide 重构为四个顶部 Tab，并在自由弹奏/识谱听曲中加入 Quick Tips Drawer；Guide 最终统一为居中 600px 左对齐内容列、标签/中文首行基线对齐，以及低/高音区各一张 10 白键 + 7 黑键的钢琴键盘可视化；全局双语容器默认统一居中，Guide 正文作为明确的左对齐例外；Home 最终按精确指令完成左侧 flex 列布局、40px 标题间距、36/14px 标题、28/12px 模式、30px 模式间距、10px 毛玻璃、右上版本音叉、右侧偏下相机、顶部 30° 聚光、兼容体积光、本地暗色 HDRI 与 BokehPass `aperture=0.0001`；识谱听曲最终升级为 GSAP 四组十机位导播：只复用一个 PerspectiveCamera，组内直接硬切，组尾短黑场，十镜镜长 3–10 秒、镜内 2.7–10 秒非线性运动，以中远景为主，第七镜为 5 米 45° 圆弧环绕，末镜仅保留 ±1.5cm Y 轴呼吸，64.8 秒循环，并保留示范专用门控、设置持久化、暂停续播和手动接管恢复；随后修复 Home 聚光/体积光过曝，恢复深色背景和黑色烤漆层次；将九个全局返回/关闭入口统一为 BackButton 并下移谱面面板；最后全局移除按钮、链接、菜单与 Guide Tab 的交互下划线，统一为默认浅灰、悬停亮白、聚焦/按下/选中暖金及 0.3 秒颜色过渡，Guide 选中 Tab 仅使用加粗和极淡背景；四个指定弹窗隔离使用磨砂玻璃；最终九个全局 BackButton 移除玻璃底与金边，统一为透明纯文字；最后完成 Studio Lighting：柔化中央主光，增加左右顶部轮廓光、左右低位冷补光与暖色地面反弹光，复用本地 CC0 影棚 HDRI，并小幅提高黑漆环境反射权重。  
结论：**本轮实现与 Headless Chromium 自动验收通过；真实设备听感、Safari/Firefox/Edge、实体手机、实体键盘、集显/M1/低端设备性能未测。**

## 1. 本轮完成内容

### V2：材质与舞台

- 红幕改为暗红天鹅绒物理材质，增加 sheen、程序化织物 bump、前后双层和包边。
- 木地板加入本地程序化 color/normal/roughness/AO 贴图、板缝、木纹、clearcoat 和柔和光斑。
- 钢琴非键材质转换为 `MeshPhysicalMaterial`，增加 clearcoat；白键向象牙色偏移 18%。
- 修复外壳近景“透视”：GLB 原实体材质虽已是 `doubleSided`，但 `alphaMode=BLEND` 会进入透明排序。加载阶段将琴盖、侧板、琴体、金属和天鹅绒等实体统一为 `DoubleSide + transparent=false + opacity=1 + alphaTest=0 + depthWrite=true`，logo 保留原透明行为；88 键在克隆前继承相同设置。
- 主相机与过渡相机 `near` 保持 0.01、`far` 100，无需再降低近裁剪面；双面材质同时兜底模型内部法线方向。
- 增加钢琴接触阴影和 640×400、9 tap 模糊的 `Reflector` 地板倒影；V6 进一步提高地板粗糙度、降低 clearcoat 和模糊半径，并将高/中档反射强度降至 0.085/0.065；低档关闭倒影但保留接触阴影。
- 新增五面静态天鹅绒环境墙：36×14 m 暗红后墙位于 `z=-14.5`，深藏青侧墙位于 `x=±12.8`，后角另有 45° 返回墙包裹视野。墙面使用低亮度自发光、sheen 与程序化褶皱，不逐帧更新法线、不投射实时阴影，全部位于完整菜单环绕半径之外。
- 修复红幕开幕中心缝穿模：滑环顺序与布面列序对齐，闭合时保留 6 cm 间隙；左右片固定错层 8 cm，并同步向后收 0.22 m。正反布料与静态双面幕布保持不透明、`depthWrite=true`，仅用 `polygonOffset factor/units=1` 稳定共面深度；保留右片 110 ms 延迟和非镜像弹簧运动。

### V3：灯光、空气、厚重红幕与开场

- 主光位于钢琴目标正上方 `(0.2,10,-0.72)`，目标 `(0.2,1.2,-0.72)`，暖色聚光锥角 `Math.PI/6`（30°）、penumbra 1、decay 2；Studio Lighting 最终将基础强度降为 260、稳定 Home 160，并保留 ±1.2% 呼吸。
- 前幕从整片横移改为 **40×24 Verlet/PBD 布料模拟**：14 个轨道滑环、结构/弯曲/剪切约束、自碰撞、地面碰撞、阻尼和实例化包边。本轮修正滑环收拢方向，间距从 0.423 m 平滑压至约 0.1385 m，并将领头环行程增至 ±13.8 m。
- 红幕手拉效果沿用并强化现有 Verlet/PBD，不引入新模型或物理引擎：滑环改为带刚度、阻尼、惯性和过冲的弹簧驱动，左右片保留不同相位与非镜像轨迹；顶排质点跟随滑环的 X/Y/Z 运动，开幕时加入从顶部向下传播的横向、垂直和前后扰动，并暂时降低弯曲/剪切刚度，让褶皱在拉动中变化、结束后稳定。低档不运行 CPU 布料，顶点着色器使用同一开幕进度产生回摆、行波鼓动和上下摆动，避免仅整体横移。
- 开幕使用分段 smootherStep 关键帧，总时长 6.4 s；右片延迟 110 ms，速度 0.985。最终收拢宽度 1.8 m，左尾为 -12 m、右尾为 12 m；后幕内缘移到 ±12.15 m，侧翼移到 ±13.8 m。菜单只在两侧前幕 u 均为 1 后出现，前幕、后幕和侧翼均位于完整环绕范围之外。
- 修复白键前端灰色横向断层：原 shader 用局部高度 `y > 0.02` 区分顶面，而白键半厚度仅 0.032345 m，误把前端侧面上部当作顶面。改为按局部法线 `smoothstep(0.35, 0.9, normal.y)` 混合顶面法线，保留侧面自然明暗，不修改 GLB 几何。
- 修复慢加载时间累计到开场环绕角度的问题；只有进入 `orbit` 后才累计环绕时间。模型晚于用户开始载入时也会补发开幕与环绕事件。
- 增加过渡期景深，仅高档启用，演奏稳定后关闭；稳定 Home 另保留钢琴焦点的轻景深。
- 主光移至中央、降低右侧轮廓光并加入对称补光；演奏阶段移除造成左暗右亮的 CSS 渐变遮罩。Bloom 最终阈值 1.35、radius 0.32，高档/中档 strength 为 0.018/0.012，稳定 Home 再降 10%。
- 修复红幕刚出现时的跳变：环绕起点与菜单机位完全一致，开幕不再突然启用景深，自动画质测量等待两侧前幕停稳，避免开幕中途切换布料形态。
- 菜单/环绕机位从 `(7,8,10)` 调整到 eye `(6.4,7.6,8.9)`、target `(-0.25,1.8,-0.9)`、FOV 30°，抬高相机并把目标左移；演奏机位最终为 eye `(0.27,3.3,4.4)`、target `(0.27,1.25,0.28)`、FOV 40°。为完整容纳键盘、琴盖、右侧延音踏板与 Space 标识而抬高拉远，并保留琴凳前景；继续使用现有位置/四元数/FOV smoothstep tween，没有改变过渡架构。

### V6 第一批：厚幕细节与舞台灯光反射

- 前幕求解网格保持 40×24，避免升级到 128×64 后质点数约 8.5 倍增长；增加 CPU 预计算三层褶皱、GPU 微褶皱和约 1 cm 顶点位移。织物 bump 提升到 128²、repeat 14×18，sheenRoughness 降至 0.78。
- 下摆增加最多 45% 的重力权重和额外褶皱；每片幕布增加 20 个实例化锥形流苏，跟随底排位置和速度摆动，低档隐藏。开幕曲线改为分段关键帧，形成“猛拉 → 卡顿 → 缓慢滑落 → 收稳”，保留右片 110 ms 延迟。
- 背面改用深红 `MeshPhysicalMaterial`，补入弱自发光和 sheen，修正扭转时近乎纯黑的区域；BackSide、polygonOffset、不透明与 depthWrite 设置保持不变。
- 新增前侧暖色填光与后上受控轮廓聚光，替代过宽的方向轮廓光；环境强度按高/中/低设为 0.16/0.12/0.07。
- 地板 roughness 提升到 0.68/0.72/0.76，clearcoat 降到 0.12/0.08/0，模糊倒影核改为 1/420×1/240，高/中倒影强度 0.085/0.065，低档关闭。
- 在现有 Three.js addon composer 的 RenderPass 后加入深度感知体积聚光，采样场景深度并在钢琴/幕布处截断；高/中分别 14/7 步，低档关闭并保留静态弱光柱。官方 `BokehPass` 及后续 AO/Bloom/SMAA/Output/Grade 顺序保留。

### V6 依赖审计与边界

- `three-good-godrays@0.12.2` 基于 pmndrs `postprocessing ^6.33.4`，不能直接接入当前 addon `EffectComposer`；其仓库许可证 API 为 `NOASSERTION`，虽附自定义商业可用许可，仍未安装，避免第二套后期栈和额外许可维护。`three-good-godrays` 与 `postprocessing` 当前均不存在于依赖中；若未来明确选择替代管线，安装命令分别为 `npm install three-good-godrays` 和 `npm install postprocessing`，本轮均未执行，也不推荐与现有管线叠加。
- `@newkrok/three-particles@3.0.0` 为 MIT，但 peer 为 `three ^0.182.0`，与当前 r187 不兼容，未替换现有粒子系统。
- `gltf-progressive` 查询返回 npm E404，未使用；后续如需 LOD，将采用 Three.js 原生 `LOD`/加载策略。
- 体积光最终使用项目内兼容 shader，不声称已集成上述包；第一批未改镜头语言、踏板/琴弦反馈、全息谱面或浏览器设备矩阵。

### V4：极简界面

- 加载画面无可见文字；菜单保留品牌、两个模式入口和小型版本辅助信息。全局可见中文均增加英文副行，但伪元素不进入 DOM `textContent`；最终实测菜单 5 个、演奏空闲 5 个可见文字单元。
- 声音、背景音乐、键位标签、延音、设置、署名收进原生 `⋯` Popover。
- HUD 3 秒后淡出到 0.15；鼠标、Esc、焦点恢复，弹琴键不唤醒。
- 八度范围临时显示 2 秒；首次提示在首次玩家按键后隐藏并写入 `localStorage`。
- 曲库隐藏难度/时长元数据，导入入口为 `＋ 导入 MIDI`；跟谱状态缩短为 `示范`/`跟弹`/`暂停`/`完成`，并同步显示英文状态。
- 返回与视图切换符号按钮保持 44 px 最小点击区、暖金焦点颜色与微光和 `aria-label`。
- 全局返回/关闭入口统一使用 `.back-button`：24 px 箭头、12 px 中文/10 px 英文、透明背景、无边框/圆角/盒投影、图文间距 10 px、`padding:10px 0`、至少 48 px 高；默认半透明白，悬停/按下暖金，仅以微弱文字阴影保证可读性。More Menu、Quick Tips、设置、相机、署名、Guide、自由弹奏、识谱曲库与学习页共九处均已接入，保持原有关闭、清音和焦点恢复逻辑；早期玻璃底与金边方案已由纯文字方案替代。
- 识谱听曲谱面新增独立折叠按钮：按钮与红色面板同处定位容器，贴靠面板右上边缘；使用 CSS 绘制上下箭头，避免字体缺字。按钮保留 44×44 点击区、半透明圆形背景、pointer 光标、暖金焦点颜色与微光及 hover 反馈；面板收起时按钮停在右上边缘并翻为向下箭头，不停止示范、不拦截琴键输入，`aria-expanded`、`inert` 和 `aria-hidden` 保持同步，重新选曲自动展开。1440×900 与 390×844 均通过贴靠位置、尺寸和可点击检查。
- 3D 琴键提示复用现有 `labels` 开关与 `labelsForMidi` 映射：85 个可演奏键各有一个投影标签，当前八度默认显示 29 个有效映射；双排重叠标签上下排列，白/黑键分别配色，按下与示范使用暖金联动。标签锚点位于真实键前端侧面，与拾取中心分离；字号最大 10 px、内边距和间距进一步缩小，减少相邻标签拥挤；桌面默认机位在 1024×768、1280×800、1440×1000、1920×1080 四种尺寸实测 29 个可见标签零重叠。标签层不接收指针事件，关闭、切到平面、返回菜单、场景隐藏、输入禁用、谱面切换忙态或页面隐藏时立即隐藏整层、停止 rAF 并清除子标签可见状态；dispose 时移除 DOM 与监听器。
- 设置面板新增“显示按键提示 / Show Key Bindings”Switch，默认开启，与顶部“键位标签”和 `labels` 事件共用状态；偏好写入 `piano.keyBindings`，刷新后恢复。3D 标签层与平面琴键均使用 180 ms 淡出，平面标签延迟隐藏 `visibility`；存储不可用时安全回退到默认开启。
- 新增独立“调整视角”面板：实时显示相机/目标坐标，提供六个滑块、控制开关和 900 ms 平滑恢复默认。OrbitControls 仅在自由弹奏的 3D 机位启用；左键拖空白旋转、滚轮缩放、右键平移，触屏单指点键发声、单指滑空白旋转、双指缩放/平移。琴键 pointerdown 在捕获阶段截获，不触发相机拖拽；拾取前更新相机与场景矩阵。
- 自由视角安全范围：distance 2.1–6.2 m、polar 32°–84°、azimuth ±70°、目标点最大偏移 0.65 m。关闭阻尼，锁定后不残留惯性；页面后台、场景隐藏、输入禁用、过渡忙态或面板打开时禁用控制。控制器在场景销毁时 `dispose()`；减少动态效果模式仍保留用户调好的自由机位。
- 自定义演奏相机持久化到 `piano.camera.play.v1`，保存 eye、target 和 FOV；仅在用户拖拽结束或修改滑块时写入，拒绝损坏 JSON、非有限值及越界姿态。自由弹奏、识谱听曲的 3D `play` 机位，以及 3D→平面→3D 的返回过渡都使用最后自定义视角，刷新后恢复。菜单 `menu`、开场 `orbit` 和过渡 `top` 仍是脚本展示机位，不覆盖自定义数据；只有主动点击“恢复默认视角”才清除存储并回到默认演奏机位。
- 首页/菜单加入本地程序化和声 BGM：用户点击进入且 AudioContext 运行后启动，1.5 s 淡入；进入弹奏 2.2 s 淡出并停止后续调度，返回菜单重新淡入；页面后台或开关关闭时淡出。BGM 接入现有主音量、静音、混响和 limiter，不新增音频文件、不联网，也不替换钢琴采样。
- 右下角新增全站「使用说明 / Guide」入口：桌面 `right/bottom:40px`，窄屏 20 px；采用用户明确要求的半透明玻璃底、细金边、圆形问号图标与悬停微光/放大，是极简文字按钮规则之外的有意玻璃控件例外。原生模态弹窗覆盖键盘映射、八度/延音、鼠标与触屏视角、恢复默认、模式切换、示范播放/暂停、跟弹、MIDI 导入和音频控制，全部使用现有双语副行机制。
- 使用说明明确区分事实：BGM 为内置程序化音乐，不支持本地音频/BGM 导入；「导入 MIDI」只读取本地乐谱。音乐开关独立于琴键发声，但总音量与静音共同影响钢琴和音乐。弹窗打开时释放按住音符并暂停演奏输入，关闭后仅在没有其他弹窗时恢复；支持关闭按钮、Escape 和点击遮罩关闭，带淡入/缩放及淡出动画并尊重减少动态效果。

### Player's Guide 分页、Quick Tips 与最终对齐

- 原四栏长图文重构为 Keyboard、Camera、Modes & Scores、Audio 四个顶部 Tab；每次只显示一页，使用 `tablist/tab/tabpanel`、`aria-selected`、`aria-controls` 与单一 `tabindex=0`。支持点击、←/→、Home/End 导航，关闭重开保留当前页。
- Keyboard 页改为低音区 `Z–/` 与高音区 `Q–P` 两张 CSS 钢琴键盘图；每张 10 个白键、7 个黑键，计算机键字母直接标在对应琴键上，并附 C–E 音名。两组 34 个 `data-code` 与 `KEYBOARD_MAP` 两行逐键一致，Z/Q 都从各自八度的 C（Do）开始。八度明确显示实际的 `← / →`，Space 按住延音，不再使用与输入实现不一致的 Shift 提示。Camera、Modes & Scores、Audio 保留短操作行与 BGM/MIDI 边界说明。
- 四页正文统一放进 `.guide-panel-inner`：`max-width:600px; margin:0 auto; text-align:left`，页面标题与操作列表共用左右边界。Camera/Modes/Audio 使用 CSS Grid 标签-说明布局，桌面 `86px + 16px`、560px 以下 `64px + 12px`，`align-items:baseline` 让标签与中文首行共享真实文本基线；英文紧贴中文下方。Guide 专用 `[data-en]::after` 选择器避免全局 `.bilingual-text` 的 0.28em 间距覆盖本地紧间距。
- 两张键盘图桌面并排，560px 以下改为纵向；390×844 逐页无横向溢出，白键实测宽度 >25px，黑键均保持在图框内。普通 UI 仍保持全局双语居中，Guide 正文按操作可读性保持左对齐。
- 自由弹奏和识谱听曲共用右侧 `?` Quick Tips 按钮，点击向上弹出暗红半透明抽屉，仅显示音符按键、八度与延音；再次点击、Escape 或点击空白处收起。展开按钮保留 44 px 点击区、双语 ARIA、暖金焦点颜色与微光，面板不接收演奏输入，动画尊重减少动态效果。
- Drawer 不触发 panic、不禁用演奏输入；按钮/Escape 收起后焦点回到舞台，避免按钮焦点阻断键盘演奏。离开房间、打开设置/相机/署名/Guide、弹出 Popover、页面后台或过渡忙态时自动收起；平面模式抽屉整体上移到键床之上。
- 390×844 下四个 Tab 逐页检查边界与横向溢出，Quick Tips 面板保持在视口内且位于按钮上方；桌面、窄屏、识谱曲库和平面键床截图均已目视检查。

### V5：调参和验收

- 将原有灰尘场升级为金白微光粒子：高/中/低最终分别为 64/32/16 粒，使用 `THREE.Points + AdditiveBlending`、`depthWrite=false`；着色器驱动 0.055–0.14 m/s 缓慢上浮、横向漂移和光束内微闪烁，降低亮度/点尺寸/浓度并使用质量档 draw range，减少动态效果时停止时间推进。
- 将景深明确限制为仅高档；低档保留静态弱光柱。V6 最终地板 roughness 为 0.68/0.72/0.76、clearcoat 为 0.12/0.08/0，反射强度与 Bloom 均已下调。
- 新增 `npm run verify:visual`，生成十一张主验收截图和 `verification/visual-qa-results.json`；本轮增加菜单首次可见时两侧前幕完全收拢、演奏遮罩、反射强度、开幕逐帧连续性、中心缝间隙/错层/后撤、近景机位、滑环速度/褶皱/底部摆动/左右非镜像指标、剧院背景与粒子时间推进、窄屏菜单可读性，以及独立低档着色器开幕检查。
- 新增 `npm run test:experience`，覆盖完整入场、模式切换、输入、设置、弹窗与异常恢复；Guide 重构、双语对齐与全局交互清理后为 31 项：逐 Tab 检查内容、ARIA、点击与方向键/Home/End 导航；检查 Quick Tips 在自由弹奏/识谱听曲显示、三种收起方式、关闭后恢复键盘输入、390×844 视口边界、平面键床上方位置，以及 Guide 原有清音/暂停/恢复行为；另遍历超过 80 个双语元素，验证共享类、普通 UI 中英文与最后一行居中、Guide 正文左对齐、英文 block 布局和六个 Popover 项。Guide 专项逐键核对两组钢琴图的 34 个 `data-code`，检查 600px 内容列、标题/列表边界、真实文本基线、桌面/窄屏列宽与间距，以及 390×844 无横向溢出；全局 CSSOM/计算样式审计覆盖普通按钮与链接，禁止交互状态 `text-decoration`、`border-bottom` 和空装饰 `::after`，并验证 Home 菜单 default/hover/active/focus、Guide Tab selected/hover/focus 与窄屏选中态。旧“四栏同时可见、窄屏必须滚动”和“所有双语一律居中”断言已移除。
- `npm run test:scene` 增加实体材质诊断及完整环绕视线审计；最终参数、起点和调整原因记录在 `docs/look-dev.md`。
- 新增 `npm run test:camera-audio`，覆盖 BGM 自动播放门控与淡入淡出、标签退出清理、点击/拖拽分离、鼠标和触屏模拟手势、视角限制、面板滑块/锁定/平滑恢复、DOM 层级和本地资源约束。
- 新增 `npm run test:persistence`，覆盖按键提示默认/关闭/恢复/刷新、3D 与平面同步、自定义相机跨模式和刷新、主动清除、390×844 设置布局及运行时本地资源。

### 全局双语与主标题布局

- 静态 HTML 和动态演奏/导入/错误状态统一使用 `data-en + ::after`：英文位于中文正下方，默认字号为中文的 0.72 倍且不小于 10 px，颜色 `rgba(255,255,255,.7)`；主标题英文固定 14 px。中文原文保留在 DOM 中，现有文本断言与中文屏幕阅读器内容不被伪元素替换。
- 原生 `<select>` 选项受平台限制，使用“中文 / English”单行双语；专有曲名、作者、品牌与许可证编号保留原文，已知内置曲目另加英文副行，本地导入文件名不强行翻译。
- 主标题移除背景框和边框，加入内联 SVG 线条钢琴键图标，直接悬浮在 3D 舞台上；最终标题和整个模式组位于屏幕左上角，桌面 `left:4vw`，标题由共享 flex 列布局精确置于菜单上方 40px；860 px 以下边距收至 24px，560 px 以下收至 20px；390×844 下标题与菜单左右边界对齐、上下不重叠且不贴边。
- 主标题中文使用本地 `Noto Serif SC / Songti SC / STSong / SimSun / serif`，36px/600；英文固定 14px/400、`letter-spacing:0.2em`。模式中文统一 28px/500，英文统一 12px/400 斜体、`rgba(255,255,255,0.6)`；英文副行使用本地 `Playfair Display / Iowan Old Style / Baskerville / Georgia / Times New Roman / Times / serif`，不下载网络字体。金色 SVG 图标为 36px，并对齐中文标题首行。
- 设置、相机、署名、曲库、跟谱、播放完成、载入与错误状态均有英文副行或双语 ARIA；窄屏设置项改为纵向排列，避免下拉框横向挤压。折叠按钮仍保持局部半透明背景，不改变其他按钮的无边框纯文字风格。

### 全局双语居中与模式颜色反馈

- 所有现有 `[data-en]` 在启动时统一获得 `.bilingual-text`；动态 `setBilingualText` 自动添加，清除翻译时同步移除。普通双语容器使用 block + `text-align:center` + `text-align-last:center`，按钮与标题使用纵向 flex 居中，后续新增 `data-en` 也有样式兜底。
- 英文 `::after` 统一为独立 block、100% 宽度；普通 UI 居中，Guide 正文按操作列表统一左对齐。Guide 专用选择器包含 `[data-en]`，避免全局 `.bilingual-text[data-en]::after` 覆盖本地小字号与紧间距；`⋯` Popover 六项均拉伸至菜单宽度并两行居中。
- 主菜单两个模式按钮为内容自适应宽度，中英文在按钮内部居中，箭头位于文字右侧；菜单组保持左上角 flex 列布局。金色钢琴图标与中文标题首行垂直对齐，桌面和窄屏均为 36px。
- 后续全局清理删除了模式按钮的装饰性 `::after` 金线：默认浅灰、悬停亮白、聚焦/按下暖金，统一 0.3 秒颜色过渡。Guide Tab 选中时使用暖金、700 字重和极淡背景，不再显示底部指示线；最新截图见第 14 节。

### Home 电影感启动画面

- Home 使用独立的 `homePresenting` 流状态，首次 `orbit` 和返回 `menu` 都启用同一展示效果，不改变既有相机 preset 或演奏相机持久化逻辑。菜单机位最终为 eye `(6.4,7.6,8.9)`、target `(-0.25,1.8,-0.9)`、FOV 30°；`PerspectiveCamera.setViewOffset` 宽屏水平/垂直偏移 0.18/0.055、平板 0.10/0.03、竖屏 0.04/0，进入演奏后归零，不改变环绕目标和自由视角几何。
- 1440×1000 下对真实 GLB 的 95,888 个顶点逐点投影：left 0.4522、right 0.9076、top 0.2000、bottom 0.9677、centerX 0.6799、centerY 0.5838、width 0.4554、height 0.7677。钢琴约占画面宽度 45.5%，中心位于右侧 68.0%/下方 58.4%，形成左侧文字、右侧偏下钢琴的构图；底部保留电影式近裁切。
- 左侧 `.home-layout` 使用 `display:flex`、`flex-direction:column`、`align-items:flex-start`，桌面 `left:4vw`，标题与玻璃菜单精确相隔 40px。玻璃菜单为 `rgba(20,20,20,0.3)`、`backdrop-filter:blur(10px)`、`1px solid rgba(255,215,0,0.15)`、`padding:40px`；左侧外置 1px 金色渐变竖线。两个模式间距 30px，中文均为 28px/500 衬线，英文均为 12px 斜体与 60% 白色；后续清理已删除旧 `::after` 下划线，改为纯颜色反馈。
- 右上角 `top:10vh; right:5vw` 新增内联音叉 SVG 与 `V0.1.0 · LOCAL EDITION`，不请求外部图标；菜单底部保留 `A QUIET MOMENT · V0.1.0`。860px 以下隐藏右上辅助信息并收紧边距，短视口仅缩小内边距，不改变桌面精确字号。
- 顶部聚光灯位置 `(0.2,10,-0.72)`、目标 `(0.2,1.2,-0.72)`、锥角 `Math.PI/6`、penumbra 0.88；稳定 Home 主光约 170、前填光 30、`#9db9dc` 冷轮廓光约 118，Ambient 0.025、Hemisphere 0.09、Cool/Warm Fill 0.055/0.045。高/中档 AO 保持 0.66/0.43，体积 shader 稳定 Home 强度 0.95、density 0.5、absorption 0.09、散射系数 0.055，Bloom 为 threshold 1.35 / strength 0.0162/0.0108 / radius 0.32，渐晕 0.225，环境反射强度乘 1.15，曝光 0.65。
- 体积光没有新增不兼容依赖：继续使用现有 addon composer 中 RenderPass 后的深度感知 `StageVolumetricSpotShader`，光柱被钢琴和幕布截断。`three-good-godrays` 与 `postprocessing` 均未安装，本轮没有运行安装命令；可选替代安装命令已记录在“V6 依赖审计与边界”，但不推荐与当前管线叠加。
- 高档 Home 使用官方 `BokehPass`，焦点固定在钢琴 `(0.2,2.05,-1.1)`，`maxblur=0.0024`、稳定 aperture 精确为 `0.0001`、强度 0.38；中低档关闭。暗色本地 CC0 HDRI 作为 `scene.environment`，程序化 PMREM/RoomEnvironment 风格环境作为加载失败兜底，保留 clearcoat 1、clearcoatRoughness 0.08 与 envMapIntensity 0.72。
- 总开幕进度和两侧前幕 `u` 都为 1 后再等待一帧，且无相机 tween，才淡入 Home 效果，确保 6.4s 开幕全程不突然启用景深。860×800 实测标题/菜单间距 40px、镜头偏移 0.10/0.03、横向溢出 0；390×844 菜单与模式按钮保持可见可点、镜头偏移 0.04/0。
- 机盖开启角度未修改：现有 GLB 的机盖与 `piano_body` 合并，没有独立可安全旋转的节点，且 `piano_keys.glb` 属于受保护资源。

## 2. 主验收与专项截图

1. [红幕合拢、聚光灯刚亮的加载画面](verification/v2-v5-01-loading.png)
2. [高档开幕前段：6 cm 中心缝、8 cm 错层与初始褶皱](verification/v2-v5-01a-opening-seam.png)
3. [高档开幕中间态：手拉扰动、非对称褶皱与实体外壳](verification/v2-v5-01b-opening.png)
4. [低档开幕前段：着色器回摆与鼓动](verification/v2-v5-01c-opening-low-early.png)
5. [低档开幕中段：波形随时间变化](verification/v2-v5-01c-opening-low-a.png)
6. [低档开幕后段：波形继续变化](verification/v2-v5-01c-opening-low-b.png)
7. [红幕完全拉开后的菜单与包裹式天鹅绒背景](verification/v2-v5-02-menu.png)
8. [演奏视角、金白微光粒子与按下多个琴键](verification/v2-v5-03-play.png)
9. [地板特写：木纹、板缝、接触阴影和柔光](verification/v2-v5-04-floor.png)
10. [钢琴漆面与琴键特写](verification/v2-v5-05-lacquer.png)
11. [390×844 窄屏剧院背景与可点击菜单](verification/v2-v5-06-theater-mobile.png)

过程与交互截图：

- [开幕约 1.2 秒，褶皱受轨道牵引](verification/fixed-curtain-1200.png)
- [开幕完成，幕布堆拢在两侧](verification/fixed-curtain-open.png)
- [白键前端侧面特写：无横向灰色断层](verification/milestone-2-key-edge.png)
- [侧向环绕：琴盖和侧板保持实体](verification/milestone-2-orbit-side.png)
- [坐姿机位与 3D 键位提示：双排标签上下排列](verification/milestone-2-bindings.png)
- [抬高拉远后的默认演奏机位与前端键位标签](verification/camera-audio-02-default-play.png)
- [鼠标自由旋转、缩放和平移后的机位](verification/camera-audio-03-orbit-controls.png)
- [独立视角面板：实时坐标、滑块、锁定与恢复](verification/camera-audio-04-camera-panel.png)
- [返回菜单后 3D 标签完全清除且 BGM 恢复](verification/camera-audio-05-menu-labels-cleared.png)
- [Chromium 触屏模拟：单指点击、单指滑动和双指手势](verification/camera-audio-06-mobile-play.png)
- [识谱听曲谱面展开，折叠按钮贴靠面板右上角](verification/milestone-5-study.png)
- [谱面收起后露出钢琴，按钮向下且示范继续](verification/milestone-5-study-collapsed.png)
- [390×844 窄屏下的谱面与折叠按钮](verification/milestone-5-study-mobile.png)
- [双语衬线主菜单：左上角透明标题、金色线条图标与模式组](verification/milestone-3-menu.png)
- [全站使用说明：右下角入口与四个顶部 Tab](verification/guide-desktop.png)
- [Guide 四个 Tab：键盘大字映射](verification/guide-keyboard.png)
- [Guide 四个 Tab：视角短操作行](verification/guide-camera.png)
- [Guide 四个 Tab：模式与乐谱](verification/guide-modes.png)
- [Guide 四个 Tab：声音与音乐](verification/guide-audio.png)
- [390×844 窄屏使用说明：键盘 Tab 与紧凑双语页签](verification/guide-mobile.png)
- [390×844 窄屏 Guide 的 Modes & Scores 页](verification/guide-modes-mobile.png)
- [自由弹奏 Quick Tips 桌面抽屉](verification/quick-tips-free-desktop.png)
- [390×844 自由弹奏 Quick Tips](verification/quick-tips-free-mobile.png)
- [识谱听曲曲库中的 Quick Tips](verification/quick-tips-score.png)
- [平面模式 Quick Tips 位于键床上方](verification/quick-tips-flat.png)
- [390×844 双语主菜单](verification/bilingual-menu-mobile.png)
- [历史双语对齐截图：旧版模式焦点下划线，现行无下划线样式见第 14 节](verification/bilingual-alignment-menu.png)
- [Home 精确重构桌面：右侧偏下钢琴、36/14px 标题、28px 模式与 10px 玻璃菜单](verification/home-cinematic-desktop.png)
- [Home 精确重构竖屏：音叉信息隐藏、模式入口清晰、键盘主体保留](verification/home-cinematic-mobile.png)
- [`⋯` Popover 六项中英文两行居中](verification/bilingual-alignment-popover.png)
- [双语声音与画质设置](verification/bilingual-settings.png)
- [390×844 窄屏双语设置，无下拉框挤压](verification/bilingual-settings-mobile.png)
- [双语关于与署名](verification/bilingual-credits.png)
- [设置中的按键提示 Switch 已关闭，3D 标签状态同步](verification/persistence-01-key-bindings-off.png)
- [自定义 Position/Target 写入后保持](verification/persistence-02-custom-camera.png)
- [390×844 设置页：开关可见，画质自动档文字完整](verification/persistence-03-settings-mobile.png)

## 3. 自动检查结果

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm run build`（含 `tsc --noEmit`） | 通过 |
| `npm test` | 19 文件、365 项通过 |
| `npm run test:lighting` | 6 项通过，0 console error；五预设、自定义颜色/强度/光束、刷新恢复与 390×844 触控布局通过 |
| `npm run test:reverb` | 5 项通过，0 console error；默认音乐厅、四档本地 IR、0.25 秒湿声交叉淡化、刷新恢复与移动端四选项通过 |
| `npm run test:replay` | 5 项通过，0 console error；真实键盘录制、autoplay 排除、自动十镜回放、输入锁定/恢复、重复/中途停止与移动端通过 |
| `npm run test:focus` | 7 项通过，0 console error；测试显式锁定高档，避免无头软件渲染自动降档影响 DOF 断言 |
| `npm run test:browser` | 15 项通过，0 console error |
| `npm run test:experience` | 31 项通过，0 console error；覆盖 Guide 四 Tab/ARIA/键盘导航、600px 左对齐内容列、标题/列表边界、标签/中文首行基线、两组 34 键逐键映射、390×844 无溢出、Quick Tips 两模式/三种收起/焦点恢复/窄屏与平面布局、原 Guide 清音和输入恢复、普通 UI 双语居中与 Guide 左对齐例外，以及全局按钮/链接/Tab 无交互下划线和 default/hover/active/focus/selected 颜色反馈 |
| `npm run test:score` | 12 项通过，0 console error；谱面折叠时播放、鼠标按键、桌面/窄屏按钮贴靠与收起后方向检查通过 |
| `npm run test:scene` | 16 项通过，0 console error；默认机位、标签几何、自由视角限制与资源释放通过；含五面环境墙的 360 个环绕样本、2,880 条视线零遮挡 |
| `npm run test:camera-audio` | 12 项通过，0 console error；BGM、标签生命周期与多尺寸零重叠、鼠标/触屏模拟、视角面板和本地资源检查通过 |
| `npm run test:persistence` | 9 项通过，0 console error；设置开关、3D/平面标签、相机跨模式与刷新恢复、主动清除、390×844 布局和本地资源通过 |
| `npm run test:cinematic` | 29 项通过，0 console error，14 张截图；十镜真实模型投影、设置无辅助说明/持久化、自由弹奏排除、单相机、组内硬切、100ms 组间黑场、非线性缓动、5 米 45° Orbit、±1.5cm 呼吸、暂停冻结、跟弹退出、滚轮接管、续播不重启、390×844、减少动态效果、本地资源，以及第四镜全程 9 射线模型间隙和第五镜安全距离回归通过；既有用户手势前 autoplay warning |
| `npm run test:back` | 15 项通过，0 console error；九个纯文字返回控件、四个信息弹窗 Close、设置面板零说明段落、每行双语标题与控件、62px 行高、五个下拉框暗色半透明/12px 模糊、base-select 展开 78% 暗色底/18px 模糊/150ms 动画、无失效 ARIA 描述和桌面/390×844 无溢出通过 |
| `npm run test:immersion` | 7 项通过，桌面/移动端 0 console error；并行加载与进度、首次非阻塞引导、真实 GLB 踏板 >5 cm 下压/回弹、无漂移全景呼吸、Music Study/Close、移动端低档且无 HDRI/昂贵后期并保留谱架灯通过 |
| `npm run verify:visual` | 23 项通过，0 console error；精确校验 Home 排版与电影参数、开幕连续性、三档画质、高低画质延迟、十一张截图和窄屏无重叠；菜单与演奏文字预算按主界面 7/8 单元计算，并单独校验既有 Sunset/Cyber/Hall 切换器标签，避免将独立控件误计为冗余文案；2 条预期 Chromium autoplay warning |
| `node verification/verify-fixes.mjs` | 通过；6.4 s 时进度 1；0 error |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未修改；88 键节点 |

生产构建：

- `index.html` 42.53 kB（gzip 10.44 kB）
- CSS 51.20 kB（gzip 10.80 kB）
- 主 JS 351.80 kB（gzip 96.41 kB）
- 3D 分包 1,014.97 kB（gzip 296.23 kB）
- 公开目录 48 个文件、38,578,922 字节，公开曲库为空
- 仅有既有 Vite >500 kB 分包提醒，不阻塞构建

## 4. 视觉检查表

| 项目 | 结果 | 说明 |
| --- | --- | --- |
| 白键/高光不过曝 | 通过 | 十一张主验收截图及问题特写目视检查，演奏曝光 0.72、稳定 Home 0.65；白雾光柱消失，琴体与键盘重新从暗背景中分离 |
| 红幕不是荧光红 | 通过 | 暗红 `#520B12`，保留褶皱暗部 |
| 红幕开幕无中心穿模 | 通过 | 逐帧中心缝 ≥6 cm、左右内边缘保持 ±3 cm 分界，固定 8 cm 错层并同步后撤；V6 背材质调整后重验通过，最终尾端 ±12 m |
| 红幕有厚重细褶与加权下摆 | 通过 | 保持 40×24 求解网格，CPU 初值 + GPU 微褶皱 + 加权重力；每片 20 个实例化流苏，低档隐藏 |
| 体积舞台聚光 | 通过 | 高/中档深度 raymarch 14/7 步，光柱被场景几何截断；低档关闭并保留静态弱光柱 |
| 阴影边缘柔和 | 通过 | VSM 软阴影与接触阴影；低档关闭实时阴影 |
| 光柱边缘无硬线 | 通过 | Fresnel 软边、深度衰减、低透明度 |
| 微光粒子缓慢且克制 | 通过 | 高/中/低 64/32/16，AdditiveBlending、不写深度；上浮速度 0.055–0.14 m/s，点尺寸上限 2.2 px、片元 alpha 上限 0.08，光束内轻微增亮，粒子时间持续推进 |
| 剧院背景包裹暗角 | 通过 | 暗红后墙、深藏青侧墙与后角返回墙形成五面包围；桌面与 390×844 菜单截图已目视检查，文字与按钮不被遮挡 |
| 地板有反射和柔和光斑 | 通过 | Reflector 九 tap、blur 1/420×1/240，高/中强度 0.085/0.065 + 程序化光斑 |
| 钢琴脚下有接触阴影 | 通过 | 高低档均保留 |
| 文字数量符合预算 | 通过 | 菜单 5 个；新增录制控件后空闲演奏放宽为 8 个，有已保存回放时最多 9 个；加载仅保留一行状态、进度线与百分比 |
| 普通按钮与 BackButton 均无边框纯文字 | 通过 | 九个返回/关闭控件共用 `.back-button`；透明背景、24px 箭头、双语标签、零边框/圆角/盒投影、暖金 hover/active/focus 和微弱文字阴影通过；四个信息弹窗使用 Close，实际导航使用 Back |
| 符号按钮点击区 ≥44 px | 通过 | 普通符号按钮最小 44 px，BackButton 至少 48 px；触屏实机未测 |
| HUD 3 秒淡出、鼠标恢复、琴键不唤醒 | 通过 | V5 自动检查 |
| 红幕刚出现时连续、开幕中不切换画质/景深 | 通过 | 逐帧审计：环绕首帧位移 <0.02 m，画质恒定，DOF 未启用 |
| 红幕具有手拉弹性与非镜像褶皱 | 通过 | 高档逐帧记录滑环速度、褶皱深度和底部摆动；开幕中均发生变化，左右领头环轨迹非镜像，顶点保持有限值，最终尾端回到 ±12 m |
| 低档红幕不是刚体横移 | 通过 | 独立低档用例关闭 CPU 模拟，着色器在同一进度曲线下产生回摆/鼓动；两张中间态截图已目视检查，无 shader/console error |
| 菜单与演奏机位更近且钢琴完整入镜 | 通过 | 演奏采用 eye `(0.27,3.3,4.4)`、target `(0.27,1.25,0.28)`；键盘、谱架、琴盖、踏板和 Space 标识完整入镜，1800 ms 平滑过渡保持 |
| 3D 键位提示清晰且跟随几何 | 通过 | 标签使用真实键前端锚点，最大 10 px；当前八度 29 个映射，双排上下排列；四种桌面尺寸实测零重叠，投影、开关、八度、按下联动和退出清理通过 |
| 退出弹奏后标签完全消失 | 通过 | 返回菜单、切平面、场景隐藏、输入禁用、忙态和页面隐藏均立即隐藏整层、停止 rAF、清除子标签可见状态；DOM 层级低于 UI |
| 点击琴键与拖拽视角互不干扰 | 通过 | 捕获阶段截获琴键 pointerdown；真实键点击只发声，空白舞台左键旋转、滚轮缩放、右键平移；Raycaster 使用更新后的矩阵 |
| 自由视角不穿入模型且可恢复 | 通过 | distance/polar/azimuth/target 限制通过；滑块实时更新，锁定无惯性漂移，900 ms 平滑恢复；减少动态效果模式兼容 |
| 自定义演奏相机跨模式与刷新保持 | 通过 | 自由弹奏、识谱听曲和 3D→平面→3D 后恢复同一 eye/target；刷新后恢复；脚本 menu/orbit/top 不写入，主动恢复才清除存储 |
| 设置按键提示开关全局生效 | 通过 | 默认开启，关闭后 3D rAF 停止、平面标签延迟隐藏，顶部按钮同步；刷新恢复偏好，390×844 可见尺寸与布局通过 |
| 首页 BGM 符合自动播放与淡入淡出 | 通过 | 用户手势前无采样解码、无 BGM 调度；菜单淡入、弹奏淡出、返回菜单淡入；开关和后台停止调度通过 |
| 谱面收起不影响播放与输入 | 通过 | 按钮贴靠面板右上角，折叠后停在原处并翻为向下箭头；面板不可见但按钮仍可展开；示范时间继续推进，鼠标可按下/松开 C4；重新选曲自动展开 |
| 全局中文均有英文副行 | 通过 | 自动遍历静态中文文本节点，全部具有 `data-en`；可见双语标签的英文均为较小半透明字体；动态状态同步更新，本地导入文件名不强行翻译 |
| 全局中英双语上下居中 | 通过（Guide 正文例外） | 超过 80 个双语元素统一获得 `.bilingual-text`；普通 UI 中文/英文与最后一行居中，Guide 正文按操作列表左对齐，英文均为独立 block；`⋯` Popover 六项纵向居中 |
| 主标题图标与模式纯颜色反馈 | 通过 | 36px 金色图标对齐中文首行；模式按钮内容自适应宽度，中英内部居中；默认浅灰、hover 亮白、focus/active 暖金，0.3 秒颜色过渡，无装饰性 `::after` 下划线 |
| Home 三分法与右侧偏下主体 | 通过 | 真实 GLB 95,888 个投影顶点，centerX 68.0%、centerY 58.4%、宽度 45.5%；桌面/平板/竖屏水平/垂直离轴偏移 0.18/0.055、0.10/0.03、0.04/0，进入演奏归零 |
| Home 精确毛玻璃与字号层级 | 通过 | 背景 `rgba(20,20,20,0.3)`、blur 10px、金色 15% 边框、padding 40px；标题中文/英文 36/14px、600/400、0.2em；模式中文均 28px/500、英文均 12px 斜体 60% 白色；标题/模式间距 40/30px；右上 `5vw/10vh` 音叉版本 |
| Home 暖主光、冷轮廓与体积光 | 通过 | 顶光位置 `(0.2,10,-0.72)`、角度 `Math.PI/6`、稳定强度约 170（约为原 520 的 1/3）；前填光 30、Ambient 0.025、Hemisphere 0.09；冷 rim `#9db9dc` 约 118；稳定 Home AO 0.66、体积强度 0.95、density 0.5、absorption 0.09 |
| Home 钢琴焦点轻景深 | 通过 | 仅高档，焦点 `(0.2,2.05,-1.1)`、maxblur 0.0024、稳定 aperture 精确 0.0001、强度 0.38；开幕全程关闭，两侧前幕停稳后一帧才淡入；中低档与减少动态效果关闭 |
| Home 清漆环境反射 | 通过 | 本地暗色 CC0 HDRI 进入 `scene.environment`，程序化环境兜底；稳定 Home 环境强度乘 1.15、clearcoat 1、clearcoatRoughness 0.08、envMapIntensity 0.72；地板模糊倒影保持 0.085，黑色漆面保留冷色边缘高光 |
| 右下角使用说明入口与弹窗 | 通过 | 40 px 桌面边距、20 px 窄屏边距，问号图标与玻璃底不遮挡钢琴主体；原生模糊遮罩，Back/Escape/遮罩关闭，打开清音并暂停输入，关闭恢复 |
| Guide 四 Tab 与快捷抽屉 | 通过 | 四页一次只显示一页，点击与 ←/→/Home/End 导航通过；正文为居中 600px 左对齐内容列，标题/列表左边界误差 ≤1px，标签/中文首行基线误差 ≤1px；Keyboard 两张钢琴图各 10 白键 + 7 黑键，34 个映射与真实输入一致，Z/Q 均从 C 开始；390×844 两图纵向且无横向溢出；Quick Tips 在两模式可用，按钮/Escape/空白收起，关闭后键盘恢复，平面抽屉位于键床上方 |
| 主标题透明、极简且左上对齐 | 通过 | 透明背景、零边框、36px SVG 金色钢琴键图标；标题与玻璃菜单由 flex 列布局共用 `left:4vw` 与 40px 间距，390×844 边距 20px 且不重叠；标题中文/英文 36/14px，模式中文/英文 28/12px，英文均为本地衬线栈 |
| 窄屏设置无横向挤压 | 通过 | 设置项纵向排列，两个下拉框均位于弹窗内；560 px 以下下拉框字号降至 12 px，390×844 自动画质说明完整可见，弹窗 `scrollWidth` 无横向溢出 |
| 外壳近景与侧向环绕不透明 | 通过 | 5 个实体外壳网格均为不透明双面材质；开幕中间态和侧向环绕截图无琴弦误透出 |
| 白键前端无灰色横向断层 | 通过 | 局部法线分类替代高度阈值；前端侧面特写过渡自然 |
| 完整环绕不被红幕遮挡 | 通过 | 前幕尾端 ±12 m、后幕内缘 ±12.15 m、侧翼 ±13.8 m；2,880 条视线零遮挡 |
| 三档画质可运行、自动/手动切换生效 | 通过 | 高档/中档倒影、阴影和体积光开；低档倒影、阴影、AO、Bloom、DOF、体积 raymarch 关，仍保留 16 粒微光与弱光柱；受限设备起始并封顶低档，手动选择优先 |
| 真实延音踏板下压与回弹 | 通过 | 独立金色网格绕后铰链下压 6.5°，前端行程 >5 cm；Space/UI 同一 sustain 事件驱动；GLB 无独立制音器，未声称联动 |
| 静止全景手持呼吸 | 通过 | 仅稳定 menu/orbit，±6/4/3 mm 与 0.1° Roll；逐帧撤销旧偏移，无累积漂移；第十镜原有 ±1.5 cm Y 呼吸不变 |
| 首次引导与加载反馈 | 通过 | 双语状态、呼吸点、1 px 进度线和 ARIA；两条非阻塞 Tooltip 在桌面/390×844 视口内，操作或 14 秒消失并持久化 |
| 键盘发声延迟未因升级恶化 | 未完成前后对比 | 本轮测量完成，但没有升级前同硬件基线，不能宣称绝对无恶化 |

## 5. 音频与输入延迟测量

方法：在浏览器内派发 `KeyQ` 键盘事件，轮询 `window.__pianoQA.snapshot().audio.attacks`，每档 8 次，取中位数。轮询使用 `requestAnimationFrame`，因此结果是**浏览器事件到音频 attack 的近似值**，不是声卡输出或真实扬声器延迟。

| 画质 | 最新一轮 8 次样本中位数 |
| --- | --- |
| 高档 | 30.7 ms |
| 低档 | 8.2 ms |

最新一轮为全局无下划线交互清理后的独立视觉脚本重新测量，8 次/档样本已同步到 `verification/visual-qa-results.json`。此前隔离测量为高档 18.3 ms、低档 6.0 ms；同一浏览器 rAF 近似测量在宿主负载下出现明显波动，本轮 CSS 未改动音频或输入链路，但不能仅凭这些样本宣称性能改善或回退。测试期间 30 个本地采样解码完成、AudioContext 最终为 `running`、玩家攻击正常。结果文件保留 2 条 Chromium AudioContext autoplay warning；没有 console error，也未用合成音色替代失败采样。真实浏览器人工听感、实体键盘和端到端硬件延迟未测。

## 6. 性能观察

- Headless Chromium、1440×1200，此前隔离场景回归在自动低档测得约 **165.0 fps、p95 6.2 ms**；本轮与多个浏览器套件并行时测得 **107.2 fps、p95 42.4 ms**。读数说明宿主负载会显著影响无头浏览器结果，不能把任一轮作为独显 1080p 60 fps、集显/M1 45 fps 或低端设备 30 fps 的验收证据。
- 音频与输入逻辑未放入渲染循环；渲染卡顿仍由自动降档处理。

## 7. 资源与约束

- 未修改 `public/models/piano_keys.glb` 和 `public/models/keymap.json`。
- 未下载、转录或公开分发《发如雪》《One Last Kiss》《海阔天空》MIDI。
- 运行时请求全部为本地资源；新增木地板、夕阳天空盒/山脊/城市、深色石材贴图、红幕、环境墙、微光粒子、贴地雾和 BGM 和声均为本地程序化生成，BGM 不含外部音频文件。
- HDRI 为项目已有的 Poly Haven CC0 1K 资源；原钢琴模型保持原许可，未替换。
- 事件总线架构未重写；玩家/示范暖金、目标青绿、错误色规则未改变。
- V6 第一批未新增 npm 依赖；所有渲染、材质和 shader 均在本地生成，不请求外部运行时资源。十机位导播新增 `gsap@3.15.1` 作为直接依赖，仅用于本地相机时间线，不请求网络资源；旧 `@tweenjs/tween.js` 直接依赖已移除，但 `@types/three` 的开发依赖仍会间接安装它，源码没有 Tween.js 引用。
- M6 五线谱/简谱未开始。

## 8. 未测与已知限制

- 真实扬声器听感、实体键盘鬼键和端到端硬件延迟。
- Safari、Firefox、Edge；Headless Chromium 完整流程首次运行曾发生无应用错误的进程退出，原样重跑通过，但不能据此推断其他浏览器或长时间运行稳定。
- 独立显卡 1080p 60 fps、集成显卡/M1 45 fps、低端真实设备 30 fps。
- 连续快速敲击 88 键十分钟的压力/内存/热降频测试，以及真实用户研究。
- 实体 iOS/Android 的多点触控、浏览器自动播放策略和后台恢复；当前触屏结果仅来自 Chromium CDP 模拟。
- 微光粒子长时间连续闪烁的完整时间序列；当前验证着色器时间推进、静态截图和短时运行。
- 全部混合限角组合的物理碰撞复验。
- 3D 分包约 1,007 kB（gzip 约 295 kB），仍有 Vite >500 kB 提醒。
- V6 与本轮 Home 精确重构均未新增 npm 依赖；体积光为项目内兼容 shader，不能表述为已安装/集成 `three-good-godrays` 或 `postprocessing`。可选安装命令为 `npm install three-good-godrays` 与 `npm install postprocessing`，本轮未执行，也不建议直接叠加到当前 addon composer。
- 自定义相机持久化仅作用于 3D 演奏 `play` 机位；主菜单 `menu`、开场 `orbit` 和平面过渡 `top` 保留脚本构图，不把展示镜头替换成演奏镜头。
- 谱面自动半透明/自动折叠未实现；当前提供手动折叠，避免播放中面板自行消失。
- 本地 BGM 音频导入未实现；Guide 明确标注背景音乐为内置程序化音乐，导入 MIDI 仅用于乐谱。
- 3D 标签在 `orbit` 环绕机位隐藏；标签为 DOM 投影层，不参与 WebGL 深度遮挡，其他运镜下的遮挡关系未做完整审计。
- Chromium 在用户手势前创建音频上下文时保留 2 条 autoplay warning；点击后上下文、采样和 BGM 均正常，不是 console error。

## 9. 运行方式

```bash
npm install
npm run dev
npm run build
npm test
npm run test:browser
npm run test:experience
npm run test:score
npm run test:falling-notes
npm run test:scene
npm run test:camera-audio
npm run test:persistence
npm run test:cinematic
npm run test:focus
npm run test:lighting
npm run test:reverb
npm run test:replay
npm run test:piano-lamp
npm run test:immersion
npm run test:back
npm run verify:visual
npm run verify:assets
```

开发地址：`http://127.0.0.1:5173/`。

## 10. 人工测试步骤

1. 打开首页，确认用户点击前没有音乐；点击进入后菜单音乐在大约 1.5 秒内淡入。
2. 打开 `⋯`，关闭/开启“背景音乐”，确认约 2.2 秒淡出且关闭后不再调度；进入自由弹奏后音乐淡出，返回菜单后重新淡入。
3. 进入 3D 自由弹奏，确认默认机位能看到键顶、谱架和少量琴盖，字母位于键前端且不互相遮挡。
4. 点击真实琴键，确认只发声、相机不动；在空白处左键拖拽旋转、滚轮缩放、右键拖拽平移。
5. 打开“调整视角”，修改 Position/Target 滑块，关闭“允许调整视角”后拖拽确认机位锁定；点击琴键仍可发声。切到识谱听曲或平面再返回 3D，确认保持自定义机位；刷新并重新进入后仍保持。点击“恢复默认视角”，确认约 900 ms 内平滑回到 `(0.27,3.3,4.4)`，同时清除自定义存储。
6. 返回菜单、切换平面、切到其他浏览器标签，确认所有 3D 字母立即消失且不覆盖菜单；重新进入 3D 自由弹奏后按当前设置恢复显示或隐藏。
7. 在设置中关闭“显示按键提示”，确认 3D 与平面字母都消失且顶部“键位标签”同步为关；刷新后仍保持关闭。重新开启后恢复，390 px 宽度下开关和画质说明完整可见。
8. 点击开始后观察 6.4 s 开幕：前段猛拉、中段短暂卡顿、后段缓慢滑落并收稳；两侧边缘先后受力，细褶、加重下摆和流苏随拉动变化而非整片平移；菜单只在前幕完全收拢后出现。自动选低档时也应看到轻微回摆和鼓动。
9. 在高/中档观察舞台体积光：光柱应被钢琴和幕布截断，低档则只保留静态弱光柱；地板倒影应模糊且不明显，钢琴边缘保留受控漆面高光。
10. 手机浏览器重复第 4 步：单指点琴键发声，单指滑空白旋转，双指缩放/平移。当前自动验收仅覆盖 Chromium 触屏模拟，实机需人工确认。
11. 检查主菜单：标题无背景框，36px 金色钢琴键图标与中文首行对齐；标题中文 36px/600、英文 14px/400 且字距较宽，标题与玻璃菜单相隔 40px。两个模式中文均为 28px/500 宋体风格，英文均为 12px 衬线斜体与 60% 白色；模式间距 30px，默认浅灰、悬停亮白、聚焦/按下暖金，颜色平滑过渡且不显示下划线。桌面整组位于 `left:4vw`，390px 窄屏约 20px；右上音叉/版本位于 `top:10vh; right:5vw`，窄屏隐藏。钢琴应偏右偏下，顶部 30° 聚光形成更明显的明暗对比，暗角仅轻微虚化。
12. 打开 `⋯`，确认六项中英文均两行居中；打开设置、调整视角和关于与署名，确认所有双语容器上下居中且英文不再挤在中文右侧。在 390 px 宽度下确认设置下拉框完整可见、无横向滚动。
13. 点击右下角「使用说明 / Guide」，检查顶部 Keyboard、Camera、Modes & Scores、Audio 四个 Tab；用鼠标或方向键切换，确认每次只显示一页。四页标题与列表应共用左边界，标签贴近中文首行且与其基线对齐；Keyboard 两张钢琴图的字母应直接位于对应白/黑键上，Z 与 Q 都是各自音区最左侧的 C（Do），390px 宽度下两图改为纵向且不横向滚动。按住琴键时打开说明应释放音符，关闭后重新按键应恢复发声。进入自由弹奏或识谱听曲，点击右侧 `?` 打开 Quick Tips，检查音符、←/→ 八度和 Space 延音；再次点击、按 Escape 或点击空白处收起，随后直接按字母键确认演奏输入已恢复。切到平面模式时确认抽屉位于键床上方。
14. 观察菜单和演奏背景：暗红后墙、深藏青侧墙及后角返回墙应形成低亮度剧院包围感；金白微光缓慢上浮，经过光束时轻微增亮。确认菜单文字和两个模式按钮始终清晰可点，低档仍保留 16 粒微光。
15. 进入识谱听曲并播放「发如雪」：默认按四组十镜自动导播，镜长依次为 9、3.5、3、6、4、10、7、4、8、10 秒，以中远景为主。组内是直接硬切，镜内用 `sine.inOut` / `power2.inOut` 完成 Push-in/Pan/Dolly-out/45° Orbit；每组末尾有 0.1 秒黑场，左下显示当前 `G2 / S4`，完整循环 64.8 秒，3D 键位字母自动隐藏。
16. 示范播放中暂停：画面应完全冻结；继续后从原位置接着运动。打开菜单或设置、调整音量时，背景镜头应持续运动，关闭设置后从当前时间继续而不跳镜。切到跟弹或调整相机后应平滑恢复原演奏视角，标签恢复。
17. 运镜时在空白舞台滚轮或拖拽：应立即交还控制；随后暂停/续播不应重新启动运镜。返回曲库重新选择同一首曲目，或点击“重新示范”，才应再次自动进入运镜。
18. 关闭设置中的“电影运镜”，刷新并重新播放示范，确认仍保持手动；重新开启后立即恢复运镜。自由弹奏始终不自动运镜。
19. 打开声音与画质设置，依次选择静谧月色、赛博朋克、金色大厅，确认主聚光灯和体积光实时变色；自定义颜色、强度和光束宽度后刷新，确认仍保持。
20. 依次切换录音棚、大教堂、空旷山谷、音乐厅，确认设置说明中的衰减和预延迟同步变化，实际湿声分支交叉淡化；刷新后保持最后选择。主观音色需用真实耳机/扬声器确认。
21. 自由弹奏点击“录制”，弹几个不同力度和时值的音，再点击停止：应自动进入十镜电影回放，手动按键暂不发声；回放结束释放所有音符并恢复输入。再次点击“回放”应重复同一演奏，回放中再次点击录制按钮可停止；返回菜单后录制数据清空。

## 11. 识谱听曲 GSAP 十机位专项验收

### 实现内容

- `src/views/cinematicCamera.ts` 改为 `gsap.timeline({ paused: true, repeat: -1 })`；只使用 Scene3D 已有一个 `PerspectiveCamera`，不创建十个相机对象。
- 切点常量为 `GROUP_A_CUTS=[0,9]`、`GROUP_B_CUTS=[12.6,15.6,21.6]`、`GROUP_C_CUTS=[25.7,35.7,42.7]`、`GROUP_D_CUTS=[46.8,54.8]`。严格按十镜给定时长排布，含三处 0.1 秒组间黑场，总计 64.8 秒。
- 每镜切点用 `.set()` 直接写 `position`/目标/FOV/Roll，组内不做飞行或坐标混合；长镜用 `sine.inOut`，短镜 Push-in 用 `power2.inOut`，镜内运动 2.7–10 秒。
- 相机应用顺序为 `position.set()` → `lookAt()` → 可选 `rotateZ()`。第七镜为半径 5 米、真实 45° 圆弧 Orbit；第十镜仅额外叠加 ±1.5 cm Y 轴正弦呼吸，不产生横向或纵向平移。
- 启动时向控制台打印十镜的 `position`、`lookAt`、结束坐标、时长与缓动；左下角显示半透明 `G1 / S1` 格式状态。
- 识谱听曲 3D 示范默认启用，自由弹奏和跟弹不启用；设置 Switch 默认开启，`piano.cinematicCamera` 持久化，触控宽 ≥44 px。
- 播放暂停冻结时间线，续播从原处继续；设置、菜单、说明和音量等普通 HTML UI 交互不暂停或重启导播。跟弹、切平面、离房、过渡忙态和减少动态效果退出或不启动；只有实际画布拖拽/滚轮与主动相机调整会交还控制。
- 空白拖拽超过 6 px、滚轮、相机 preset 会交还控制，并在 1.2 秒内用 GSAP 平滑恢复自定义/默认机位；Position/Target 滑块立即恢复。导播不写入 `piano.camera.play.v1`。
- 手动接管后暂停/续播不恢复导播；只有新选曲、重新示范或示范结束后再次播放才清除接管。3D 键位标签临时隐藏但不修改偏好。
- 移除 `@tweenjs/tween.js` 直接依赖；它仍作为 `@types/three` 的开发依赖间接存在，项目源码没有 Tween.js 引用。

### 十镜初始坐标与切点

| 组/镜 | id | 切点 | position / eye | lookAt / target | 镜长 |
| --- | --- | ---: | --- | --- | ---: |
| G1/S1 | `stage-high-establish` | 0.0 s | `(6.4,5.8,8.6)` | `(0,1.35,-1)` | 9.0 s |
| G1/S2 | `stage-side-pan` | 9.0 s | `(5.9,2.75,2.8)` | `(0,1.65,-0.25)` | 3.5 s |
| G2/S3 | `keys-macro-push` | 12.6 s | `(0.92,2.18,1.6)` | `(0.72,1.78,0.3)` | 3.0 s |
| G2/S4 | `strings-mechanical-pan` | 15.6 s | `(1.9,3.15,-0.65)` | `(0,2.05,-1.45)` | 6.0 s |
| G2/S5 | `player-three-quarter-pull` | 21.6 s | `(3.7,2.65,3.15)` | `(0,1.8,0.1)` | 4.0 s |
| G3/S6 | `stage-front-dolly-out` | 25.7 s | `(0.15,2.9,7.3)` | `(0,1.5,-0.9)` | 10.0 s |
| G3/S7 | `stage-left-orbit` | 35.7 s | `(-3.5355,2.7,3.5355)` | `(0,1.72,0)` | 7.0 s |
| G3/S8 | `keys-rear-push` | 42.7 s | `(0.1,3.55,-4.8)` | `(0.1,1.72,0.3)` | 4.0 s |
| G4/S9 | `stage-right-drift` | 46.8 s | `(5.4,3.1,4.9)` | `(0,1.55,-0.55)` | 8.0 s |
| G4/S10 | `stage-high-breath` | 54.8 s | `(0.18,9.5,5)` | `(0.1,1.35,-0.8)` | 10.0 s |

结束坐标、FOV、Roll 和全部缓动参数见 `docs/look-dev.md` 第 8 节。每镜都在 `CINEMATIC_SHOTS` 中独立定义，修改某一镜不要求改动其他镜逻辑。首轮第八镜后视采样过近、琴弦遮挡键盘，已后移并抬高后重新截图；第四镜原起点位于 `piano_body` 内，已按第 36 节改为从开放侧上方进入并停在安全距离。十镜现在同时验证真实模型投影、第四镜 9 射线全程间隙和第五镜安全距离。

### 专项截图与结果

1. [电影运镜设置：默认开启、四组十镜说明与 44px Switch](verification/director-01-setting.png)
2. [G1/S1 剧院高处远景，缓慢下移推近](verification/director-02-stage-high-establish.png)
3. [G1/S2 侧面中景，从右向左 Pan](verification/director-03-stage-side-pan.png)
4. [G2/S3 黑白键极近景快速 Push-in](verification/director-04-keys-macro-push.png)
5. [G2/S4 金色琴弦与音板缓慢 Pan](verification/director-05-strings-mechanical-pan.png)
6. [G2/S5 侧面 45° 琴键与谱架 Pull-out](verification/director-06-player-three-quarter-pull.png)
7. [G3/S6 正前方大远景 Dolly-out](verification/director-07-stage-front-dolly-out.png)
8. [G3/S7 左前方 5 米半径、45° 圆弧环绕](verification/director-08-stage-left-orbit.png)
9. [G3/S8 钢琴后方尾部向键盘推进](verification/director-09-keys-rear-push.png)
10. [G4/S9 舞台右侧全景极缓慢 Pan](verification/director-10-stage-right-drift.png)
11. [G4/S10 最高处远景与 ±1.5 cm Y 轴呼吸](verification/director-11-stage-high-breath.png)
12. [组尾 100 ms 黑场，导航与调试状态仍可见](verification/director-12-blackout.png)

## 12. DIY 互动玩法专项验收

本轮新增三项功能，全部使用已有 Three.js、Tone.js、GSAP、Vite 与 Playwright，**没有新增或安装依赖**。

### 12.1 互动舞台灯光

- 设置提供影棚默认、静谧月色、赛博朋克、金色大厅、夕阳斜照五组预设，以及自定义颜色、0.2–1.8 强度倍率和 12–55° 光束宽度。
- 主 SpotLight、体积光颜色和光锥几何实时同步；手动修改进入 `custom`，归一化后写入 `piano.lighting` 并在刷新后恢复。
- 新增古典剧院、夕阳余晖、赛博朋克三套全场景主题，统一插值灯光、雾、背景、地板、反射、粒子和后期；固定 1.5 秒，快速改切从当前状态继续，主题写入 `piano.sceneTheme`。背景与地板均为本地程序化低多边形/纹理，不下载资源、不销毁重建。
- 夕阳余晖已推翻旧粉色反光板与木质甲板：改为球形渐变晚霞、三层山脊、远景城市与暖窗，80×80 m 深色粗糙石材/柏油 PBR（256² color/normal/roughness/AO）、0.11 m 贴地暖雾、低角度斜光与体积地面薄雾；完成态隐藏木地板并转为不透明写深度，修复板缝透出。
- 全局渲染使用 ACES Filmic、基础曝光 0.72、高质量抗锯齿、GTAO、SMAA 和按主题着色的 FogExp2；该轮没有增加投影灯，只有中央主光投影（后续谱架灯变更见第 27 节）；没有修改 GLB/keymap、音频或输入链路。

截图：[默认影棚](verification/lighting-01-studio.png)、[静谧月色](verification/lighting-02-moonlight.png)、[自定义绿色聚光](verification/lighting-03-custom.png)、[390×844 设置](verification/lighting-04-mobile.png)、[夕阳余晖重做](verification/theme-02-sunset.png)。

### 12.2 四空间卷积混响

- 录音棚、大教堂、空旷山谷、音乐厅四档，默认音乐厅；旧 `room` 值迁移为 `studio`。
- 四路 `Convolver + WetGain` 并行，切换只做 0.25 秒湿声交叉淡化，不重新生成 IR。立体声脉冲在本地确定性生成，包含预延迟、指数衰减、扩散和早期反射，无外部音频资源。
- 选择写入 `piano.reverb`；主观音色、真实耳机/扬声器听感未测。

截图：[默认音乐厅](verification/reverb-01-hall.png)、[空旷山谷](verification/reverb-02-valley.png)、[390×844 四选项](verification/reverb-03-mobile.png)。

### 12.3 专属电影级回放

- 自由弹奏 HUD 增加录制/回放；记录非 autoplay 音符的 MIDI、相对时间、力度和 note-on/note-off。停止时关闭余音并增加 1.2 秒尾音。
- 停止录制自动进入回放：锁定手动输入、切到 3D 演奏机位并强制启用既有十镜导播；回放事件以 `source: 'autoplay'` 发回 EventBus，不会递归录制。
- 自然结束、手动停止、panic 和离房均释放音符；自然结束恢复此前输入状态，可再次回放。录制数据只在页面内存，不上传、不持久化，离房清空。

截图：[录制状态](verification/replay-01-recording.png)、[十镜电影回放](verification/replay-02-cinematic.png)、[390×844 录制控件](verification/replay-03-mobile.png)。

### 12.4 最终验证

- 单元测试：14 文件 / 351 项通过。
- 专项浏览器：灯光 6/6、场景主题 13/13、混响 5/5、回放 5/5；均无 console error。
- 既有回归：全流程 31、曲库 12、电影导播 28、对焦 7、场景 16、基础音频/输入 15、相机音频 12、持久化 9、返回按钮 13、视觉 23 项通过。
- `npm run build` 通过；只有既有 3D 分包 >500 kB 提醒。
- 最新视觉脚本事件到音频 attack 近似中位数为高档 18.7 ms、低档 6.0 ms，仍只是无头 Chromium 的 rAF 测量，不是硬件端到端延迟。
- 未测：真实设备听感、实体键盘/手机、真实 GPU、Safari/Firefox/Edge；本轮没有上传或公开发布用户 MIDI。
13. [390×844 运镜画面与左下状态](verification/director-13-mobile.png)
14. [390×844 电影运镜设置](verification/director-14-settings-mobile.png)

十镜总览：[cinematic-contact-sheet.jpg](verification/cinematic-contact-sheet.jpg)。十张机位图及设置/黑场/窄屏图均逐张目视检查；自动化额外读取真实模型 95,888 个投影顶点，确认每镜构图非空。完整结果保存在 `verification/cinematic-results.json`。

### 回归结论

- `npm test`：13 文件、344 项通过，含导播控制器与 Scene3D 接入测试。
- `npm run test:cinematic`：28 项通过、11 张截图、0 console error；包含十镜坐标/构图、硬切、黑场、非线性缓动、5 米 45° Orbit、±1.5 cm 呼吸、接管/恢复、持久化、窄屏与纯本地资源。新增验证菜单打开、设置打开、音量调整和关闭设置时 `elapsedMs` 与相机坐标持续前进，关闭后不跳镜；实际画布滚轮仍会交还控制。用户手势前 Chromium AudioContext autoplay warning 属于既有提示，点击后正常。
- `npm run typecheck` / `npm run build`：通过；仅有既有 Vite >500 kB 分包提醒。
- `npm run verify:assets`：30 个采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未修改，88 键节点完整。
- 核心浏览器 15 项、全流程 31 项、场景 16 项、曲谱 11 项、相机/音频 12 项、偏好 9 项、BackButton 13 项、视觉 23 项、对焦 7 项通过。
- 未测：真实扬声器听感、实体键盘、实体手机、真实 GPU、Safari/Firefox/Edge、长时间压力与十镜对真实幕布的全线碰撞。第一次接管拖拽只退出并开始恢复，OrbitControls 在恢复完成后才接受后续拖拽。

## 12. Home 过曝光效柔化专项验收

问题根因是主聚光、体积散射、additive 微尘、Bloom、环境反射、暖色分级与曝光共同叠加，不是单一 SpotLight 参数错误。最终保留剧院氛围和清漆边缘高光，但移除钢琴前方的浑白雾面。

| 参数 | 调整前 | 最终 |
| --- | --- | --- |
| SpotLight | 稳定 Home 520，演奏 420 | 稳定 Home 170，演奏 280；位置、30° 锥角、penumbra 0.88、decay 2 不变 |
| Home 填光/环境 | 前填光 46，Ambient 0.045，Hemisphere 0.14 | 前填光 30，Ambient 0.025，Hemisphere 0.09，Cool/Warm Fill 0.055/0.045 |
| 体积光 | Home 2.1，演奏 1，隐式高密度/低吸收 | Home 0.95，演奏 0.77；density 0.5、absorption 0.09、散射系数 0.055，高/中仍为 14/7 步 |
| Bloom | threshold 1.1，Home 0.043/0.033，radius 0.45 | threshold 1.35，高/中基础 strength 0.018/0.012，稳定 Home 0.0162/0.0108，radius 0.32 |
| 微光粒子 | 高/中/低 320/180/96 | 64/32/16；点尺寸上限 2.2 px、片元 alpha 系数 0.08，保留上浮和光束内轻微增亮 |
| 雾与背景 | `#0B0605`，density 0.012 | `#080506`，density 0.006；背景 `#040304` |
| 曝光/分级 | 全局 0.75，warmth 0.18，saturation 1，contrast 1.06 | 演奏 0.72、稳定 Home 0.65；warmth 0.12，saturation 0.9，contrast 1.12 |
| Home 景深/反射 | maxblur 0.0032，环境强度乘 1.35 | maxblur 0.0024，环境强度乘 1.15；Bokeh aperture 保持精确 0.0001，clearcoat 1 / roughness 0.08 不变 |

最终截图已逐张目视检查：

1. [Home 桌面：深色背景、钢琴与 UI 分离](verification/home-cinematic-desktop.png)
2. [Home 390×844：菜单清晰、无横向溢出](verification/home-cinematic-mobile.png)
3. [演奏全景：键盘与琴体保持可读](verification/v2-v5-03-play.png)
4. [地板特写：反射不过强、暗部有层次](verification/v2-v5-04-floor.png)
5. [黑色烤漆特写：清漆边缘高光与琴体分离](verification/v2-v5-05-lacquer.png)

回归结果：`npm test` 9 文件/318 项、typecheck、build、浏览器 15 项、全流程 31 项、场景 16 项、曲谱 11 项、相机/音频 12 项、偏好 9 项、BackButton 12 项、电影运镜 25 项、视觉 22 项和资源 30 采样校验全部通过；无 console error。视觉脚本对 Home 曝光使用 0.005 容差，避免把菜单刚出现时的平滑过渡误判为最终稳定值；Quick Tips 移动端边界检查也改为等待展开动画结束后再量取。真实 GPU、HDR/显示器校准、Safari/Firefox/Edge、实体手机与扬声器仍未测。

## 13. 全局 BackButton 专项验收（历史方案，已被第 16 节替代）

针对“返回箭头太小、浅色背景上不可见”的问题，采用静态 DOM 的全局 `.back-button` 类，而不是引入新的组件框架。九个入口为自由弹奏返回菜单、More Menu、Quick Tips、识谱曲库、识谱学习页、设置、调整视角、关于与署名、使用说明；全部保留真实 `<button>`、双语 `aria-label`、原有关闭行为和焦点恢复。

| 属性 | 最终值 |
| --- | --- |
| 图标/文字 | 24×24 px SVG 箭头；中文 12 px，英文 10 px；中英文在标签内部居中 |
| 背景/边框/圆角 | `rgba(0,0,0,.4)`；`rgba(230,181,102,.22)` 细金边；8 px |
| 毛玻璃/尺寸 | `backdrop-filter: blur(8px)`；padding `8px 14px`；最小高度 48 px |
| 悬停/点击 | 悬停背景提亮、文字亮白、暖金边框与 18 px 微弱金色光晕、上移 1 px；点击背景加深、文字暖金、下沉 1 px 并缩放 0.99 |
| 键盘焦点 | 暖金文字与 `0 0 10px rgba(230,181,102,.18)` 微光，无下划线 |
| 定位 | 页面/容器左上角；More/Quick Tips/弹窗 Header 左对齐；识谱学习页下移谱面面板，按钮与面板不重叠 |
| 窄屏 | ≤560 px 时 padding `8px 10px`、英文 9 px、页面左边距 20 px；390×844 无横向溢出 |

九张截图已逐张目视检查：

1. [自由弹奏桌面返回区](verification/back-button-01-free-desktop.png)
2. [More Menu 返回区](verification/back-button-02-more-desktop.png)
3. [Guide 桌面返回区](verification/back-button-03-guide-desktop.png)
4. [设置桌面返回区](verification/back-button-04-settings-desktop.png)
5. [Quick Tips 桌面返回区](verification/back-button-05-quick-tips-desktop.png)
6. [识谱听曲桌面返回区与下移后的谱面](verification/back-button-06-score-desktop.png)
7. [Guide 390×844](verification/back-button-07-guide-mobile.png)
8. [设置 390×844](verification/back-button-08-settings-mobile.png)
9. [识谱听曲 390×844](verification/back-button-09-score-mobile.png)

`npm run test:back` 最终 12 项通过、0 console error、无远程运行资源，完整记录见 `verification/back-button-results.json`。同时重跑单元 318 项、浏览器 15 项、全流程 31 项、场景 16 项、曲谱 11 项、相机/音频 12 项、偏好 9 项、BackButton 12 项、电影运镜 25 项、视觉 22 项与资源 30 采样校验。BackButton 中英文仍遵循全局双语居中规则，Guide 正文继续保留左对齐例外。真实触屏设备、Safari/Firefox/Edge、真实 GPU 与显示器未测。

## 14. 全局无下划线交互专项验收

本轮搜索并清理全站 CSS 中按钮、链接、菜单与 Guide Tab 在 hover、active、focus 和 selected 状态下的 `text-decoration`、`border-bottom` 与装饰性下划线 `::after`。Home 模式菜单、Guide 四页签、More Menu、Quick Tips、曲目、播放/跟弹控制和谱面折叠按钮统一使用颜色反馈；Play/Follow 的 `aria-pressed` 与金色选中样式同步。

| 状态 | 最终反馈 |
| --- | --- |
| 默认 | `rgba(244,237,225,.68)` 半透明白/浅灰 |
| Hover | `#f4ede1` 亮白；保留各组件原有轻微位移/提亮 |
| Active / selected | `#e6b566` 主题暖金 |
| Focus | 暖金文字与 `0 0 10px rgba(230,181,102,.18)` 微光，不使用下划线 |
| 过渡 | 普通按钮/链接 `transition: color 0.3s ease`，同步光晕过渡 |
| Guide 选中 Tab | 暖金、`font-weight:700`、`rgba(230,181,102,.065)` 极淡背景；无底部边框和 `::after` 指示线 |

无下划线任务当时保留的非交互线条包括下拉框底部边界、操作行分隔线、Guide 按钮实体边框、双语 `[data-en]::after` 英文副行，以及谱面折叠按钮的 CSS 箭头；BackButton 的早期实体边框与玻璃底已在第 16 节移除。钢琴键继续作为乐器控件保留 90 ms 状态响应和物理轮廓焦点提示，不纳入普通按钮颜色过渡。

新增 CSSOM 审计遍历全部样式规则（含嵌套规则），拒绝交互状态的非 `none` 文字装饰、非 `none` 底部边框和空装饰 `::after`；同时检查可见 `button:not(.piano-key), a` 的计算样式、0.3 秒颜色过渡和 Home 四种状态颜色。Guide 专项等待过渡结束后验证选中颜色/700 字重/极淡背景，并逐页检查 390×844 边界。

专项截图已逐张目视检查：

1. [Home 模式悬停：亮白文字、无下划线](verification/interaction-menu-hover.png)
2. [Home 模式按下：暖金文字、无下划线](verification/interaction-menu-active.png)
3. [Home 模式键盘聚焦：暖金微光、无下划线](verification/interaction-menu-focus.png)
4. [Guide 选中 Tab：加粗、暖金与极淡背景](verification/interaction-guide-tab-selected.png)
5. [Guide Tab 悬停：亮白文字、无指示线](verification/interaction-guide-tab-hover.png)
6. [390×844 Guide Tab：选中态清晰且无横向溢出](verification/interaction-guide-tab-mobile.png)
7. [BackButton 桌面：当前为纯文字、无边框底色](verification/back-button-02-more-desktop.png)
8. [390×844 谱面控制：折叠按钮无焦点下划线](verification/milestone-5-study-mobile.png)

回归结果：typecheck、build、318 项单元测试、15 项核心浏览器、31 项全流程、16 项场景、11 项曲谱、12 项相机/音频、9 项偏好、12 项 BackButton、25 项电影运镜、22 项视觉与 30 采样资源校验全部通过；正常流程 0 console error。场景/音频/视觉脚本仅保留既有 Chromium 用户手势前 autoplay warning。未修改受保护 GLB/keymap，未下载、转录或公开分发用户 MIDI；真实设备、实体键盘/扬声器、Safari/Firefox/Edge 与真实 GPU 仍未测。

## 15. 四个弹窗隔离磨砂玻璃专项验收

仅对声音与画质 `#settings-dialog`、相机 `#camera-dialog`、关于与致谢 `#credits-dialog`、玩家指南 `#guide-dialog` 的根容器添加 `.glass-panel`。共享 `.text-dialog` 保留布局与文字，不再承担旧深色实底；Home、普通按钮、Quick Tips、BackButton 与谱面面板均未套用该类。

| 项目 | 实现 |
| --- | --- |
| 背景 | `rgba(60,25,25,.45)` 深红棕半透明 |
| 磨砂 | 标准与 WebKit `backdrop-filter: blur(16px)` |
| 边缘 | `1px solid rgba(255,255,255,.15)`、圆角 `16px` |
| 高光/投影 | `inset 0 1px 0 rgba(255,255,255,.2)`、`0 10px 40px rgba(0,0,0,.5)` |
| 层级 | `z-index:40`，并保留原生 dialog top layer |
| 遮罩 | `.glass-panel::backdrop` 单独降至 `rgba(3,5,10,.38)` + `blur(3px)`，舞台仍可辨认 |
| 动画 | Guide 原有进入/退出关键帧不变；320ms 逐帧采样模糊值始终为 `blur(16px)` |

`test:back` 增至 13 项，新增四目标精确类名集合、服务 CSS 的 WebKit 声明、背景/模糊/边框/圆角/双层阴影/层级/遮罩计算样式，以及四窗桌面和 Guide/设置 390×844 的视口边界与横向溢出检查。新增 1px 边框后，Guide BackButton 相对弹窗左/上内边距为 35/29px，测试按真实几何更新。相机/音频套件在关闭弹窗后等待原生 `close` 事件，再检查控制恢复，消除异步关闭时序造成的假失败。

专项截图已逐张目视检查：

1. [相机：舞台与琴键透出，滑块读数清晰](verification/glass-camera-desktop.png)
2. [声音与画质：暖金开关和下拉框保持可读](verification/glass-settings-desktop.png)
3. [关于与致谢：长内容可滚动，署名链接清晰](verification/glass-credits-desktop.png)
4. [玩家指南：键盘图与 Tab 不受玻璃背景干扰](verification/glass-guide-desktop.png)
5. [玩家指南 390×844：完整边界与窄屏排版](verification/glass-guide-mobile.png)
6. [声音与画质 390×844：控件未溢出](verification/glass-settings-mobile.png)

玻璃专项回归通过 typecheck、build、318 项单元、15 项核心浏览器、31 项全流程、12 项相机/音频、13 项 BackButton、22 项视觉和 30 采样资源校验；正常流程 0 console error。构建产物 `index.html` 38.81 kB、CSS 41.50 kB，仅有既有 3D 分包体积提醒。视觉脚本高/低档延迟近似中位数 31.7 / 17.8 ms 受当前宿主负载影响，音频链路未改，不宣称改善或回退。受保护 GLB/keymap 与用户 MIDI 未修改；实体设备、真实键盘/扬声器、Safari/Firefox/Edge 与真实 GPU 仍未测。

## 16. 全局 BackButton 纯文字化最终验收

九个 `.back-button` 已统一为透明纯文字，早期玻璃底、金边、8 px 圆角、盒投影和 8 px 背景模糊全部移除。共享结构只保留 24 px 箭头与 12/10 px 双语标签，`padding:10px 0`、图文间距 10 px、`align-items:flex-start` 和箭头 `margin-top:-5px` 让箭头对齐中文首行，按钮仍保持至少 48 px 高度。默认半透明白，悬停/按下暖金；交互不使用下划线、背景块、位移或缩放，仅保留微弱黑色 `text-shadow`，键盘焦点再叠加暖金微光。

| 检查 | 结果 |
| --- | --- |
| 九入口统一样式 | 通过；透明背景、零边框/圆角/盒投影/模糊、零左右内边距、双语标签与 24 px 图标 |
| 默认/悬停/按下/焦点 | 通过；More 默认浅灰白、hover/active 暖金，Guide 焦点同时保留黑阴影与暖金微光 |
| 箭头与文字对齐 | 通过；24 px 图标，图标顶边比中文首行高 5 px，中英文副行居中 |
| 关闭与恢复 | 通过；More、Guide、Credits、Settings、Camera、Quick Tips、自由弹奏、识谱曲库/学习页和焦点/输入恢复 |
| 四个玻璃弹窗隔离 | 通过；`.glass-panel` 仍只作用于四个目标 dialog，BackButton 不套用玻璃类 |
| 1440×1000 / 390×844 | 通过；返回区在视口内，识谱按钮不与谱面重叠，无横向溢出 |
| 本地资源与控制台 | 通过；0 console error、无远程运行资源；仅既有用户手势前 autoplay warning |

默认、悬停及九张桌面/窄屏截图已逐张目视检查：

1. [More 默认：半透明白文字与箭头](verification/back-button-text-default.png)
2. [More 悬停：仅文字与箭头变暖金](verification/back-button-text-hover.png)
3. [自由弹奏左上返回](verification/back-button-01-free-desktop.png)
4. [More Menu](verification/back-button-02-more-desktop.png)
5. [Guide 桌面](verification/back-button-03-guide-desktop.png)
6. [设置桌面](verification/back-button-04-settings-desktop.png)
7. [Quick Tips](verification/back-button-05-quick-tips-desktop.png)
8. [识谱听曲桌面](verification/back-button-06-score-desktop.png)
9. [Guide 390×844](verification/back-button-07-guide-mobile.png)
10. [设置 390×844](verification/back-button-08-settings-mobile.png)
11. [识谱听曲 390×844](verification/back-button-09-score-mobile.png)

最新回归通过 typecheck、build、318 项单元/集成、15 项核心浏览器、31 项全流程、12 项相机/音频、11 项曲谱、13 项 BackButton、22 项视觉与 30 采样资源校验；完整专项记录见 `verification/back-button-results.json`。生产构建 `index.html` 38.81 kB（gzip 9.94 kB）、CSS 40.96 kB（gzip 8.88 kB）、主 JS 344.74 kB（gzip 93.30 kB）、3D 分包 940.16 kB（gzip 275.25 kB），仅有既有 >500 kB 分包提醒。视觉脚本高/低档近似延迟中位数为 17.6 / 17.2 ms，仅代表本次无头 Chromium 宿主，音频链路未改，不宣称改善或回退。GLB/keymap 未修改，用户 MIDI 未下载、转录或公开分发；实体手机、真实键盘/扬声器、Safari/Firefox/Edge、真实 GPU 与显示器仍未测。

## 17. Studio Lighting 多光源与环境反射验收

`src/scene/lights.ts` 由单一顶部主光和旧前侧补光方案升级为完整影棚灯组。中央 `#FFD9A8` 主光保留，penumbra 从 0.88 提至 1，基础强度 280→260、稳定 Home 170→160；VSM 阴影半径 4、blurSamples 8、bias -0.00008、normalBias 0.018。左右顶部轮廓光从 `(-3.6,8,-3.2)` / `(3.6,8,-3.2)` 斜照琴盖与侧边，25°、penumbra 0.92、distance 22、decay 2；左/右颜色为 `#B7C8E2` / `#9DB9DC`，基础强度 72/88，Home 90/110。

左前/右前低位 PointLight 位于 `(-3.4,1.45,3.6)` / `(3.4,1.45,3.6)`，颜色 `#B9C9DF` / `#C6D4E5`，强度 16/20，Home 12/15，distance 9、decay 2。暖色地面反弹光 `#FFD39A` 位于 `(0,0.22,-0.15)`，强度 4.5、Home 3.7，distance 6、decay 2。Ambient/Hemisphere 基础值同步降至 0.06/0.20，避免辅灯把黑漆抬成灰黑。

| 检查 | 结果 |
| --- | --- |
| 柔化主光 | 通过；中央位置不变，penumbra 1，强度降低，呼吸仍为 ±1.2% |
| 左右顶部轮廓光 | 通过；两个真实 SpotLight 位于左右上方，右灯略强，均不投影 |
| 低位冷色补光 | 通过；两个真实 PointLight 位于舞台前侧低处，强度远低于主光 |
| 地面反弹光 | 通过；暖色 PointLight 位于地面附近，强度低于补光 |
| 本地 HDRI | 通过；复用 Poly Haven CC0 `brown_photostudio_01_1k.hdr`，`scene.environment` 加载后启用，程序化环境仅兜底 |
| 漆面反射 | 通过；clearcoat 1 / roughness 0.08，envMapIntensity 由 0.72 小幅提至 0.95；特写仍保持深色 |
| 阴影策略 | 该轮通过；高/中仅主灯投影，低档关闭全部投影；三档辅灯投影数均为 0。后续谱架灯作为第二投影模块另见第 27 节 |
| 光轴一致性 | 通过；体积光与微尘使用主灯相同原点/目标 |
| 三档画质 | 通过；轮廓光、补光、反弹光均按档位降低，低档主灯阴影关闭 |
| 资源与架构 | 通过；无新增素材或依赖，未改 GLB/keymap、音频链路和事件总线 |

目视检查截图：

1. [Studio Lighting Home](verification/studio-lighting-home.png)
2. [Home 桌面电影构图](verification/home-cinematic-desktop.png)
3. [Home 390×844](verification/home-cinematic-mobile.png)
4. [演奏视角](verification/v2-v5-03-play.png)
5. [黑漆与琴键特写](verification/v2-v5-05-lacquer.png)

黑漆保持深色，顶部与侧边高光更清晰，白键没有过曝，暗部没有因补光变成灰黑，地面反弹光未形成明显灯点。`verify:visual` 增至 23 项并全部通过；正常流程 0 console error，无远程运行资源，仅既有用户手势前 Chromium autoplay warning。

完整回归通过 typecheck、build、318 项单元/集成、15 项核心浏览器、31 项全流程、16 项场景、12 项相机/音频、11 项曲谱、13 项 BackButton、25 项电影运镜、23 项视觉与 30 采样资源校验。首次高并发运行有一项电影运镜单测超过 5 秒、全流程加载等待超过 5 秒；隔离重跑分别为 318/318 和 31/31 通过，未放宽超时或修改产品逻辑。最终生产构建 `index.html` 38.81 kB（gzip 9.94 kB）、CSS 40.96 kB（gzip 8.88 kB）、主 JS 344.74 kB（gzip 93.30 kB）、3D 分包 941.33 kB（gzip 275.61 kB），仅保留既有 >500 kB 分包提醒。视觉脚本最终高/低档浏览器事件到音频 attack 近似中位数为 12.3 / 6.4 ms；仅代表本次无头 Chromium 宿主，不宣称相对前轮改善或回退。资源校验 30 采样、2,012,677 字节、SHA-256 全通过，88 键节点，GLB/keymap 未修改；用户 MIDI 未下载、转录或公开分发。实体手机、真实键盘/扬声器、Safari/Firefox/Edge、真实 GPU 与显示器仍未测。

## 18. 十镜独立景深与第九镜运动模糊验收

`src/views/cinematicCamera.ts` 为十个 Shot 增加 `focusDistance`、`aperture`、`maxBlur` 及可选末值。参数由 GSAP Timeline 在硬切点 `.set()`、镜内 `.to()` 插值，与位置、目标、FOV、Roll 共用确定性时间线；`src/views/scene3d.ts` 每帧读取快照并实时写入 `BokehPass.uniforms`。`focusDistance` 使用当前相机视空间深度（米），`aperture` 使用 BokehPass 无量纲系数，不是物理 f-stop。导播模式 amount 固定为 1，避免全局 `dofAmount` 二次缩放；Home、过渡和手动相机行为保持不变。

| Shot | 景深处理 | focusDistance 起 → 末（m） | aperture 起 → 末 | maxBlur 起 → 末 |
| --- | --- | --- | --- | --- |
| 1 | 高位远景，近似全景深 | 12.366 → 10.676 | 0.00002 → 0.00002 | 0.001 → 0.001 |
| 2 | 琴头至琴尾动态跟焦，背景轻虚化 | 6.136 → 5.774 | 0.0016 → 0.0016 | 0.006 → 0.006 |
| 3 | 琴键极浅景深，琴盖/背景强虚化 | 1.429 → 0.832 | 0.008 → 0.008 | 0.012 → 0.012 |
| 4 | 金色琴弦微距，前景琴盖柔化 | 1.928 → 1.309 | 0.005 → 0.005 | 0.009 → 0.009 |
| 5 | 谱架向键盘焦点转移 | 5.153 → 5.853 | 0.002 → 0.002 | 0.007 → 0.007 |
| 6 | 正面全景，无/极低模糊 | 8.320 → 13.006 | 0.00002 → 0.00002 | 0.001 → 0.001 |
| 7 | 钢琴侧面中景深，幕布柔光 | 4.415 → 4.210 | 0.0016 → 0.0016 | 0.005 → 0.005 |
| 8 | 远处键盘对焦，近景琴尾/琴弦强虚化 | 5.418 → 4.564 | 0.0055 → 0.0055 | 0.010 → 0.010 |
| 9 | Logo 对焦，播放时轻微动态模糊 | 7.827 → 6.723 | 0.0014 → 0.0014 | 0.005 → 0.005 |
| 10 | 极长远景，柔和收束后定格 | 9.708 → 9.708 | 0.0006 → 0.0004 | 0.0035 → 0.003 |

第九镜使用 `src/scene/post.ts` 的 `StageMotionBlurShader` 实现真实相机速度拖尾：深度还原世界坐标、上一帧 view-projection 重投影、屏幕速度上限 0.004 UV、五次尾迹采样及深度差权重。仅该镜在播放时设 `motionBlur: 2.2`，其他镜为 0；暂停、切镜和画质变化不会积累旧矩阵。后期顺序为 `Render → Volumetric → Bokeh → MotionBlur → GTAO → Bloom → SMAA → Output → Grade`。景深和运动模糊均只在高档启用，中/低档关闭；退出导播时沿用最后一镜模糊上限做 1.2 秒恢复淡出，不写入相机持久化设置。

| 检查 | 结果 |
| --- | --- |
| 十镜参数完整性 | 通过；focusDistance 均为有限正值，aperture/maxBlur 合法 |
| 景深层次 | 通过；1/6 近似全景深，3 极浅，8 前景强虚化，10 柔和收束 |
| GSAP 硬切与插值 | 通过；十镜切点同步换参，2/5 镜完成真实焦点转移 |
| 渲染循环应用 | 通过；浏览器逐镜核对 `scene.post` 与控制器快照一致 |
| 第九镜运动模糊 | 通过；仅高档播放启用，暂停冻结，其他镜关闭 |
| 画质保护 | 通过；中/低档 DOF 与运动模糊均关闭，切回高档恢复当前镜参数 |
| 既有导播行为 | 通过；单相机、硬切、黑场、环绕、呼吸、接管、持久化、窄屏与减少动态效果均无回退 |
| 资源与架构 | 通过；无新增运行资源，未改 GLB/keymap、音频链路或 EventBus |

十镜截图已逐张目视检查，景深强弱和焦点位置符合设计；运动模糊截图在折叠谱面后重新生成，钢琴主体无遮挡：

1. [Shot 1 高位远景](verification/director-02-stage-high-establish.png)
2. [Shot 2 侧面跟焦](verification/director-03-stage-side-pan.png)
3. [Shot 3 琴键极浅景深](verification/director-04-keys-macro-push.png)
4. [Shot 4 琴弦微距](verification/director-05-strings-mechanical-pan.png)
5. [Shot 5 焦点转移](verification/director-06-player-three-quarter-pull.png)
6. [Shot 6 正面全景](verification/director-07-stage-front-dolly-out.png)
7. [Shot 7 中景环绕](verification/director-08-stage-left-orbit.png)
8. [Shot 8 后方键盘](verification/director-09-keys-rear-push.png)
9. [Shot 9 Logo 对焦](verification/director-10-stage-right-drift.png)
10. [Shot 9 无遮挡运动模糊](verification/director-15-shot9-motion.png)
11. [Shot 10 柔和收束](verification/director-11-stage-high-breath.png)
12. [390px 导播窄屏](verification/director-13-mobile.png)

最终 `npm run test:cinematic` 28 项全部通过，生成 11 张截图；正常流程 0 console error、无远程运行资源，仅有 4 条既有用户手势前 autoplay warning。单元/集成测试由 318 增至 324 项并全部通过；typecheck、build、16 项场景、15 项核心浏览器、31 项全流程、12 项相机/音频、11 项曲谱、13 项 BackButton、23 项视觉及 30 采样资源校验全部通过。生产构建 `index.html` 38.81 kB（gzip 9.94 kB）、CSS 40.96 kB（gzip 8.88 kB）、主 JS 344.74 kB（gzip 93.30 kB）、3D 分包 946.29 kB（gzip 276.61 kB），仅保留既有 >500 kB 分包提醒。

视觉脚本最终高/低档浏览器事件到音频 attack 近似中位数为 13.8 / 5.9 ms，仅代表本次无头 Chromium 宿主；音频链路未改，不宣称真实设备性能改善或回退。资源校验确认 30 采样、2,012,677 字节、SHA-256 全通过，88 键节点，GLB/keymap 未修改；用户 MIDI 未下载、转录或公开分发。实体手机、真实键盘/扬声器、Safari/Firefox/Edge、真实 GPU 与显示器仍未测。

## 20. 识谱听曲 BPM 滑块验收

识谱听曲的“节拍速度（倍率）”下拉框已替换为极简 Range Slider。UI 实时显示 `♩ = xx BPM`，范围为当前曲目原 BPM 的 50%–150%，步进 1 BPM；两侧提供 44×44 px 的 −/+ 按钮做 1 BPM 微调，到达边界时对应按钮禁用。滑块轨道为 2 px 圆角线，暖金圆点与当前进度同步，支持键盘焦点微光；桌面与 390×844 窄屏均已目视检查，无溢出。

播放器新增 `SongPlayer.setBpm()`：变速时捕获当前乐谱时间，更新 `speed = effectiveBpm / originalBpm`，重置计时基点并按新速度重算下一个事件索引。音频仍由 `Tone.Sampler` 按正常音高触发，不使用 `playbackRate`，因此不会变调。重新选曲会恢复该曲原 BPM；MIDI 解析会将 tempo 归一化到 0.001 BPM，避免 Audiveris 导出的 116.000085 之类量化噪声把 50% 下限错误抬到 59 BPM。

`npm run test:score` 增至 11 项并全部通过，覆盖实时读数、±1 微调、50%/150% 边界、实际推进速度、播放暂停、One Last Kiss 动态范围、跟弹、本地导入与缺失文件回退。桌面截图见 `verification/milestone-5-bpm-slider.png`，窄屏截图见 `verification/milestone-5-study-mobile.png`。正常流程 0 console error，无远程运行资源，仅保留既有 Chromium autoplay warning；核心浏览器套件的 blur 波形衰减检查将等待上限从 3 秒调整为 6 秒，以覆盖大厅混响尾音，断言阈值与产品逻辑不变。真实听感、Safari/Firefox/Edge 与实体设备仍未测。

## 19. 四模式镜头对焦专项验收

声音与画质设置新增“镜头对焦 / Camera Focus”，默认动态跟焦。新增 `src/views/cameraFocus.ts` 统一模式类型、默认值与持久化数据归一化；`src/main.ts` 负责双语状态、事件写入和 `piano.cameraFocus` 持久化；`src/views/scene3d.ts` 每帧将当前模式路由到 `BokehPass.uniforms.focus/aperture/maxblur`。

| 模式 | 验收行为 |
| --- | --- |
| 动态跟焦 | 保留十镜 GSAP 关键帧；第二/第五镜焦点转移和第九镜运动模糊回归通过 |
| 全局清晰 | amount 0、aperture 0、`dofActive=false` |
| 氛围模糊 | 焦点随当前主体，`maxBlur=0.008`、`aperture=0.0022` |
| 手动调节 | 距离 1–20 m、模糊 0–1；实测 7.2 m / 62% 写入 aperture 0.00372、maxBlur 0.012 |

景深仍只在高档启用，中档关闭且切回高档恢复当前手动参数。刷新后模式、距离和模糊程度均从 `piano.cameraFocus` 恢复。390×844 设置弹窗无横向溢出，下拉框与两个滑杆触控高度均至少 44 px。`npm run test:focus` 7 项通过、0 console error，生成动态、氛围、手动和移动端四张截图；完整单元测试为 10 文件 / 329 项通过。

本轮 typecheck、build、29 项导播、7 项对焦、16 项场景、15 项核心浏览器、31 项全流程、12 项相机/音频、11 项曲谱、13 项 BackButton、23 项视觉与 30 采样资源校验全部通过。生产构建 `index.html` 40.36 kB（gzip 10.33 kB）、CSS 41.33 kB（gzip 8.94 kB）、主 JS 346.84 kB（gzip 94.14 kB）、3D 分包 946.57 kB（gzip 276.71 kB），仅有既有 >500 kB 分包提醒。未修改 GLB/keymap、音频链路或用户 MIDI；实体手机、真实键盘/扬声器、Safari/Firefox/Edge、真实 GPU 与显示器仍未测。

## 21. 全局弹窗遮罩点击与 Esc 关闭验收

声音与画质、调整视角、关于与署名、玩家指南四个原生 `dialog` 统一接入外部关闭逻辑。`pointerdown` 与 `click` 都必须发生在面板矩形外才触发关闭，因此点击标题、正文、内边距、颜色控件或拖动滑块不会误关；所有 dialog 点击调用 `stopPropagation()`，不会穿透到舞台。`Esc` 通过原生 `cancel` 事件进入同一关闭函数，返回按钮、遮罩和键盘关闭共用 200 ms 淡出/缩小与遮罩淡出动画，减少动态效果时立即关闭。

`npm run test:back` 增至 14 项并全部通过，新增四窗内部点击保持打开、遮罩点击关闭、重新打开后 Esc 关闭，以及关闭后输入/焦点恢复检查；桌面与 390×844 均无横向溢出，正常流程 0 console error。typecheck 通过。未修改 GLB/keymap、音频链路或用户 MIDI；实体手机、真实 GPU、Safari/Firefox/Edge 未测。

## 22. BPM 滑块未显示排查

本地 Vite `http://127.0.0.1:5173/?qa` 实际 DOM 已确认不存在旧 `#score-speed`，存在 `#score-bpm-slider`，类型为 `range`、步进 1、当前值 116；页面无 console error。根目录 `index.html:155-159` 与最新 `dist/index.html` 均为滑块，`src/main.ts` 的 BPM 绑定与 `src/style.css` 的圆点样式也已生效，因此不是 HMR、组件未替换或浏览器缓存问题。

真正原因是公网站点仍运行 2026-11-27 的旧部署：线上 HTML 和本地 Qoder 发布快照均包含 `#score-speed` 的 0.5x–1.5x 下拉框。已生成不含用户 MIDI 的最新公开构建 `dist-public-latest`，并同步旧目录 `dist-public` / `dist-public-next`，三者均确认只有滑块、没有旧下拉框；生产预览截图见 `verification/bpm-production-slider.png`。

公网更新行动 `f360d202-752a-46fc-99d1-c496a88daca3` 在上传 12,164,243 字节产物时曾连续三次返回 `sites_upload_unavailable`（`UND_ERR_SOCKET` / `ECONNRESET`）；网络恢复后复用同一 actionId 和 `dist-public-latest` 完成上传与发布，未创建新站点。最终状态为 `published=true`、`readiness=publication_completed`，公网 HTML 已更新为 `index-BYeC9qaT.js` / `index-DxGHRZ3C.css`。

对 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/?qa` 的真实浏览器验收通过：旧 `#score-speed` 下拉框不存在，`#score-bpm-slider` 类型为 `range`，范围 58–174 BPM、步进 1、当前值 116 BPM，并目视确认暖金圆点与轨道样式正常；曲库保留“曲库 ＋导入 MIDI”入口，正常流程 0 console error。线上截图见 `verification/bpm-live-published.png`。公开构建的 `songs/library.json` 为 `[]`，不含任何 `.mid` / `.midi` 文件；用户 MIDI 未进入公开产物。

## 23. 本地曲库导入《海阔天空》

用户提供的 `海阔天空.mid` 已原样复制为 `public/songs/hai-kuo-tian-kong.mid`，附件、本地曲库文件与本地构建文件的 SHA-256 均为 `0bedd45ed4575f144a0c77341a7b227d01a718fe65c524f23cf8daf54cde95b8`，字节内容未修改。曲库元数据登记为《海阔天空（钢琴版）》/ Beyond / 编曲待填写，并补齐本地 fallback 与双语标题。

文件含 2 个钢琴轨、2,097 个原始音符，全部位于 C1–C8，音域 MIDI 27–96；解析时长 197.524 秒，起始速度 120 BPM。本地 Chromium 曲库验收 12 项全部通过：三首用户曲目均显示并载入，选择《海阔天空》后进入示范播放、音符条与 120 BPM 控件，正常流程 0 console error，运行期资源仍全部本地。截图见 `verification/milestone-5-library.png`。

新增 `npm run build:public`：使用 `public` 构建模式清空并重建 `dist-public-latest`，自动删除全部用户 MIDI、写入空曲库，并从 bundle 移除用户曲目 fallback 与标题元数据。实际检查确认该目录无 `.mid` / `.midi`、`songs/library.json` 为 `[]`，bundle 不含三首用户曲目的 ID、中文标题或英文标题。公网生产预览进一步确认曲库 0 条目、显示空曲库提示、无 MIDI 请求且 0 console error；完整测试 14 文件 / 351 项通过。本轮只重建公开产物，未重新发布公网站点，也未上传用户 MIDI。

## 24. 独立场景氛围快速切换器

`src/ui/themeSwitcher.ts` 将快速切换器抽离为独立 UI 组件，`index.html` 在 `</main>` 后、弹窗之前直接挂载 `#theme-switcher`，父元素为 `body`。组件按 Sunset / Cyber / Hall 顺序创建三个原生按钮，使用内联 SVG 与极简衬线标签，不请求外部图标；点击回调直接调用既有 `setSceneTheme`，因此仍复用 1.5 秒主题插值、灯光预设映射、`piano.sceneTheme` 持久化和 EventBus，没有另建一套场景逻辑。

`syncLightingControls()` 同时更新设置下拉框、灯光预设和切换器的 `aria-pressed`，保证设置面板与快速切换器双向同步。切换器只在 3D 菜单已展开或 3D 演奏视图中显示；加载/开场、场景错误、视图过渡和平面钢琴状态自动隐藏并移出 Tab 顺序。三个按钮均保留至少 44×44 px 触控区域、双语 ARIA、键盘聚焦与 Enter 激活。

视觉上使用半透明深色底、`backdrop-filter: blur(10px) saturate(140%)`、内高光和悬浮阴影；Hall / Sunset / Cyber 分别使用香槟金、暖橙、青色发光边框与磨砂选中底。悬停时图标放大并发光，选中态保持主题色。桌面菜单位于底部中央，演奏视图移到右下空白区避开琴键；390×844 演奏视图改为图标按钮，并校验与 Quick Tips、Guide 入口不重叠。

`npm run test:theme` 增至 13 项全部通过：三主题联动、1.5 秒过渡、低画质、快速改切、持久化、页面根层、10 px 模糊、选中/悬停样式、直接切换、设置双向同步、键盘操作、桌面避让、平面隐藏和移动端不遮挡。新增目视截图：[菜单底部切换器](verification/theme-07-quick-switcher-menu.png)、[演奏右下切换器](verification/theme-08-quick-switcher-room.png)、[移动端图标切换器](verification/theme-09-mobile-quick-switcher.png)。

本轮回归通过：TypeScript、14 文件 / 351 项单元测试、基础浏览器 15、全流程 31、电影导播 28、对焦 7、曲谱 12、场景 16、灯光 6、主题 13；场景无头 Chromium 为 165.0 fps / p95 6.2 ms。`npm run build` 与 `npm run build:public` 均通过，仅有既有 3D 分包 >500 kB 提醒；公开目录再次确认无 MIDI、空曲库且 bundle 无用户曲目元数据。`verify:assets` 的 30 个采样 SHA-256 通过，GLB/keymap 未修改。未改音频/输入链路，未开始 M6；公网站点本轮未重新发布。

## 25. 跟弹下落式发光音符

跟弹从“等待用户按键推进”升级为与示范共用的音频时钟时间轴。`SongPlayer` 以 25 ms 前瞻调度 autoplay 音符，并通过新增 `scoreTimeline` 事件发布 origin、offset、speed、mode 和 active；`Scene3D` 把同一个 `audio.currentTime` 注入独立 `FallingNotes` 视图。方块位置直接由 `offset + (currentTime - origin) * speed` 计算，因此落点与已调度的音频 onset 使用同一时钟，BPM 调速不改变采样音高。用户输入仍只发 `judge`，不阻塞时间轴。

`src/views/fallingNotes.ts` 使用单个 `InstancedMesh` 绘制最多 192 个发光方块，宽度为实际键宽的 82%，基础长度 0.15、最长延音条 1.25，提前量 1.8 秒、匀速 0.86 米/秒。白键使用暖白/浅蓝光，黑键使用紫色/金色光；`MeshBasicMaterial` 加法混合、`toneMapped=false`、`depthTest=false`、`renderOrder=1000`，不会被琴盖遮住。命中后隐藏方块、触发原有 autoplay 琴键动画，并从 768 粒子池生成 0.65–1.0 秒的金色/暖白光尘。初版支持和弦并行、延音条与 88 键淡引导线，低画质关闭引导线并减少粒子；引导柱后续因产生明显竖线已在第 37 节整组删除。

跟弹使用 eye `(0.27,2.72,3.9)`、target `(0.27,2.12,0.28)` 的专用机位，暂停时保持该取景；播放按钮现在可暂停/续播定时跟弹，续播不重播已调度音符、不把目标组重置到曲首。560 px 以下进入跟弹或缩窄到该宽度时自动收起乐谱面板，避免遮挡下落路径。返回曲库会停用时间轴、清空方块与命中状态。

`npm run test:falling-notes` 新增并通过 9 项 Chromium 验收：共享音频时钟、白/黑键与延音条、渲染层级、跟弹取景、命中误差与粒子、和弦、暂停续播、BPM 调速、窄屏低画质、返回清理和纯本地资源。命中误差断言为 ±60 ms 内；首次与单元测试并行时 CPU 竞争产生一次 79 ms 采样，未将其记为通过，隔离重跑后 9/9 通过且正常流程 0 console error。仅有用户手势前既有 Chromium autoplay warning。桌面与窄屏已目视检查，截图为 [falling-notes-follow.png](verification/falling-notes-follow.png) 和 [falling-notes-mobile.png](verification/falling-notes-mobile.png)，结果见 [falling-notes-results.json](verification/falling-notes-results.json)。`test:score` 12 项、`test:cinematic` 28 项、15 文件 / 353 项单元测试、typecheck、本地/公开构建和资源校验均通过；公开产物无 MIDI、曲库为 `[]`、bundle 无三首用户曲目元数据。GLB/keymap 与用户 MIDI 未修改；未开始 M6，公网站点未重新发布。真实扬声器、实体手机、Safari/Firefox/Edge 与真实 GPU 仍未测。

## 26. 设置面板极简清理与暗色磨砂下拉框

`index.html` 删除设置面板的 `STAGE SETTINGS` 眉题和六段 `.settings-note`：电影运镜、镜头对焦、场景主题、灯光预设、空间混响、舞台画质不再显示状态复述或参数解释。每行只保留中英双语标题与开关、下拉框、颜色选择器、滑块及数值输出；手动对焦的两行仍按模式条件显示。同步移除四个失效的 `aria-describedby`，`main.ts` 不再写入这些状态节点，所有控制事件、归一化、localStorage 和 EventBus 行为保持不变。自动画质选项只显示“自动（高/中/低）/ Auto (...)”，不再显示平均帧时间。

`src/style.css` 将设置行桌面最小高度调整为 62 px，手动对焦行 58 px，390 px 窄屏行内边距调整为 15 px；间距调整仅作用于 `.settings-dialog`，不影响相机弹窗。五个下拉框闭合态使用 `rgba(20,17,22,.58)`、12 px 背景模糊、深色细边框和 9 px 圆角。支持 `appearance: base-select` 的 Chromium 使用 `::picker(select)` 绘制展开列表：`rgba(20,17,22,.78)`、18 px 模糊、12 px 圆角、双层阴影和 150 ms 淡入；选项显式使用暗色背景，选中/聚焦为暖金透明底。其他浏览器回退到 `color-scheme: dark` 与显式暗色选项，不出现白色默认列表。

`scripts/back-button-qa.mjs` 新增设置面板专项验收，`test:back` 增至 15 项并全部通过：零说明段落、每行双语标题与真实控件、行高、五个下拉框的半透明暗色与模糊、展开列表背景/动画、无失效 ARIA 描述、Esc 关闭、桌面与 390×844 无横向溢出。原有九个 BackButton、四个玻璃弹窗、焦点恢复和遮罩关闭回归继续通过，0 console error。电影运镜 28、对焦 7、灯光 6、主题 13、混响 5、基础浏览器 15、偏好 9、全流程 31 项也全部通过；15 文件 / 353 项单元测试、typecheck、本地/公开构建和资源校验通过。

`verify:visual` 首次运行时发现两条旧文字预算断言仍把独立主题切换器的 Sunset/Cyber/Hall 三个标签计入菜单/演奏冗余文案，分别得到 9/11 而非旧上限 7/8。测试已改为主界面 7/8 单元上限并单独验证切换器标签，未修改产品文字；最终 23 项通过、0 console error。新增目视证据：[极简设置桌面](verification/settings-panel-minimal-desktop.png)、[暗色磨砂下拉展开](verification/settings-dropdown-dark-desktop.png)、[390×844 设置顶部](verification/glass-settings-mobile.png)，完整结果见 [back-button-results.json](verification/back-button-results.json)。

最终本地构建：`index.html` 41.89 kB（gzip 10.51 kB）、CSS 49.26 kB（gzip 10.43 kB）、主 JS 358.68 kB（gzip 97.67 kB）、3D 分包 997.07 kB（gzip 291.59 kB），仅有既有 >500 kB 分包提醒。`dist-public-latest` 无 `.mid` / `.midi`、曲库为 `[]`、bundle 无三首用户曲目元数据。GLB/keymap 与用户 MIDI 未修改，未开始 M6，公网站点未重新发布。真实磨砂展开效果仅在无头 Chromium 验证；Safari/Firefox/Edge、实体手机、真实 GPU 与显示器未测。

## 27. 真实谱架灯模型、局部暖光与阴影验收（历史记录，已由第 29 节取代）

> 用户随后要求彻底移除该简易台灯。以下内容保留当时的实现与测量证据，不代表当前运行场景；当前无谱架灯、无第二投影灯。

新增 `src/scene/lamp.ts`，独立异步加载 Poly Pizza 上 Quaternius 的 CC0 `Light Desk`，本地文件为 `public/models/piano_lamp.glb`（12,832 bytes，SHA-256 `5ea86e46a2fc36f86500fa6a97dc529dc3464189dc34e586375bae3ee5f68075`）。来源、许可和文件校验已登记到 `CREDITS.md` 与 `verify:assets`；没有登录素材站、绕过下载授权或上传项目文件。模型由深色底座、弯曲金属支架和锥形灯罩组成，运行时不请求第三方资源。

实现按真实 `piano_velvet` 顶缘边界安装，比例 0.86，mount 为 `(0.27,2.316815,0.240139)`，灯体最高约 Y=2.859，明显低于琴盖 Y=4.570。加载时烘焙节点变换，只把灯罩及相连支架上部绕铰链向前下旋转 55°，底座和其余支架顶点不变；原生朝后的灯罩改为朝 `+Z` 琴键方向。暖白 `#FFD39A`、32° SpotLight 从灯罩开口外照向 `(0.27,1.82,0.72)`。高档/中档强度 11/9.5，VSM 阴影 1024²/512²；低档强度 7.5、关闭阴影但保留模型与暖光。阴影采用静态刷新，切换画质或 QA 阴影开关时更新，不增加普通辅灯阴影。

中央 `studio-key` 仍是主投影灯，谱架灯是用户明确授权的第二盏局部投影灯。完整场景投影灯数为高/中 2、低 0；灯组自身单元断言仍可为 1，因为谱架灯属于独立模块。钢琴没有独立谱架节点，`piano_velvet` 只作为安装参考，前方外壳属于 `piano_body`。中心光线与该参与投影的外壳相交，锥光可用部分到达琴键；文档不声称单独验证了 music-desk 网片或支架-only 阴影。

`npm run test:piano-lamp` 最终 7 项全部通过、0 console error：本地真实 GLB、顶缘安装与琴盖净空、暖白窄光和真实阴影贴图、键盘光斑 A/B、同强度阴影 A/B、灯罩开口外无自遮挡与钢琴外壳投影、中档 512²/双投影灯、低档零实时投影灯且保留模型。灯光开关使键盘区域平均亮度提升 7.39，5.33% 像素变亮；同强度关阴影使平均亮度提升 17.10、最大亮度差 228.59。最终遮挡审计没有 `Light_Desk_*` 自命中，`piano_body` 以 `castShadow=true` 参与投影。

目视证据：[默认演奏全景](verification/piano-lamp-high-play.png)、[谱架灯近景](verification/piano-lamp-high-detail.png)、[隔离暖光开启](verification/piano-lamp-isolated-on.png)、[同强度关闭阴影](verification/piano-lamp-isolated-no-shadow.png)、[隔离暖光关闭](verification/piano-lamp-isolated-off.png)；结果数据见 [piano-lamp-qa-results.json](verification/piano-lamp-qa-results.json)。四张关键截图已逐张检查：灯体比例合适、灯罩朝下朝前、光斑克制，关闭阴影后光斑整体变亮，没有灯罩自遮挡造成的全黑。

本轮单元/集成为 16 文件 / 356 项通过，typecheck 与资源校验通过；资源校验确认 30 采样、2,012,677 字节、88 键节点，GLB/keymap 与原文件逐字节一致。场景 16 项、灯光 6 项、主题 13 项、视觉 23 项回归全部通过、0 console error；视觉高低档事件到音频 attack 近似中位数为 31.2 / 8.7 ms，仅代表本次无头 Chromium 宿主，不能替代硬件延迟。灯光脚本的主题结算等待由 6 秒放宽到 15 秒，并保留超时场景快照诊断，以容纳无头软件渲染在双阴影贴图切换时的帧时间波动；没有改动产品过渡时长。

最终本地构建：`index.html` 41.89 kB（gzip 10.51 kB）、CSS 49.26 kB（gzip 10.43 kB）、主 JS 358.68 kB（gzip 97.67 kB）、3D 分包 1,002.12 kB（gzip 293.46 kB）；公开构建主 JS 358.14 kB（gzip 97.39 kB）、3D 分包 1,002.12 kB（gzip 293.47 kB）。两者仅保留既有 >500 kB 分包提醒。`dist-public-latest` 无 `.mid` / `.midi`、曲库为 `[]`、bundle 无三首用户曲目元数据。受保护 GLB/keymap、音频链路与用户 MIDI 未修改，未开始 M6，公网站点未重新发布；真实 GPU、实体设备、Safari/Firefox/Edge 未测。

## 28. 沉浸细节、加载性能与新手引导验收

### 28.1 真实延音踏板

新增 `src/scene/pedal.ts`，在模型运行时从 `piano_metal` 合并网格中提取右侧金色踏板的三角形，创建共享同一材质的独立 Mesh，并从原网格移除这些三角形，避免重复渲染。踏板绕实测后铰链 `(0.463,0.205,-0.228)` 旋转，最大 6.5°，前端垂直行程约 6.3 cm；订阅既有 EventBus `sustain`，因此 Space、HUD 延音按钮与音频待释放队列使用同一状态。动画使用阻尼跟随，减少动态效果时直接到位；dispose 移除事件订阅与网格。

只读 GLB 检查确认模型含三个踏板和联动杆/支撑杆，但没有可独立分离的制音器结构。因此 `snapshot().damperLinked` 固定为 `false`，本轮不声称制音器抬起，也没有修改受保护 GLB/keymap。浏览器用 eye `(0.55,1.05,2.4)`、target `(0.42,0.25,0.05)` 的低机位排除引导遮挡，实测按下角度 >6.4°、投影前端下移 >8 px 并成功回弹：[按下](verification/immersion-pedal-pressed.png)、[松开](verification/immersion-pedal-released.png)。

### 28.2 静止全景手持呼吸

新增 `src/views/cameraBreathing.ts`，以确定性多频正弦产生 X/Y/Z ±6/4/3 mm 和 Roll ±0.1°。仅稳定 `menu`/`orbit` 且幕布完全打开、无相机 tween、无导播、无 OrbitControls 交互、动态开启且非减少动态效果时启用；自由演奏 `play` 不受影响，第十镜原有 ±1.5 cm Y 轴呼吸保持不变。

修复了进入自由相机后呼吸偏移逐帧累积的问题：每帧先减去上一帧 `handheldOffset` 并恢复 `handheldBaseQuaternion`，再基于当前基础姿态应用新呼吸。QA 先等待菜单 eye 收敛到 `(6.4,7.6,8.9)` 的 2 mm 范围，再验证 1.2 秒内位移非零且 <25 mm，结果通过：[全景呼吸证据](verification/immersion-breathing-wide.png)。

### 28.3 首屏加载与移动端降级

keymap 与 10.47 MB GLB 改为并行请求，通过 `Promise.allSettled` 显式观察两路结果，避免单路 404 形成未处理拒绝。GLB 流式下载映射至 85%，下载完成 90%，运行时几何/材质/踏板准备 97%，ready 为 100%。加载界面只显示双语状态、暖金呼吸点、1 px 进度线和百分比，并提供 `role=progressbar` 与实时 `aria-valuenow`；减少动态效果关闭动画。谱架灯继续在钢琴 ready 后独立加载，不阻塞首屏：[加载状态](verification/immersion-loading.png)。

`detectDeviceProfile()` 综合粗指针、多点触控、`deviceMemory` 与 `hardwareConcurrency`。受限设备直接起始低档且自动模式封顶低档，不请求 HDRI，关闭实时阴影、AO、Bloom、DOF、体积 raymarch 和地板反射，像素比上限 1，但保留谱架灯模型和暖光。普通设备在场景 ready 且前幕停稳后测 2 秒，之后以 4 秒持续慢帧窗口高→中→低逐级降档；手动画质选择始终优先。HDRI 增加 in-flight 防重，开幕/ready 会重置自适应窗口。

### 28.4 首次浮动引导与双语文案

首次进入 3D 自由弹奏且场景 ready 时显示两条半透明 Tooltip：提示点击琴键/键盘开始弹奏，以及点击视角入口切换或调整视角。整层 `pointer-events:none`，播放提示位于底部，视角提示动态锚定 `#camera-toggle` 并夹在视口内；离开适用状态、相关操作或 14 秒后消失，两项都完成后写 `piano.onboardingSeen=1`。存储不可用时不影响演奏：[桌面引导](verification/immersion-onboarding-desktop.png)、[390×844 引导](verification/immersion-onboarding-mobile.png)。

文案统一为「识谱听曲 / Music Study」，描述现有音符条、示范与跟弹，不在 M6 前冒称 Sheet Music/Sight-Reading；同时润色 Import a MIDI file、Collapse note bar panel、Follow 操作、空曲库/缺曲/示例完成状态。四个信息弹窗使用「关闭 / Close」，实际层级导航仍用「返回 / Back」。场景、相机、MIDI 与采样错误改为友好可见文案，保留平面钢琴回退和状态数据，不向普通用户暴露 HTTP/解析细节：[菜单文案](verification/immersion-copy-menu.png)。

### 28.5 回归结果与限制

- `npm test`：19 文件 / 364 项通过；`typecheck`、本地构建、公开构建和资源校验通过。
- `test:immersion`：7 项通过，桌面/移动端 0 console error，数据见 [immersion-qa.json](verification/immersion-qa.json)。
- `test:browser` 15、`test:back` 15、`test:scene` 16、`test:cinematic` 28 项通过；场景 164.1 fps/p95 6.2 ms，仅代表本次无头 Chromium。
- 公开产物仍无 `.mid` / `.midi`、曲库为 `[]`、bundle 无三首用户曲目元数据；已于 2026-11-28 重新发布既有公网站点。
- 真实手机发热/续航/GPU 降频、实体键盘/扬声器、Safari/Firefox/Edge 与真实 GPU 未测。Chromium 触屏模拟不能替代真机性能结论。

### 28.6 公网更新验收

2026-11-28 针对“网址上好像没有更新”的反馈，重新执行 `npm run build:public`，并以新 actionId `f2b514ff-864f-4407-a534-0625af7d5bb9` 更新既有 Site/Project，未新建站点。发布前确认产物 46 个文件、15,911,670 字节，无 `.mid` / `.midi`、无 source map，`songs/library.json` 为 `[]`，三首用户曲目的 ID、标题、作者与编曲元数据均未进入 bundle；受保护 GLB/keymap 与谱架灯模型和本地源文件哈希一致。

发布状态为 `published=true`、`readiness=publication_completed`，发布 Operation 已提交。线上 HTML 包含 Music Study、加载进度和首次引导结构；线上 `index-BClecmtf.js`、`index-B_J4ALZH.css`、`scene3d-Dus4RkxG.js` 的 SHA-256 分别与本地公开产物一致，在线曲库仍为 0 条。本次为 HTTP 内容与发布状态验收，未重复进行实体设备或真实 GPU 测试。

## 29. 移除简易台灯、地板薄雾/PBR 与首帧就绪验收

### 29.1 台灯移除与照明一致性

按用户要求彻底删除 `src/scene/lamp.ts`、`public/models/piano_lamp.glb`、局部 SpotLight、自发光灯罩、加载器、专项测试/QA、资源校验项与文档中的当前实现引用。没有改其他灯组、材质或相机参数。由于原局部灯实测参与琴键照明，中央主光基础强度由 260 补偿到 312，电影态由 160 补偿到 212。Home、自由弹奏和移动端截图确认无 crude lamp，琴键/谱架仍亮，完整场景只有主光投影（高/中/低 1/1/0）。

### 29.2 地板边缘与材质

夕阳换成哑光深色石材（roughness 0.94、metalness 0.03、clearcoat 0.06），赛博换成湿沥青（roughness 0.24、metalness 0.12、clearcoat 0.95）。两种材质都有本地程序化 256² color/normal/roughness/AO；沥青粗糙度包含积水、细裂纹和凹坑。共享 alphaMap 对地板远端做平滑透明渐变，消除背景墙前的硬直线；完成态写深度并隐藏木地板，低档保留主题材质但关闭 Reflector。

### 29.3 贴地体积薄雾

在 0.055/0.19/0.34 m 设置三层 46×46 m FBM 半透明雾平面，并加入两片 96² 程序化云纹和 20 个 Sprite 雾团，形成可辨识的云絮而不是均匀色罩。雾团约限制在 0–0.5 m，夕阳暖橙、赛博紫蓝，使用主题双色、加法混合、深度测试与缓慢漂移；高/中/低显示 20/14/10 个。地板仍可透过薄雾看见。

### 29.4 首帧不再过曝或显示素模

灯光直接初始化最终值，Home 电影光照在 intro 与 audio-loading 前即为 true。钢琴非键材质提前转换为 `MeshPhysicalMaterial`，clearcoat 1、clearcoatRoughness 0.08、envMapIntensity 0.95。场景在本地 HDRI（失败可回退）、PBR、最终主题/灯光/后期、shader 编译和隐藏预热渲染完成前保持透明且 `aria-hidden=true`；HDRI 等待支持 abort，超时不会悬挂。

### 29.5 回归与目视证据

| 验收 | 结果 |
| --- | --- |
| `npm test` | 18 文件 / 364 项通过 |
| `npm run typecheck` | 通过 |
| `npm run test:theme` | 13 项通过 |
| `npm run test:immersion` | 7 项通过，桌面/移动端 0 console error |
| `npm run test:floor-atmosphere` | 3 项通过，三张截图逐张检查 |
| `npm run verify:visual` | 24 项通过，无 console error |

低机位证据：[夕阳暖雾与石材](verification/floor-01-sunset-low-camera.png)、[赛博紫蓝雾与湿沥青](verification/floor-02-cyberpunk-low-camera.png)、[低画质保留雾并关闭反射](verification/floor-03-cyberpunk-low-quality.png)。开场证据：[开幕中间态](verification/v2-v5-01b-opening.png)；逐帧审计确认每个可见 opening 帧都 `firstFrameReady && hdriReady`，主光处于最终 200–225 电影区间，没有 3D 提前揭幕、过曝闪光或原始黑模。

最新无头 Chromium 键盘到音频 attack 近似中位数为高 21 ms / 低 6.2 ms。仅代表本次宿主；实体键盘/扬声器、真实 GPU、手机发热与 Safari/Firefox/Edge 未测。公开站点更新已在本地产物验收后完成，验收见 29.6，不公开用户 MIDI。

### 29.6 公网同步与运行验收

2026-11-28 以 actionId `d393ac88-5eba-4e70-9e8d-d367e78121fb` 更新既有 Site/Project，没有新建站点，公开访问与原网址保持不变。发布前公开目录为 45 个文件、15,903,628 字节；发布状态为 `published=true`、`readiness=publication_completed`。

线上 44 个非 HTML 文件与本地 `dist-public-latest` 的 SHA-256 全部一致，HTML 引用资源均返回成功；在线 `songs/library.json` 为 `[]`，无 `.mid` / `.midi` / source map，JS/CSS/HTML/JSON 无三首用户曲目元数据，已删除的 `models/piano_lamp.glb` 返回 404。无头 Chromium 实际打开线上页面，开场按钮可见，点击后菜单透明度达到 1、场景 `aria-hidden=false`、WebGL canvas 正常；截图见 [线上 Home 验收](verification/public-live-home.png)。全程 0 console error、无外部运行时请求、无 MIDI/台灯请求；仅有既有用户手势前 AudioContext warning 和软件渲染器不支持 `KHR_parallel_shader_compile` 提示。

## 30. 夕阳舞台云海、极深逆光与 God Rays 验收

### 30.1 云海与电影调色

将夕阳主光移动到钢琴后方极深处 `[-8.5, 3.8, -10]`，目标 `[0, 0.9, -0.5]`；主光 `#ffb54d`、强度 2.15，Ambient 0.035、Hemisphere 0.1，钢琴与键盘呈半剪影。云体暗部使用 `#334b78` 冷蓝，只有同一 domain-warped 噪声坐标的局部梯度边缘叠加暖金 HDR 光，避免把整片云海洗成平铺金色。

`src/scene/atmosphere.ts` 使用五层只创建一次的 `ShaderMaterial`：0.45/0.95/1.65 m 三层水平云海，3.4/4.5 m 两层后方垂直云墙。每层独立速度、阈值、透明度和 render order，GLSL 以 value noise、domain warp 与 3–5 阶 FBM 在 GPU 上慢速漂移；高/中/低为 5/4/3 层。钢琴周围保留透气孔，云墙压低远山与城市存在感。云海模式下贴地雾 Sprite 的加法透明度降至 24%，保留厚重云体而不是薄雾叠色。

### 30.2 逆光、地板云光与画质

God Rays 强度为 1.4，Bloom threshold 降至 1.15；屏幕空间体积光与光束锥同步响应主题强度。地板增加 opacity 0.16 的 FBM 加法云光，模拟暖色云隙与冷蓝阴影；低画质关闭 Reflector 和体积 raymarch 后仍保留云光。夕阳石材 roughness 0.72、metalness 0.06、clearcoat 0.18。未恢复任何谱架灯，未修改 GLB/keymap、用户 MIDI 或音频输入链路。

### 30.3 回归与性能证据

| 验证 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 18 文件 / 364 项通过 |
| `npm run test:theme` | 13/13 通过 |
| `npm run test:floor-atmosphere` | 3/3 通过，三张云海截图逐张检查 |
| 无头 Chromium 性能 | 96.1 FPS、p95 12.2 ms、高档、5 层云海、0 console error |

证据：[夕阳低机位云海](verification/cloud-sea-01-sunset-low-camera.png)、[夕阳低画质云海](verification/cloud-sea-02-sunset-low-quality.png)、[夕阳主题全景](verification/theme-02-sunset.png)。性能数值仅代表本次无头 Chromium 宿主，不代表真实 GPU、移动设备、发热或 Safari/Firefox/Edge。

### 30.4 公网同步与运行验收

2026-11-28 以 actionId `4e646293-bd7f-4bf5-9275-bb695d994c2e` 更新既有 Site/Project，没有新建站点，公开访问与原网址保持不变。公开目录 45 个文件、15,911,474 字节，无 `.mid` / `.midi` / source map，`songs/library.json` 为 `[]`，bundle 无三首用户曲目元数据；发布状态为 `published=true`、`readiness=publication_completed`。

线上 44 个非 HTML 文件与本地 `dist-public-latest` 的 SHA-256 全部一致。发布平台会向 HTML 注入运行标记，因此 HTML 本身不作为逐字节一致性依据。线上 Chromium 分别验证默认 Hall 和切换后的 Sunset：进入菜单、WebGL canvas、主题持久化与截图均正常，0 console error、0 外部运行请求、0 MIDI/曲库/台灯请求。证据：[线上默认 Home](verification/public-live-home.png)、[线上夕阳云海](verification/public-live-sunset.png)。

## 31. 三大场景与专属 BGM 全面联动

### 31.1 本地曲目与许可

`src/core/backgroundMusic.ts` 将场景主题映射到三首本地音频，全部随静态产物发布，运行时不请求第三方音频服务。

| 主题 | 曲目 | 文件 | 时长 | 峰值 | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| Hall / 古典剧院 | Debussy《Clair de Lune》项目自有渲染 | `public/audio/bgm/clair-de-lune.wav` | 326.500 s | 0.719974 | `5725d73e0ff23a91a013d13316e04b1e70542e3e4855439ead1adb9f60e13bae` |
| Sunset / 夕阳余晖 | Calm Piano 1 (Vaporware)，The Cynic Project | `public/audio/bgm/sunset-vaporware.mp3` | 164.955 s | 0.745487 | `1697fa1b7ed6f3fe1eca4daa4f9d1a2eb3db8fe40a0f3c283529ab47e57b5b38` |
| Cyber / 赛博朋克 | Electronic Synth，Alex McCulloch / Pro Sensory | `public/audio/bgm/cyberpunk-electronic-synth.mp3` | 183.066 s | 0.927992 | `20b781c50f6670d0ff0ff3e3e5e1f70ccd19cd89704a86f0ced3569a1d576a7f` |

《月光》使用 Notagen 页面提供的公有领域 MIDI 转录作为音符数据，在本项目内通过 Web Audio `OfflineAudioContext` 与既有 30 个本地钢琴采样重新渲染，再归一化至 16-bit PCM WAV；没有使用第三方商业录音，项目渲染版本登记为 CC0。Vaporware 与 Electronic Synth 均来自 OpenGameArt 的 CC0 页面。三首文件均通过 Chromium `decodeAudioData` 完整解码，来源与许可已登记在 `CREDITS.md`。

### 31.2 1.5 秒交叉淡化与音频隔离

BGM 使用多个 `Tone.Player → Tone.Gain` 播放层，切换时以 `Tone.Gain.gain.setValueCurveAtTime()` 应用 64 点等功率正弦/余弦曲线，持续时间直接复用 `THEME_TRANSITION_MS = 1500`。 outgoing 层立即标记为 inactive、继续淡出 1.5 秒后停止并释放；incoming 层从 0 淡入到 1。快速连续切换通过 activation token 作废尚未完成的异步加载，最终只保留一个 active 层，旧层在短淡出后释放，不会叠加成多层混音。

`AudioEngine` 订阅既有 `sceneTheme` 事件并保存当前主题，`main.ts` 仍为组合根，EventBus 架构未改写。BGM 直接连接 `Tone.Limiter`，不经过钢琴 `Tone.Gain` 或卷积混响支路；BGM 仅跟随全局音量并使用独立 `BGM_LEVEL = 0.26`，因此钢琴力度、音量与混响调节不会改变 BGM 路由。进入演奏后 BGM 淡出并释放播放层，返回菜单后按当前主题恢复；刷新后从 `piano.sceneTheme` 恢复对应曲目。当前主题曲目优先懒加载，另外两首在后台预取。

古典主题保留原有暖光、幕布、木地板与微尘，主光强度由 1.00 提高到 1.08，环境光/半球光略降，以增强明暗对比；其他主题参数未因 BGM 重构改变。

### 31.3 自动化与目视验收

| 验证 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 18 文件 / 364 项通过 |
| `npm run test:camera-audio` | 12 项通过；覆盖菜单 BGM、开关淡出、进入演奏释放、返回菜单恢复、真实琴键输入与本地资源 |
| `npm run test:theme` | 14 项通过；覆盖三主题 BGM、1.5 秒交叉淡化、快速反向切换、单层活动态、刷新恢复、设置/快速切换器同步与移动端 |
| 音频解码 | 三首均完整解码，时长/声道/峰值正常 |
| `npm run build` / `build:public` | 通过，仅有既有 3D 分包 >500 kB 提醒 |
| `verify:assets` | 30 采样、2,012,677 字节、GLB/keymap 未变、88 键节点通过 |
| 公开隐私扫描 | 48 文件、41,301,709 字节；无 MIDI/source map，曲库 0 条，bundle 无三首用户曲目元数据 |

截图逐张检查：[古典](verification/theme-01-classical.png)、[夕阳](verification/theme-02-sunset.png)、[赛博](verification/theme-03-cyberpunk.png)、[移动端切换器](verification/theme-09-mobile-quick-switcher.png)。正常流程 0 console error；仅有用户手势前既有 Chromium autoplay warning。真实扬声器听感、实体手机、Safari/Firefox/Edge 与真实 GPU 仍未测。

### 31.4 公网同步与运行验收

2026-11-28 以 actionId `3f97eae1-3933-4799-b005-538ea5da1b39` 更新既有 Site/Project，没有新建站点，公开访问与原网址保持不变。发布状态为 `published=true`、`readiness=publication_completed`，公开目录 48 个文件、41,301,709 字节。

线上 47 个非 HTML 文件与本地 `dist-public-latest` 的 SHA-256 全部一致，HTML 引用资源无缺失，`songs/library.json` 为 `[]`，三首 BGM 均返回 200。线上 Chromium 实际打开站点并依次切换 Hall、Sunset、Cyber：菜单与 WebGL canvas 正常，三个 BGM 文件均从同源加载，0 console error、0 外部运行请求。证据：[线上 Home](verification/public-live-bgm-home.png)、[线上 Sunset](verification/public-live-bgm-sunset.png)、[线上 Cyber](verification/public-live-bgm-cyberpunk.png)。

## 32. 三场景 MP3 定稿、莫扎特 K.331 与有界播放层验收

### 32.1 最终曲目与本地 URL

夕阳改为莫扎特《A 大调第十一钢琴奏鸣曲》K.331 第一乐章。音符数据来自 Mutopia 的七个公有领域 MIDI 分曲，使用项目现有 30 个钢琴采样在本地 `OfflineAudioContext` 渲染；没有下载商业录音，也没有上传用户 MIDI。项目渲染版本登记为 CC0，来源、分曲与再编码流程见 `CREDITS.md`。

| 主题 | 最终本地 URL | 曲目 | 解码时长 | 声道 | 峰值 / RMS | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- |
| Hall | `/audio/bgm/clair-de-lune.mp3` | Debussy《Clair de Lune》项目渲染 | 326.557 s | 1 | 0.684087 / 0.046436 | `382d9e6e56748a61e3f323581c56218408d35774dd554f2a86e1b3b89e3fef23` |
| Sunset | `/audio/bgm/sunset-mozart-k331.mp3` | Mozart K.331 第一乐章项目渲染 | 816.228 s | 1 | 0.844954 / 0.101402 | `1bca18f3f8414d439f04b0091bce9153b7e01283e89dde0427372c5483c7c4df` |
| Cyber | `/audio/bgm/cyberpunk-electronic-synth.mp3` | Electronic Synth，Alex McCulloch / Pro Sensory（CC0） | 183.066 s | 2 | 0.927992 / 0.182571 | `20b781c50f6670d0ff0ff3e3e5e1f70ccd19cd89704a86f0ced3569a1d576a7f` |

三首最终文件均为本地 MP3。前两首由本地 WAV 中间产物转为单声道 128 kbps MP3 后删除 WAV，Cyber 保留原 CC0 MP3。Chromium `decodeAudioData` 对三首文件完整解码通过，采样率均为 48 kHz。`BGM_TRACK_URLS` 中三个 URL 互不相同，运行时不会请求第三方音频源。

### 32.2 精确同步、暂停与有界清理

主题视觉与 BGM 共用 `THEME_TRANSITION_MS = 1500`。`AudioEngine` 收到同一 `sceneTheme` 事件后，以 `Tone.now() + 0.03` 在 Web Audio 时钟上同步安排：outgoing 层按 64 点等功率曲线在 1.5 秒内降至 0，incoming 层从 0 同步渐强至独立 BGM 增益。outgoing 层在归零时间调用 `stop()`，诊断状态标记为 paused，不会与新曲同时无限循环。

修复了旧清理逻辑依赖未更新的 `playback` 状态、导致淡出层可能滞留的问题。现在按 inactive 状态与音频时钟 `stopsAt` 判定到期，并设置 cleanup timer；再次快速切换时，更旧的淡出层在 120 ms 内加速归零并停止。为便于无头软件渲染观察 paused 快照，刚停止的层最多额外保留 6 秒，随后释放 `Tone.Player` 和 `Tone.Gain`。activation token 继续阻止过期异步加载覆盖当前主题。回归断言最终仅有一个 active 层、保留层不超过两个。

BGM 仍直接连接 `Tone.Limiter`，绕过钢琴增益与卷积混响；`BGM_LEVEL = 0.26` 独立于钢琴力度，但继续跟随设置中的全局主音量。菜单播放、进入演奏淡出、返回恢复与刷新恢复均未改变。EventBus 和 `main.ts` 组合根未改写，GLB/keymap、30 个钢琴采样与用户 MIDI 均未修改。

### 32.3 回归与构建

| 验证 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 19 文件 / 365 项通过 |
| `npm run test:theme` | 15 项通过；含 1.5 秒曲线、归零暂停、单活动层、保留层上限、钢琴独立 attack、全局音量、持久化与响应式切换器 |
| `npm run test:camera-audio` | 12 项通过；含菜单/演奏 BGM 生命周期与 Limiter 直连 |
| `verify:assets` | 30 采样、2,012,677 字节，SHA-256 全通过，88 键节点与 GLB/keymap 保护通过 |
| `npm run build` / `build:public` | 通过，仅既有 >500 kB 3D 分包提醒 |
| 公开隐私扫描 | 48 文件、38,583,694 字节；无 MIDI、source map、用户曲目元数据、旧 WAV 或 Vaporware，曲库 0 条 |

公开 JS/CSS/3D 分包为 `index-DEDct93x.js`、`index-CFlnRep0.css`、`scene3d-PI2-dNYL.js`。最终三张线上截图已逐张目视检查：[Home](verification/public-live-bgm-home.png)、[Sunset](verification/public-live-bgm-sunset.png)、[Cyberpunk](verification/public-live-bgm-cyberpunk.png)。

### 32.4 公网同步与运行验收

2026-11-28 以 actionId `6d1f8cfa-8f51-4f8b-bc9f-f0d49fe9a54e` 更新既有 Site/Project，没有新建站点。公开访问与原网址保持不变，发布状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`。

线上 47 个非 HTML 文件与本地公开产物 SHA-256 全部一致，HTML 引用资源无缺失，`songs/library.json` 为 0 条。三个 MP3 URL 均返回 HTTP 200；线上 Chromium 实际进入菜单并依次加载/切换三首 BGM，0 console error、0 外部运行请求。发布平台会向 HTML 注入运行标记，因此 HTML 不纳入逐字节哈希比较。真实扬声器听感、实体手机、Safari/Firefox/Edge、真实 GPU 与集显仍未测，不以本次无头 Chromium 结果替代。

## 33. 关于与致谢页面极简化验收

仅删除 `index.html` 中标题下方的中英文 `credits-intro` 规格说明，保留 ABOUT & CREDITS、中英文主标题、01 / MODEL、02 / SOUND、所有署名、链接、许可与底部声明。删除对应未使用的 `.credits-intro` 样式，并为 `.credits-dialog h2` 设置 `margin-bottom: 34px`，直接以留白过渡到首个致谢分区；其他内容、分区间距与样式未改。

| 验证 | 结果 |
| --- | --- |
| 本地 Chromium 1440×1000 / 390×844 | 说明节点为 0，标题与 01 / MODEL 正常，两个致谢分区完整保留，计算间距 34px，0 console error |
| `npm run typecheck` / `npm test` | 通过；19 文件 / 365 项通过 |
| `npm run build:public` | 通过，仅既有 3D 分包 >500 kB 提醒 |
| 公开隐私扫描 | 48 文件、38,583,063 字节；无 MIDI/source map、曲库 0 条、无三首用户曲目元数据 |
| 公网发布 | actionId `483f39a5-eed8-4538-999d-bce0d585baf6`，`published=true`、`readiness=publication_completed`，原网址与公开访问不变 |
| 线上验收 | 47 个非 HTML 文件 SHA-256 一致，引用资源无缺失，三首 BGM 均 200；桌面/移动端说明节点为 0、间距 34px、0 console error |

最新公开 JS/CSS/3D 分包为 `index-BxlxD4ob.js`、`index-DN9ek7A5.css`、`scene3d-Bapg9c0c.js`。本地截图：[桌面](verification/credits-cleanup-desktop.png)、[移动端](verification/credits-cleanup-mobile.png)；线上截图：[桌面](verification/public-live-credits-cleanup-desktop.png)、[移动端](verification/public-live-credits-cleanup-mobile.png)。

## 34. 体积 raymarching 雾与动态云层验收

### 34.1 移除贴图雾并选择兼容方案

`src/scene/atmosphere.ts` 已删除全部水平雾平面、云纹平面与 20 个雾 Sprite，只保留微尘 Points；场景单元测试断言不再存在 `theme-cloud-sea-*`、`theme-ground-fog-*` 或任何 Sprite。旧第 29、30 节的平面方案仅保留为历史记录，不再描述当前实现。

检查 `@takram/three-clouds@0.7.6` 后确认其依赖 React 19、React Three Fiber 与 postprocessing 的完整 React 链路；本项目是原生 Three.js，没有为单一体积效果引入整套 React 运行时。因此采用用户明确授权的 ShaderMaterial raymarching 兜底，没有新增 npm 依赖。

### 34.2 体积实现

- 新增 `src/scene/volumetricFog.ts`：32³ 周期性 3D value noise 组成 `Data3DTexture`，以 domain warp、宽/细节噪声、高度衰减、中心清空区与密度系数生成有厚度的贴地雾和云层；漂移速度随画质保持一致，主题色通过 uniform 在 1.5 秒内过渡。
- 全屏 `ShaderPass` 使用 `DepthTexture` 重建世界坐标，与 `(-18, 0, -16)` 至 `(18, 5.8, 10)` 的 AABB 求交，在雾层内进行深度感知光线步进；Beer–Lambert 透射率沿视线累积，夕阳前向散射与单次朝光方向密度采样形成逆光穿透和近似自阴影。
- 每像素确定性 jitter 抑制步进条带。高/中/低画质分别为 24/12/0 步；低档关闭体积 pass，保留主题背景、地板与微尘，音频和输入链路不受影响。
- 后期顺序为 `Render → VolumetricFog → VolumetricSpot → Bokeh → MotionBlur → GTAO → Bloom → SMAA → Output → Grade`。
- 诊断快照 `scene.post.volumeFog` 提供 active、technique=`raymarched-3d`、steps、density、groundFog、cloudSea、time 和颜色；`scene.atmosphere` 的 layers/puffs 均为 0。

### 34.3 深度纹理反馈回路修复

新增 fog pass 后，高画质曾出现整屏发黑。控制台定位到 `Feedback loop formed between Framebuffer and active Texture`：EffectComposer 交换 ping-pong buffer 后，后续 volumetric spot / motion blur 仍绑定渲染前设置的深度纹理，恰好绑定到当前写入目标。

`src/scene/post.ts` 新增 `bindCurrentDepth()`，在每个深度采样 pass 实际 render 时读取当前 `readBuffer.depthTexture`；删除统一提前赋值。该修复同时覆盖 fog、volumetric spot 和 motion blur，QA 显式捕获反馈回路控制台错误。

### 34.4 回归与视觉证据

| 验收 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 19 文件 / 365 项通过 |
| `npm run test:floor-atmosphere` | 4 项通过；含体积时间推进、无平面/Sprite、中画质 cyber 贴地雾与移动端检查 |
| `npm run test:theme` | 15 项通过；1.5 秒视觉/BGM 交叉淡化与低画质回归通过 |
| `npm run test:cinematic` | 28 项通过，11 张截图 |
| `npm run test:lighting` | 6 项通过，4 张截图 |
| `npm run test:immersion` | 7 项通过 |
| `npm run build:public` | 通过，仅既有 3D 分包 >500 kB 提醒 |
| `npm run verify:assets` | 30 采样、2,012,677 字节 SHA-256 全通过；GLB/keymap 未变，88 键节点通过 |

主题测试的 BGM 断言接受合法的 `paused`/`pausing` 终点，并先在低画质启动测试场景，避免体积 shader 首次编译阻塞主线程而错过 1.5 秒音频过渡轮询；随后恢复高档测试主题性能语义。

本地流动对比证据：[云层初始](verification/cloud-sea-01-sunset-low-camera.png)、[3.2 秒后流动](verification/cloud-sea-01b-sunset-flow.png)。公网证据：[夕阳](verification/public-live-volumetric-sunset.png)、[赛博朋克](verification/public-live-volumetric-cyberpunk.png)、[移动端夕阳](verification/public-live-volumetric-mobile.png)，三张均已目视检查。

### 34.5 公网同步与隐私

2026-11-28 以 actionId `ab3e6312-6694-4aa6-83a1-8c69483f6ed7` 更新既有 Site/Project，未新建站点；状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址仍为 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone`。

公开产物 48 个文件、38,577,793 字节，JS/CSS/3D 分包分别为 `index-C6NlN6iH.js`、`index-DN9ek7A5.css`、`scene3d-C_iOR5_f.js`；3D 分包 1,014.05 kB（gzip 296.00 kB）。目录无 `.mid` / `.midi`、source map 或 WAV，`songs/library.json` 为 `[]`，bundle 无三首用户曲目元数据。线上 47/47 非 HTML 文件与本地公开产物 SHA-256 逐字节一致；发布平台注入 HTML 运行标记，因此 HTML 不参与哈希比较。

公网 Chromium 实测 Sunset、Cyberpunk 与移动端 Sunset，均能进入菜单并切换主题，`errors: []`、`external: []`。本轮不宣称实体设备、真实 GPU、Safari/Firefox/Edge、扬声器听感或硬件端到端延迟通过。

## 35. BGM 延后至真正发声时淡出

### 35.1 触发时机

- `src/main.ts` 的 `renderFlow()` 不再因进入 `room` 关闭 BGM；主菜单、自由弹奏待机界面和识谱听曲曲库都保持当前主题 BGM 播放。
- `src/core/audio.ts` 订阅实际 `noteOn` 与 SongPlayer 的 `transport: play`。手动琴键、鼠标/触屏琴键、MIDI 输入、示范播放和跟弹开始都会触发 `pauseBackgroundMusic()`；仅打开房间、切换视图、打开设置或调整相机不会触发。
- 一旦当前房间内开始发声，BGM 保持暂停，不因单个音符结束或示范暂停而立即恢复；返回主菜单时 `renderFlow()` 重新激活 BGM，按当前主题渐强。
- 外部场景切换仍只调用 `BackgroundMusic.setTheme()`：待机/菜单状态继续 1.5 秒交叉淡化，已经发声的房间只更新目标主题，返回菜单后播放新主题。

### 35.2 1.5 秒渐弱修复

`STOP_FADE_SECONDS` 改为与主题交叉淡化一致的 1.5 秒。`updateMaster()` 不再随 `active=false` 在 30ms 内归零，而是保持主增益，让播放层自己的等功率曲线完成可听渐弱；图层结束后照常释放。BGM 开关关闭、页面隐藏和 AudioContext 未运行时仍会静音。

### 35.3 验收

| 验收 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 19 文件 / 365 项通过 |
| `npm run test:camera-audio` | 13 项通过；新增房间待机保持 BGM、首个真实琴键触发 1.5 秒渐弱、识谱曲库保持 BGM、示范开始淡出、返回菜单恢复 |
| `npm run test:theme` | 15 项通过；三主题 1.5 秒交叉淡化、快速切换单层、持久化、设置与移动端回归通过 |
| `npm run test:score` | 12 项通过；示范、暂停/续播、跟弹、BPM、导入与缺失文件回归通过 |

浏览器检查通过播放层的 `stopsAt - audio.currentTime` 确认渐弱时长为 1.5 秒，并确认起始图层仍有非零增益、结束后被清理；没有用即时快照 `gain=0` 代替实际渐弱证据。2 条 Chromium autoplay warning 为用户手势前的既有提示，正常流程 0 console error、0 外部运行请求。识谱回归另修正两条过时测试断言，使其匹配现有“音符条面板”和“这首乐曲暂不可用”文案，未改界面文案。

### 35.4 公网发布

2026-11-28 以 actionId `e64bcb7a-359e-4f7f-9f87-fe92c8742398` 更新既有 Site/Project，未新建站点。上传前两次遇到 45 秒超时，均保留同一 actionId；第三次上传成功后完成产物校验与发布。最终状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone`。

公开产物 48 个文件、38,578,001 字节，JS/CSS/3D 分包分别为 `index-B_dN1cv3.js`、`index-DN9ek7A5.css`、`scene3d-CZuayaJJ.js`。隐私扫描无 `.mid` / `.midi` / source map / WAV，`songs/library.json` 为 `[]`，bundle 无三首用户曲目 ID 或标题；`verify:assets` 的 30 个采样、2,012,677 字节 SHA-256 全通过，GLB/keymap 未变，88 键节点通过。

线上 47/47 非 HTML 文件与本地公开产物 SHA-256 逐字节一致，在线曲库 0 条。公网 Chromium 实际执行“开始 → 自由弹奏待机 → 键盘发声 → 返回菜单 → 切换 Sunset”，0 console error、0 外部运行请求，截图为 [公网 BGM 时机验收](verification/public-live-bgm-timing.png)。公网产物不含开发诊断接口，因此线上冒烟验证 UI 与运行时健康，精确 1.5 秒时序由字节一致的本地开发构建验收。

## 36. 第四镜琴弦特写黑屏与穿模修复

### 36.1 根因

- 第四镜 `strings-mechanical-pan` 原起点为 `(1.15,2.78,-0.05)`，位于真实 GLB 的 `piano_body` 内部。开始推进后的前约两秒，中心视线命中琴体的距离仅 0.01–0.06 m，镜头实际在实心木板内，导致纯黑/灰蒙画面。
- 修复前的逐帧截图平均亮度在前段低至 3.9–8.7，后续才恢复到约 37.7–46.4，与相机离开琴体的时间一致。
- 检查 `Scene3D` 的主 `PerspectiveCamera` 后确认 `near=0.01`、`far=100` 原本就合理，不是近裁剪面造成；因此保留近裁剪参数，不通过放大 near 掩盖穿模。
- 第五镜原路径在外部，采样中心视线距离始终大于 4 m，无需改动。

### 36.2 新路径与景深

第四镜改为从右上方开放区域进入，而不是从琴体内部起步：

| 参数 | 修复后 |
| --- | --- |
| 起点 eye | `(1.9,3.15,-0.65)` |
| 终点 eye | `(0.55,2.8,-0.25)` |
| 起点 target | `(0,2.05,-1.45)` |
| 终点 target | `(-0.2,2.14,-1.5)` |
| FOV | `37 → 36` |
| focusDistance | `2.326 → 1.607` |
| aperture | `0.0025 → 0.0025` |
| maxBlur | `0.006 → 0.006` |
| 运动 | 5.4 s `sine.inOut` |

镜头从开放侧上方越过琴体边缘，再向琴弦和击弦机区域缓慢推进，最终停在能看清琴弦、音板和机械结构的位置。DOF 上限由 aperture 0.005 / maxBlur 0.009 降至 0.0025 / 0.006，减少特写发糊；第五镜坐标和 DOF 保持不变。

### 36.3 自动验收

- 新增 `Scene3D.cinematicClearance()`：在 NDC `x/y = -0.8, 0, 0.8` / `-0.6, 0, 0.6` 的 9 个屏幕位置向真实模型发射线，返回命中对象与距离。该接口只在 `import.meta.env.DEV && ?qa` 下暴露，不进入公开产物。
- `scripts/cinematic-qa.mjs` 在 15.6–21.0 s 以 0.6 s 间隔采样第四镜：近裁剪面必须 ≤0.02，全部 9 条射线最小距离必须 >0.2 m，中心线必须 >0.8 m，并核对最终坐标；21.6–25.2 s 继续检查第五镜中心线 >4 m。
- 新增 `scripts/cinematic-path-audit.mjs`，对第四、第五和第八镜每 0.4 s 保存画面与射线数据，用于排查其他内部特写机位。
- 修复后第四镜 14 个抽样画面的平均亮度为 39.0–50.0；中心视线距离约 1.44–1.85 m；最近边缘射线约 0.23–1.32 m，全程未进入模型。第五镜中心视线全部大于 4 m，第八镜专项采样也保持安全。

截图：

- [修复前第四镜起点：琴体内部黑屏](verification/cinematic-path-before/shot-4-15.6.png)
- [修复前第四镜推进：仍被琴体遮挡](verification/cinematic-path-before/shot-4-17.6.png)
- [修复后第四镜起点：开放侧上方进入](verification/cinematic-path-after/shot-4-15.6.png)
- [修复后第四镜中段：琴弦与音板清晰](verification/cinematic-path-after/shot-4-18.0.png)
- [修复后第四镜终点：安全距离停在击弦机前](verification/cinematic-path-after/shot-4-20.4.png)
- [第四镜完整回归画面](verification/director-05-strings-mechanical-pan.png)
- [第五镜完整回归画面](verification/director-06-player-three-quarter-pull.png)

逐帧数据：[修复前](verification/cinematic-path-before/path-audit.json)、[修复后](verification/cinematic-path-after/path-audit.json)、[完整导播回归](verification/cinematic-results.json)。

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 19 文件 / 365 项通过 |
| `npm run test:cinematic` | 29 项通过，14 张截图，0 console error；4 条既有 autoplay warning |
| `node scripts/cinematic-path-audit.mjs after` | 33 个采样帧，0 page error |
| `npm run build:public` | 通过 |
| `npm run verify:assets` | 30 个采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未修改，88 键节点 |
| 公网隐私扫描 | 48 文件、38,578,922 字节；无 MIDI/source map/WAV/用户曲目标题或 ID，公开曲库 0 条 |

### 36.4 公网发布

2026-11-29 以 actionId `7176342e-0471-4b5e-8866-e7b8d0646b53` 更新既有 Site/Project，未新建站点。最终状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone`。

新公开分包为 `index-CJvno5h0.js`、`index-DN9ek7A5.css`、`scene3d-CZLkBdKX.js`。本次没有改动用户 MIDI、公开曲库、GLB/keymap 或音频资源。

线上 47/47 个非 HTML 文件与本地公开产物 SHA-256 逐字节一致。公网 Chromium 实际执行“开始 → 等待菜单 → 自由弹奏 → 按键”，成功进入演奏界面，0 console error、0 外部网络请求；18 个 `blob:https://当前站点/...` 为本站同源音频/图像工作对象，不计为第三方请求。截图为 [公网运行时冒烟](verification/public-live-cinematic-fix.png)。公网产物不含开发诊断接口且不包含用户 MIDI，因此第四镜的精确射线与亮度验收由已逐字节发布一致的本地开发构建完成。

## 37. 跟弹方块长条竖线修复

### 37.1 根因与修改

竖线不是粒子拖尾，也不是下落方块被异常拉长，而是 `FallingNotes` 额外创建了 88 个 `falling-note-guides` 实例。每个实例都是高 1.548 m、宽约键宽 12%、厚 0.012 m 的细长 `BoxGeometry`，从琴键一直延伸到提前量顶部；材质使用 opacity 0.055 的加色混合、`depthTest=false`、`renderOrder=999`，因此在大面积暗色钢琴背景上呈现为贯穿下落路径的发光竖柱。

修复直接删除整组引导柱，而不是降低透明度：移除 `guides` 字段、`GUIDE_COLOR`、引导材质与 `InstancedMesh`、绑定时生成的 88 个矩阵、画质可见性分支及对应 dispose。当前 `FallingNotes.root` 只包含：

- `falling-notes`：最多 192 个发光方块/延音条；
- `falling-note-impact-dust`：命中时的小光点，`Points` 尺寸仍为 0.026 m。

方块宽度、基础/最大长度、1.8 秒提前量、0.86 m/s 匀速、音频时钟、命中消失、琴键动画和粒子反馈全部保持不变。没有新增矩形补偿或琴键波纹，因为移除竖线后方块和落点已清晰可辨。

### 37.2 验收

`npm run test:falling-notes` 增至 10 项并全部通过。新增渲染对象断言要求根对象严格为 `['falling-notes', 'falling-note-impact-dust']`，明确禁止 `falling-note-guides` 复活，同时核对粒子图元为 `points`、尺寸为 0.026 m。原有共享音频时钟、白/黑键分色、延音条、和弦、命中误差与粒子、暂停续播、BPM、窄屏低画质、返回清理和纯本地资源检查继续通过。

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 19 文件 / 365 项通过 |
| `npm run test:falling-notes` | 10 项通过，0 console error |
| `npm run build:public` | 通过；主 JS 351.80 kB，3D 分包 1,014.37 kB |
| `npm run verify:assets` | 30 个采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未修改，88 键节点 |

桌面截图 [falling-notes-follow.png](verification/falling-notes-follow.png) 与窄屏截图 [falling-notes-mobile.png](verification/falling-notes-mobile.png) 均已目视检查：不再出现从琴键连到屏幕上方的竖线，只剩独立发光方块/延音条和命中微尘。结果数据见 [falling-notes-results.json](verification/falling-notes-results.json)。真实扬声器、实体手机、Safari/Firefox/Edge 和真实 GPU 仍未测。

### 37.3 公网发布

2026-11-29 以 actionId `77ae183e-79a0-4f1d-a3c7-432393723c5f` 更新既有 Site/Project，未新建站点。最终状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone`。

新公开分包为 `index-BRJNm-Fh.js`、`index-DN9ek7A5.css`、`scene3d-BLjfkyok.js`。公开目录 48 个文件、38,578,321 字节，无 MIDI、source map、WAV 或用户曲目标题/ID，公开曲库为 0 条；公开 bundle 已确认不含 `falling-note-guides` 或 `GUIDE_COLOR`。线上 47/47 个非 HTML 文件与本地公开产物 SHA-256 逐字节一致。

公网 Chromium 实际执行“开始 → 菜单 → 自由弹奏 → 按键”，0 console error、0 外部网络请求，截图为 [公网运行时冒烟](verification/public-live-falling-notes-fix.png)。公网版本按隐私要求不包含用户 MIDI，无法直接进入三首本地曲目的跟弹场景；跟弹对象、桌面/窄屏画面和命中时序由已逐字节发布一致的本地开发构建验收。

## 38. 夕阳厚重云海与踏板淹没验收

### 38.1 根因

旧体积雾的 `cloudSea` 密度只在约 0.42–3.4 m 高度生效，钢琴正下方还存在 `clearing = 0.3` 的清空区；同时最终雾量被限制为最高 92% 不透明度。因此低机位下仍能清楚看到地板砖、轮子、琴腿下段和踏板，云层更像薄雾而不是云海。

### 38.2 实现

- 新增 `src/scene/cloudSea.ts`：38×38 m 本地程序化云面，使用实例化绘制与 GLSL 噪声，不下载贴图。底层云面位于 Y=0.31 m，完整主题下 alpha=1 且 `depthWrite=true`，从几何和混合两方面遮住地板、轮子与 Y≈0.16–0.26 m 的踏板区域。
- 底层波动幅度限制为上限的 25%，最低点仍高于踏板；其上叠加 4 层不同高度、透明度和噪声相位的翻卷云层，高/中/低画质分别保留 4/3/2 个上层。顶点缓慢蠕动，片元通过世界坐标噪声、导数法线、低角度夕照、冷紫灰阴影和金色边缘光形成体积层次。
- 修改 `src/scene/volumetricFog.ts`：删除钢琴下方清空区，将 0.38–1.18 m 改为高密度云海，1.18–3.35 m 为轻薄中层雾，3.35 m 以上仅保留微弱上层薄雾；最终雾量上限由 0.92 提高至 1.0。厚云区使用暖金/冷蓝环境散射，保留朝光前向散射与丁达尔光。
- `Scene3D` 在主题、画质、逐帧动画和 dispose 生命周期中接入云海；主题切换仍复用 1.5 秒状态过渡。Hall 与 Cyberpunk 的云海强度为 0，不显示新云面，赛博贴地雾逻辑保持不变。
- 低画质继续关闭体积 raymarch、反射和体积光，但保留不透明云面与两层薄云，避免性能降档后地板重新露出。

### 38.3 自动与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 19 文件 / 365 项通过 |
| `npm run test:floor-atmosphere` | 4 项通过；新增云面高度、层数、不透明底层、depthWrite、时间推进、踏板高度和低画质保留断言 |
| `npm run test:theme` | 15 项通过；三主题切换、BGM、持久化与响应式回归通过 |
| `npm run test:cinematic` | 29 项通过，14 张截图，0 console error |
| `npm run test:falling-notes` | 10 项通过，0 console error |
| `npm run build:public` | 通过；主 JS 351.80 kB，3D 分包 1,019.52 kB（gzip 297.70 kB） |
| `npm run verify:assets` | 30 个采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未修改，88 键节点 |
| 公开隐私扫描 | 48 文件、38,583,473 字节；无 MIDI/source map/WAV/用户曲目标题，公开曲库 0 条 |

本地截图已逐张目视检查：[夕阳低机位](verification/cloud-sea-01-sunset-low-camera.png)、[云层流动](verification/cloud-sea-01b-sunset-flow.png)、[低画质云海](verification/cloud-sea-02-sunset-low-quality.png)。地板砖纹理和踏板已被云海遮住，中层钢琴轮廓保留，琴盖上方仍通透。两张流动截图平均绝对 RGB 差约 1.37 / 1.00 / 0.74，确认云面持续缓慢变化而非静态平面。

### 38.4 公网发布

2026-11-29 以 actionId `bd0cbcbe-def8-4532-b3e9-342a8a2f9fff` 更新既有 Site/Project，未新建站点。最终状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone`。

新公开分包为 `index-xofq0mGc.js`、`index-DN9ek7A5.css`、`scene3d-B6OBBcGV.js`。公开 bundle 包含 `sunset-cloud-sea-opaque-base`，不含旧 `falling-note-guides`；线上 47/47 个非 HTML 文件与本地公开产物 SHA-256 逐字节一致。公网 Chromium 执行“开始 → 菜单 → 自由弹奏 → 切换 Sunset”，等待主题完全落地后云海遮住地板和踏板，0 console error、0 外部网络请求，截图为 [公网夕阳云海](verification/public-live-cloud-sea-desktop-settled.png)。实体设备、真实 GPU、Safari/Firefox/Edge 与扬声器听感仍未测。

## 39. 夕阳侧光与柔和丁达尔光柱验收

### 39.1 实现

- `src/scene/themes.ts` 与 `src/scene/themeTransition.ts` 增加侧光位置、目标、颜色、强度和光锥角状态，沿用既有 1.5 秒插值；中途改切不跳变。Sunset 使用 `#ffc49a`、位置 `(-3,3.5,3)`、目标 `(0,1.2,-0.3)`、角度 0.65 rad、强度 180；Hall/Cyber 强度为 0。
- `src/scene/lights.ts` 新增真实 `sunset-side-light` SpotLight，`castShadow=false`，中央主光仍是唯一投影灯。新增 4 道深度测试、加色混合、低透明度 ConeGeometry 光柱，使用既有 beam shader，确保默认机位也能读出从左上斜向右下的柔和丁达尔光。
- `src/scene/post.ts` 在既有 VolumetricSpot raymarch 内累计第二盏侧光的锥形散射、距离衰减和细碎光柱，复用深度重建与高/中 14/7 步，不新增全屏 pass。侧光独立强度允许只显示侧光体积散射。
- `src/scene/cloudSea.ts` 接收侧光 uniforms，在云海表面沿光轴生成局部 Gaussian 光池，并叠加轻微漫反射和云脊高光；光柱落点附近被照亮，底层仍不透明并遮住地板、轮子、琴腿下段和踏板。
- 高/中画质显示实体侧光、体积侧光散射与 4 道光柱；低画质隐藏体积散射和光柱，但保留实体侧光及云海受光。背景逆光、云海密度、BGM、输入和其他主题未改变。

### 39.2 自动与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 19 文件 / 365 项通过 |
| `npm run test:floor-atmosphere` | 4 项通过；侧光参数、体积散射、4 道光柱、云海受光及唯一投影灯断言通过 |
| `npm run test:theme` | 15 项通过；三主题、1.5 秒过渡、BGM 与响应式回归通过 |
| `npm run test:cinematic` | 29 项通过，14 张截图，0 console error |
| `npm run test:falling-notes` | 10 项通过，0 console error |
| `npm run test:lighting` | 6 项通过，0 console error |
| `npm run verify:assets` | 30 个采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未修改，88 键节点 |
| `npm run build:public` | 通过；主 JS 352.18 kB，3D 分包 1,024.59 kB（gzip 298.90 kB） |
| 公开隐私扫描 | 48 文件、38,588,926 字节；无 MIDI/source map/WAV/用户曲目标题，公开曲库 0 条 |

已目视检查 [默认机位](verification/sunset-side-godrays.png) 与 [广角机位](verification/sunset-side-godrays-wide.png)：钢琴左侧轮廓被暖金侧光照亮，4 道半透明光柱从左上斜向右下，云海落点出现局部受光；云海仍完整遮挡地板和踏板，上部保持通透。实体设备、真实 GPU、Safari/Firefox/Edge 与扬声器听感仍未测。

### 39.3 公网发布

2026-11-29 以 actionId `3eaf5183-fbe2-40e3-912c-8fc566eb06e1` 更新既有 Site/Project，未新建站点。最终状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone`。

新公开分包为 `index-TwFvj-4T.js`、`index-DN9ek7A5.css`、`scene3d-DB_gZRBH.js`。公开目录 48 个文件、38,588,926 字节，无 MIDI、source map、WAV 或用户曲目标题/ID，公开曲库为 0 条；公开 bundle 不含旧 `falling-note-guides`。线上 47/47 个非 HTML 文件与本地公开产物 SHA-256 逐字节一致。

公网 Chromium 通过真实 UI 执行“开始 → 自由弹奏 → 更多 → 设置 → 高画质/Sunset → 关闭设置”，确认主题与画质持久化，0 console error、0 外部网络请求，公开曲库仍为 `[]`；截图为 [公网夕阳侧光运行时](verification/public-live-side-godrays.png)。公网不暴露开发诊断接口，因此参数级断言由逐字节一致的本地构建验收，线上验证真实交互、资源完整性、隐私与画面。实体设备、真实 GPU、Safari/Firefox/Edge 与扬声器听感仍未测。

## 40. 真实比例主题琴凳与十镜净空验收

### 40.1 实现

- 新增 `src/scene/bench.ts`，完全程序化生成，不下载模型或贴图，不修改受保护的 `piano_keys.glb` / `keymap.json`。古典版本为胡桃木框体、酒红天鹅绒软垫、略外撇圆柱四腿、裙边与闭合缝线；赛博版本为石墨金属框架、深色座面、橡胶脚垫、青色前/后灯条与洋红侧灯条。
- 以受保护键盘视觉高度 0.72 m 对应 1.843099 场景单位换算真实尺度。琴凳中心位于 `(0.2672565, 0, 2.188643)`，宽 2.68 单位（约 104.77 cm）、深 0.98 单位（约 38.29 cm）、座面高 1.28 单位（约 50.00 cm）；键盘前缘净距 0.896 单位（约 35.00 cm），宽度小于 3.145847 单位的键盘跨度。
- 所有琴凳网格统一 `castShadow=true`、`receiveShadow=true`，使用响应场景照明的 PBR 材质；不新增光源，中央主光仍为唯一投影灯。GLB 内原有 `chair` 节点继续隐藏，避免重复家具。
- `Scene3D.applyThemeState()` 直接复用 `cyberpunkBackground` 的既有 1.5 秒主题插值，两套琴凳同步交叉淡化；过渡态关闭深度写入，端点恢复 `transparent=false`、`opacity=1`、`depthWrite=true`。3D/平面切换、场景隐藏、阴影贴图失效与 dispose 生命周期均已接入。
- 保留原十镜相机坐标不变。新增开发 QA 的九屏幕射线与可见琴键射线审计，同时检查相机眼点是否进入琴凳 AABB；古典/赛博各十镜、切点与采样点共 40 次检查全部通过，无需移动琴凳或改镜头。

### 40.2 自动与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 20 文件 / 370 项通过；新增 4 项琴凳单测与 1 项 Scene3D 主题/可见性集成测试 |
| `npm run test:theme` | 15 项通过；古典/夕阳保持木凳，赛博 1.5 秒过渡，两端显隐与阴影正确 |
| `npm run test:cinematic` | 30 项通过、18 张截图、0 console error；40 个琴凳净空采样全部通过 |
| `npm run test:falling-notes` | 10 项通过、0 console error；方块、延音、命中、暂停/BPM/窄屏与清理无回归 |
| `npm run verify:assets` | 30 个采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未修改，88 键节点 |

已逐张目视检查 [古典正面宽景](verification/director-07-stage-front-dolly-out.png)、[古典高位全景](verification/director-11-stage-high-breath.png)、[赛博正面宽景](verification/bench-cyberpunk-shot-6.png)、[赛博近景](verification/bench-cyberpunk-shot-3.png)、[赛博高位全景](verification/bench-cyberpunk-shot-10.png) 与 [赛博开场全景](verification/bench-cyberpunk-shot-1.png)。琴凳呈四腿矮凳比例，略窄于键盘，位于键盘正前方；近景第三镜只呈现琴键，未被凳腿或座面遮挡。实体设备、真实 GPU、Safari/Firefox/Edge 与扬声器听感仍未测。

### 40.3 公网同步与运行验收

2026-11-29 以 actionId `5d83079e-309f-493d-b0dc-11ea5c458dfc` 更新既有 Site/Project，未新建站点。最终状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone`。

公开目录 48 个文件、38,598,946 字节，无 MIDI、source map、旧 WAV 或用户曲目标题/ID，公开曲库为 `[]`。最新公开分包为 `index-Dhu8QC13.js`（352.18 kB / gzip 96.46 kB）、`index-DN9ek7A5.css`（51.20 kB / gzip 10.80 kB）与 `scene3d-Dj5fc_qF.js`（1,034.61 kB / gzip 302.30 kB），SHA-256 依次为 `18be9e3ccefe927e3d0eb09d53bdf9bfb9e8327759ea9bdc94bce08cc54b90a9`、`7cf2d0c6ec82da6dc391a6370647b27bd4686a93fb3896803e70c3ea2e00440e`、`b2eecdb04a1a1e95313b1341ef6fcd23e6054b683cb3e57bc3de8ea04570adfa`。线上 47/47 个非 HTML 文件与本地公开产物 SHA-256 逐字节一致；发布平台会向 HTML 注入运行标记，因此 HTML 不参与逐字节哈希比较。

Qoder 内置浏览器实际执行“开始 → 菜单 → 自由弹奏 → Hall → Cyber”：主题按钮与 `aria-pressed` 正确，`piano.sceneTheme` 持久化为 `cyberpunk`，公开页面没有暴露开发 QA 接口；0 console error、0 warning、0 第三方运行请求。线上窄屏截图 [Hall](verification/public-live-bench-hall.png) 与 [Cyberpunk](verification/public-live-bench-cyberpunk.png) 记录真实主题切换状态，琴凳比例仍以上述本地宽景逐张目视为准。实体设备、真实 GPU、Safari/Firefox/Edge 与扬声器听感仍未测。

## 41. Space 悬浮标识与真实延音踏板联动验收

### 41.1 实现

- 在既有 3D 键位标签层增加 `Space` 悬浮牌，复用琴键标签的半透明底、清晰文字和投影更新方式。标签稳定锚定右侧延音踏板上方，经过模型遮挡与 UI 命中检测；自由弹奏和正常稳定机位的识谱听曲均可见，标签层原有开关、隐藏、平面视图和电影导播策略保持不变。
- 默认演奏机位调整为 eye `(0.27,3.3,4.4)`、target `(0.27,1.25,0.28)`、FOV 40°，完整容纳键盘、琴盖、右侧踏板、Space 标识和前景琴凳；十镜 authored 坐标与跟弹专用取景不变。运行时和存储校验统一使用 1.25 m 目标半径，避免刷新时夹取合法自定义 Target。
- `src/scene/pedal.ts` 在运行时从合并的 `piano_metal` 网格分离右侧踏板三角形并克隆其材质，绕后铰链下压 6.5°。前端实测下降超过 5 cm，释放后平滑回到原 Y 坐标；不修改受保护 GLB。GLB 没有独立制音器，`damperLinked=false`，不宣称联动制音器。
- 只有踏板使用独立暖金自发光材质，按下时最大强度 0.48；`Space` 牌同步变为暖金激活态，释放后发光强度归零。不会让整组钢琴金属一起发光。
- 真实鼠标按住踏板时通过 pointer capture 保持延音，移开指针不松开；pointerup、pointercancel、失焦、场景隐藏、演示忙态、panic、禁用和销毁均正确清理。Space、鼠标与手动来源使用集合聚合，任一来源释放不会误取消其他仍按住的来源。
- 踏板拾取使用模型最近可见交点判断，不能隔着钢琴琴体点击；开发 QA 的可见表面采样不会污染后续真实指针射线的 near/far。

### 41.2 自动与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 20 文件 / 375 项通过；覆盖踏板材质隔离、6.5° 铰链、前端 Y 行程、回弹、遮挡射线、标签投影、多来源仲裁和指针生命周期 |
| `npm run test:immersion` | 9 项通过，桌面/移动端 0 console error；真实 Space、真实鼠标、Music Study 与手机 Space 标识均通过 |
| `npm run test:camera-audio` | 13 项通过；1440×1000 与 1280×800 的 30 个键位/Space 标签零重叠，真实琴键不触发相机 |
| `npm run test:persistence` | 9 项通过；自定义 Position/Target 跨模式与刷新保持，主动重置才清除 |
| `npm run test:cinematic` | 30 项通过、18 张截图；十镜坐标、琴凳净空、第四镜安全路径与跟弹恢复保持 |
| `npm run verify:visual` | 24 项通过；开场所有可见帧材质/HDRI 就绪，主光位于当前 225–232 最终区间且呼吸峰峰差小于 2.5% |
| `npm run build` | 通过；主 JS 354.20 kB、3D 分包 1,038.11 kB，仅既有 >500 kB 分包提醒 |
| `npm run build:public` | 通过；48 文件、38,604,333 字节，公开曲库 `[]` |
| 公开隐私扫描 | 无 MIDI/source map/WAV、用户曲目标题或 `__pianoQA` |
| `npm run verify:assets` | 30 个采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未修改，88 键节点 |

真实 Chromium 按顺序验证：按住 Space 时踏板下压、`Space` 牌与踏板暖金激活、松开后完全回弹；在真实投影点鼠标按下并移开仍保持延音，期间按下/松开 Space 不取消鼠标来源，最终鼠标释放才归零；识谱听曲曲库与学习页标签不遮挡曲库或控制区。已逐张目视检查 [Space 按住](verification/immersion-sustain-space-pressed.png)、[鼠标释放后回弹](verification/immersion-sustain-mouse-released.png)、[Music Study](verification/immersion-sustain-music-study.png) 和 [390×844 手机](verification/immersion-onboarding-mobile.png)。实体设备、真实 GPU、Safari/Firefox/Edge 与扬声器听感仍未测。

### 41.3 公网修正版与产物一致性

2026-11-29 以 actionId `f9a5ad38-f522-4771-8756-ae1d652925b2` 更新既有 Site/Project，未新建站点。最终状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。该版本修正首个公开版本中 Space 标识落在默认视口下方的问题。

公开分包为 `assets/index-BYD6Vm8L.js`（353,657 字节，SHA-256 `9448786b824cd1d1f2b60560e8a18bea2aceddc7cb9922f1794431dcdc0eaa04`）、`assets/index-D-thgdkl.css`（51,620 字节，SHA-256 `b663e1c552a56907f80d0553d6aec89454e30b1e2ac2f6581fba0b1e39246c57`）和 `assets/scene3d-CbothaKJ.js`（1,038,111 字节，SHA-256 `277fa35b2dd27ce7db787bf9a6d2fe7097b0bcdb73a164ebdf2e92b049f4a25d`）。线上 47/47 个非 HTML 文件与本地 `dist-public-latest` 逐字节 SHA-256 一致；公开产物无 MIDI、source map、用户曲目标题或 `__pianoQA`，曲库为 `[]`。

公开 Chromium 完成 5 项运行验收：开发诊断接口未暴露、Free Play 的 Space 标识位于视口内、真实 Space 按下/释放同步激活状态、Music Study 曲库保持标识可见、0 console error 且 0 第三方运行请求。线上截图见 [Free Play](verification/public-live-sustain-free.png)、[Space 按住](verification/public-live-sustain-pressed.png) 与 [Music Study](verification/public-live-sustain-music-study.png)，结果见 `verification/public-live-sustain-results.json`。仅有 2 条 Chromium 用户手势前 autoplay warning。跟弹专用相机仍优先保证下落音符路径与落键区域，原有标签层在跟弹/电影导播期间的隐藏策略未改。

## 42. 三首内置 MIDI 与统一初始 BPM 验收

### 42.1 实现

- 使用本次指定附件替换 `public/songs/` 中旧版《发如雪》和《One Last Kiss》，《海阔天空》与附件一致。三份静态 MIDI 均与附件 SHA-256 逐字节相同，普通 Vite 开发/生产构建会自动复制，不需要用户先导入。
- `public/songs/library.json` 与 `src/main.ts` fallback 都固定为：海阔天空、发如雪、One Last Kiss。进入识谱听曲后并行预载三首，浏览器网络记录确认三个 `/songs/*.mid` 请求全部发生。
- `LibraryEntry` 和 `MidiMeta` 增加 `builtin`、`initialBpm`。只有内置条目应用 `initialBpm=100`；解析后的 `SongData.bpm` 为 100，因此播放器实际调度速度、`♩ = 100 BPM` 读数和音符条小节线使用同一基础速度。
- 选曲时播放器仍以速度比 1 启动，滑块范围为 50–150 BPM、步进 1；±1、拖动、边界和播放中调速保持原有实现。本地导入不设置 `builtin`，继续使用 MIDI 文件头原始 BPM。
- `index.html` 的节拍控件占位值同步为 100 BPM、50–150，避免选曲前显示旧值。

### 42.2 资源校验

| 文件 | 附件与内置资源 SHA-256 |
| --- | --- |
| `public/songs/hai-kuo-tian-kong.mid` | `0bedd45ed4575f144a0c77341a7b227d01a718fe65c524f23cf8daf54cde95b8` |
| `public/songs/fa-ru-xue.mid` | `ca8d712e521a84b841af80103ae5d7c7d17ff1e49351988d76e506b74194ad48` |
| `public/songs/one-last-kiss.mid` | `76c1f7b6716eb3dbada1ea62ea7cafd8e1023ecf19c8158a6a145799a6e7c23a` |

三份源 MIDI 的文件头速度均为 120 BPM；内置播放基础速度统一覆盖为 100，不修改 MIDI 文件本身。普通构建 `dist/songs/` 的三份 MIDI 和清单与源资源哈希/内容一致。

### 42.3 自动与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 21 文件 / 380 项通过；新增内置顺序、100 BPM 覆盖与本地导入保留原速测试 |
| `npm run test:score` | 12 项通过，0 console error；覆盖默认加载、固定顺序、三首 100 BPM、50–150 微调、跟弹与本地导入 |
| `npm run build` | 通过；51 文件、38,645,544 字节，包含三首 MIDI；仅既有 >500 kB 分包提醒 |
| `npm run build:public` | 通过；48 文件、38,604,416 字节，无 MIDI，`songs/library.json` 为 `[]` |
| 生产预览实测 | 5 项通过；普通 `dist` 的默认顺序、三首 100 BPM、50–150 滑块边界和 0 console error，结果见 `verification/production-builtin-results.json` |
| 本地导入 | 同一附件通过文件选择器导入后显示 120 BPM、速度比 1，证明内置覆盖没有污染导入逻辑 |

已逐张目视检查 [默认曲库](verification/milestone-5-library.png)、[100 BPM 学习页](verification/milestone-5-bpm-slider.png) 与 [普通生产构建曲库](verification/production-builtin-library.png)：三首顺序正确、无需导入、`♩ = 100 BPM` 清晰可见，滑块与曲库/场景 UI 无重叠。开发验收结果见 `verification/score-results.json`，生产预览结果见 `verification/production-builtin-results.json`。真实设备听感、Safari/Firefox/Edge 与实体设备未测。

### 42.4 发布边界

本次完成项目和普通生产构建更新，没有上传或公开发布三首用户 MIDI。公开模式构建继续执行既有隐私保护，线上站点保持第 41 节的 Space/踏板修正版；内置曲库可在本地开发版和包含 `public/songs` 的普通构建中默认使用。

## 43. 海阔天空单独初始 BPM 调整

### 43.1 实现

- 将 `public/songs/library.json` 与 `src/main.ts` fallback 中《海阔天空》的 `initialBpm` 从 100 改为 82；《发如雪》和 One Last Kiss 保持 100。
- MIDI 文件本身未修改。播放器选曲仍以速度比 1 启动，实际基础 BPM、UI 读数、音符条小节线和跟弹计时共同使用各曲目的 `initialBpm`。
- 50–150 BPM 滑块、±1 微调及本地导入保留原始 BPM 的行为均未改变。

### 43.2 验证

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 21 文件 / 380 项通过；内置 BPM 断言更新为 82、100、100 |
| `npm run test:score` | 12 项通过，0 console error；海阔天空显示并调度 82 BPM，其余两首仍为 100，50–150 调速与本地导入回归通过 |
| `npm run build` | 通过；51 文件、38,645,542 字节，包含三首 MIDI；仅既有 >500 kB 分包提醒 |

已目视检查 [海阔天空 82 BPM 学习页](verification/hai-kuo-tian-kong-82-bpm.png)：曲名、`♩ = 82 BPM`、滑块和播放控件清晰可见，布局无重叠。结果见 `verification/score-results.json`。普通构建主分包为 `assets/index-B8g5KzVq.js`（354,357 字节，SHA-256 `f7538bd3a84fdd19a6b5db0416d7096f74c04af18022e6ebd5f5af87af485fbc`）与 `assets/scene3d-CXyM46IQ.js`（1,038,111 字节，SHA-256 `0c764601654884a4b119869a058a862d0613e39aed2fe19ee9f60caf1fd30a3a`）。

本次仅更新本地项目与普通构建，没有公开上传用户 MIDI，也没有重新发布公开站点。

## 44. One Last Kiss 示范漏弹与 3D 高亮同步修复

### 44.1 排查结论

- MIDI 解析器读取全部轨道并统一排序，没有整条左/右手轨被跳过；零速度 Note-On 已正确转换为 Note-Off。该曲没有弯音、SysEx、打击通道、非法 running status 或超出采样/演奏范围导致静音的问题，所有音符均在 MIDI 25–99。
- `NoteBar` 直接绘制 `song.notes`，所以即使播放事件被丢弃，谱面小点仍会正常显示。3D 高亮、平面琴键和音频都依赖 `SongPlayer → EventBus → VoiceState/AudioEngine/KeyAnimator`，问题位于下游事件仲裁，而不是画谱数据。
- 根因是 25 ms 前瞻调度与按音高单声部去重的组合：`VoiceState.noteOn()` 拒绝已经处于 held 集合的同一 MIDI 音高。One Last Kiss 存在大量零间隔或小于 25 ms 间隔的同音高重复音，预调度窗口内新旧音符短暂重叠，新 `noteOn` 被静默拒绝；旧 `noteOff` 又可能先释放该键，因此同时表现为漏声和琴键不亮。仅把结束释放循环移到前面不能解决同一帧内连续触发多个同音高音符。

### 44.2 修复

- `src/core/songPlayer.ts` 每帧先释放已到结束时间的声部，再调度进入前瞻窗口的新音符。
- `startNote()` 在发出新 `noteOn` 前，先释放当前 active 中同一 MIDI 音高的旧声部，保证每个新事件都能进入 VoiceState；旧 `noteOff` 先于新 `noteOn`，3D 高亮也随之衔接。
- 保留 25 ms 前瞻、音频时钟时间轴、EventBus 架构和按音高单声部模型；没有放宽时间容差、没有修改 Tone.js 调度器、MIDI 解析器、GLB、keymap 或任何用户 MIDI。
- 新增两项单元回归：同一时间戳的同音高前后音符必须 `on → off → on`；一帧跨过三个零间隔同音高音符时，三次 attack 均不能被吞掉。
- `scripts/score-qa.mjs` 增加“实际 attack 数必须等于已调度数”、`audio.held` 数量与 `player.active` 一致、3D 按下键集合与 `audio.held` 一致、零时值密集段 `audio.peak > 0.001` 的断言，并把段首定位改为按实际小节落点自适应，避免固定点击次数造成误跳。

### 44.3 实测与构建

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 21 文件 / 382 项通过；SongPlayer/VoiceState 定向 10 项通过 |
| 修复前浏览器对照 | 87 个已调度、80 次实际 attack，漏 7 个 |
| 仅调整循环顺序的中间版本 | 87 个已调度、78 次实际 attack，漏 9 个；证实还需同音高显式交接 |
| 最终普通播放段 | 最新一轮 38/38；先前同段 87/87，均零漏弹 |
| 零时值密集段 | 187.2–191.19 秒，78/78 个实际 attack，峰值 `0.056422`，零漏弹 |
| 3D/音频状态 | `audio.held.length === player.active`，两处采样点按下的 3D MIDI 集合均与 `audio.held` 完全一致 |
| `npm run test:score` | 14 项通过，0 console error，`errors=[]`；仅有 2 条用户手势前 Chromium autoplay warning |
| `npm run build` | 通过；51 文件、38,645,608 字节，包含三首本地 MIDI；仅既有 >500 kB 分包提醒 |
| `npm run build:public` | 通过；48 文件、38,604,482 字节，0 MIDI、0 source map，曲库 `[]` |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变，88 键节点 |

已逐张目视检查 [普通播放段无漏弹](verification/one-last-kiss-no-drop.png) 与 [零时值密集段](verification/one-last-kiss-zero-duration.png)：播放头、音符条、暂停控件、BPM、琴凳和场景布局正常，无视觉回归。数值证据见 `verification/score-results.json`。普通构建主分包为 `assets/index-DQENku5O.js`（354,423 字节，SHA-256 `b46cd10cfa7cfcc4e94d06cee75a218fc8df1df8ed2579ec19fdcd75ba24b465`）与 `assets/scene3d-DCETINLZ.js`（1,038,111 字节，SHA-256 `954a43ce9fee0f3cb9a53f29b5d264e882dd63f963012f1cdfa62f0403a0e9c2`）；公开模式主分包为 `assets/index-CHHs7lkS.js`（353,806 字节，SHA-256 `919ea12c8c5c1d035c58e413a798150dce3bc66644eca3b28538c0bf28888d2e`）与 `assets/scene3d-sJYUs7jk.js`（1,038,111 字节，SHA-256 `6eb89cf5129fe533e48ab6148ed492f13e149f42bc52cc4eba1cd487dd1ccd3a`）。

本次只更新本地代码、测试、文档和构建产物；没有修改或上传用户 MIDI，也没有发布公开站点。真实设备听感、Safari/Firefox/Edge、实体键盘与实体手机仍未测。

## 45. 赛博朋克合成器、DJ 台与 CDJ 验收

### 45.1 实现与素材边界

- 赛博主题新增原创程序化合成器：3.5 单位金属机身、后部波形/旋钮/打击垫控制区、青色与洋红灯条、四腿支架和独立可点击延音控制。左右后方新增原创程序化黑胶打碟机与 CDJ，包含旋转唱片、唱臂、波形屏、Jog Wheel 和霓虹按钮；没有使用外部模型或贴图。
- 候选外部 DJ 模型页面实际标注 CC BY 3.0 或其他非 CC0 许可，与项目“新增视觉素材只用 CC0”的约束不符，因此未下载或集成。程序化几何不引入新的许可依赖，也未修改受保护的 GLB/keymap。
- 键盘严格保留原 `key_A0`–`key_C8` 节点名和 MIDI 映射，共 88 个独立 Mesh：52 个白键、36 个黑键。几何体相对各自后铰链向前延伸，可直接被现有 Raycaster、KeyAnimator 和 FallingNotes 使用；合成器键限角为 2°。

### 45.2 主题切换与演奏链路

- `Scene3D` 复用 `cyberpunkBackground` 的 1.5 秒主题插值：古典三角钢琴透明度 `1→0`，赛博合成器 `0→1`；Hall/Sunset 始终使用三角钢琴，Cyber 使用合成器。
- 过渡中点切换活动键集合、animator、踏板、标签和跟弹锚点，并释放正在按住的指针，避免两件透明乐器同时可拾取。反向切换从当前 blend 继续，不重建模型。
- 电脑键盘、鼠标/触屏指针、暖金按下高亮、85 个可演奏键位标签、Space 延音和跟弹 88 键锚点均复用原链路。合成器使用独立洋红延音控制，不再依赖 GLB 右侧踏板。
- 黑胶唱片缓慢旋转，青/洋红灯条缓慢呼吸；减少动态效果时停止自主旋转和脉冲。活动乐器切换时同步更新 canvas 无障碍描述。

### 45.3 自动与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 22 文件 / 386 项通过；新增 4 项合成器单元测试 |
| `npm run test:cyber-synth` | 8 项通过，0 console error；覆盖淡化、键盘、白/黑键点击、标签、延音、跟弹、Hall/Sunset 恢复和快速反向切换 |
| `npm run test:theme` | 15 项通过 |
| `npm run test:score` | 14 项通过；One Last Kiss 零漏弹回归保持 |
| `npm run test:falling-notes` | 10 项通过；更新海阔天空 82 BPM 在 150% 下有效 BPM=123 的过时断言，命中容差覆盖无头软件渲染两帧抖动 |
| `npm run test:cinematic` | 30 项通过、18 张截图；40 个琴凳净空采样通过 |
| `npm run test:back` | 15 项通过 |
| `npm run build` / `build:public` | 通过；仅既有 >500 kB 3D 分包提醒 |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变，88 键节点 |

已逐张目视检查 [主题交叉淡化](verification/cyber-synth-01-crossfade.png)、[合成器演奏](verification/cyber-synth-02-play.png)、[赛博跟弹](verification/cyber-synth-03-follow.png)，以及导播回归的 [赛博全景](verification/bench-cyberpunk-shot-1.png)、[键盘近景](verification/bench-cyberpunk-shot-3.png)、[正面机位](verification/bench-cyberpunk-shot-6.png)、[高位机位](verification/bench-cyberpunk-shot-10.png)。合成器、黑胶机、CDJ 与琴凳比例协调，黑白键独立可见，按下键为暖金；跟弹仍只有方块/延音条和命中粒子，没有恢复引导竖线。结果数据见 `verification/cyber-synth-results.json`。

普通构建主分包为 `assets/index-BrszVN4g.js`（354,423 字节），3D 分包为 `assets/scene3d-ZNxKCYHk.js`（1,047,395 字节）；公开构建对应 `assets/index-CjlKP7iP.js`（353,806 字节）与 `assets/scene3d-BRebjHZv.js`（1,047,395 字节）。实体设备、真实 GPU、Safari/Firefox/Edge 与扬声器听感仍未测。

### 45.4 公网发布阻塞

2026-11-29 以 actionId `92fb9653-58cb-4522-872c-23ddd7dffc29` 尝试更新既有 Site/Project，未新建站点。上传的 33,214,979 字节冻结产物连续 7 次在平台 45 秒 `upload_put` 上限返回 `sites_upload_unavailable / TIMEOUT`；状态保持 `artifactReady=false`、`preparation.state=uploading`、`published=false`，没有进入发布阶段。公网入口 HEAD 请求返回 200，线上旧版本未受影响。

必须保留该 actionId 和完全相同的 `projectRoot`、`projectId`、`webDirectory`、`spa` 输入，待上传网络恢复后继续 `prepare_site` 恢复，不得新建 Site/Project 或修改冻结产物。发布成功后再执行 `get_publish_status`、非 HTML 文件哈希核对与公网运行时验收；本次没有完成发布，也没有声称线上已包含赛博合成器。

## 46. 背景音乐轻微降噪

2026-11-29 按用户要求将 `src/core/backgroundMusic.ts` 的 `BGM_LEVEL` 从 `0.26` 调整为 `0.23`，三个场景统一降低约 11.5%（约 1.06 dB）。全局主音量、BGM 开关、1.5 秒交叉淡化、进入演奏后的渐弱与返回恢复逻辑均未改变，钢琴音量和音色路由未改。

`npm run typecheck`、背景音乐单元测试与 `npm run test:camera-audio` 13 项浏览器验收通过。公开构建通过，新主分包为 `assets/index-BRy4DD6Z.js`（353,806 字节），3D 分包为 `assets/scene3d-ChkoUZ9G.js`（1,047,395 字节）。

因内容已变化，使用新 actionId `39ff957a-2f1e-42ab-966e-0fd499cd5007` 和既有 Site/Project 上传；33,214,978 字节产物仍在 45 秒 `upload_put` 上限超时，尚未发布。此前 actionId `92fb9653-58cb-4522-872c-23ddd7dffc29` 保留为历史未完成记录，线上版本未改变。

## 47. 内存生命周期审计与高/中/低画质验收

### 47.1 审计范围与结论

- 审查了 DOM/control/document 事件订阅、ResizeObserver、GSAP 时间线、requestAnimationFrame、setTimeout/setInterval、Tone.js 节点、Three.js geometry/material/texture/render target，以及场景、主题、弹窗、录制和导入的重复进出路径。
- 正常往返菜单、自由弹奏、识谱听曲、主题和弹窗不会重建 Scene3D；场景 dispose 对称释放资源。电影时间线会 kill，录制只保留最近一次事件数组，BGM 缓存上限为三个主题。未发现普通重复切换持续累积监听器或 GPU 资源。
- 确认并修复一个无界保留问题：本地导入曲目此前会长期占用 Map 与曲库数组。现在按最近使用顺序最多保留 8 首本地曲目，命中缓存会刷新顺序，当前选中曲目和刚导入曲目优先保留；内置曲目不参与淘汰。
- 确认并修复音频初始化异常路径的清理遗漏：现在统一释放 Sampler、Gain、Limiter、Analyser、混响 Convolver/脉冲响应与 AudioContext。加载期间 dispose 会 Abort 正在进行的 fetch，异步边界完成后不会继续创建节点；初始化失败会清除缓存 Promise，允许用户重试，重复 dispose 幂等。

### 47.2 画质行为

- 保留设置中原有的“自动 / 高 / 中 / 低”选择器，没有新增重复 UI；选择写入 `piano.sceneQuality`，刷新后恢复并立即发送给场景。
- 高/中档启用主灯阴影、Bloom、AO、体积雾与体积聚光；体积步数为 24/12，像素比上限为 2/1.5。低档关闭阴影、Bloom、AO、体积 raymarch、体积聚光/光柱和地板倒影，像素比上限为 1，但仍保留不透明云底与两层薄云，维持夕阳主题的遮挡关系。
- 低档是硬限制：后续效果调用不能重新开启 Bloom 或 AO。诊断快照新增 `aoActive`、`bloomActive`、`dofActive`、`godraysActive`，区分“请求开启”和“实际启用”。
- 音频使用 25 ms 前瞻与音频时钟；本次未修改采样、路由、输入映射或调度时序。

### 47.3 自动化与构建

| 检查 | 结果 |
| --- | --- |
| `npm test` | 23 文件 / 388 项通过，含 2 项音频生命周期回归 |
| `npm run test:camera-audio` | 13 项通过，0 console error；2 条用户手势前 autoplay warning |
| `npm run test:cyber-synth` | 8 项通过 |
| `npm run test:theme` | 15 项通过 |
| `npm run test:score` | 14 项通过；One Last Kiss 普通段与零时值密集段保持零漏弹 |
| `npm run test:lifecycle-quality` | 6 项通过，0 console error；覆盖三档特效、低档防覆盖、刷新恢复、八首上限与 LRU 刷新 |
| `npm run typecheck` | 通过 |
| `npm run build` | 通过；仅既有 >500 kB 3D 分包提醒 |
| `npm run build:public` | 通过；仅既有 >500 kB 3D 分包提醒 |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变，88 键节点 |

普通构建 51 文件、38,656,071 字节，包含三首内置 MIDI；公开构建 48 文件、38,614,945 字节，0 MIDI、0 source map，曲库 `[]`。普通构建主分包为 `assets/index-XEa5Snxm.js`（SHA-256 `cab8c04894523e4d6bf9fb75a3dc35dd3183afe487d048009eeb4ee0cb509003`），3D 分包为 `assets/scene3d-CwrdOitd.js`（SHA-256 `2c6954d33860868b28f43dfa05a4f6aeaae0d5c75f01c1729058c5e67229ba4c`）；公开构建主分包为 `assets/index-CYVld6mG.js`（SHA-256 `7c88289106524d77b3dccde7531dd5f58ff084b6472b1e2e0c4a574f52be8ef8`），3D 分包为 `assets/scene3d-FWVaBzPS.js`（SHA-256 `d49e9eed2df5139673002b850e31a3da780e468b4d2d1995b8a9c19b5588bd7f`）。已逐张目视检查三档夕阳自由弹奏截图：钢琴、键位标签、踏板/Space、琴凳和云海均正常，低档仍有实体云海遮挡，未出现材质丢失、黑屏或 UI 重叠。结果证据见 `verification/lifecycle-quality-results.json` 与 `verification/lifecycle-quality-{high,medium,low}.png`。真实设备、GPU 升频/降频、扬声器听感与 Safari/Firefox/Edge 仍未测。

### 47.4 公开发布验收

- 使用新 actionId `642167b3-d390-4361-afac-7ee2a4c15348` 更新既有 Site/Project；上传与发布均成功，状态为 `published=true`、`publication_completed`、`public`、`active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。
- 线上 47 个非 HTML 文件与本地公开构建逐字节 SHA-256 一致，曲库为 `[]`，无用户 MIDI 或 source map。
- 公开 Chromium 强制刷新后确认加载 `assets/index-CYVld6mG.js`，自由弹奏可用，画质改为低档后写入 `piano.sceneQuality=low`，再次刷新仍保持低档；`window.__pianoQA` 未暴露，0 console error，运行请求仅来自站点自身。发布前旧页面曾被浏览器缓存，强制刷新后已确认新版本，截图见 `verification/public-live-quality.png`。

## 48. 踏板物理行程、琴键微震与粒子反馈验收

### 48.1 实现

- 检查 GLB 后确认没有可独立驱动的制音器或琴弦节点，因此没有伪造制音器联动；诊断保持 `damperLinked=false`。古典踏板在原有 6.5° 铰链旋转之外增加 0.012 m 局部 Y 轴下压，松开后回到原位；赛博合成器踏板继续使用自身 Y 轴行程。
- 新增 `noteAttack` 事件，只在 Sampler 成功安排发声后发布，覆盖同步运行和 AudioContext 异步恢复两条路径。原始 `noteOn`、重复同音高与尚未就绪的音频不会触发视觉反馈；自动播放按 `audioTime` 等待真正发声时刻。
- 新增固定容量 256 粒子的 `Points` 池，每次成功 attack 在对应琴键顶部中心生成 3–5 个金/暖白微光粒子，寿命 0.75–0.99 秒，尺寸约 1.5–5 像素，带深度测试、加色混合和短促向上溅射。钢琴与合成器分别绑定 88 键锚点，不按音符分配 GPU 资源。
- 相机震动是叠加位移与极轻 roll，持续时间 50 ms，强度随力度变化并限制在 0.0028 m 内；每帧先恢复再计算基础相机，因此不会污染 OrbitControls、电影运镜、自定义机位或呼吸动画。减少动态效果时会立即清空粒子并禁用震动。

### 48.2 自动化与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm test` | 24 文件 / 393 项通过，含音频 attack 事件、粒子/震动生命周期、减少动态效果与踏板 Y 行程回归 |
| `npm run typecheck` | 通过 |
| `npm run test:physical-feedback` | 4 项通过，0 console error；覆盖踏板下压/复位、三键和弦、50 ms 震动、合成器锚点、粒子 1 秒内清理与减少动态效果 |
| `npm run test:camera-audio` | 13 项通过，0 console error；2 条用户手势前 Chromium autoplay warning |
| `npm run test:cyber-synth` | 8 项通过，0 console error |
| `npm run build` | 通过；51 文件、38,662,608 字节，包含三首本地 MIDI；仅既有 >500 kB 3D 分包提醒 |
| `npm run build:public` | 通过；48 文件、38,621,482 字节，0 MIDI、0 source map，曲库 `[]` |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变，88 键节点 |

已目视检查 [和弦粒子全景](verification/physical-feedback-chord.png) 与 [琴键上方粒子细节](verification/physical-feedback-chord-detail.png)：Z/X/C 三键上方可见微小金白光点，琴键、标签、踏板、琴凳与场景布局正常。数值证据见 `verification/physical-feedback-results.json`。

普通构建主分包为 `assets/index-DB2djHSk.js`（355,644 字节，SHA-256 `0ff252dd92cb490f03affc8536fd9486b47a9693ef43afefbaa9c95cb4a370e2`），3D 分包为 `assets/scene3d-CCts8mHu.js`（1,053,890 字节，SHA-256 `0b0f3dd987e00fb764ed5f3cc988b2e1b077760829edc8e013c450cf2922245d`）；公开构建主分包为 `assets/index-CyxwWy52.js`（355,016 字节，SHA-256 `4e2f22bee12b01458650fd1aa6fe19fe79b3950a9e0bf4571050d297bc7d8613`），3D 分包为 `assets/scene3d-2qyjr3mN.js`（1,053,890 字节，SHA-256 `a3406eb55bf8379ee0d832486dbeb4645a39eeff5193d8bfbbcfb9645cef64fd`）。

### 48.3 公开发布验收

- 使用新 actionId `03e24f11-f02e-4099-8a2a-3c461ef2b265` 更新既有 Site/Project；状态为 `published=true`、`publication_completed`、`public`、`active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。
- 线上 47/47 个非 HTML 文件与本地公开构建逐字节 SHA-256 一致，曲库为 `[]`，无用户 MIDI 或 source map。
- 公开 Chromium 确认加载 `assets/index-CyxwWy52.js`，开始、进入自由弹奏、Space 踏板与 Z/X/C 和弦流程可用，0 console error，`window.__pianoQA` 未暴露。截图见 `verification/public-live-physical-pedal.png` 与 `verification/public-live-physical-chord.png`。真实设备、实体键盘、扬声器听感、Safari/Firefox/Edge 与真实 GPU 性能仍未测。

## 49. 动态受光灰尘、大厅实时倒影与主光呼吸验收

### 49.1 实现

- 新增独立 `BeamDust` 粒子系统，固定容量 384，高/中/低画质分别绘制 384/192/64 粒。位置由解析光锥和主题参数在 GPU 生成，CPU 只更新有界布朗漂移，不逐粒重建几何或材质。
- 灰尘严格按光源区域分类：中央聚光锥、夕阳侧光锥内的 8 向细碎光柱，以及与可见霓虹柱共享坐标的 6 根赛博光柱。片元使用加色圆形微光、深度测试和 `depthWrite=false`；光锥边缘、光束末端和非当前主题区域通过遮罩淡出，光束外不可见。
- 布朗运动使用随机加速度、阻尼和 ±0.16 m 位移上限，速度缓慢；减少动态效果时冻结时间与漂移，但保留静态可见粒子。粒子尺寸限制在 1–3.5 像素，并随画质像素比同步。
- 金色大厅地板在原有平面 `Reflector` 上加入木纹颜色、法线和粗糙度调制：投影坐标按木纹法线轻微扰动，9 tap 采样半径随粗糙度变化，叠加 Fresnel、距离淡出和木色反射染色。钢琴、琴凳、金色脚轮与按下琴键的亮光均来自同一实时反射渲染目标。
- 大厅倒影高/中画质渲染目标为 768×512 / 512×320，透明度为 0.22 / 0.165；低画质继续关闭反射。`woodMix` 默认即为 1，修复了首帧主题尚未写入时大厅地板短暂没有木纹调制的正确性问题。
- 中央主光加入 `1 + sin(time * 0.42) * 0.05` 的缓慢正弦呼吸，强度严格处于 95%–105%；可见主光锥透明度同步呼吸。减少动态效果时呼吸系数固定为 1，不改变互动灯光或主题基础强度。

### 49.2 自动化与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm test` | 24 文件 / 396 项通过；新增光区遮罩、布朗运动边界、质量档、共享霓虹柱、±5% 呼吸、减少动态效果、大厅倒影与首帧木纹调制回归 |
| `npm run typecheck` | 通过 |
| `npm run test:floor-atmosphere` | 6 项通过，0 console error；覆盖三主题灰尘、大厅倒影、呼吸、画质档与减少动态效果 |
| `npm run build` | 通过；51 文件、38,672,931 字节，包含三首本地 MIDI；仅既有 >500 kB 3D 分包提醒 |
| `npm run build:public` | 通过；48 文件、38,631,805 字节，0 MIDI、0 source map，曲库 `[]` |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变，88 键节点 |

已目视检查 [大厅倒影](verification/micro-detail-01-hall-reflection.png)、[按下琴键的倒影](verification/micro-detail-02-hall-key-reflection.png) 与三主题本地截图：木地板中可见钢琴、琴凳和金色脚轮的实时倒影，琴键按下时亮光进入倒影；夕阳侧光与赛博霓虹柱内部均有受光微尘，光束外没有散落粒子，未出现黑屏、材质丢失或 UI 遮挡。

普通构建主分包为 `assets/index--ozMN45l.js`（355,640 字节，SHA-256 `36a41767e98a3f3acf0f1bf09c607921f80c9898539a5192f5e6df388af2e457`），3D 分包为 `assets/scene3d-Iygdunho.js`（1,064,217 字节，SHA-256 `2c322d20836d1da1faff522f2e62dbea83b8cef69a41ba0d43ba3d1bfe4abcf7`）；公开构建主分包为 `assets/index-Kz7iHiEh.js`（355,023 字节，SHA-256 `f7c98e8e4ece7f33b68d57fefee0f042f7be444facb51c0c0f4246b74392e091`），3D 分包为 `assets/scene3d-D4v2O-nq.js`（1,064,217 字节，SHA-256 `56c47089adaf8ad4f8180b987ab0926c090df165d24c8ea3e143bc4cd3e2cb21`）。

### 49.3 公开发布验收

- 使用新 actionId `cab4050e-d31e-4300-8769-66bc8742e2c8` 更新既有 Site/Project；状态为 `published=true`、`publication_completed`、`public`、`active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。
- 线上 47/47 个非 HTML 文件与本地公开构建逐字节 SHA-256 一致，曲库为 `[]`，无用户 MIDI 或 source map。
- 公开 Chromium 禁用缓存后确认加载 `assets/index-Kz7iHiEh.js`，完成开始、自由弹奏、Hall/Sunset/Cyber 切换、Hall 琴键与 Space 操作；6 项生产验收全部通过，0 console error，运行请求仅来自站点自身，`window.__pianoQA` 未暴露。
- 生产截图见 `verification/public-live-micro-hall.png`、`verification/public-live-micro-sunset.png` 与 `verification/public-live-micro-cyber.png`，请求与检查结果见 `verification/public-live-micro-results.json`。真实设备、实体键盘、扬声器听感、Safari/Firefox/Edge 与真实 GPU 性能仍未测。

## 50. 跟弹音游化：长条、判定、连击、动态灯光与结算

### 50.1 实现

- MIDI 中持续时间达到 0.45 秒的音符改为长条光柱与独立头部方块；普通音符保持原有发光方块。长条柱长按真实 duration 计算，不再使用 8 单位上限，实例渲染采用普通方块、长条柱、长条头部三个独立范围，避免切换时残留。
- 跟弹判定窗口为 ±180 ms。普通音符命中与长条尾端完成均计一次 Perfect；长条头部命中只进入 holding，不提前增加 Combo。提前松开发出 `noteCut`，`VoiceState.forceRelease()` 绕过延音踏板立即释放声音，并只计一次 Miss。
- 输入判定直接读取 `songPlayer.snapshot().time` 的实时音频时钟，而不是上一帧 rAF 时间，避免低帧率时按键被旧时间戳误判。
- 新增 Perfect/Miss 反馈、Combo、Max Combo、Accuracy 与 S/A/B/C 评级。Combo 使用极简发光金色衬线体；场景主光和受光灰尘按 Combo 增强，Miss 时立即恢复平静。
- 曲终显示磨砂玻璃结算面板，包含评级、准确率、最大连击、再来一次与返回曲库；重玩按钮自动获得焦点。减少动态效果时关闭面板与判定动画。
- 保留 EventBus、`main.ts` 组合根、本地资源、音频/输入延迟优先、三档画质、双语与无障碍行为。

### 50.2 自动化与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm test -- --run` | 26 文件 / 409 项通过；覆盖长条阈值、尾部计分、提前松开断音、Combo/Miss、评级、实时音频时钟与实例范围 |
| `npm run typecheck` | 通过 |
| `npm run test:rhythm-game` | 11 项通过，0 console error；覆盖长条、提前松开、Combo 峰值、灯光/灰尘能量、结算、重玩与移动端 |
| `npm run test:falling-notes` | 10 项通过；覆盖方块/长条/头部分离、超长柱、判定窗口内命中粒子、和弦与响应式 |
| `npm run build` | 通过；51 文件、38,682,556 字节，包含三首本地 MIDI；仅既有 >500 kB 3D 分包提醒 |
| `npm run build:public` | 通过；48 文件、38,641,430 字节，0 MIDI、0 source map，曲库 `[]` |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变，88 键节点 |
| `npm run test:public-rhythm-game` | 5 项生产烟测通过；验证公开构建、空曲库、本地内存 MIDI 导入、跟弹启动、曲终结算与重玩焦点，0 console error、0 第三方运行请求 |

已目视检查 `verification/rhythm-game-combo.png`、`verification/rhythm-game-results.png`、`verification/rhythm-game-results-mobile.png` 与 `verification/falling-notes-follow.png`：Combo 为发光金色衬线体，长条与普通方块可区分，提前松开反馈正确，结算面板桌面/窄屏均无溢出。生产烟测不发送合成按键，因此公网截图展示未命中时的 C/0.0%/0 结算；实际输入判定、长条按住、Combo 灯光与 S 评级由本地 QA 桥和单元测试覆盖，不能把生产烟测截图当作演奏命中证据。

普通构建主分包为 `assets/index-DJFPMldR.js`（359,553 字节，SHA-256 `132f549a3d7025bf807f76c153f2021d338499d856081f0baa7576f899cc40af`），3D 分包为 `assets/scene3d-BFTXDIAu.js`（1,067,082 字节，SHA-256 `e5b1457ef3e6475116791b618cbafdc2b0de87ebb672608c89d518fc6351a01d`）；公开构建主分包为 `assets/index-CnFcK-lu.js`（358,936 字节，SHA-256 `68f776d99ee2e5a4e441ad05fc2814d7777c3461f9a715aec6f7026a2755cf4f`），3D 分包为 `assets/scene3d-BmO__5E5.js`（1,067,082 字节，SHA-256 `d4ec9d67451653a2ec240f1c141fa0dcd0deeb44c95b697d46d9d27cc4934bcc`）。

### 50.3 公开发布验收

- 使用新 actionId `510265d9-5d95-448b-80b3-2a039892c502` 更新既有 Site/Project；状态为 `published=true`、`readiness=publication_completed`、`public`、`active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。
- 线上 47/47 个非 HTML 文件与本地公开构建逐字节 SHA-256 一致，首页引用 `assets/index-CnFcK-lu.js`，曲库为 `[]`，无用户 MIDI 或 source map。
- 公开 Chromium 禁用缓存后完成 5 项音游生产烟测，`window.__pianoQA` 未暴露，0 console error，运行请求仅来自站点自身。结果见 `verification/public-live-rhythm-results.json`，结算截图见 `verification/public-live-rhythm-results.png`。
- 真实设备、实体键盘、扬声器听感、Safari/Firefox/Edge 与真实 GPU 性能仍未测。

## 51. 夕阳假光柱清理、连续天空与纯黑琴凳验收

### 51.1 实现

- 从 `src/scene/lights.ts` 删除 `sunset-tyndall-beams` 的 4 根 ConeGeometry、共享材质、目标点和逐帧更新/释放逻辑，不再用几何体伪造侧向丁达尔光柱。保留实体 `sunset-side-light` 与 `post.ts` 中同一体积 raymarch 循环的柔和屏幕空间侧光散射；中央主光锥属于主聚光灯视觉，不属于本次删除的左侧假光柱。
- 夕阳背景只保留一个 `SphereGeometry` 天空盒。云层由会产生经度接缝的二维 `atan` 噪声改为球面方向向量上的连续 3D value noise/FBM，横向跨接缝平滑；删除三层山脊 ShapeGeometry 与城市 BoxGeometry，消除垂直硬边和几何拼接感。赛博城市及 6 根赛博霓虹柱保持原样。
- 古典/夕阳琴凳删除木纹 DataTexture，结构与坐垫改为纯黑 PBR：`#050506` 烤漆结构、`#020203` 天鹅绒坐垫、`#0b0b0d` 嵌边。赛博琴凳保留石墨金属和青/洋红灯条，并共享新的缩小尺寸与推近位置。
- 琴凳中心前移至 `(0.2672565,0,1.742643)`，宽/深/座高为 `2.2 / 0.72 / 1.18` 场景单位，约 `85.95 / 28.13 / 46.10 cm`；键盘前缘净距约 `22.66 cm`，仅保留膝腿空间。根节点非均匀缩放复用原双主题网格，1.5 秒交叉淡化、投影/受影和 dispose 架构不变。

### 51.2 回归与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| 定向单元测试 | 40/40 通过 |
| `npm test` | 26 文件 / 411 项通过 |
| `npm run test:floor-atmosphere` | 6 项通过；验证侧光保留、几何光柱为 0、连续天空、云海与画质降级 |
| `npm run test:theme` | 15 项通过；主光呼吸断言改为 95%–105% 相对强度，消除旧固定上界的偶发失败 |
| `npm run test:cinematic` | 30 项通过，18 张截图，40 次琴凳净空审计通过，0 console error |
| `npm run build` | 通过；51 文件、38,667,227 字节，包含三首本地 MIDI；仅既有 >500 kB 3D 分包提醒 |
| `npm run build:public` | 通过；48 文件、38,626,101 字节，0 MIDI、0 source map，曲库 `[]` |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 通过；GLB/keymap 未变，88 键节点 |

已逐张目视检查 [夕阳宽景](verification/sunset-side-godrays-wide.png)、[夕阳低机位](verification/cloud-sea-01-sunset-low-camera.png)、[夕阳主题](verification/theme-02-sunset.png)、[移动端夕阳](verification/theme-06-mobile-sunset.png) 与 [古典](verification/theme-01-classical.png)：左侧玻璃光柱已消失，天空无垂直接缝，琴凳为黑色且不再遮挡琴键，桌面和移动端构图保持居中。

普通构建主分包为 `assets/index-D0V9Ej3Z.js`（359,553 字节，SHA-256 `da24a2734f77a6b7c37eba1621cc6e9dcd69f146d8457f7bac4080df4a6279ca`），3D 分包为 `assets/scene3d-DwGIjssw.js`（1,051,753 字节，SHA-256 `6c5a5be378c1462fd6fbe552b04cccb2bccb1d092106c06b8856f912e7810e95`）；公开构建主分包为 `assets/index-D3dAEa0l.js`（358,936 字节，SHA-256 `77478360dd0c47425e280c311b74ffe1c61f61b0dd81df9dc4b23b55e2c47db1`），3D 分包为 `assets/scene3d-DC_4aEB3.js`（1,051,753 字节，SHA-256 `6ad8b012bcfccbf13ec0f19fef586a1ad70ff6c0398dc0ac64b79a92d9b40ea4`）。

### 51.3 公开发布验收

- 使用新 actionId `f32a23c0-0998-4906-a6e8-3c3c92154d9a` 更新既有 Site/Project；状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。
- 线上 47 个非 HTML 文件、38,582,751 字节与本地公开产物逐文件 SHA-256 全部一致；首页引用 `assets/index-D3dAEa0l.js`，浏览器实际加载当前 `assets/scene3d-DC_4aEB3.js`。发布平台注入 HTML 运行标记，因此 HTML 不参与逐字节比较。
- 公开 Chromium 禁用缓存后完成开始、自由弹奏与夕阳切换，3 项检查通过；`window.__pianoQA` 未暴露，在线曲库为 `[]`，未请求用户 MIDI，0 console error、0 第三方运行请求。线上截图见 [公开夕阳验收](verification/public-live-sunset-seamless-bench.png)，结果见 `verification/public-live-sunset-seamless-bench.json`。
- 真实设备、实体键盘、扬声器听感、Safari/Firefox/Edge 与真实 GPU 性能仍未测。

## 52. 夕阳俯视灰斑、纹理拉伸与解析渐变天空验收

### 52.1 根因与修复

- 上一版夕阳天空虽已移除经度接缝，但球面方向 3D noise/FBM 在高位俯视与拉远时仍形成低频灰蓝云团；云海片元另有高频 value noise/FBM 和硬阈值 `shadedPocket`，冷蓝阴影被放大成近似方形马赛克。多层云海采用较大的世界坐标偏移，主题与画质入口的层数规则也不一致，过渡或降档时会暴露底层灰色石材。
- `src/scene/themeBackdrops.ts` 的夕阳天空改为单个 `SphereGeometry + ShaderMaterial` 连续解析渐变：仅由球面方向高度、smoothstep、地平线辉光、太阳方向与日盘构成，不使用 noise/FBM、`atan`、纹理采样或时间 uniform。材质为 `BackSide`、`depthWrite=false`、`fog=false`，不受场景灯光和阴影干扰；保留赛博城市与 6 根霓虹柱。
- `src/scene/cloudSea.ts` 删除二维高频噪声与冷蓝硬阴影口袋，改用世界坐标低频连续解析正弦波场；仅保留两层细节混合、小幅层间偏移和缓慢漂移。云海扩大到 76×76 m、64×64 分段，在 27–35 m 半径径向渐隐，避免拉远出现方形边界或 UV 拉伸。云底保持 Y=0.31 m、完整主题下不透明并写深度；高/中/低统一为 4/3/2 层。
- 夕阳云海阴影改为暖棕 `#4b2c24`，地板 tint 为 `#3a2a23`、雾色为 `#211713`；`src/scene/volumetricFog.ts` 在云层密度区间混合暖色环境光，减少俯视体积积分产生的冷蓝灰。平视构图、钢琴、纯黑琴凳、主题过渡和交互链路未改。

### 52.2 自动化与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| 定向单元测试 | 37/37 通过 |
| `npm test` | 26 文件 / 412 项通过；新增解析天空、无纹理噪声、76 m 渐隐云海与画质层数回归 |
| `npm run test:floor-atmosphere` | 7 项通过，0 console error；含本地俯视、拉远、移动端 |
| `npm run test:theme` | 15 项通过 |
| `npm run test:cinematic` | 30 项通过，18 张截图，0 console error |
| `npm run build` | 通过；51 文件、38,665,827 字节，包含三首本地 MIDI；仅既有 >500 kB 3D 分包提醒 |
| `npm run build:public` | 通过；48 文件、38,624,701 字节，0 MIDI、0 source map，曲库 `[]` |
| `npm run verify:assets` | 30 采样、2,012,677 字节，SHA-256 全通过；GLB/keymap 未变，88 键节点 |
| 公网高位视角验收 | `node scripts/public-sunset-overhead-qa.mjs`：7 项通过，0 console error、0 失败响应、0 第三方运行请求 |

已逐张目视检查本地 [俯视](verification/sunset-overhead-after-top.png)、[拉远](verification/sunset-overhead-after-far.png)、[移动端](verification/sunset-overhead-after-mobile.png)，以及公开站点 [首页](verification/public-live-sunset-overhead-home.png)、[平视夕阳](verification/public-live-sunset-overhead-play.png)、[高位俯视](verification/public-live-sunset-overhead-top.png)、[拉远高位](verification/public-live-sunset-overhead-far.png)、[移动端高位](verification/public-live-sunset-overhead-mobile.png)。云海保持连续暖金色，没有灰蓝斑块、马赛克、无限拉伸或方形接缝，UI 无横向溢出。

普通构建主分包为 `assets/index-GR37n1fx.js`（359,553 字节，SHA-256 `80ca66a39cac016546e83ca5934c1a99636ebf2701f2959b9c48dd49e87bff34`），3D 分包为 `assets/scene3d-CFJmGUPq.js`（1,050,353 字节，SHA-256 `df15a70f75e826e75d858f0ea179ecba758e63544932917557620cbed0a29920`）；公开构建主分包为 `assets/index-BS2-8kpE.js`（358,936 字节，SHA-256 `d17c8405373249e14ef07dd4709e87fcf2304c8637264ba4602bd38d5f79cfd8`），3D 分包为 `assets/scene3d-DE8NHu5w.js`（1,050,353 字节，SHA-256 `5cf436a52f6b077a54cdbd2244596c399a296c5ea163a90a36f8a18fd4270916`）。

### 52.3 公开发布验收

- 2026-11-29 使用 actionId `f433c84d-a14d-4c21-afe0-d782a24ab5c8` 更新既有 Site/Project，没有新建站点；状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。
- 线上 47 个非 HTML 文件与本地 `dist-public-latest` 逐文件 SHA-256 全部一致；首页引用的主分包、CSS 和字体均返回 200，浏览器实际加载 `assets/index-BS2-8kpE.js` 与 `assets/scene3d-DE8NHu5w.js`。发布平台注入 HTML 运行标记，因此 HTML 不参与逐字节比较。哈希结果见 `verification/public-live-sunset-overhead-hashes.json`。
- 公开 Chromium 禁用缓存后通过真实 UI 完成开始、自由弹奏、Sunset、相机面板、高位俯视、拉远和移动端流程。OrbitControls 安全限位后的实际机位分别为 `[-0.52,3.69,1.88]`、`[-2.37,3.53,5.14]`、`[0,3.80,1.75]`，目标均为 `[0,1,0]`。`window.__pianoQA` 未暴露，在线曲库为 `[]`，未请求用户 MIDI；7 项生产检查、0 console error、0 失败响应、0 第三方运行请求，结果见 `verification/public-live-sunset-overhead-results.json`。
- 真实设备、实体键盘、扬声器听感、Safari/Firefox/Edge、移动端发热与真实 GPU 性能仍未测，不以本次无头 Chromium 结果替代。

## 53. 跟弹逆向倒影与双向光柱修复验收

### 53.1 根因与修复

- 已复现琴键下方青色反向光柱。根因是 `FallingNotes` 的方块、长条和命中粒子原本位于默认 layer 0，大厅地板 `Reflector.onBeforeRender()` 使用克隆相机再次渲染整个 scene，把这些加色对象投到地板上；同时旧长条沿世界 Z 轴贴地延伸，透视投影形成朝向屏幕下方的尾迹，命中后还会整条穿过琴键。
- `src/views/fallingNotes.ts` 新增 `FALLING_NOTES_LAYER=1`，构造末尾将整个跟弹根树移到该层。`src/views/scene3d.ts:226` 让主相机启用 layer 1；Reflector 的内部虚拟相机仍保持默认 layer 0。主相机正常显示跟弹对象，但地板反射不再捕获它们，大厅钢琴、琴凳与琴键亮光倒影继续保留，没有通过关闭 Reflector 绕过问题。
- 长条几何由 Z 轴长尾改为世界 Y 轴竖直光柱，X/Z 固定且无旋转。未命中时头部与整条光柱按原歌曲时间下降；头部到达琴键命中平面后钳制 Y，只剩尾端继续接近并收缩，可见长度仍由 duration 与 `FALL_SPEED=0.86` 决定。
- `LEAD_TIME=1.8`、`FALL_SPEED=0.86`、音频时钟、命中窗口、长条状态、计分、发声、输入、粒子与 renderOrder 均未改变。快照新增 `layer` 与 `reflectionExcluded` 诊断字段。

### 53.2 自动化与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 26 文件 / 415 项通过；首次与浏览器回归并行时一项既有运镜用例因高负载超过 5 秒，单独 64/64 复跑及随后完整独立复跑均通过 |
| `tests/fallingNotes.test.ts` | 5/5 通过；覆盖无旋转、X/Z 固定、0.5 秒下降 0.43、Y 轴长条、命中钳制、layer 1 与反射隔离 |
| `npm run test:falling-notes` | 12/12 通过；新增主相机可见但地板反射排除、确定性竖直长条截图 |
| `npm run test:rhythm-game` | 11/11 通过；长条计分、提前松开断音、Combo、结算与移动端未回归 |
| `npm run test:floor-atmosphere` | 7/7 通过；大厅倒影、三主题、体积雾与画质降级保留 |
| `npm run test:theme` | 15/15 通过；主题切换、BGM 与响应式未回归 |
| `npm run build:public` | 通过；48 文件、38,624,867 字节，0 MIDI、0 source map，曲库 `[]` |
| `npm run verify:assets` | 30 采样、2,012,677 字节、SHA-256 全通过；GLB/keymap 未变，88 键节点 |

已逐张目视检查本地 [桌面跟弹](verification/falling-notes-follow.png)、[竖直长条](verification/falling-notes-vertical-hold.png)、[移动端跟弹](verification/falling-notes-mobile.png) 与 [Combo 联动](verification/rhythm-game-combo.png)：琴键下方没有跟弹对象的反向影像，长条保持阶段不穿过琴键，普通方块仍从上方落下，大厅地板结构和既有倒影保留。结果见 `verification/falling-notes-results.json` 与 `verification/rhythm-game-results.json`。

公开构建主分包为 `assets/index-D6Caq1Mf.js`（358,936 字节，SHA-256 `9aab0075296f3dfa72520395d0c22747c3326d7ffe9ad35472140cf3aea7b348`），3D 分包为 `assets/scene3d-Bdv_TUms.js`（1,050,519 字节，SHA-256 `54659178f0935d91636d73f7e5b86fa38a2d42f8cc8317f8793f19fce188625f`）。公网生产烟测脚本已移除旧分包名硬编码，并增加高画质跟弹播放中命中截图，用于发布后的真实 UI 反射验收。

### 53.3 公开发布验收

- 使用新 actionId `ed3a4c85-3f68-4540-90c8-bf20ea8c181b` 更新既有 Site/Project；状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。
- 线上 47/47 个非 HTML 文件与本地公开产物逐文件 SHA-256 一致；浏览器实际加载 `assets/index-D6Caq1Mf.js` 与 `assets/scene3d-Bdv_TUms.js`。发布平台会注入 HTML 运行标记，因此 HTML 不参与逐字节比较。
- 公开 Chromium 禁用缓存后通过真实 UI 完成高画质加载、空曲库与隐私检查、内存 MIDI 本地导入、跟弹启动、长条头部 `Perfect` 命中、播放中截图、提前松开后的全 Miss 结算与重玩焦点，共 6 项检查；0 console error、0 第三方运行请求，`window.__pianoQA` 未暴露，未请求任何 `.mid/.midi` 文件。结果见 `verification/public-live-rhythm-results.json`。
- 已逐张目视检查公网 [真实跟弹长条](verification/public-live-falling-notes.png) 与 [曲终结算](verification/public-live-rhythm-results.png)：长条保持为单一竖直光柱，琴键下方没有青色反向倒影或交叉尾迹，大厅地板与钢琴的既有暖色倒影仍可见。
- 真实设备、实体键盘、扬声器听感、Safari/Firefox/Edge、移动端发热与真实 GPU 性能仍未测，不以本次无头 Chromium 结果替代。

## 54. 夕阳无缝云海与动态晚霞重构验收

### 54.1 场景重构

- 删除夕阳 80×80 m 石材地板、`createStoneMaps()`、远山、城市轮廓和所有平面背景贴图；大厅木地板与赛博城市/湿沥青不受影响。
- 云海扩大为 180×180 m、112×112 分段，底层 Y=0.27 m，上层 Y=0.34/0.415/0.49/0.565 m，高/中/低为 5/4/3 层。片元改用世界坐标 value noise、4 octave FBM、domain warp、cellular 云团和导数法线，配合暖棕云影、夕照、侧光光池与 44–82 m 半径渐隐，消除方形边缘和物理地平线。
- 云面保持透明混合但统一 `depthWrite=false`。修复了透明边缘写入深度后，体积雾把云面误判为实体并覆盖晚霞的问题；钢琴自身深度仍正确遮挡云面。
- 夕阳天空改为单个无贴图球面解析渐变，增加深紫天顶、洋红中空、暖金地平线、日盘柔光和极慢呼吸。云海远端与天空暖色无缝融合，没有山脊、建筑轮廓或硬切地平线。
- 体积雾 AABB 顶部由 5.8 m 降至 3.4 m，并对 `depth >= 0.99` 的背景像素直接返回；体积聚光主光柱在 3.4–5.0 m 淡出、侧光柱在 0.9–2.3 m 淡出，避免高画质把上方天空染成橙雾。cloudSea/sky 自定义 shader 移除重复 tonemapping/colorspace，统一由 OutputPass 转换。
- 琴凳保持纯黑，宽度 2.02、深度 0.66、键盘前缘净距 0.34，中心 Z=1.472643；约 78.92 cm 宽、25.80 cm 深、46.10 cm 高，距键盘前缘约 13.32 cm。

### 54.2 自动化与目视验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| 定向单元测试 | 41/41 通过 |
| `npm test` | 26 文件 / 415 项通过 |
| `npm run test:floor-atmosphere` | 7/7 通过，0 console error；覆盖大厅倒影、夕阳桌面/俯视/拉远/移动端、赛博、中低画质与减少动态效果 |
| `npm run test:theme` | 15/15 通过；三主题、1.5 秒过渡、BGM、快速切换与响应式未回归 |
| `npm run test:cinematic` | 30/30 通过，18 张截图，0 console error；琴凳净空与十镜路径未回归 |
| 减少动态效果 | 天空、云海、灰尘与主光呼吸时间均冻结 |

已逐张目视检查本地 [桌面低机位](verification/cloud-sea-01-sunset-low-camera.png)、[俯视](verification/sunset-overhead-after-top.png)、[拉远](verification/sunset-overhead-after-far.png)、[移动端](verification/sunset-overhead-after-mobile.png) 与 [低画质](verification/cloud-sea-02-sunset-low-quality.png)。天空保留深紫至暖金渐变，云海延伸至视野尽头且边缘柔和；没有远山、城市剪影、石地板、灰蓝俯视斑块、方形接缝或假几何光柱。琴凳为纯黑且更窄、更靠近钢琴。

### 54.3 公开发布验收

- 2026-11-29 使用 actionId `eaaf112d-f037-4a71-8496-32f82fbfe502` 更新既有 Site/Project，没有新建站点；最终状态为 `published=true`、`readiness=publication_completed`、`access_mode=public`、`lifecycle=active`，地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。
- 公开产物为 48 文件、38,624,714 字节，0 MIDI、0 source map，`songs/library.json` 为 `[]`。线上 47/47 个非 HTML 文件与本地 `dist-public-latest` 逐文件 SHA-256 一致，首页引用的 CSS、主分包与字体均返回 200；发布平台注入 HTML 运行标记，因此 HTML 不参与逐字节比较。结果见 `verification/public-live-cloud-sea-hashes.json`。
- 浏览器实际加载 `assets/index-C2MlbigZ.js`（358,936 字节，SHA-256 `ae7db61644b9d1c99458e71e8e0884630952ced2f59a6a0cffb47812a5b39679`）、`assets/scene3d-CPr_mjDI.js`（1,050,366 字节，SHA-256 `9c926abfc32a54aaae73ec6c30fdf53e66a05cf507f467c318f9527f709fb38f`）与 `assets/index-Bqyr-igV.css`（53,643 字节，SHA-256 `26feed580811f2458451f63754f3a7e0c192df122d0221250f8a9fa3b8fc1646`）。
- 公开 Chromium 禁用缓存后通过真实 UI 完成开始、自由弹奏、Sunset、相机面板、高位俯视、拉远与移动端流程，共 7 项检查；0 console error、0 失败响应、0 第三方运行请求，`window.__pianoQA` 未暴露，在线曲库为空且未请求任何 `.mid/.midi`。已逐张目视检查公网 [首页](verification/public-live-sunset-overhead-home.png)、[平视夕阳](verification/public-live-sunset-overhead-play.png)、[高位俯视](verification/public-live-sunset-overhead-top.png)、[拉远高位](verification/public-live-sunset-overhead-far.png) 与 [移动端高位](verification/public-live-sunset-overhead-mobile.png)，云海无灰斑、方形接缝或硬切地平线，琴凳纯黑且比例正常。结果见 `verification/public-live-sunset-overhead-results.json`。
- 公开音游生产烟测 6/6 通过：内存 MIDI 本地导入、跟弹启动、真实长条头部 Perfect、竖直光柱与地板无音符倒影、全 Miss 结算和重玩焦点均正常，0 console error、0 第三方运行请求。结果见 `verification/public-live-rhythm-results.json`，截图见 [真实跟弹长条](verification/public-live-falling-notes.png) 与 [曲终结算](verification/public-live-rhythm-results.png)。
- 真实设备、实体键盘、扬声器听感、Safari/Firefox/Edge、移动端发热与真实 GPU 性能仍未测，不以本次无头 Chromium 结果替代。

## 55. 三首内置 MIDI 初始 BPM 统一为 100

### 55.1 实现

- 三首内置 MIDI 继续位于 `public/songs/`，与用户附件的 SHA-256 逐一一致；本地普通构建直接包含三个文件，进入识谱听曲后无需导入即可显示。
- `public/songs/library.json` 与 `src/main.ts` fallback 的固定顺序保持为海阔天空、发如雪、One Last Kiss，三首 `initialBpm` 均设为 100。
- `parseMidi()` 仅对 `builtin` 条目应用 `initialBpm`，因此 UI 的 `♩ = 100 BPM`、实际播放器调度速度、音符条小节线和跟弹计时使用同一基础速度。用户仍可通过 50–150 BPM 滑块和 ±1 按钮微调；本地导入 MIDI 继续保留其原始 BPM。

### 55.2 验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 26 文件 / 415 项通过 |
| `npm run test:score` | 14/14 通过；三首默认顺序、100 BPM 显示与实际调度、滑块微调、本地导入和零漏弹回归通过 |
| `npm run test:falling-notes` | 12/12 通过；100 BPM 基础速度下 150% 调速同步生效 |
| `npm run build` | 通过；51 文件，包含三首 MIDI，曲库顺序与 BPM 为 `100/100/100` |
| `npm run build:public` | 通过；48 文件，0 MIDI，曲库 `[]`，继续遵守用户 MIDI 不公开分发的约束 |
| `npm run verify:assets` | 30 采样、2,012,677 字节，SHA-256 全通过；GLB/keymap 未变，88 键节点 |

已目视检查 [海阔天空 100 BPM 学习页](verification/hai-kuo-tian-kong-100-bpm.png)：曲名、`♩ = 100 BPM`、滑块与播放控件清晰，布局无重叠。普通构建主分包为 `assets/index-CKzPWfe_.js`（SHA-256 `e83733e2f018b9147adedf6bcea9a8dfcbdf7837d4117413d6649d11446ff2ec`），3D 分包为 `assets/scene3d-D7a6CFJ9.js`（SHA-256 `19191e8bdb9ca1a18944c73737cda8722c7429e3c327b35263813ca06efba68d`）。本次未修改 MIDI 内容，未重新发布公网站点。

## 56. 平面跟弹音游下落光柱

### 56.1 实现

- 新增 `src/views/flatFallingNotes.ts`：独立 Canvas 2D 覆盖层直接读取 `ScoreTimeline` 与 `AudioContext.currentTime`，不引入第二套动画时钟。白键和黑键分别使用真实 DOM 键矩形中心生成对应列，光柱严格垂直、匀速向下，无倾斜、拖尾或反向倒影。
- 采用 1.8 秒前置下落时间；普通音符头部触达判定线后消失，长条音符头部钳制在判定线上、尾段向上收短。判定线位于琴键上方 7 px，命中时复用现有发声/高亮链路并生成 5–16 枚金白粒子。
- Canvas 层级为 `z-index:3`，平面钢琴为 `4`，乐谱面板为 `7`；覆盖层不接收指针事件。切回 3D 或离开曲库时隐藏 Canvas、清空粒子与可见音符状态。
- 窄屏乐谱面板压缩为更矮的标题/控件/音符条布局，自动折叠后保留完整下落空间；下落区域计算增加最小净空约束，避免面板与琴键重叠时出现负速度或反向运动。低画质与减少动态效果保留核心光柱并降低光晕/粒子开销。

### 56.2 验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 27 文件 / 422 项通过 |
| `npm run test:flat-falling-notes` | 11/11 通过；覆盖音频时钟、白/黑键对齐、垂直匀速、层级、命中粒子、长条、暂停、BPM、窄屏低画质与 3D/曲库清理 |
| `npm run test:falling-notes` | 12/12 通过；既有 3D 下落音符无回归 |
| `npm run test:score` | 14/14 通过；窄屏谱面折叠、BPM、MIDI 播放与零漏弹回归通过 |
| `npm run verify:assets` | 30 采样哈希通过；GLB/keymap 未修改，88 键节点 |
| `npm run build` | 通过；普通构建继续包含三首用户 MIDI |
| `npm run build:public` | 通过；0 MIDI，`songs/library.json` 为 `[]` |
| 视觉检查 | 已目视检查桌面、长条音符与 390×844 窄屏截图；光柱居中落在对应键列，判定线不遮挡键位标签 |

截图与机器可读结果：[桌面](verification/flat-falling-notes-desktop.png)、[长条音符](verification/flat-falling-notes-hold.png)、[窄屏](verification/flat-falling-notes-mobile.png)、[验收 JSON](verification/flat-falling-notes-results.json)。本次仅完成本地实现与回归，未重新发布公网站点；公开站点仍保持上一已验证版本。真实设备、实体键盘、扬声器听感及其他浏览器未测。

## 57. 移动端竖屏引导与沉浸式全屏

### 57.1 实现

- 新增 `src/ui/mobileExperience.ts`，仅对“宽度小于 768 px + 竖屏 + 粗指针”的触控设备启用引导，避免桌面浏览器拉窄窗口时被误锁。手机判断同时考虑粗指针与 `navigator.maxTouchPoints`，因此超过 768 px 的横屏手机仍可请求全屏。
- `index.html` 增加全屏磨砂遮罩、暖金手机旋转动画和中英文提示“为了获得最佳体验，请横屏使用 / Please rotate your device”。减少动态效果时停止旋转并直接展示横置图标。
- 遮罩显示时，主体验设置 `inert` 与 `aria-hidden=true`，同时发出 `panic`、关闭输入并暂停正在进行的跟弹。转回横屏后移除遮罩和锁定、恢复房间输入与焦点；跟弹保持暂停，由用户主动继续。
- 在“开始”点击的同一次用户手势中调用 `requestFullscreen()`；横屏切换时也尽力请求。全屏不可用、被浏览器拒绝或缺少用户手势时静默回退，不阻断进入流程。
- Viewport 使用 `viewport-fit=cover`；页面和舞台使用 `100vh` 后接 `100dvh`，全屏状态高度设为 `100%` 并保持深色根背景，配合安全区 inset 防止浏览器工具栏区域出现白边。`data-fullscreen` 与开发 QA 快照提供当前全屏状态。
- 本次按用户要求先完成竖屏遮罩与全屏铺满；横屏短屏幕的 UI 整体缩放和固定元素重排暂未实施。

### 57.2 验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 27 文件 / 422 项通过 |
| `npm run test:mobile` | 9/9 通过，0 console error；覆盖磨砂遮罩、旋转动画、inert/ARIA、入口锁定、横屏恢复、手势内全屏、视口铺满、演奏中回竖屏暂停、全屏不支持回退与桌面窄屏不误锁 |
| `npm run test:browser` | 15/15 通过；修正旧断言将 3 个 BGM 文件误计为钢琴采样的问题，现仅统计 `/samples/` 下 30 个钢琴采样 |
| `npm run test:flat-falling-notes` | 11/11 通过 |
| `npm run test:score` | 14/14 通过 |
| `npm run test:falling-notes` | 12/12 通过 |
| `npm run build` | 通过；普通构建继续包含三首用户 MIDI |
| `npm run build:public` | 通过；0 MIDI，`songs/library.json` 为 `[]` |
| `npm run verify:assets` | 30 钢琴采样、2,012,677 字节，SHA-256 全通过；GLB/keymap 未修改，88 键节点 |
| 视觉检查 | 已目视检查 [390×844 竖屏遮罩](verification/mobile-portrait-gate.png) 与 [844×390 横屏全屏](verification/mobile-landscape-fullscreen.png)；提示清晰，页面和 3D Canvas 无白边、无滚动条 |

机器可读结果见 [移动端验收 JSON](verification/mobile-experience-qa.json)。以上为无头 Chromium 的触屏/全屏模拟，不等于实体 iPhone、Android、Safari 或其他浏览器验收；部分浏览器（尤其 iPhone Safari 的普通网页）不支持页面全屏 API，此时使用 `100dvh` 与安全区适配回退。本次未发布公网，公开站点仍是上一已验证无缝云海版本；平面下落光柱与本次移动端改动均尚未上线。

## 58. 海阔天空固定初始 BPM 调整为 87

- `public/songs/library.json` 与 `src/main.ts` fallback 的海阔天空 `initialBpm` 均由 100 调整为 87；发如雪和 One Last Kiss 保持 100，本地导入 MIDI 继续使用原 BPM。
- 未修改任何 MIDI 内容。`npm run typecheck`、`npm run build` 与 `npm run test:score` 14/14 通过；浏览器确认海阔天空实际播放器 BPM、界面数字和滑块初值均为 87，速度比为 1。
- 学习页截图见 [海阔天空 87 BPM](verification/hai-kuo-tian-kong-87-bpm.png)。本节验收时未单独发布公网；该改动随后已随第 59.4 节当前版本发布，公开曲库仍为空。

## 59. 夕阳云海重做为半透明实例化云团

### 59.1 方案与素材

- 按用户要求先检索可直接使用的开源半透明/体积云 GLB。未找到同时满足 CC0、可直接加载且具有所需柔软体积感的候选；Quaternius 的云模型主要是低多边形 FBX/GLTF， Frogatto 云包是像素画，均未集成。
- 采用用户允许的备用方案：本地原创透明 PNG 云团纹理，以 `InstancedMesh` 大量堆叠，不在 WebGL 中运行 VDB 或新增云海 raymarch。新增 `public/textures/sunset-cloud-puff-v1.png`，许可记录见 `CREDITS.md`。
- 原 180×180 m 的 FBM/cellular 噪声云面以及旧云面高度、层数和投影诊断全部移除；没有恢复旧贴图 fog 平面、假几何 Tyndall 光柱或任何外部运行时资源。

### 59.2 实现

- `src/scene/cloudSea.ts` 使用两层 GPU 实例化 Plane：底层 `sunset-cloud-sea-opaque-puffs` 使用 `alphaTest=0.42`、`alphaToCoverage`、`depthWrite=true`，形成密集不透光的承托层；上层 `sunset-cloud-sea-soft-puffs` 使用透明混合、`depthWrite=false` 与较低 alpha 截止值，形成高低错落的柔软轮廓。
- 顶点着色器在视图空间执行 `viewPosition.xy += quad`，云团始终面向相机；每实例独立控制位置、宽高、旋转、透明度与随机种子。水平翻转、色调差异、小幅漂移和确定性摆放减少重复感，减少动态效果时冻结时间。
- 云团纹理自带暖橘顶部与紫灰底部，片元叠加主题夕照、侧光颜色和远景暖色渐隐。高/中/低分别为 400/220/108 个云团；低档仍保留不透明云底，不启用云海体积光线步进。
- 纹理加载前使用透明占位纹理；加载完成回调与 dispose 之间有竞态保护。Scene3D 继续复用主题、画质、逐帧和 dispose 生命周期，Hall/Cyberpunk 云海强度为 0。
- 修复了旧云海测试中残留的 shader 字符串断言，并将《海阔天空》初始 BPM 测试更新为当前配置 `[87, 100, 100]`。

### 59.3 验收

| 检查 | 结果 |
| --- | --- |
| `npm test` | 27 文件 / 422 项通过 |
| `npm run build` | 通过；仅有既有 >500 kB 分包提醒 |
| `npm run build:public` | 通过；0 MIDI，`songs/library.json` 为 `[]` |
| `npm run test:floor-atmosphere` | 7/7 通过，0 console error |
| `npm run test:theme` | 15/15 通过，0 console error |
| `npm run test:lifecycle-quality` | 6/6 通过，覆盖三档与资源生命周期 |
| `npm run verify:assets` | 30 采样 SHA-256 全通过；GLB/keymap 未修改，88 键节点；云纹为本地透明 PNG |
| 视觉检查 | 已目视检查低机位、流动、俯视、拉远、移动端和低画质截图；旧拉丝云面、灰蓝斑块、透明棋盘格与假光柱均未出现 |
| 发布状态 | actionId `26d99e83-7ced-4de3-8c97-cefeb5687639`；`published=true`、`readiness=publication_completed`、Operation 成功并提交，Site 为 active/public |
| 线上验收 | Qoder 内置浏览器加载当前主/CSS/3D 分包与云纹；Cyber → Hall → Sunset 往返通过，空曲库 0 条、0 MIDI 请求、0 外部请求、0 失败请求、0 console error，`window.__pianoQA` 未暴露 |

证据：[夕阳低机位](verification/cloud-sea-01-sunset-low-camera.png)、[云层流动](verification/cloud-sea-01b-sunset-flow.png)、[高位俯视](verification/sunset-overhead-after-top.png)、[拉远](verification/sunset-overhead-after-far.png)、[移动端](verification/sunset-overhead-after-mobile.png)、[低画质](verification/cloud-sea-02-sunset-low-quality.png)。低机位云团具有明确的棉花糖轮廓、暖色顶部和紫灰背光；正俯视时云团投影更平滑，这是 billboard 的视角特性，不宣称等同真实 VDB 或实体设备验收。

### 59.4 公开发布与线上验收

- 2026-11-29 使用 actionId `26d99e83-7ced-4de3-8c97-cefeb5687639` 更新既有 Site/Project，没有新建站点或更换公开地址。发布 Operation `01a22658-6d6f-7dd5-9160-823dc64dbc05` 状态为 succeeded/committed，`get_publish_status` 返回 `published=true`、`readiness=publication_completed`、`blockers=[]`，Site 为 `lifecycle=active`、`access_mode=public`。
- 本次公开产物包含第 57 节平面 Canvas 下落光柱、第 58 节海阔天空 87 BPM 配置和本节实例化云海等已验收本地改动。公开目录为 49 文件、约 39.06 MB；继续排除三首用户 MIDI、MXL/MusicXML、source map 与用户曲库元数据，`songs/library.json` 为 `[]`。
- 公网实际加载 `assets/index-Do6N5qbt.js`、`assets/index-CqG1T2wb.css`、`assets/scene3d-DjUhLEtm.js` 和 `/textures/sunset-cloud-puff-v1.png`。Qoder 内置浏览器完成 Cyber → Hall → Sunset 主题往返，三个主题的 `aria-pressed` 与 Canvas 语义正确；最终停留在 Sunset 完成态。
- 线上识谱听曲曲库显示“还没有乐曲”，0 个曲目条目，仅请求本站 `songs/library.json`，没有请求任何 MIDI。生产页面 `window.__pianoQA` 为 undefined；网络检查 0 外部运行请求、0 失败请求，控制台 0 error。
- 线上完成态截图已目视检查：[公网实例化夕阳云海](verification/public-live-instanced-clouds.png)；机器可读结果见 [公网实例化云海验收 JSON](verification/public-live-instanced-clouds.json)。该页面同时作为本次发布后的内置浏览器交付页保留。
- 旧 actionId `eaaf112d-f037-4a71-8496-32f82fbfe502` 自此成为历史版本，不再代表当前公网内容。实体手机、真实 GPU/集显、Safari/Firefox/Edge、真实扬声器与物理键盘仍未测，不以本次桌面内置浏览器结果替代。

## 60. 夕阳重做为起伏花海与海阔天空真实 87 BPM

### 60.1 根因与修复

- 海阔天空此前只修改了 `SongData.bpm` 的显示/播放器参数，但 Tone.js 已按 MIDI 内嵌的 120 BPM 把 tick 转为秒；界面显示 87 BPM，实际音符时间仍按 120 BPM 播放，所以听起来偏快。
- `src/core/midiImport.ts` 现在仅对内置曲目使用 `secondsPerTick = 60 / targetBpm / midi.header.ppq`，同时转换 `note.ticks`、`note.durationTicks` 与 `midi.durationTicks`。本地导入继续使用 Tone.js 的原始 tempo map，不改变用户文件速度。
- 海阔天空实际时长修正为 272.446839 秒，曲库显示 4:32；发如雪为 247.64875 秒，One Last Kiss 为 284.00875 秒。MIDI 文件字节未修改。
- 新增真实海阔天空文件回归：首个非零音符 onset 为 `60 / 87` 秒、总时长 272.446 秒、`song.bpm=87`；另新增本地导入保持原速回归。

### 60.2 花海实现

- 新增 `src/scene/meadow.ts` 与 `theme-sunset-meadow` 子组，使用 34×32 m、96×88 分段的 `PlaneGeometry` 和确定性高度函数生成柔和起伏山坡；顶点色为暗绿/泥土色，在夕阳下呈暗金色。平整夕阳地板、cloud glow 与夕阳反射关闭。
- 高/中/低画质使用 7,200/3,800/1,600 个 `InstancedMesh` 十字草叶，每个实例 4 个三角形；花朵为 1,500/760/340 个实例，每个花头 13 个三角形；花瓣为 180/90/42 个 `Points`，通过 shader 程序化形状与 wrap 漂移/下落，不使用旧彩色云贴图。
- 草叶与花头通过 `MeshStandardMaterial.onBeforeCompile` 注入统一 `aPhase` 与时间 uniform；主波为 `sin(time*1.32 + worldXZ + phase)`，叠加较慢阵风，花头与茎使用相同相位。减少动态效果时冻结时间。
- 键盘、谱架/踏板通道、琴凳和钢琴主体设置净空：键盘与琴凳不放花草，钢琴足迹只允许极矮草叶；花海可淹没脚轮和琴腿下半截，但琴键、谱架与演奏通道保持可见。
- 主题按 `sunsetFloor` 在 1.5 秒内淡入淡出，blend >0.65 后恢复深度写入；画质只改实例数量与 draw range，不重复分配几何；`tick/snapshot/dispose` 接入 Scene3D 既有生命周期。
- 删除已不再使用的 `src/scene/cloudSea.ts` 与 `public/textures/sunset-cloud-puff-v1.png`，并从 `CREDITS.md` 移除旧云纹记录；最终源码与 `dist` 均不含该贴图。
- 夕阳主题更名为「夕阳花海 / Sunset Meadow」，保留 `[-8.5,3.8,-10]` 低角度主光、左前侧暖光、解析渐变天空、体积雾与受光灰尘；不恢复几何 Tyndall 光柱。
- 十镜第六镜改为 `stage-low-flight`：eye `[0.15,0.58,10.8]` 推进至 `[0.15,1.05,6.4]`，target 从 `[0,1.35,-0.9]` 到 `[0,1.45,-0.9]`，FOV 44→46，形成贴地穿越花海的低机位长镜；总循环仍为 64.8 秒。

### 60.3 本地与生产验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 27 文件 / 423 项通过 |
| `npm run test:score` | 14/14 通过；三首 MIDI、87 BPM、4:32 时长、播放与零漏弹回归通过 |
| `npm run test:floor-atmosphere` | 7/7 通过；花海地形、实例数量、净空、风动、花瓣、主题与三档画质通过 |
| `npm run test:theme` | 15/15 通过；1.5 秒主题联动与响应式回归通过 |
| `npm run test:lifecycle-quality` | 6/6 通过；刷新持久化与本地曲库 LRU 通过 |
| `npm run test:mobile` | 9/9 通过 |
| `npm run test:cinematic` | 31/31 通过，19 张截图；含夕阳贴地第六镜与键盘/钢琴可见性检查 |
| `npm run verify:assets` | 30 采样、2,012,677 字节，SHA-256 通过；GLB/keymap 未修改，88 键节点 |
| `npm run build` | 通过；普通 `dist` 51 文件、38,680,467 字节，含三首 MIDI，0 source map、0 云纹 |
| 生产预览烟测 | 3/3 通过；开始、夕阳花海、三首 MIDI、87 BPM、0 console error、0 外部请求，`__pianoQA` 未暴露 |
| 视觉检查 | 已目视检查生产菜单与学习页；花海包围钢琴，琴键/谱架/琴凳和脚轮关系符合要求 |

本地生产烟测证据：[夕阳花海菜单](verification/production-meadow-menu.png)、[海阔天空 87 BPM](verification/production-meadow-score-87.png)、[结果 JSON](verification/production-meadow-bpm-results.json)。花海专项截图见 [贴地低机位](verification/meadow-05-sunset-low-flight.png)、[风吹花海](verification/meadow-03-sunset-wind.png)、[低画质](verification/meadow-04-sunset-low-quality.png)。

### 60.4 公开发布与线上验收

- 2026-11-29 使用 actionId `65763089-91e5-485b-a5ae-78d8b6015bb4` 更新既有 Site/Project，公开地址保持 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/`。发布 Operation `01a22770-9914-741a-8763-b0ae5a3ac0ad` 为 succeeded/committed，`get_publish_status` 返回 `published=true`、`readiness=publication_completed`、`blockers=[]`，Site 为 active/public。
- 本次按用户明确授权将三首 MIDI 与曲库元数据一并公开；没有上传 MXL/MusicXML、source map、凭证或其他本地文件。三首 MIDI 与用户原文件及 `dist` 的 SHA-256 一致。
- 公网主 JS `assets/index-rApyUaZr.js`、CSS `assets/index-CqG1T2wb.css`、3D 分包 `assets/scene3d-Ceo4d0TO.js` 与三首 MIDI 均和本地 `dist` 逐字节哈希一致。
- 公开 Chromium 5/5 验收通过：开始与夕阳花海渲染、三首曲库顺序与 4:32、海阔天空真实 87 BPM、Hall/Cyber/Sunset 主题往返。0 console error、0 外部运行请求，仅有 2 条用户手势前 autoplay warning；`window.__pianoQA` 未暴露。
- 线上证据：[公网花海菜单](verification/public-live-meadow-menu.png)、[公网海阔天空 87 BPM](verification/public-live-meadow-score-87.png)、[哈希与验收 JSON](verification/public-live-meadow-bpm-results.json)。旧 actionId `d3645799-5e63-4dc6-87e1-90347e4557ae` 和 `26d99e83-7ced-4de3-8c97-cefeb5687639` 自此成为历史版本。
- 真实手机、实体键盘、扬声器听感、Safari/Firefox/Edge 与真实 GPU 性能仍未测；本次结果仅代表本地/公网无头 Chromium 与 Qoder 桌面交付环境。

## 61. 花海加密与最终桌面视觉发布

首版花海在桌面内置浏览器俯视首屏中仍显稀疏，前景存在大片暗色空地。本节在不改变 BPM 修复、主题、交互和镜头结构的前提下完成最终视觉加密。

- 地形扩大为 58×54 m、128×120 分段，草地铺设范围同步扩大，避免近景看到地形边缘。
- 高/中/低草叶调整为 26,000/11,000/4,200，花朵调整为 5,200/1,900/720，程序化花瓣调整为 220/110/50；仍全部使用 InstancedMesh/Points，单 instance 面数不变。
- 提高草叶高度与宽度，扩大花朵尺寸，提亮草叶和花色，并给花头加入轻微暖色自发光以保持逆光下的可读性；没有使用新的贴图或外部素材。
- 键盘、谱架/踏板通道、琴凳和钢琴主体净空规则保持不变。加密后菜单画面中琴键、谱架、琴凳仍完整可见，花海包围钢琴并淹没脚轮与琴腿下半部。

验收结果：`npm run typecheck`、423 项单元测试和生产构建通过；主题 15/15、地板氛围 7/7、生命周期画质 6/6 复跑通过。生产截图 `verification/production-meadow-dense-menu.png` 已目视检查。

2026-11-29 使用 actionId `5ab7502e-08d8-4c0a-a893-c7f016d587ca` 更新既有 Site/Project，发布 Operation `01a22781-79d8-7e2d-8b4c-f14e639aec88` 为 succeeded/committed，`published=true`、`readiness=publication_completed`、`blockers=[]`，公开地址不变。公网实际加载 `assets/index-zd-0L0-t.js`、`assets/index-CqG1T2wb.css`、`assets/scene3d-CfLQHrl9.js`；内置浏览器确认三首曲库、海阔天空学习页真实 87 BPM、加密花海菜单，0 console error、0 外部运行请求，`window.__pianoQA` 未暴露。证据为 `verification/public-live-meadow-dense-menu.png` 与 `verification/public-live-meadow-dense-score-87.png`。actionId `65763089-91e5-485b-a5ae-78d8b6015bb4` 自此成为历史版本。

## 62. 圆形无边界花海与精细植物重构

### 62.1 地形、植物与雾效

- 将上一版 58×54 m 方形加密花海替换为半径 38 m 的圆形径向地形，中心点外扩 92 环、每环 160 段；索引绕序朝上，法线与受光正确。
- 地形、草叶和花头在世界 XZ 半径 27–38 m 执行 shader alpha 渐隐，半径 38 m 完全透明；夕阳体积雾 AABB 同步扩大到 `[-40,0,-38] → [40,4.6,38]`，并在 24–40 m 增加外围厚雾环，避免圆形边界直接切入背景。
- 草叶改为两个交叉弯曲 ribbon，每个 4 段、每实例 16 三角形；花头由五角星/旧低面数改为 `IcosahedronGeometry(0.5,0)` 花苞，每实例 20 三角形。全部继续使用实例化渲染，无新增贴图或外部素材。
- 草叶高/中/低为 36,000/16,000/6,000，花苞为 1,800/800/320，花瓣为 180/90/40。花朵由 72 个随机簇内采样形成自然簇状分布，不再均匀铺满。
- 草叶色板改为暗绿、枯黄、夕阳红和深紫，花苞使用低饱和米褐、灰粉、雾紫与暗金；整体明度低于上一版，由夕阳低角度主光与侧光形成轮廓高光。
- 顶点 shader 使用 1.55 rad/s 空间传播主波与 0.72 rad/s 次波叠加，草叶和花头共享世界相位，形成连续麦浪；减少动态效果时冻结时间。键盘、谱架、琴凳和玩家通道净空规则保持不变。

### 62.2 本地回归与视觉验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 27 文件 / 423 项通过 |
| `npm run test:theme` | 15/15 通过；主题、BGM、快速切换和移动端未回归 |
| `npm run test:floor-atmosphere` | 7/7 通过；圆形地形、边缘淡出、体积雾环、三主题与三档画质通过 |
| `npm run test:lifecycle-quality` | 6/6 通过；刷新持久化与本地曲库 LRU 未回归 |
| `npm run test:cinematic` | 31/31 通过，19 张截图；夕阳贴地第六镜与十镜净空通过 |
| `npm run test:score` | 14/14 通过；三首 MIDI、87 BPM、播放与零漏弹未回归 |
| 视觉检查 | 已目视检查 [低机位](verification/meadow-01-sunset-low-camera.png)、[侧面](verification/meadow-02-sunset-side.png)、[高位俯视](verification/sunset-overhead-after-top.png)、[拉远](verification/sunset-overhead-after-far.png)、[移动端](verification/sunset-overhead-after-mobile.png) 与 [低画质](verification/meadow-04-sunset-low-quality.png)；无方形切口或透明棋盘格，草叶更纤细，花苞不再呈星形，圆形外沿融入雾中 |

本轮主题 QA 首次运行遇到既有 BGM 1.5 秒交叉淡化的采样竞态（主题已切换但音频过渡刚好结束）；未修改功能代码，完整复跑 15/15 通过。真实设备、实体键盘、扬声器听感、Safari/Firefox/Edge、移动端发热与真实 GPU 性能仍未测，不以本次无头 Chromium 结果替代。

### 62.3 公网发布与资源验收

- 复用现有公开 Site/Project 发布普通完整构建（包含三首已授权 MIDI），actionId `818b642e-cc63-4151-95a9-8f11adcec04e`；发布 Operation `01a2279d-7c57-7c05-a13d-803b9657011c` 为 succeeded/committed，`published=true`、`readiness=publication_completed`、`blockers=[]`，站点 active/public。
- 公网主 JS、CSS、3D 分包及三首 MIDI 的 SHA-256 与本地 `dist` 逐一一致：`assets/index-DbK1oYAW.js`、`assets/index-CqG1T2wb.css`、`assets/scene3d-BcvY8ugw.js`；三首 MIDI 字节未变。
- `node scripts/public-round-meadow-qa.mjs` 5/5 通过：生产构建且不暴露 `__pianoQA`、曲库三首及 MIDI 哈希、夕阳圆形花海菜单、海阔天空 4:32 与 87 BPM、0 console error、0 失败请求、0 第三方运行请求。
- 已目视检查公网 [曲库菜单](verification/public-round-meadow-menu.png) 与 [87 BPM 乐谱页](verification/public-round-meadow-score.png)：草叶纤细、花苞簇状分布，圆形外沿融入夕阳薄雾，钢琴、琴凳和玩家通道保持可见。完整数值见 `verification/public-round-meadow-results.json`。

## 63. 手机横屏 UI 避让与曲库滚动

### 63.1 布局实现

- 在 `@media (max-width: 768px)` 内嵌套 `orientation: landscape` 与 `pointer: coarse`，保留用户指定断点的同时，避免桌面窄屏和竖屏误用横屏规则。
- 主题切换器在菜单和演奏状态统一底部居中，`bottom: calc(10px + env(safe-area-inset-bottom))`；按钮保持至少 44 px 触控高度。
- 曲库改为纵向 flex 容器，`.song-list` 使用 `min-height: 0; flex: 1; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y`，隐藏 WebKit/Firefox 滚动条并保留底部安全留白；导入按钮固定在列表下方。
- 悬浮 Guide、快捷提示和旧水印在手机横屏隐藏；Guide 移入右上角更多菜单，更多菜单自身支持纵向滚动。Guide 关闭后焦点返回实际触发入口。
- 顶部返回区与曲库列表分离；窄屏乐谱返回按钮上移 2 px，消除与面板顶部的亚像素重叠。

### 63.2 本地验收

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 27 文件 / 423 项通过 |
| `npm run test:mobile` | 12/12 通过；新增 768×375 主题栏居中、安全区、Guide 菜单、曲库滚动/最后曲目可达/隐藏滚动条/`pan-y`、桌面布局不受影响断言 |
| `npm run test:back` | 15/15 通过；同步修正既有磨砂面板断言，纳入用户授权的结算面板，并验证窄屏 Guide 新入口 |
| `npm run test:score` | 14/14 通过；三首 MIDI、BPM、播放、跟弹和导入未回归 |
| `npm run build:public` | 通过；产物位于 `dist-public-latest`，无 source map、MXL 或 MusicXML |
| 视觉检查 | 已目视检查 `verification/mobile-landscape-768-room.png`、`mobile-landscape-768-more-menu.png`、`mobile-landscape-768-library-scrolled.png`；主题栏底部居中，菜单可滚动，曲库末项可达，返回按钮不遮列表 |

主题 QA 本轮仍遇到既有 BGM 1.5 秒交叉淡化的采样竞态，未修改主题或音频功能代码。真实手机、Safari/Firefox/Edge、实体键盘、扬声器听感与真实 GPU 性能仍未测。

### 63.3 发布阻塞

- 新构建准备发布时首次上传返回 `ECONNRESET`；保留 actionId `1841011c-2f32-4f07-809d-5e39e9454649`，未发布旧产物。
- 最终构建使用 actionId `e7b0096a-f713-499e-bbe7-fc384adbb75c` 重试，Qoder Sites 返回 `sites_quota_exceeded`：已用 3,002,877,541 bytes、预留 1,784,751,786 bytes、请求 594,927,324 bytes，上限 5,368,709,120 bytes。
- 按平台配额规则停止发布，不擅自删除历史部署、不新建站点、不改域名。现有公网版本与 actionId `818b642e-cc63-4151-95a9-8f11adcec04e` 保持不变；横屏 UI 目前仅在本地最新构建中。

## 64. 公开构建修正与再次发布阻塞

### 64.1 构建内容修正

- 发布前复核发现 `build:public` 仍使用旧 `public` 模式：Vite 插件会删除三首 MIDI 并写入空曲库，`main.ts` 也会在该模式移除 fallback 元数据。该规则早于用户明确授权三首 MIDI 公网发布，不能用于当前交付。
- 已移除 `vite.config.ts` 中的 `publicSongGuard`，将 `build:public` 改为生产构建并输出到 `dist-public-latest`；运行时仍只读取同源静态资源，不引入第三方请求。
- 新产物 51 个文件、38,686,218 bytes，包含三首 MIDI 与曲库元数据；无 source map、MXL 或 MusicXML。三首 MIDI 与 `public/songs/` 源文件 SHA-256 逐一一致：海阔天空 `0bedd45e…`、发如雪 `ca8d712e…`、One Last Kiss `76c1f7b6…`。
- 已同步四个公开生产 QA 脚本的旧“空曲库”断言，并更新最新资产哈希检查目标。

### 64.2 回归结果

| 检查 | 结果 |
| --- | --- |
| `npm run build:public` | 通过；51 文件、38,686,218 bytes，包含三首 MIDI |
| `npm test` | 27 文件 / 423 项通过 |
| `npm run test:mobile` | 12/12 通过 |
| `npm run test:back` | 15/15 通过 |
| `npm run test:score` | 14/14 通过 |

### 64.3 再次发布阻塞

- 修正后的完整产物使用 actionId `3bdd7ddc-8760-4843-ae18-382b2115ef0f` 准备发布，Qoder Sites 返回 `sites_quota_exceeded`：已用 2,978,563,805 bytes、预留 2,379,679,110 bytes、请求 594,952,400 bytes，上限 5,368,709,120 bytes。
- 按平台规则停止上传，未删除历史部署、未新建站点、未发布缺少曲目的旧产物。当前公网仍是 actionId `818b642e-cc63-4151-95a9-8f11adcec04e`，横屏 UI 与公开构建修正尚未上线。

### 64.4 存储清理能力复核

- 2026-11-29 再次核查当前 Qoder Sites 的 36 个管理操作，没有删除单个历史部署的接口；`delete_storage_object` 只作用于站点私有 Storage，而该站点的 Storage 为 `disabled`，不能释放部署版本占用的配额。
- Qoder 官方页面中的“站点 / 用量”入口为静态产品展示，没有提供可操作的历史部署列表；本机 Qoder CLI 不可用，Sites workbench 也未打开。没有找到受支持的历史部署删除入口，因此未执行任何删除。
- 最新配额返回：已用 2,763,748,602 bytes、预留 2,379,679,110 bytes、请求 594,952,400 bytes、上限 5,368,709,120 bytes，仍缺口 369,670,992 bytes。待发布 actionId `3bdd7ddc-8760-4843-ae18-382b2115ef0f` 与冻结 ZIP 保持不变。

### 64.5 新站点发布与线上验收

- 2026-11-30 按用户明确要求保留旧站，另建公开站点 `https://nocturne-piano-stage-joutm8afoz6.qoder.zone/`（Site ID `01a22807-3666-7868-b024-af4d3b70c06b`，Project ID `01a22807-3663-72c8-a082-463cf5f8cf97`）。旧站 `https://nocturne-stage-piano-joutm8afoz6.qoder.zone/` 未删除、未覆盖。
- 原 33,235,048 bytes 产物在新站上传阶段多次遇到 `ECONNRESET` / `UND_ERR_SOCKET`。仅对部署副本的三首 BGM 重新编码为 64/64/96 kbps，源音频不变；最终部署包 `dist-public-upload` 为 51 文件、27,346,761 bytes，三首 BGM 均通过 FFmpeg 完整解码。
- 最终 actionId `a43f151d-f767-4719-afb1-e46f2bee7b13` 上传、检查、发布均成功，状态为 `published: true`、`readiness: publication_completed`，访问策略已改为 `public`。
- 线上 50 个静态资源与部署副本逐文件 SHA-256 一致；首页仅由平台追加 Qoder 水印脚本。三首 MIDI 与原授权文件哈希一致，曲库顺序和 BPM 为海阔天空 87、发如雪 100、One Last Kiss 100。
- 公网生产版执行 7 项真实浏览器验收：竖屏横屏引导、横屏无页面滚动、主菜单载入、768px 主题栏与更多菜单/Guide、曲库独立滚动与末曲/导入按钮可见、三首 MIDI 请求正常、无 JavaScript 或控制台错误，全部通过。证据保存在 `verification/live-mobile-*.png`。

### 64.6 1024px 横屏 UI 强制重构与最终发布

- 2026-11-30 按用户反馈移除旧 768px/粗指针限制，改为精确的 `@media (max-width: 1024px) and (orientation: landscape)`。Home 模式标题压缩为 24px、模式间距压缩为 6px，并增加安全区约束与独立滚动，375px 短横屏下两项模式均完整可见且不遮挡底部主题栏。
- 曲库使用 `max-height: 50vh`、`min-height: 0`、`overflow-y: auto`、`touch-action: pan-y`、`overscroll-behavior: contain` 与 `-webkit-overflow-scrolling: touch`；标题/作者/元数据字号和条目间距同步缩小。768×375 实测列表可视高度 188px、内容高度 326px，末曲与导入按钮均可达。
- Sunset/Cyber/Hall 切换器在所有横屏主题下固定底部居中，`bottom: calc(10px + env(safe-area-inset-bottom))`；Guide、快捷提示和旧菜单署名隐藏，Guide 收入右上角更多菜单。
- Qoder 平台水印 shadow-host 使用 `display:block !important`，普通 CSS 无法覆盖。`MobileExperience` 现在监听整个文档的延迟注入，在 1024px 横屏临时移除 `<qoder-sites-badge>`，离开横屏后恢复原节点；线上已验证横屏数量为 0、1280px 宽屏恢复为 1。
- 本地 `npm run typecheck` 通过，423 项单元测试通过，`npm run test:mobile` 扩展为 14/14 通过。最终 actionId `1bd4830b-ed99-4d01-a557-cb5f9beed23f` 发布成功，状态 `published: true`、`readiness: publication_completed`，访问策略保持 `public`。
- 线上 50 个静态资源与最终部署副本逐文件 SHA-256 一致；1024×600、768×375 均无页面溢出、无 UI 遮挡、无控制台错误，三首曲目顺序保持海阔天空、发如雪、One Last Kiss。证据为 `verification/live-mobile-1024-landscape.png`、`verification/live-mobile-768-landscape.png`、`verification/live-mobile-768-library-scrolled.png`。

