import * as THREE from 'three';
import { midiName, type EventBus, type NoteSource } from '../core/events';
import { MAX_MIDI, MIN_MIDI } from '../core/keyboardMap';

type Axis = 'x' | 'y' | 'z';

export type KeySpec = {
  midi: number;
  note: string;
  node: string;
  type: 'white' | 'black';
  maxDeg: number;
  pivot: [number, number, number];
  axis?: Axis;
  [extra: string]: unknown;
};

export type KeyMap = {
  press: {
    whiteDeg: number;
    blackDeg: number;
    frontDownSign: number;
    exceptionsAtDefault: string[];
    axis?: Axis;
    [extra: string]: unknown;
  };
  keys: KeySpec[];
  [extra: string]: unknown;
};

function invalid(detail: string): never {
  throw new Error(`琴键映射无效：${detail}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    invalid(`${path} 必须是对象`);
  }
  return value as Record<string, unknown>;
}

function finite(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    invalid(`${path} 必须是有限数值`);
  }
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim()) invalid(`${path} 必须是非空字符串`);
  return value;
}

function axis(value: unknown, path: string): Axis {
  if (value === undefined) return 'x';
  if (value !== 'x' && value !== 'y' && value !== 'z') invalid(`${path} 必须是 x、y 或 z`);
  return value;
}

export function validateKeyMap(data: unknown): KeyMap {
  const map = record(data, 'keymap');
  const press = record(map.press, 'press');
  const whiteDeg = finite(press.whiteDeg, 'press.whiteDeg');
  const blackDeg = finite(press.blackDeg, 'press.blackDeg');
  if (whiteDeg <= 0 || blackDeg <= 0) invalid('默认按键角度必须大于 0');
  const frontDownSign = finite(press.frontDownSign, 'press.frontDownSign');
  if (frontDownSign !== 1 && frontDownSign !== -1) invalid('press.frontDownSign 必须是 1 或 -1');
  const defaultAxis = axis(press.axis, 'press.axis');
  if (!Array.isArray(press.exceptionsAtDefault)) invalid('press.exceptionsAtDefault 必须是音名数组');
  const exceptionsAtDefault = Array.from(press.exceptionsAtDefault, (note, index) =>
    text(note, `press.exceptionsAtDefault[${index}]`));
  if (new Set(exceptionsAtDefault).size !== exceptionsAtDefault.length) {
    invalid('press.exceptionsAtDefault 中的音名不能重复');
  }
  if (!Array.isArray(map.keys) || map.keys.length !== 88) invalid('keys 必须包含完整的 88 个琴键（MIDI 21..108）');
  const midis = new Set<number>();
  const nodes = new Set<string>();
  const keys = Array.from(map.keys, (value, index): KeySpec => {
    const path = `keys[${index}]`;
    const key = record(value, path);
    const midi = finite(key.midi, `${path}.midi`);
    if (!Number.isInteger(midi) || midi < MIN_MIDI - 3 || midi > MAX_MIDI) invalid(`${path}.midi 必须是 ${MIN_MIDI - 3}..${MAX_MIDI} 的整数`);
    if (midis.has(midi)) invalid(`${path}.midi 重复：${midi}`);
    midis.add(midi);
    const note = text(key.note, `${path}.note`);
    if (note !== midiName(midi)) invalid(`${path}.note 与 MIDI ${midi} 不匹配`);
    const node = text(key.node, `${path}.node`);
    if (nodes.has(node)) invalid(`${path}.node 重复：${node}`);
    nodes.add(node);
    if (key.type !== 'white' && key.type !== 'black') invalid(`${path}.type 必须是 white 或 black`);
    if ((key.type === 'black') !== note.includes('#')) invalid(`${path}.type 与音名 ${note} 不匹配`);
    const maxDeg = finite(key.maxDeg, `${path}.maxDeg`);
    if (maxDeg < 0) invalid(`${path}.maxDeg 不能小于 0`);
    if (!Array.isArray(key.pivot) || key.pivot.length !== 3) invalid(`${path}.pivot 必须是三个有限数值`);
    const pivot = Array.from(key.pivot, (component, i) => finite(component, `${path}.pivot[${i}]`)) as [number, number, number];
    return { ...key, midi, note, node, type: key.type, maxDeg, pivot, axis: key.axis === undefined ? defaultAxis : axis(key.axis, `${path}.axis`) };
  });
  const notes = new Set(keys.map(key => key.note));
  for (const note of exceptionsAtDefault) {
    if (!notes.has(note)) invalid(`press.exceptionsAtDefault 包含未知音名：${note}`);
  }
  return {
    ...map,
    press: { ...press, whiteDeg, blackDeg, frontDownSign, exceptionsAtDefault, axis: defaultAxis },
    keys,
  };
}

type EmissiveMaterial = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
type MaterialBaseline = {
  material: EmissiveMaterial;
  color: THREE.Color;
  intensity: number;
};
type AnimatedKey = {
  spec: KeySpec;
  mesh: THREE.Mesh;
  originalMaterial: THREE.Material | THREE.Material[];
  materials: MaterialBaseline[];
  position: THREE.Vector3;
  rotation: THREE.Euler;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
  matrix: THREE.Matrix4;
  axis: Axis;
  limitDeg: number;
  limit: number;
  held: Map<NoteSource | 'state', true>;
  angle: number;
  highlight: number;
  heldColor: THREE.Color;
  expected: boolean;
  expectedGlow: number;
  wrongRemaining: number;
  wrongGlow: number;
};

// 规格 2.1/3.2：玩家按下与示范播放都是暖金；青绿只用于“接下来该按的键”。
const PLAYER = new THREE.Color('#e6b566').multiplyScalar(2.0);
const AUTOPLAY = new THREE.Color('#f2c98a').multiplyScalar(1.7);
const EXPECTED = new THREE.Color('#7fd6c9').multiplyScalar(0.55);
const WRONG = new THREE.Color('#ef5965').multiplyScalar(6);
const IVORY = new THREE.Color('#f0e4cc');

function damp(current: number, target: number, rate: number, dt: number): number {
  const next = target + (current - target) * Math.exp(-rate * dt);
  return Math.abs(next - target) < 1e-8 ? target : next;
}

export class KeyAnimator {
  private readonly keys: AnimatedKey[] = [];
  private readonly byMidi = new Map<number, AnimatedKey>();
  private readonly off: (() => void)[] = [];
  private disposed = false;
  private cloneCount = 0;
  private readonly sign: number;

  constructor(root: THREE.Object3D, map: KeyMap, bus: EventBus) {
    const validated = validateKeyMap(map);
    this.sign = validated.press.frontDownSign;
    const named = new Map<string, THREE.Object3D[]>();
    root.traverse(object => {
      const matches = named.get(object.name);
      if (matches) matches.push(object);
      else named.set(object.name, [object]);
    });
    // 先校验所有绑定，再克隆，失败时不留下半初始化的场景。
    const bindings = validated.keys.map(spec => {
      const matches = named.get(spec.node);
      if (!matches?.length) throw new Error(`琴键动画初始化失败：缺少网格 ${spec.node}（${spec.note}）`);
      if (matches.length !== 1) throw new Error(`琴键动画初始化失败：节点名称重复 ${spec.node}`);
      const mesh = matches[0];
      if (!(mesh instanceof THREE.Mesh)) throw new Error(`琴键动画初始化失败：${spec.node} 必须是 THREE.Mesh`);
      const materials = Array.isArray(mesh.material) ? Array.from(mesh.material) : [mesh.material];
      if (!materials.length || materials.some(material => !(material instanceof THREE.MeshStandardMaterial))) {
        throw new Error(`琴键动画初始化失败：${spec.node} 的每个材质必须是支持 emissive 的 MeshStandardMaterial 或 MeshPhysicalMaterial`);
      }
      return { spec, mesh, materials: materials as EmissiveMaterial[] };
    });
    try {
      for (const { spec, mesh, materials } of bindings) {
        const baselines: MaterialBaseline[] = [];
        const limitDeg = Math.min(
          spec.type === 'white' ? validated.press.whiteDeg : validated.press.blackDeg, spec.maxDeg);
        const key: AnimatedKey = {
          spec, mesh, originalMaterial: mesh.material, materials: baselines,
          position: mesh.position.clone(), rotation: mesh.rotation.clone(), quaternion: mesh.quaternion.clone(),
          scale: mesh.scale.clone(), matrix: mesh.matrix.clone(), axis: spec.axis ?? 'x',
          limitDeg, limit: THREE.MathUtils.degToRad(limitDeg),
          held: new Map(), angle: 0, highlight: 0, heldColor: PLAYER.clone(),
          expected: false, expectedGlow: 0, wrongRemaining: 0, wrongGlow: 0,
        };
        this.keys.push(key);
        this.byMidi.set(spec.midi, key);
        for (const original of materials) {
          const material = original.clone();
          if (spec.type === 'white') material.color.lerp(IVORY, 0.18);
          // 顶面法线平滑会形成波纹；按局部法线方向修正顶面，避免把白键前端侧面误判为顶面。
          material.onBeforeCompile = shader => {
            shader.vertexShader = 'varying vec3 vKeyLocalNormal;\n' + shader.vertexShader;
            shader.vertexShader = shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nvKeyLocalNormal = normal;',
            );
            shader.fragmentShader = 'varying vec3 vKeyLocalNormal;\n' + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <normal_fragment_begin>',
              `float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
               float topWeight = smoothstep(0.35, 0.9, vKeyLocalNormal.y);
               vec3 topNormal = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
               vec3 normal = normalize(mix(normalize(vNormal), topNormal, topWeight));
               #ifdef DOUBLE_SIDED
                 normal *= faceDirection;
               #endif
               vec3 nonPerturbedNormal = normal;`,
            );
          };
          material.customProgramCacheKey = () => 'piano-key-top-normal-v2';
          material.needsUpdate = true;
          baselines.push({ material, color: material.emissive.clone(), intensity: material.emissiveIntensity });
          this.cloneCount++;
        }
        mesh.material = Array.isArray(key.originalMaterial)
          ? baselines.map(base => base.material) : baselines[0].material;
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
    this.off.push(
      bus.on('noteOn', ({ midi, source, velocity }) => {
        if (midi < MIN_MIDI || midi > MAX_MIDI) return;
        const key = this.byMidi.get(midi);
        if (!key) return;
        if (velocity <= 0) {
          key.held.delete(source);
          if (source !== 'autoplay') key.held.delete('state');
        } else {
          if (source !== 'autoplay') key.held.delete('state');
          key.held.set(source, true);
        }
      }),
      bus.on('noteOff', ({ midi, source }) => {
        if (midi < MIN_MIDI || midi > MAX_MIDI) return;
        const key = this.byMidi.get(midi);
        key?.held.delete(source);
        if (source !== 'autoplay') key?.held.delete('state');
      }),
      bus.on('state', ({ active }) => {
        const held = new Set(active.filter(midi => midi >= MIN_MIDI && midi <= MAX_MIDI));
        for (const key of this.keys) {
          if (!held.has(key.spec.midi)) {
            for (const source of key.held.keys()) {
              if (source !== 'autoplay') key.held.delete(source);
            }
          } else if (!key.held.size) {
            // 加载之前的 noteOn 不会重放；父级初始化后的 state 补齐玩家持有。
            key.held.set('state', true);
          }
        }
      }),
      bus.on('expect', midis => {
        const expected = new Set(midis.filter(midi => midi >= MIN_MIDI && midi <= MAX_MIDI));
        for (const key of this.keys) key.expected = expected.has(key.spec.midi);
      }),
      bus.on('judge', ({ midi, correct }) => {
        if (midi < MIN_MIDI || midi > MAX_MIDI) return;
        const key = this.byMidi.get(midi);
        if (key) key.wrongRemaining = correct ? 0 : 0.45;
      }),
      bus.on('panic', () => {
        for (const key of this.keys) {
          key.held.clear();
          key.expected = false;
          key.wrongRemaining = 0;
        }
      }),
    );
  }

  tick(dt: number): void {
    if (this.disposed) return;
    if (!Number.isFinite(dt) || dt < 0) throw new Error('琴键动画 tick(dt) 需要非负有限秒数');
    if (dt === 0) return;
    for (const key of this.keys) {
      const pressed = key.held.size > 0;
      const target = pressed ? key.limit * this.sign : 0;
      const angle = THREE.MathUtils.clamp(damp(key.angle, target, pressed ? 32 : 14, dt), -key.limit, key.limit);
      if (angle !== key.angle) {
        key.angle = angle;
        // GLB 顶点已经相对轴心，不重设 position，也不再添加 pivot。
        key.mesh.rotation[key.axis] = key.rotation[key.axis] + angle;
        if (!key.mesh.matrixAutoUpdate) key.mesh.updateMatrix();
      }
      key.highlight = damp(key.highlight, pressed ? 1 : 0, pressed ? 22 : 10, dt);
      if (pressed) {
        const playerHeld = key.held.size > (key.held.has('autoplay') ? 1 : 0);
        key.heldColor.copy(playerHeld ? PLAYER : AUTOPLAY);
      }
      key.expectedGlow = damp(key.expectedGlow, key.expected ? 1 : 0, key.expected ? 22 : 10, dt);
      // 用 dt 管理短暂判错，跨越结束时刻也保持帧率无关，不创建异步定时器。
      const wrongDt = Math.min(dt, key.wrongRemaining);
      if (wrongDt > 0) key.wrongGlow = damp(key.wrongGlow, 1, 22, wrongDt);
      key.wrongRemaining = Math.max(0, key.wrongRemaining - dt);
      if (dt > wrongDt) key.wrongGlow = damp(key.wrongGlow, 0, 10, dt - wrongDt);
      for (const base of key.materials) {
        if (key.highlight === 0 && key.expectedGlow === 0 && key.wrongGlow === 0) {
          base.material.emissive.copy(base.color);
          base.material.emissiveIntensity = base.intensity;
        } else {
          const r = key.heldColor.r * key.highlight + EXPECTED.r * key.expectedGlow + WRONG.r * key.wrongGlow;
          const g = key.heldColor.g * key.highlight + EXPECTED.g * key.expectedGlow + WRONG.g * key.wrongGlow;
          const b = key.heldColor.b * key.highlight + EXPECTED.b * key.expectedGlow + WRONG.b * key.wrongGlow;
          base.material.emissive.setRGB(base.color.r * base.intensity + r, base.color.g * base.intensity + g, base.color.b * base.intensity + b);
          base.material.emissiveIntensity = 1;
        }
      }
    }
  }

  snapshot() {
    const uniqueMaterials = new Set<string>();
    const keys = this.keys.map(key => {
      const materials = Array.isArray(key.mesh.material) ? key.mesh.material : [key.mesh.material];
      const originals = Array.isArray(key.originalMaterial) ? key.originalMaterial : [key.originalMaterial];
      for (const material of materials) uniqueMaterials.add(material.uuid);
      return {
        midi: key.spec.midi, note: key.spec.note, maxDeg: key.spec.maxDeg,
        angleDeg: THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(key.angle), -key.limitDeg, key.limitDeg),
        targetDeg: key.held.size && key.limitDeg > 0 ? key.limitDeg * this.sign : 0,
        highlight: key.highlight,
        emissive: (materials[0] as EmissiveMaterial).emissive.toArray(),
        materialUuid: materials[0].uuid, originalMaterialUuid: originals[0].uuid,
        materialUuids: materials.map(material => material.uuid),
        originalMaterialUuids: originals.map(material => material.uuid),
        position: key.mesh.position.toArray(), pressed: key.held.size > 0,
        sources: [...key.held.keys()], expected: key.expectedGlow, wrong: key.wrongGlow,
      };
    });
    return {
      keys, missing: [] as string[], cloneCount: this.cloneCount, uniqueMaterials: uniqueMaterials.size,
      highlightOnly: this.keys.filter(key => key.spec.maxDeg === 0).map(key => key.spec.note),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.off) off();
    this.off.length = 0;
    for (const key of this.keys) {
      key.mesh.material = key.originalMaterial;
      key.mesh.position.copy(key.position);
      key.mesh.rotation.copy(key.rotation);
      if (!key.mesh.quaternion.equals(key.quaternion)) key.mesh.quaternion.copy(key.quaternion);
      key.mesh.scale.copy(key.scale);
      key.mesh.matrix.copy(key.matrix);
      key.mesh.matrixWorldNeedsUpdate = true;
      key.held.clear();
      key.angle = key.highlight = key.expectedGlow = key.wrongGlow = key.wrongRemaining = 0;
      key.expected = false;
      for (const base of key.materials) base.material.dispose();
    }
  }
}
