// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import keymapJSON from '../public/models/keymap.json';
import { EventBus, type NoteSource } from '../src/core/events';
import { KeyAnimator, validateKeyMap, type KeyMap } from '../src/views/keyAnimator';

const animators: KeyAnimator[] = [];
afterEach(() => {
  for (const animator of animators) animator.dispose();
  animators.length = 0;
  vi.restoreAllMocks();
});

function makeRoot(material: THREE.Material | THREE.Material[] = new THREE.MeshStandardMaterial({
  color: '#ece9e1', roughness: 0.37, metalness: 0.12,
}), map: KeyMap = validateKeyMap(keymapJSON)) {
  const root = new THREE.Group();
  const keys = new THREE.Group();
  keys.name = 'Keys';
  root.add(keys);
  const geometry = new THREE.BoxGeometry(0.04, 0.03, 0.3);
  const meshes = new Map<number, THREE.Mesh>();
  for (const spec of map.keys) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = spec.node;
    mesh.position.fromArray(spec.pivot);
    keys.add(mesh);
    meshes.set(spec.midi, mesh);
  }
  const body = new THREE.Mesh(geometry, Array.isArray(material) ? material[0] : material);
  body.name = 'Body';
  root.add(body);
  return { root, meshes, material, body, geometry, map };
}

function setup(material?: THREE.Material | THREE.Material[], map?: KeyMap) {
  const fixture = makeRoot(material, map);
  const bus = new EventBus();
  const animator = new KeyAnimator(fixture.root, fixture.map, bus);
  animators.push(animator);
  return { ...fixture, bus, animator };
}

function note(bus: EventBus, event: 'noteOn' | 'noteOff', midi: number, source: NoteSource = 'keyboard', velocity = 0.8) {
  bus.emit(event, { midi, source, velocity, time: 0 });
}

function state(bus: EventBus, active: number[]) {
  bus.emit('state', { baseMidi: 48, active, sustain: false, enabled: true });
}

function key(animator: KeyAnimator, midi = 60) {
  return animator.snapshot().keys.find(value => value.midi === midi)!;
}

function emission(mesh: THREE.Mesh): THREE.MeshStandardMaterial {
  return (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
}

function expectColor(actual: THREE.Color, expected: THREE.Color, precision = 10) {
  expect(actual.r).toBeCloseTo(expected.r, precision);
  expect(actual.g).toBeCloseTo(expected.g, precision);
  expect(actual.b).toBeCloseTo(expected.b, precision);
}

type RawMap = { press: Record<string, unknown>; keys: Record<string, unknown>[]; [extra: string]: unknown };
function raw(): RawMap {
  return structuredClone(keymapJSON) as unknown as RawMap;
}

describe('真实 keymap 校验', () => {
  it('读取真实 JSON，保留 88 键、限制、轴心和额外字段，不修改输入', () => {
    const data = raw();
    const before = structuredClone(data);
    const map = validateKeyMap(data);
    expect(map.keys).toHaveLength(88);
    expect(map.keys.map(spec => spec.midi)).toEqual(Array.from({ length: 88 }, (_, i) => i + 21));
    expect(map.press).toMatchObject({ whiteDeg: 2, blackDeg: 2, frontDownSign: 1, axis: 'x' });
    expect(map.press.exceptionsAtDefault).toEqual(keymapJSON.press.exceptionsAtDefault);
    expect(map.keys.filter(spec => spec.maxDeg === 0).map(spec => spec.note))
      .toEqual(['A0', 'E5', 'F5', 'G5', 'B7', 'C8']);
    expect(map.keys.find(spec => spec.note === 'B4')?.maxDeg).toBe(1.5);
    expect(map.keys[0].pivot).toEqual(keymapJSON.keys[0].pivot);
    expect(map.model).toBe(keymapJSON.model);
    expect(map.keys[0].bbox).toEqual(keymapJSON.keys[0].bbox);
    expect(data).toEqual(before);
  });

  it('仅缺省轴回到 x，显式 y/z 可用且每键轴覆盖默认轴', () => {
    const data = raw();
    delete data.press.axis;
    for (const spec of data.keys) delete spec.axis;
    expect(validateKeyMap(data).keys.every(spec => spec.axis === 'x')).toBe(true);
    data.press.axis = 'y';
    data.keys[0].axis = 'z';
    const map = validateKeyMap(data);
    expect(map.press.axis).toBe('y');
    expect(map.keys[0].axis).toBe('z');
    expect(map.keys[1].axis).toBe('y');
  });

  it.each([null, undefined, [], 'not json', 42, {}, { press: null }, { press: [] }])('顶层错误 %j 给出友好错误', data => {
    expect(() => validateKeyMap(data)).toThrow(/琴键映射无效/);
  });

  const invalidCases: [string, (data: RawMap) => void, RegExp][] = [
    ['缺少按键数组', data => { delete (data as Partial<RawMap>).keys; }, /88/],
    ['按键不是数组', data => { data.keys = {} as RawMap['keys']; }, /88/],
    ['缺一键', data => { data.keys.pop(); }, /88/],
    ['多一键', data => { data.keys.push(data.keys[0]); }, /88/],
    ['按键数组空洞', data => { delete data.keys[0]; }, /keys\[0\]/],
    ['轴心数组空洞', data => { data.keys[0].pivot = new Array(3); }, /pivot/],
    ['按键不是对象', data => { data.keys[0] = null as unknown as Record<string, unknown>; }, /keys\[0\]/],
    ['MIDI 重复', data => { data.keys[1].midi = 21; }, /midi 重复/],
    ['MIDI 低于 GLB 最低音', data => { data.keys[0].midi = 20; }, /21\.\.108/],
    ['MIDI 超出 GLB 最高音', data => { data.keys[87].midi = 109; }, /21\.\.108/],
    ['MIDI 小数', data => { data.keys[0].midi = 21.5; }, /整数/],
    ['MIDI NaN', data => { data.keys[0].midi = NaN; }, /midi.*有限/],
    ['节点重复', data => { data.keys[1].node = data.keys[0].node; }, /node 重复/],
    ['节点缺失', data => { delete data.keys[0].node; }, /node/],
    ['节点空白', data => { data.keys[0].node = ' '; }, /node/],
    ['音名缺失', data => { delete data.keys[0].note; }, /note/],
    ['音名错配', data => { data.keys[0].note = 'C4'; }, /不匹配/],
    ['键型错误', data => { data.keys[0].type = 'red'; }, /type/],
    ['键型错配', data => { data.keys[0].type = 'black'; }, /type/],
    ['白键默认角缺失', data => { delete data.press.whiteDeg; }, /whiteDeg/],
    ['白键默认角为零', data => { data.press.whiteDeg = 0; }, /大于 0/],
    ['黑键默认角为负', data => { data.press.blackDeg = -2; }, /大于 0/],
    ['默认角字符串', data => { data.press.whiteDeg = '2'; }, /whiteDeg/],
    ['默认角无限', data => { data.press.blackDeg = Infinity; }, /blackDeg/],
    ['默认角 NaN', data => { data.press.whiteDeg = NaN; }, /whiteDeg/],
    ['下沉符号缺失', data => { delete data.press.frontDownSign; }, /frontDownSign/],
    ['下沉符号为零', data => { data.press.frontDownSign = 0; }, /frontDownSign/],
    ['下沉符号不是单位符号', data => { data.press.frontDownSign = 2; }, /frontDownSign/],
    ['默认轴错误', data => { data.press.axis = 'w'; }, /axis/],
    ['默认轴 null', data => { data.press.axis = null; }, /axis/],
    ['每键轴错误', data => { data.keys[0].axis = [1, 0, 0]; }, /axis/],
    ['上限缺失', data => { delete data.keys[0].maxDeg; }, /maxDeg/],
    ['上限负数', data => { data.keys[0].maxDeg = -1; }, /maxDeg/],
    ['上限无限', data => { data.keys[0].maxDeg = Infinity; }, /maxDeg/],
    ['上限字符串', data => { data.keys[0].maxDeg = '0'; }, /maxDeg/],
    ['轴心缺失', data => { delete data.keys[0].pivot; }, /pivot/],
    ['轴心维数错误', data => { data.keys[0].pivot = [1, 2]; }, /pivot/],
    ['轴心无限', data => { data.keys[0].pivot = [0, Infinity, 0]; }, /pivot/],
    ['轴心非数值', data => { data.keys[0].pivot = [0, '1', 0]; }, /pivot/],
    ['例外数组缺失', data => { delete data.press.exceptionsAtDefault; }, /exceptionsAtDefault/],
    ['例外数组错误', data => { data.press.exceptionsAtDefault = 'A0'; }, /exceptionsAtDefault/],
    ['例外音名错误', data => { data.press.exceptionsAtDefault = [null]; }, /exceptionsAtDefault/],
    ['例外音名未知', data => { data.press.exceptionsAtDefault = ['C9']; }, /未知音名/],
    ['例外音名重复', data => { data.press.exceptionsAtDefault = ['A0', 'A0']; }, /重复/],
  ];
  it.each(invalidCases)('%s 不静默回退', (_label, mutate, detail) => {
    const data = raw();
    mutate(data);
    expect(() => validateKeyMap(data)).toThrow(/琴键映射无效/);
    expect(() => validateKeyMap(data)).toThrow(detail);
  });
});

describe('88 键绑定和安全按压', () => {
  it('每键克隆共享材质，静止快照和原场景保持一致', () => {
    const { animator, meshes, material, body, root, map } = setup();
    const snapshot = animator.snapshot();
    expect(snapshot.missing).toEqual([]);
    expect(snapshot.cloneCount).toBe(88);
    expect(snapshot.uniqueMaterials).toBe(88);
    expect(snapshot.highlightOnly).toEqual(['A0', 'E5', 'F5', 'G5', 'B7', 'C8']);
    expect(new Set(snapshot.keys.map(value => value.materialUuid)).size).toBe(88);
    for (const spec of map.keys) {
      const mesh = meshes.get(spec.midi)!;
      expect(mesh.material).not.toBe(material);
      expect(mesh.position.toArray()).toEqual(spec.pivot);
      expect(key(animator, spec.midi)).toMatchObject({
        note: spec.note, maxDeg: spec.maxDeg, angleDeg: 0, targetDeg: 0,
        highlight: 0, emissive: [0, 0, 0], originalMaterialUuid: (material as THREE.Material).uuid, pressed: false,
      });
    }
    expect(body.material).toBe(material);
    expect(root.children.map(child => child.name)).toEqual(['Keys', 'Body']);
    const snapshotSpy = vi.spyOn(animator, 'snapshot');
    animator.tick(1 / 60);
    expect(snapshotSpy).not.toHaveBeenCalled();
  });

  it('真实 88 键逐项使用默认角与 maxDeg 最小值，永不越界', () => {
    const { animator, bus, meshes, map } = setup();
    for (const spec of map.keys) note(bus, 'noteOn', spec.midi);
    for (const dt of [1 / 240, 1 / 120, 1 / 60, 0.1, 2]) {
      animator.tick(dt);
      for (const value of animator.snapshot().keys) {
        const spec = map.keys.find(spec => spec.midi === value.midi)!;
        const target = spec.midi < 24 ? 0 : Math.min(map.press[spec.type === 'white' ? 'whiteDeg' : 'blackDeg'], spec.maxDeg);
        expect(value.targetDeg).toBeCloseTo(target, 12);
        expect(value.angleDeg).toBeGreaterThanOrEqual(0);
        if (spec.midi < 24) expect(value).toMatchObject({ pressed: false, highlight: 0, targetDeg: 0, angleDeg: 0 });
        expect(value.angleDeg).toBeLessThanOrEqual(spec.maxDeg);
        expect(value.angleDeg).toBeLessThanOrEqual(target);
        expect(meshes.get(spec.midi)!.position.toArray()).toEqual(spec.pivot);
      }
    }
    expect(key(animator, 71).angleDeg).toBeCloseTo(1.5, 12);
    expect(key(animator, 61).angleDeg).toBeCloseTo(2, 12);
    for (const spec of map.keys) note(bus, 'noteOff', spec.midi);
    animator.tick(3);
    expect(animator.snapshot().keys.every(value => value.angleDeg === 0 && value.highlight === 0)).toBe(true);
  });

  it('可弹区内五个零上限琴键只发光不旋转，A0–B0 始终静止不发光', () => {
    const fixture = makeRoot();
    const zeroKeys = fixture.map.keys.filter(spec => spec.maxDeg === 0);
    expect(zeroKeys).toHaveLength(6);
    for (const spec of zeroKeys) fixture.meshes.get(spec.midi)!.rotation.x = 0.13;
    const bus = new EventBus();
    const animator = new KeyAnimator(fixture.root, fixture.map, bus);
    animators.push(animator);
    for (const spec of zeroKeys) note(bus, 'noteOn', spec.midi);
    for (const midi of [22, 23]) note(bus, 'noteOn', midi);
    animator.tick(0.4);
    for (const spec of zeroKeys) {
      const snapshot = key(animator, spec.midi);
      expect(snapshot.angleDeg).toBe(0); expect(snapshot.targetDeg).toBe(0);
      expect(fixture.meshes.get(spec.midi)!.rotation.x).toBe(0.13);
      if (spec.midi < 24) {
        expect(snapshot).toMatchObject({ pressed: false, highlight: 0 });
        expect(emission(fixture.meshes.get(spec.midi)!).emissive.toArray()).toEqual([0, 0, 0]);
      } else {
        expect(snapshot.pressed).toBe(true);
        expect(snapshot.highlight).toBeGreaterThan(0.99);
        expect(emission(fixture.meshes.get(spec.midi)!).emissive.r).toBeGreaterThan(1);
      }
    }
    for (const midi of [22, 23]) expect(key(animator, midi)).toMatchObject({ pressed: false, highlight: 0, angleDeg: 0 });
    bus.emit('panic', undefined);
    animator.tick(3);
    for (const spec of zeroKeys) expect(fixture.meshes.get(spec.midi)!.rotation.x).toBe(0.13);
  });

  it('C4/E4/G4 和 B4 独立按压释放，其他琴键及琴身不受影响', () => {
    const { animator, bus, meshes, body } = setup();
    const untouched = animator.snapshot().keys.filter(value => ![60, 64, 67, 71].includes(value.midi));
    for (const midi of [60, 64, 67, 71]) note(bus, 'noteOn', midi);
    animator.tick(0.2);
    for (const midi of [60, 64, 67]) expect(key(animator, midi).angleDeg).toBeGreaterThan(1.99);
    expect(key(animator, 71).angleDeg).toBeGreaterThan(1.49);
    note(bus, 'noteOff', 64);
    animator.tick(0.15);
    expect(key(animator, 64).angleDeg).toBeLessThan(0.25);
    for (const midi of [60, 67, 71]) expect(key(animator, midi).pressed).toBe(true);
    expect(animator.snapshot().keys.filter(value => ![60, 64, 67, 71].includes(value.midi))).toEqual(untouched);
    expect(emission(body).emissive.toArray()).toEqual([0, 0, 0]);
    expect(meshes.get(61)!.rotation.x).toBe(0);
  });

  it('支持负 frontDownSign、自定义默认角、原始旋转和每键轴', () => {
    const data = raw();
    data.press.frontDownSign = -1;
    data.press.whiteDeg = 1;
    data.press.blackDeg = 2.5;
    data.keys.find(spec => spec.midi === 61)!.axis = 'z';
    const map = validateKeyMap(data);
    const fixture = makeRoot(undefined, map);
    fixture.meshes.get(60)!.rotation.set(0.2, 0.1, -0.3);
    const base = fixture.meshes.get(60)!.rotation.clone();
    const bus = new EventBus();
    const animator = new KeyAnimator(fixture.root, map, bus);
    animators.push(animator);
    note(bus, 'noteOn', 60);
    note(bus, 'noteOn', 61);
    animator.tick(1);
    expect(key(animator, 60).angleDeg).toBe(-1);
    expect(key(animator, 61).angleDeg).toBeCloseTo(-2.5, 12);
    expect(fixture.meshes.get(60)!.rotation.x).toBeCloseTo(base.x - THREE.MathUtils.degToRad(1), 12);
    expect(fixture.meshes.get(60)!.rotation.y).toBe(base.y);
    expect(fixture.meshes.get(61)!.rotation.x).toBe(0);
    expect(fixture.meshes.get(61)!.rotation.z).toBeCloseTo(THREE.MathUtils.degToRad(-2.5), 12);
  });

  it('缺失、重复、非 Mesh 或不支持发光的材质在初始化前失败', () => {
    for (const kind of ['missing', 'duplicate', 'group', 'basic', 'array', 'empty']) {
      const fixture = makeRoot();
      const mesh = fixture.meshes.get(108)!;
      if (kind === 'missing') mesh.removeFromParent();
      if (kind === 'duplicate' || kind === 'group') {
        if (kind === 'group') mesh.removeFromParent();
        const group = new THREE.Group();
        group.name = mesh.name;
        fixture.root.add(group);
      }
      if (kind === 'basic') mesh.material = new THREE.MeshBasicMaterial();
      if (kind === 'array') mesh.material = [new THREE.MeshStandardMaterial(), new THREE.MeshBasicMaterial()];
      if (kind === 'empty') mesh.material = [];
      const clone = vi.spyOn(fixture.material as THREE.MeshStandardMaterial, 'clone');
      expect(() => new KeyAnimator(fixture.root, fixture.map, new EventBus())).toThrow(/琴键动画初始化失败/);
      expect(clone).not.toHaveBeenCalled();
      expect(fixture.meshes.get(60)!.material).toBe(fixture.material);
    }
  });
});

describe('指数阻尼、来源和独立提示', () => {
  it('小 dt 精确使用按压 32/s、高亮 22/s，松开 14/s、高亮 10/s', () => {
    const { animator, bus } = setup();
    note(bus, 'noteOn', 60);
    animator.tick(0);
    expect(key(animator).angleDeg).toBe(0);
    animator.tick(0.01);
    const pressed = key(animator);
    expect(pressed.angleDeg).toBeCloseTo(2 * (1 - Math.exp(-32 * 0.01)), 12);
    expect(pressed.highlight).toBeCloseTo(1 - Math.exp(-22 * 0.01), 12);
    note(bus, 'noteOff', 60);
    animator.tick(0.01);
    expect(key(animator).angleDeg).toBeCloseTo(pressed.angleDeg * Math.exp(-14 * 0.01), 12);
    expect(key(animator).highlight).toBeCloseTo(pressed.highlight * Math.exp(-10 * 0.01), 12);
  });

  it('30/60/240Hz 及单帧的按压、释放和发光结果相同', () => {
    const fixtures = [1, 30, 60, 240].map(steps => ({ ...setup(), steps }));
    for (const fixture of fixtures) {
      note(fixture.bus, 'noteOn', 60);
      for (let i = 0; i < fixture.steps; i++) fixture.animator.tick(0.2 / fixture.steps);
    }
    const pressed = key(fixtures[0].animator);
    const pressedColor = emission(fixtures[0].meshes.get(60)!).emissive.clone();
    for (const fixture of fixtures) {
      expect(key(fixture.animator).angleDeg).toBeCloseTo(pressed.angleDeg, 12);
      expect(key(fixture.animator).highlight).toBeCloseTo(pressed.highlight, 12);
      expectColor(emission(fixture.meshes.get(60)!).emissive, pressedColor);
      note(fixture.bus, 'noteOff', 60);
      for (let i = 0; i < fixture.steps; i++) fixture.animator.tick(0.2 / fixture.steps);
    }
    const released = key(fixtures[0].animator);
    for (const fixture of fixtures) {
      expect(key(fixture.animator).angleDeg).toBeCloseTo(released.angleDeg, 12);
      expect(key(fixture.animator).highlight).toBeCloseTo(released.highlight, 12);
    }
  });

  it('按压和释放单调，途中再 noteOn 不跳变，途中松开平滑淡出', () => {
    const { animator, bus } = setup();
    note(bus, 'noteOn', 60);
    let previous = key(animator);
    for (let i = 0; i < 20; i++) {
      if (i === 5) note(bus, 'noteOn', 60);
      animator.tick(1 / 240);
      const current = key(animator);
      expect(current.angleDeg).toBeGreaterThanOrEqual(previous.angleDeg);
      expect(current.highlight).toBeGreaterThanOrEqual(previous.highlight);
      expect(current.angleDeg).toBeLessThanOrEqual(2);
      previous = current;
    }
    note(bus, 'noteOff', 60);
    expect(key(animator).angleDeg).toBe(previous.angleDeg);
    for (let i = 0; i < 20; i++) {
      animator.tick(1 / 240);
      const current = key(animator);
      expect(current.angleDeg).toBeLessThanOrEqual(previous.angleDeg);
      expect(current.highlight).toBeLessThanOrEqual(previous.highlight);
      previous = current;
    }
    note(bus, 'noteOn', 60);
    expect(key(animator).highlight).toBe(previous.highlight);
    animator.tick(1 / 240);
    expect(key(animator).angleDeg).toBeGreaterThan(previous.angleDeg);
    expect(key(animator).highlight).toBeGreaterThan(previous.highlight);
  });

  it('玩家与 autoplay 都是暖金，多个来源最后释放才复位', () => {
    const { animator, bus, meshes } = setup();
    note(bus, 'noteOn', 60, 'keyboard');
    note(bus, 'noteOn', 64, 'autoplay');
    animator.tick(0.4);
    const player = emission(meshes.get(60)!);
    const autoplay = emission(meshes.get(64)!);
    expectColor(player.emissive, new THREE.Color('#e6b566').multiplyScalar(2.0 * key(animator, 60).highlight));
    expectColor(autoplay.emissive, new THREE.Color('#f2c98a').multiplyScalar(1.7 * key(animator, 64).highlight));
    expect(player.emissive.r).toBeGreaterThan(player.emissive.g);
    expect(autoplay.emissive.r).toBeGreaterThan(autoplay.emissive.g);
    note(bus, 'noteOn', 60, 'autoplay');
    note(bus, 'noteOn', 60, 'mouse');
    note(bus, 'noteOff', 60, 'midi');
    expect(key(animator).sources).toEqual(['keyboard', 'autoplay', 'mouse']);
    note(bus, 'noteOff', 60, 'keyboard');
    expect(key(animator).pressed).toBe(true);
    note(bus, 'noteOff', 60, 'mouse');
    animator.tick(0.1);
    expect(key(animator).sources).toEqual(['autoplay']);
    expect(player.emissive.r).toBeGreaterThan(player.emissive.g);
    note(bus, 'noteOff', 60, 'autoplay');
    animator.tick(3);
    expect(key(animator)).toMatchObject({ pressed: false, highlight: 0, angleDeg: 0 });
  });

  it('初始化后的 state 补齐加载前持有，清理玩家时不覆盖 autoplay', () => {
    const fixture = makeRoot();
    const bus = new EventBus();
    note(bus, 'noteOn', 60, 'mouse');
    const animator = new KeyAnimator(fixture.root, fixture.map, bus);
    animators.push(animator);
    expect(key(animator).pressed).toBe(false);
    state(bus, [60]);
    note(bus, 'noteOn', 60, 'autoplay');
    note(bus, 'noteOn', 64, 'autoplay');
    animator.tick(0.1);
    expect(key(animator).sources).toEqual(['state', 'autoplay']);
    note(bus, 'noteOff', 60, 'autoplay');
    expect(key(animator).pressed).toBe(true);
    note(bus, 'noteOn', 60, 'keyboard');
    expect(key(animator).sources).toEqual(['keyboard']);
    state(bus, []);
    expect(key(animator).pressed).toBe(false);
    expect(key(animator, 64).sources).toEqual(['autoplay']);
    animator.tick(0.1);
    expect(emission(fixture.meshes.get(64)!).emissive.r).toBeGreaterThan(emission(fixture.meshes.get(64)!).emissive.g);
    note(bus, 'noteOff', 64, 'autoplay');
    state(bus, [67]);
    note(bus, 'noteOff', 67, 'midi');
    expect(key(animator, 67).pressed).toBe(false);
  });

  it('expect 仅微弱青绿提示，判错红色独立短暂高亮且不按压', () => {
    const { animator, bus, meshes } = setup();
    bus.emit('expect', [60, 64]);
    animator.tick(0.3);
    expect(key(animator)).toMatchObject({ angleDeg: 0, targetDeg: 0, pressed: false, highlight: 0 });
    const expected = emission(meshes.get(60)!);
    expectColor(expected.emissive, new THREE.Color('#7fd6c9').multiplyScalar(0.55 * key(animator).expected));
    expect(expected.emissive.g).toBeGreaterThan(expected.emissive.r);
    expect(key(animator, 67).emissive).toEqual([0, 0, 0]);
    bus.emit('judge', { midi: 67, correct: false });
    animator.tick(0.1);
    const wrong = emission(meshes.get(67)!);
    expect(wrong.emissive.r).toBeGreaterThan(wrong.emissive.g * 3);
    expect(key(animator, 67).angleDeg).toBe(0);
    note(bus, 'noteOn', 60);
    animator.tick(0.1);
    expect(key(animator).highlight).toBeGreaterThan(0);
    expect(key(animator).expected).toBeGreaterThan(0);
    bus.emit('judge', { midi: 60, correct: false });
    animator.tick(0.1);
    expect(expected.emissive.r).toBeGreaterThan(expected.emissive.g);
    expect(key(animator).pressed).toBe(true);
    bus.emit('expect', []);
    bus.emit('judge', { midi: 67, correct: true });
    const redBefore = key(animator, 67).wrong;
    animator.tick(0.1);
    expect(key(animator, 67).wrong).toBeLessThan(redBefore);
    expect(key(animator).pressed).toBe(true);
    animator.tick(3);
    expect(key(animator, 67).emissive).toEqual([0, 0, 0]);
    expect(key(animator).expected).toBe(0);
  });

  it('判错跨越 0.45 秒边界仍帧率无关，自动淡出且不创建定时器', () => {
    const timer = vi.spyOn(globalThis, 'setTimeout');
    const fixtures = [1, 60].map(steps => ({ ...setup(), steps }));
    for (const fixture of fixtures) {
      fixture.bus.emit('judge', { midi: 60, correct: false });
      for (let i = 0; i < fixture.steps; i++) fixture.animator.tick(0.6 / fixture.steps);
    }
    expect(key(fixtures[0].animator).wrong).toBeCloseTo(key(fixtures[1].animator).wrong, 12);
    expect(timer).not.toHaveBeenCalled();
    fixtures[0].animator.tick(3);
    expect(key(fixtures[0].animator).wrong).toBe(0);
  });

  it('panic 取消所有高亮目标并平滑释放，包括零上限琴键', () => {
    const { animator, bus } = setup();
    note(bus, 'noteOn', 60);
    note(bus, 'noteOn', 77, 'autoplay');
    bus.emit('expect', [64]);
    bus.emit('judge', { midi: 67, correct: false });
    animator.tick(0.1);
    const before = key(animator);
    bus.emit('panic', undefined);
    expect(key(animator)).toMatchObject({ targetDeg: 0, pressed: false, angleDeg: before.angleDeg, highlight: before.highlight });
    animator.tick(0.01);
    expect(key(animator).highlight).toBeLessThan(before.highlight);
    expect(key(animator).angleDeg).toBeLessThan(before.angleDeg);
    animator.tick(3);
    for (const value of animator.snapshot().keys) {
      expect(value).toMatchObject({ pressed: false, angleDeg: 0, targetDeg: 0, highlight: 0, expected: 0, wrong: 0, emissive: [0, 0, 0] });
    }
  });

  it('非法 dt 显式失败，不污染动画；未知音高事件无副作用', () => {
    const { animator, bus } = setup();
    const before = animator.snapshot();
    for (const dt of [-1, NaN, Infinity]) expect(() => animator.tick(dt)).toThrow(/有限秒数/);
    for (const midi of [20, 21, 22, 23, 109, 60.5, NaN]) {
      note(bus, 'noteOn', midi);
      note(bus, 'noteOff', midi);
      bus.emit('judge', { midi, correct: false });
    }
    expect(animator.snapshot()).toEqual(before);
    note(bus, 'noteOn', 60);
    note(bus, 'noteOn', 60, 'keyboard', 0);
    expect(key(animator).pressed).toBe(false);
  });
});

describe('材质基线与资源恢复', () => {
  it('非零 emissive 按有效发光相加，并在完全淡出时精确恢复色彩与强度', () => {
    const texture = new THREE.Texture();
    const original = new THREE.MeshStandardMaterial({
      color: '#c3c8ce', emissive: '#123456', emissiveIntensity: 0.37,
      roughness: 0.29, metalness: 0.43, map: texture, normalMap: texture,
      roughnessMap: texture, metalnessMap: texture, emissiveMap: texture,
    });
    const baselineColor = original.emissive.clone();
    const baselineIntensity = original.emissiveIntensity;
    const { animator, bus, meshes, body } = setup(original);
    const clone = emission(meshes.get(60)!);
    expectColor(clone.emissive, baselineColor);
    note(bus, 'noteOn', 60);
    animator.tick(0.1);
    expectColor(clone.emissive, baselineColor.clone().multiplyScalar(baselineIntensity)
      .add(new THREE.Color('#e6b566').multiplyScalar(2.0 * key(animator).highlight)));
    expect(clone.emissiveIntensity).toBe(1);
    expect(clone.color.toArray()).toEqual(original.color.clone().lerp(new THREE.Color('#f0e4cc'), 0.18).toArray());
    expect(clone.roughness).toBe(0.29);
    expect(clone.metalness).toBe(0.43);
    for (const property of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'] as const) {
      expect(clone[property]).toBe(texture);
    }
    expectColor(emission(meshes.get(64)!).emissive, baselineColor);
    expect(emission(meshes.get(64)!).emissiveIntensity).toBe(baselineIntensity);
    expectColor(emission(body).emissive, baselineColor);
    note(bus, 'noteOff', 60);
    animator.tick(0.02);
    expect(clone.emissiveIntensity).toBe(1);
    animator.tick(3);
    expect(clone.emissive.toArray()).toEqual(baselineColor.toArray());
    expect(clone.emissiveIntensity).toBe(baselineIntensity);
    expect(original.emissive.toArray()).toEqual(baselineColor.toArray());
    expect(original.emissiveIntensity).toBe(baselineIntensity);
  });

  it('顶面修正使用局部法线而非薄琴键的高度阈值，避免前端侧面出现横向断层', () => {
    const { meshes } = setup();
    const clone = emission(meshes.get(60)!);
    const shader = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <normal_fragment_begin>', uniforms: {} };
    clone.onBeforeCompile(shader as Parameters<typeof clone.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain('vKeyLocalNormal = normal');
    expect(shader.fragmentShader).toContain('smoothstep(0.35, 0.9, vKeyLocalNormal.y)');
    expect(shader.fragmentShader).not.toContain('vKeyLocalPosition');
    expect(shader.fragmentShader).not.toContain('> 0.02');
    expect(clone.customProgramCacheKey()).toBe('piano-key-top-normal-v2');
  });

  it('数组中的每个共享材质槽都单独克隆，支持 Physical 并保留各自基线', () => {
    const standard = new THREE.MeshStandardMaterial({ emissive: '#102030', emissiveIntensity: 0.2 });
    const physical = new THREE.MeshPhysicalMaterial({
      emissive: '#402010', emissiveIntensity: 0.7, roughness: 0.17,
      metalness: 0.24, clearcoat: 0.8, transmission: 0.15,
    });
    const originals = [standard, physical, standard];
    const { animator, bus, meshes } = setup(originals);
    const clones = [...meshes.values()].flatMap(mesh => mesh.material as THREE.Material[]);
    expect(animator.snapshot()).toMatchObject({ cloneCount: 264, uniqueMaterials: 264 });
    expect(new Set(clones.map(material => material.uuid)).size).toBe(264);
    expect(clones.every(material => !originals.includes(material as THREE.MeshStandardMaterial))).toBe(true);
    const c4 = meshes.get(60)!.material as THREE.MeshStandardMaterial[];
    expect(c4[1]).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(c4[1]).toMatchObject({ roughness: 0.17, metalness: 0.24, clearcoat: 0.8, transmission: 0.15 });
    note(bus, 'noteOn', 60, 'autoplay');
    animator.tick(0.1);
    for (let i = 0; i < c4.length; i++) {
      expectColor(c4[i].emissive, originals[i].emissive.clone().multiplyScalar(originals[i].emissiveIntensity)
        .add(new THREE.Color('#f2c98a').multiplyScalar(1.7 * key(animator).highlight)));
    }
    note(bus, 'noteOff', 60, 'autoplay');
    animator.tick(3);
    for (let i = 0; i < c4.length; i++) {
      expect(c4[i].emissive.toArray()).toEqual(originals[i].emissive.toArray());
      expect(c4[i].emissiveIntensity).toBe(originals[i].emissiveIntensity);
    }
    animator.dispose();
    for (const mesh of meshes.values()) expect(mesh.material).toBe(originals);
  });

  it('dispose 恢复材质对象与完整本地变换，仅释放克隆，不释放共享纹理或几何体', () => {
    const texture = new THREE.Texture();
    const original = new THREE.MeshStandardMaterial({ map: texture, emissive: '#112233', emissiveIntensity: 0.5 });
    const fixture = makeRoot(original);
    const mesh = fixture.meshes.get(60)!;
    mesh.rotation.set(0.2, -0.1, 0.3, 'ZYX');
    mesh.scale.set(1.2, 0.9, 1.1);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    const position = mesh.position.clone();
    const rotation = mesh.rotation.clone();
    const quaternion = mesh.quaternion.clone();
    const scale = mesh.scale.clone();
    const matrix = mesh.matrix.clone();
    const bus = new EventBus();
    const animator = new KeyAnimator(fixture.root, fixture.map, bus);
    animators.push(animator);
    const clones = [...fixture.meshes.values()].map(emission);
    const cloneDisposals = clones.map(material => vi.spyOn(material, 'dispose'));
    const originalDisposal = vi.spyOn(original, 'dispose');
    const textureDisposal = vi.spyOn(texture, 'dispose');
    const geometryDisposal = vi.spyOn(fixture.geometry, 'dispose');
    note(bus, 'noteOn', 60);
    bus.emit('judge', { midi: 60, correct: false });
    bus.emit('expect', [60]);
    animator.tick(0.1);
    expect(mesh.matrix.equals(matrix)).toBe(false);
    animator.dispose();
    expect(mesh.material).toBe(original);
    expect(mesh.position.equals(position)).toBe(true);
    expect(mesh.rotation.equals(rotation)).toBe(true);
    expect(mesh.quaternion.equals(quaternion)).toBe(true);
    expect(mesh.scale.equals(scale)).toBe(true);
    expect(mesh.matrix.equals(matrix)).toBe(true);
    expect(mesh.matrixAutoUpdate).toBe(false);
    for (const dispose of cloneDisposals) expect(dispose).toHaveBeenCalledOnce();
    expect(originalDisposal).not.toHaveBeenCalled();
    expect(textureDisposal).not.toHaveBeenCalled();
    expect(geometryDisposal).not.toHaveBeenCalled();
    const after = animator.snapshot();
    for (const event of ['noteOn', 'noteOff'] as const) note(bus, event, 60);
    state(bus, [60]);
    bus.emit('expect', [60]);
    bus.emit('judge', { midi: 60, correct: false });
    bus.emit('panic', undefined);
    animator.tick(1);
    animator.dispose();
    expect(animator.snapshot()).toEqual(after);
    for (const dispose of cloneDisposals) expect(dispose).toHaveBeenCalledOnce();
  });

  it('克隆中途失败会恢复先前材质并释放已创建克隆', () => {
    const fixture = makeRoot();
    const original = fixture.material as THREE.MeshStandardMaterial;
    const clone = original.clone();
    const disposal = vi.spyOn(clone, 'dispose');
    vi.spyOn(original, 'clone').mockImplementationOnce(() => clone)
      .mockImplementationOnce(() => { throw new Error('模拟克隆失败'); });
    expect(() => new KeyAnimator(fixture.root, fixture.map, new EventBus())).toThrow('模拟克隆失败');
    for (const mesh of fixture.meshes.values()) expect(mesh.material).toBe(original);
    expect(disposal).toHaveBeenCalledOnce();
  });
});
