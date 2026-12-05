# 素材与许可

## 3D 模型

- **Grand Piano** — Amatsukast
- 来源：项目原有 `public/models/piano_keys.glb`（未修改）
- 许可：CC BY-NC-SA 4.0
- 说明：模型文件保持原样；仅在运行时调整材质与灯光。
- **Cyberpunk Synthesizer / DJ Turntable / CDJ** — 本项目原创程序化几何
  - 实现：`src/scene/cyberSynth.ts`，运行时使用 Three.js 生成
  - 许可：本项目原创资源，以 CC0 1.0 提供
  - 说明：无外部模型、贴图或第三方素材依赖；候选外部 DJ 模型因许可非 CC0 未集成。

## HDRI

- **Brown Photostudio 01** — Poly Haven
- 来源：https://polyhaven.com/a/brown_photostudio_01
- 文件：`public/hdri/brown_photostudio_01_1k.hdr`（1K HDR）
- 许可：CC0 1.0（可商用、无需署名；此处仍记录来源）
- 用途：钢琴漆面、地板和暗部反射；运行时本地加载，不联网。

## 音频

- 30 个钢琴采样为本项目原有本地资源（`public/samples/`），来源与许可见 `report.md` / 原有交接记录。
- **Clair de Lune** — Claude Debussy（1890–1905，已超过公有领域期限）
  - 文件：`public/audio/bgm/clair-de-lune.mp3`
  - 说明：使用 Notagen 页面提供的公有领域 MIDI 转录作为音符数据，在本项目内通过 Web Audio 与上述本地钢琴采样重新渲染，再转码为单声道 128 kbps MP3；未使用第三方商业录音。
  - 来源：https://notagen.ai/zh-cn/sheet-music/clair-de-lune
  - 许可：本项目渲染版本以 CC0 1.0 提供。
- **Piano Sonata No. 11 in A major, K. 331 — I. Andante grazioso** — Wolfgang Amadeus Mozart
  - 文件：`public/audio/bgm/sunset-mozart-k331.mp3`
  - 说明：使用 Mutopia Project 提供的公有领域 MIDI 分曲作为音符数据，将主题与六段变奏依次合并，在本项目内通过 Web Audio `OfflineAudioContext` 与既有 30 个本地钢琴采样重新渲染为单声道 32 kHz / 16-bit PCM WAV，再转码为 128 kbps MP3；未使用第三方商业录音。
  - 来源：https://www.mutopiaproject.org/cgibin/make-table.cgi?searchingfor=331&Composer=MozartWA
  - 许可：MIDI 原谱与音符数据属于公有领域；本项目渲染版本以 CC0 1.0 提供。
- **Electronic Synth** — Alex McCulloch / Pro Sensory
  - 文件：`public/audio/bgm/cyberpunk-electronic-synth.mp3`
  - 来源：https://opengameart.org/content/electronic-synth
  - 许可：CC0 1.0。
- 运行时音频全部本地，不请求第三方网络。

## 说明

新增视觉与音频资源只使用 CC0 许可；如果后续加入红幕/木地板贴图或新音频，继续在此登记名称、来源与许可。
