// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import keymapJSON from '../public/models/keymap.json';
import { EventBus, type Events } from '../src/core/events';
import { validateKeyMap } from '../src/views/keyAnimator';
import { Scene3D } from '../src/views/scene3d';

const loader = vi.hoisted(() => ({
  parseAsync: vi.fn<(data: ArrayBuffer, path: string) => Promise<{ scene: THREE.Group }>>(),
}));
const hdriLoader = vi.hoisted(() => ({
  loadAsync: vi.fn<() => Promise<THREE.DataTexture>>(),
}));

vi.mock('three', async importOriginal => {
  const actual = await importOriginal<typeof import('three')>();
  return {
    ...actual,
    WebGLRenderer: class {
      readonly domElement = document.createElement('canvas');
      readonly shadowMap = { enabled: false, type: 0, autoUpdate: true, needsUpdate: false };
      readonly info = { render: { calls: 0, triangles: 0 } };
      private pixelRatio = 1;
      setPixelRatio(value: number) { this.pixelRatio = value; }
      getPixelRatio() { return this.pixelRatio; }
      setSize = vi.fn();
      render = vi.fn();
      dispose = vi.fn();
    },
    PMREMGenerator: class {
      fromScene = vi.fn(() => new actual.WebGLRenderTarget(1, 1));
      dispose = vi.fn();
    },
  };
});
vi.mock('three/addons/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    parseAsync = loader.parseAsync;
    loadAsync = vi.fn(() => Promise.reject(new DOMException('测试不加载额外模型', 'AbortError')));
  },
}));
vi.mock('three/addons/loaders/HDRLoader.js', () => ({
  HDRLoader: class {
    loadAsync = hdriLoader.loadAsync;
  },
}));
vi.mock('three/addons/environments/RoomEnvironment.js', () => ({
  RoomEnvironment: class { dispose = vi.fn(); },
}));

function pointerEvent(type: string, pointerId: number, button = 0) {
  return Object.assign(new Event(type, { cancelable: true }), {
    pointerId, button, clientX: 400, clientY: 300,
  });
}

class TestElement extends EventTarget {
  readonly clientWidth = 800;
  readonly clientHeight = 600;
  readonly children: TestElement[] = [];
  readonly captures = new Set<number>();
  readonly style: { touchAction: string; cursor: string } = { touchAction: '', cursor: '' };
  parent?: TestElement;
  tabIndex = -1;
  setAttribute = vi.fn();
  focus = vi.fn();
  get ownerDocument() { return doc; }
  getRootNode() { return doc; }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 600 };
  }
  append(child: TestElement) { this.children.push(child); child.parent = this; }
  remove = vi.fn(() => {
    if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = undefined;
  });
  setPointerCapture = vi.fn((id: number) => { this.captures.add(id); });
  hasPointerCapture(id: number) { return this.captures.has(id); }
  releasePointerCapture = vi.fn((id: number) => { this.loseCapture(id); });
  loseCapture(id: number) {
    this.captures.delete(id);
    // 原生 EventTarget 不冒泡；只模拟 canvas 的 lostpointercapture 到 host。
    (this.parent ?? this).dispatchEvent(pointerEvent('lostpointercapture', id));
  }
}

class TestResizeObserver {
  observe = vi.fn();
  disconnect = vi.fn();
}

type SceneHarness = {
  pick(event: PointerEvent): number | undefined;
  pickSustainPedal(event: PointerEvent): boolean;
  readonly floor: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  readonly environment: THREE.WebGLRenderTarget;
  readonly renderer: { dispose: () => void; render: () => void };
  readonly pmrem: { dispose: () => void };
  readonly resize: TestResizeObserver;
  readonly controls: { enabled: boolean; dispose: () => void };
  readonly orbitTime: number;
};

const scenes: Scene3D[] = [];
let doc: EventTarget & { hidden: boolean };
let media: { matches: boolean };
let raf: Map<number, FrameRequestCallback>;
let frameTime: number;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let storage: Map<string, string>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  loader.parseAsync.mockReset();
  hdriLoader.loadAsync.mockReset();
  hdriLoader.loadAsync.mockRejectedValue(new Error('测试使用程序化环境贴图'));
  doc = Object.assign(new EventTarget(), { hidden: false });
  media = { matches: false };
  raf = new Map();
  frameTime = 1000;
  let serial = 0;
  vi.stubGlobal('document', Object.assign(doc, { createElement: () => new TestElement() }));
  vi.stubGlobal('window', { devicePixelRatio: 1.5 });
  storage = new Map();
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });
  vi.stubGlobal('matchMedia', vi.fn(() => media));
  vi.stubGlobal('ResizeObserver', TestResizeObserver);
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    const id = ++serial;
    raf.set(id, callback);
    return id;
  }));
  vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => { raf.delete(id); }));
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(async () => {
  for (const scene of scenes.splice(0)) scene.dispose();
  await flushMicrotasks();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function flushMicrotasks() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

function frames(count = 20) {
  for (let i = 0; i < count; i++) {
    frameTime += 1000 / 60;
    const callbacks = [...raf.values()];
    raf.clear();
    for (const callback of callbacks) callback(frameTime);
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function modelFixture(withPedal = false) {
  const root = new THREE.Group();
  const keys = new THREE.Group();
  keys.name = 'Keys';
  root.add(keys);
  const geometry = new THREE.BoxGeometry(0.04, 0.03, 0.3);
  const bodyGeometry = new THREE.BoxGeometry(1, 1, 1);
  const texture = new THREE.Texture();
  const normalTexture = new THREE.Texture();
  const standard = new THREE.MeshStandardMaterial({ map: texture, normalMap: normalTexture });
  const physical = new THREE.MeshPhysicalMaterial({ map: texture, emissiveMap: texture });
  standard.name = 'piano_body_mt';
  physical.name = 'piano_wood_mt';
  const materials = [standard, physical, standard];
  const meshes = new Map<number, THREE.Mesh>();
  for (const spec of validateKeyMap(keymapJSON).keys) {
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.name = spec.node;
    mesh.position.fromArray(spec.pivot);
    meshes.set(spec.midi, mesh);
    keys.add(mesh);
  }
  const body = new THREE.Mesh(bodyGeometry, standard); body.name = 'piano_body';
  const wood = new THREE.Mesh(geometry, physical); wood.name = 'piano_wood';
  root.add(body, wood);
  const resources: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [geometry, bodyGeometry, standard, physical, texture, normalTexture];
  if (withPedal) {
    const pedalGeometry = new THREE.BoxGeometry(0.096, 0.046, 0.56).translate(0.463, 0.208, 0.052);
    const pedalMaterial = new THREE.MeshStandardMaterial({ color: '#b88a42', metalness: 0.8 });
    const metal = new THREE.Mesh(pedalGeometry, pedalMaterial);
    metal.name = 'piano_metal';
    root.add(metal);
    resources.push(pedalGeometry, pedalMaterial);
  }
  // 监听真实 dispose 事件，验证释放确实执行，而不只是替换 dispose 函数。
  const disposals = resources.map(resource => {
    const disposed = vi.fn();
    resource.addEventListener('dispose', disposed);
    return disposed;
  });
  return { root, meshes, materials, resources, disposals };
}

function expectDisposedOnce(fixture: ReturnType<typeof modelFixture>) {
  for (const disposed of fixture.disposals) expect(disposed).toHaveBeenCalledOnce();
}

function responses(missing?: 'keymap' | 'model') {
  fetchMock.mockResolvedValueOnce(missing === 'keymap'
    ? new Response(null, { status: 404 })
    : new Response(JSON.stringify(keymapJSON), { headers: { 'content-type': 'application/json' } }));
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2]));
      controller.enqueue(new Uint8Array([3, 4, 5]));
      controller.close();
    },
  });
  fetchMock.mockResolvedValueOnce(missing === 'model'
    ? new Response(null, { status: 404 })
    : new Response(body, { headers: { 'content-length': '5' } }));
}

function setup() {
  const host = new TestElement();
  const bus = new EventBus();
  const statuses: Events['sceneStatus'][] = [];
  const settled = vi.fn<(result: Events['cameraSettled']) => void>();
  const cancelled = vi.fn<(result: Events['cameraCancelled']) => void>();
  const cameraEvents: string[] = [];
  bus.on('sceneStatus', value => statuses.push(value));
  bus.on('cameraSettled', result => { settled(result); cameraEvents.push(`settled:${result.id}`); });
  bus.on('cameraCancelled', result => { cancelled(result); cameraEvents.push(`cancelled:${result.id}`); });
  const press = vi.fn<(id: string, midi: number) => void>();
  const release = vi.fn<(id: string) => void>();
  const sustain = vi.fn<(id: string, down: boolean) => void>();
  const scene = new Scene3D(host as unknown as HTMLElement, bus, { press, release, sustain });
  scenes.push(scene);
  const harness = scene as unknown as SceneHarness;
  const canvas = host.children[0];
  return { host, bus, scene, harness, canvas, press, release, sustain, statuses, settled, cancelled, cameraEvents };
}

async function ready(withPedal = false) {
  const fixture = modelFixture(withPedal);
  responses();
  loader.parseAsync.mockResolvedValueOnce({ scene: fixture.root });
  const h = setup();
  await h.scene.load();
  expect(h.scene.snapshot().status, h.scene.snapshot().error).toBe('ready');
  h.bus.emit('inputEnabled', true);
  const pick = vi.spyOn(h.harness, 'pick').mockReturnValue(60);
  const pickSustainPedal = vi.spyOn(h.harness, 'pickSustainPedal').mockReturnValue(false);
  return { ...h, fixture, pick, pickSustainPedal };
}

async function parsing() {
  const parsed = deferred<{ scene: THREE.Group }>();
  const entered = deferred<void>();
  responses();
  loader.parseAsync.mockImplementationOnce(() => { entered.resolve(); return parsed.promise; });
  const h = setup();
  const pending = h.scene.load();
  const completed = vi.fn();
  void pending.then(completed);
  await entered.promise;
  const signal = fetchMock.mock.calls[0][1]!.signal!;
  expect(signal.aborted).toBe(false);
  expect(completed).not.toHaveBeenCalled();
  return { ...h, parsed, pending, completed, signal };
}

function down(h: ReturnType<typeof setup>, id: number, button = 0) {
  const event = pointerEvent('pointerdown', id, button);
  h.canvas.dispatchEvent(event);
  return event;
}

function hide(h: ReturnType<typeof setup>, event: 'sceneVisible' | 'view') {
  if (event === 'sceneVisible') h.bus.emit(event, false);
  else h.bus.emit(event, 'flat');
}

function expectTopPose(scene: Scene3D) {
  const pose = new THREE.PerspectiveCamera();
  pose.position.set(0.27, 6, 0.605631);
  pose.up.set(0, 0, -1);
  pose.lookAt(0.27, 1.85, 0.605631);
  scene.snapshot().cameraPosition.forEach((value, index) => {
    expect(value).toBeCloseTo(pose.position.toArray()[index], 12);
  });
  scene.snapshot().cameraQuaternion.forEach((value, index) => {
    expect(value).toBeCloseTo(pose.quaternion.toArray()[index], 12);
  });
}

describe('Scene3D 资源加载与取消', () => {
  it('真实 keymap 绑定 88 键，拼接流并缓存 load，ready 后不再触发超时', async () => {
    const fixture = modelFixture();
    responses();
    loader.parseAsync.mockResolvedValueOnce({ scene: fixture.root });
    const h = setup();
    const pending = h.scene.load();
    expect(h.scene.load()).toBe(pending);
    await expect(pending).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/models/keymap.json', '/models/piano_keys.glb']);
    expect(fetchMock.mock.calls[1][1]!.signal).toBe(fetchMock.mock.calls[0][1]!.signal);
    expect(loader.parseAsync).toHaveBeenCalledOnce();
    const [buffer, base] = loader.parseAsync.mock.calls[0];
    expect(new Uint8Array(buffer)).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
    expect(base).toBe('/models/');
    expect(h.statuses.map(value => [value.status, value.progress])).toEqual([
      ['loading', 0], ['loading', 0.34], ['loading', 0.85], ['loading', 0.9], ['loading', 0.97], ['ready', 1],
    ]);
    expect(h.scene.snapshot().animation?.keys).toHaveLength(88);
    expect(h.scene.snapshot().animation?.missing).toEqual([]);
    expect(fixture.root.parent).toBeInstanceOf(THREE.Scene);
    vi.advanceTimersByTime(120000);
    expect(h.statuses.filter(value => value.status === 'error')).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('等待环境贴图完成后才标记首帧就绪', async () => {
    const hdri = deferred<THREE.DataTexture>();
    hdriLoader.loadAsync.mockReturnValueOnce(hdri.promise);
    const fixture = modelFixture();
    responses();
    loader.parseAsync.mockResolvedValueOnce({ scene: fixture.root });
    const h = setup();
    const pending = h.scene.load();
    await flushMicrotasks();
    expect(h.scene.snapshot()).toMatchObject({ status: 'loading', firstFrameReady: false });
    hdri.resolve(new THREE.DataTexture());
    await pending;
    expect(h.scene.snapshot()).toMatchObject({ status: 'ready', firstFrameReady: true });
  });

  it('实体外壳和 88 键强制双面不透明写入深度，主相机保持 0.01 近裁剪面', async () => {
    const fixture = modelFixture();
    for (const material of fixture.materials) {
      material.side = THREE.FrontSide;
      material.transparent = true;
      material.opacity = 0.65;
      material.depthWrite = false;
      material.alphaTest = 0.2;
    }
    responses();
    loader.parseAsync.mockResolvedValueOnce({ scene: fixture.root });
    const h = setup();
    await h.scene.load();
    expect(h.scene.snapshot().status, h.scene.snapshot().error).toBe('ready');
    const diagnostics = h.scene.diagnostics();
    expect(diagnostics.cameraNear).toBe(0.01);
    expect(diagnostics.cameraFar).toBe(100);
    expect(diagnostics.shells).toHaveLength(2);
    expect(diagnostics.shells.every(shell => shell.side === THREE.DoubleSide
      && !shell.transparent && shell.opacity === 1 && shell.depthWrite && shell.alphaTest === 0)).toBe(true);
    expect(diagnostics.keyMeshes).toBe(88);
    expect(diagnostics.opaqueDoubleSidedKeys).toBe(88);
  });

  it('parseAsync 永不结算时第 60 秒同步报告 error，AbortSignal 使 load 等待结算', async () => {
    const h = await parsing();
    vi.advanceTimersByTime(59999);
    expect(h.scene.snapshot().status).toBe('loading');
    expect(h.completed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    // 不先清微任务：错误通知必须在超时回调中立即发出。
    expect(h.scene.snapshot()).toMatchObject({ status: 'error', running: false });
    expect(h.statuses.filter(value => value.status === 'error')).toEqual([
      { status: 'error', progress: 0, error: expect.stringMatching(/超时（60 秒）.*解析阶段/) },
    ]);
    expect(h.signal.aborted).toBe(true);
    await flushMicrotasks();
    expect(h.completed).toHaveBeenCalledOnce();
    await expect(h.pending).resolves.toBeUndefined();
    expect(h.scene.load()).toBe(h.pending);
    vi.advanceTimersByTime(60000);
    expect(h.statuses.filter(value => value.status === 'error')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['timeout', 'dispose'] as const)('%s 后 load 先结算，迟到模型的共享几何、数组材质和纹理恰好释放一次', async reason => {
    const h = await parsing();
    const fixture = modelFixture();
    const unrelated = new THREE.BoxGeometry();
    const unrelatedDisposed = vi.fn();
    unrelated.addEventListener('dispose', unrelatedDisposed);
    if (reason === 'timeout') vi.advanceTimersByTime(60000);
    else h.scene.dispose();
    expect(h.signal.aborted).toBe(true);
    await flushMicrotasks();
    expect(h.completed).toHaveBeenCalledOnce();
    await expect(h.pending).resolves.toBeUndefined();
    const statuses = [...h.statuses];
    expect(statuses.some(value => value.status === 'ready')).toBe(false);
    expect(statuses.filter(value => value.status === 'error')).toHaveLength(reason === 'timeout' ? 1 : 0);
    expect(fixture.disposals.every(disposed => disposed.mock.calls.length === 0)).toBe(true);
    h.parsed.resolve({ scene: fixture.root });
    await flushMicrotasks();
    expectDisposedOnce(fixture);
    expect(h.statuses).toEqual(statuses);
    expect(h.scene.snapshot().animation).toBeUndefined();
    expect(fixture.root.parent).toBeNull();
    for (const mesh of fixture.meshes.values()) expect(mesh.material).toBe(fixture.materials);
    h.scene.dispose();
    h.scene.dispose();
    vi.advanceTimersByTime(120000);
    await flushMicrotasks();
    expectDisposedOnce(fixture);
    expect(unrelatedDisposed).not.toHaveBeenCalled();
    expect(h.statuses).toEqual(statuses);
    expect(vi.getTimerCount()).toBe(0);
    unrelated.dispose();
  });

  it.each(['keymap', 'model'] as const)('%s HTTP 404 报告一次友好错误，load 结算且不进入 GLTF 解析', async missing => {
    responses(missing);
    const h = setup();
    await expect(h.scene.load()).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(loader.parseAsync).not.toHaveBeenCalled();
    const errors = h.statuses.filter(value => value.status === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].error).toMatch(missing === 'keymap' ? /琴键映射 HTTP 404/ : /钢琴模型 HTTP 404/);
    expect(errors[0].error).toContain('平面琴房');
    expect(fetchMock.mock.calls[0][1]!.signal!.aborted).toBe(true);
    expect(h.scene.snapshot()).toMatchObject({ status: 'error', running: false });
    vi.advanceTimersByTime(60000);
    expect(h.statuses.filter(value => value.status === 'error')).toEqual(errors);
    expect(h.statuses.some(value => value.status === 'ready')).toBe(false);
  });

  it('ready 后 dispose 释放真实模型、动画克隆和舞台资源，重复 dispose 无副作用', async () => {
    const h = await ready();
    const clones = [...h.fixture.meshes.values()].flatMap(mesh => mesh.material as THREE.Material[]);
    const cloneDisposals = clones.map(material => {
      const disposed = vi.fn();
      material.addEventListener('dispose', disposed);
      return disposed;
    });
    const stageResources = [h.harness.floor.geometry, h.harness.floor.material,
      h.harness.beam.geometry, h.harness.beam.material, h.harness.environment];
    const stageDisposals = stageResources.map(resource => {
      const disposed = vi.fn();
      resource.addEventListener('dispose', disposed);
      return disposed;
    });
    const statuses = [...h.statuses];
    const controlsDispose = vi.spyOn(h.harness.controls, 'dispose');
    h.scene.dispose();
    h.scene.dispose();
    expectDisposedOnce(h.fixture);
    for (const disposed of [...cloneDisposals, ...stageDisposals]) expect(disposed).toHaveBeenCalledOnce();
    for (const mesh of h.fixture.meshes.values()) expect(mesh.material).toBe(h.fixture.materials);
    expect(h.harness.renderer.dispose).toHaveBeenCalledOnce();
    expect(h.harness.pmrem.dispose).toHaveBeenCalledOnce();
    expect(controlsDispose).toHaveBeenCalledOnce();
    expect(h.harness.resize.disconnect).toHaveBeenCalledOnce();
    expect(h.canvas.remove).toHaveBeenCalledOnce();
    expect(h.host.children).toEqual([]);
    expect(raf.size).toBe(0);
    h.bus.emit('cameraMove', { preset: 'top', duration: 0, id: 90 });
    doc.dispatchEvent(new Event('visibilitychange'));
    frames();
    expect(h.settled).not.toHaveBeenCalled();
    expect(h.cancelled).not.toHaveBeenCalled();
    expect(h.statuses).toEqual(statuses);
  });
});

describe('Scene3D 镜头事件的 id 生命周期', () => {
  it('uses an off-axis Home lens and clears it for the performance camera', async () => {
    const h = await ready();
    h.bus.emit('homePresenting', true);
    frames(60);
    expect(h.scene.snapshot().lensShift).toBeCloseTo(0.18);
    expect(h.scene.snapshot().lensShiftY).toBeCloseTo(0.055);
    expect(h.scene.modelComposition()).toMatchObject({
      ready: true,
      lensShift: 0.18,
      lensShiftY: 0.055,
    });
    expect(h.scene.modelComposition().vertices).toBeGreaterThan(1000);
    h.bus.emit('camera', 'play');
    frames(60);
    expect(h.scene.snapshot().lensShift).toBeLessThan(0.001);
    expect(h.scene.snapshot().lensShiftY).toBeLessThan(0.001);
  });

  it('非零时长等待动画帧，只有当前 id 在终点发送一次 settled', () => {
    const h = setup();
    h.bus.emit('cameraMove', { preset: 'top', duration: 100, id: 1 });
    expect(h.scene.snapshot().cameraMoving).toBe(true);
    expect(h.settled).not.toHaveBeenCalled();
    frames(2);
    expect(h.settled).not.toHaveBeenCalled();
    frames();
    expect(h.settled.mock.calls).toEqual([[{ id: 1 }]]);
    expect(h.cancelled).not.toHaveBeenCalled();
    expect(h.scene.snapshot().cameraMoving).toBe(false);
    expectTopPose(h.scene);
    frames();
    expect(h.settled).toHaveBeenCalledOnce();
  });

  it.each(['menu', 'play', 'top', 'orbit'] as const)('普通 camera=%s 覆盖旧 tween，同步取消匹配 id 且旧 id 永不 settled', preset => {
    const h = setup();
    h.bus.emit('cameraMove', { preset: 'top', duration: 100, id: 11 });
    frames(2);
    h.bus.emit('camera', preset);
    expect(h.cancelled.mock.calls).toEqual([[{ id: 11 }]]);
    expect(h.scene.snapshot()).toMatchObject({ preset, cameraMoving: false });
    frames(100);
    expect(h.settled).not.toHaveBeenCalled();
    h.bus.emit('camera', 'menu');
    expect(h.cancelled).toHaveBeenCalledOnce();
  });

  it.each([0, 100])('新 cameraMove（duration=%i）先取消旧 id，只有新 id 可以 settled', duration => {
    const h = setup();
    h.bus.emit('cameraMove', { preset: 'play', duration: 80, id: 21 });
    frames(2);
    h.bus.emit('cameraMove', { preset: 'top', duration, id: 22 });
    expect(h.cancelled.mock.calls).toEqual([[{ id: 21 }]]);
    expect(h.cameraEvents).toEqual(duration === 0 ? ['cancelled:21', 'settled:22'] : ['cancelled:21']);
    h.bus.emit('cameraCancel', { id: 21 });
    frames(100);
    expect(h.settled.mock.calls).toEqual([[{ id: 22 }]]);
    expect(h.cameraEvents).toEqual(['cancelled:21', 'settled:22']);
    expectTopPose(h.scene);
  });

  it('cameraCancel 只取消匹配 id，重复取消与旧 id 不影响后续 tween', () => {
    const h = setup();
    h.bus.emit('cameraMove', { preset: 'top', duration: 100, id: 31 });
    h.bus.emit('cameraCancel', { id: 999 });
    expect(h.cancelled).not.toHaveBeenCalled();
    expect(h.scene.snapshot().cameraMoving).toBe(true);
    h.bus.emit('cameraCancel', { id: 31 });
    h.bus.emit('cameraCancel', { id: 31 });
    expect(h.cancelled.mock.calls).toEqual([[{ id: 31 }]]);
    frames();
    expect(h.settled).not.toHaveBeenCalled();
    h.bus.emit('cameraMove', { preset: 'top', duration: 100, id: 32 });
    h.bus.emit('cameraCancel', { id: 31 });
    frames();
    expect(h.settled.mock.calls).toEqual([[{ id: 32 }]]);
    expect(h.cancelled).toHaveBeenCalledOnce();
  });

  it('琴凳随主题在 1.5 秒内交叉切换并随视图隐藏', () => {
    const h = setup();
    expect(h.scene.snapshot().bench).toMatchObject({ activeVariant: 'classical', classicalVisible: true,
      cyberpunkVisible: false, castShadow: true, receiveShadow: true });
    h.bus.emit('sceneTheme', 'cyberpunk');
    frames(30);
    const midway = h.scene.snapshot();
    expect(midway.theme).toMatchObject({ theme: 'cyberpunk', transitioning: true });
    expect(midway.bench.cyberpunkBlend).toBeGreaterThan(0);
    expect(midway.bench.cyberpunkBlend).toBeLessThan(1);
    expect(midway.bench.classicalVisible).toBe(true);
    expect(midway.bench.cyberpunkVisible).toBe(true);
    frames(70);
    expect(h.scene.snapshot()).toMatchObject({ theme: { theme: 'cyberpunk', transitioning: false },
      bench: { activeVariant: 'cyberpunk', cyberpunkBlend: 1, classicalVisible: false, cyberpunkVisible: true } });
    h.bus.emit('view', 'flat');
    expect(h.scene.snapshot().bench.visible).toBe(false);
    h.bus.emit('view', '3d');
    expect(h.scene.snapshot().bench).toMatchObject({ visible: true, activeVariant: 'cyberpunk' });
  });

  it.each(['sceneVisible', 'view'] as const)('%s 隐藏取消镜头，重新显示不会复活旧 settled', event => {
    const h = setup();
    h.bus.emit('cameraMove', { preset: 'top', duration: 100, id: 41 });
    hide(h, event);
    expect(h.cancelled.mock.calls).toEqual([[{ id: 41 }]]);
    expect(h.scene.snapshot()).toMatchObject({ visible: false, running: false, cameraMoving: false });
    h.bus.emit('sceneVisible', true);
    frames(100);
    expect(h.settled).not.toHaveBeenCalled();
    expect(h.cancelled).toHaveBeenCalledOnce();
  });

  it.each(['scene', 'document', 'both'] as const)('%s 隐藏时零时长同步应用镜头并 settled，不依赖 RAF', hidden => {
    const h = setup();
    if (hidden !== 'document') h.bus.emit('sceneVisible', false);
    if (hidden !== 'scene') { doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); }
    expect(raf.size).toBe(0);
    h.bus.emit('cameraMove', { preset: 'top', duration: 0, id: 51 });
    expect(h.settled.mock.calls).toEqual([[{ id: 51 }]]);
    expect(h.cancelled).not.toHaveBeenCalled();
    expect(h.scene.snapshot().cameraMoving).toBe(false);
    expectTopPose(h.scene);
    expect(raf.size).toBe(0);
  });

  it('reduced-motion 将非零 duration 同步结算，即使场景隐藏', () => {
    media.matches = true;
    const h = setup();
    h.bus.emit('sceneVisible', false);
    h.bus.emit('cameraMove', { preset: 'top', duration: 650, id: 61 });
    expect(h.settled.mock.calls).toEqual([[{ id: 61 }]]);
    expectTopPose(h.scene);
    expect(h.scene.snapshot()).toMatchObject({ motion: false, cameraMoving: false, running: false });
  });

  it('motion=false 停止自主 orbit，但不取消 cameraMove 的结算', () => {
    const h = setup();
    h.bus.emit('camera', 'orbit');
    frames(2);
    const orbitTime = h.harness.orbitTime;
    h.bus.emit('motion', false);
    frames();
    expect(h.scene.snapshot().motion).toBe(false);
    expect(h.harness.orbitTime).toBe(orbitTime);
    h.bus.emit('cameraMove', { preset: 'top', duration: 100, id: 71 });
    frames();
    expect(h.settled.mock.calls).toEqual([[{ id: 71 }]]);
    expect(h.cancelled).not.toHaveBeenCalled();
    h.bus.emit('motion', true);
    h.bus.emit('camera', 'orbit');
    frames(2);
    expect(h.scene.snapshot().motion).toBe(true);
    expect(h.harness.orbitTime).toBeGreaterThan(orbitTime);
  });

  it('菜单待机时间不计入开场环绕角度', () => {
    const h = setup();
    frames(4);
    expect(h.harness.orbitTime).toBe(0);
    h.bus.emit('camera', 'orbit');
    frames(2);
    expect(h.harness.orbitTime).toBeGreaterThan(0);
  });

  it('环绕从菜单机位连续起步，演奏机位完整容纳钢琴、踏板、标识和琴凳', () => {
    const h = setup();
    const menu = h.scene.snapshot().cameraPosition;
    expect(menu).toEqual([6.4, 7.6, 8.9]);
    h.bus.emit('camera', 'orbit');
    expect(h.scene.snapshot().cameraPosition).toEqual(menu);
    frames(1);
    const orbit = h.scene.snapshot().cameraPosition;
    expect(Math.hypot(...orbit.map((value, index) => value - menu[index]))).toBeLessThan(0.01);
    h.bus.emit('camera', 'play');
    frames(120);
    const play = h.scene.snapshot().cameraPosition;
    expect(play[0]).toBeCloseTo(0.27);
    expect(play[1]).toBeCloseTo(3.3);
    expect(play[2]).toBeCloseTo(4.4);
    expect(h.scene.snapshot().cameraTarget).toEqual([0.27, 1.25, 0.28]);
  });

  it('自定义演奏视角跨脚本镜头与刷新恢复，只有主动重置才清除', () => {
    const h = setup();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 80 });
    h.scene.setCameraAxis('x', 0.65); h.scene.setCameraAxis('y', 2.75); h.scene.setCameraAxis('z', 4.2);
    h.scene.setCameraTargetAxis('x', 0.4); h.scene.setCameraTargetAxis('y', 2); h.scene.setCameraTargetAxis('z', 0.35);
    const custom = h.scene.snapshot();
    expect(custom.customCamera).toBe(true);
    expect(storage.get('piano.camera.play.v1')).toBeTruthy();
    h.bus.emit('cameraMove', { preset: 'top', duration: 0, id: 81 });
    h.bus.emit('camera', 'menu');
    h.bus.emit('camera', 'orbit');
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 82 });
    custom.cameraPosition.forEach((value, index) => expect(h.scene.snapshot().cameraPosition[index]).toBeCloseTo(value, 10));
    custom.cameraTarget.forEach((value, index) => expect(h.scene.snapshot().cameraTarget[index]).toBeCloseTo(value, 10));
    const reloaded = setup();
    reloaded.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 83 });
    custom.cameraPosition.forEach((value, index) => expect(reloaded.scene.snapshot().cameraPosition[index]).toBeCloseTo(value, 10));
    custom.cameraTarget.forEach((value, index) => expect(reloaded.scene.snapshot().cameraTarget[index]).toBeCloseTo(value, 10));
    reloaded.scene.clearCustomCamera();
    reloaded.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 84 });
    expect(reloaded.scene.snapshot().customCamera).toBe(false);
    [0.27, 3.3, 4.4].forEach((value, index) => expect(reloaded.scene.snapshot().cameraPosition[index]).toBeCloseTo(value, 10));
    [0.27, 1.25, 0.28].forEach((value, index) => expect(reloaded.scene.snapshot().cameraTarget[index]).toBeCloseTo(value, 10));
    expect(storage.has('piano.camera.play.v1')).toBe(false);
  });

  it('默认脚本镜头不写入自定义相机，损坏的存储值被忽略', () => {
    storage.set('piano.camera.play.v1', '{broken');
    const h = setup();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 85 });
    expect(h.scene.snapshot().customCamera).toBe(false);
    [0.27, 3.3, 4.4].forEach((value, index) => expect(h.scene.snapshot().cameraPosition[index]).toBeCloseTo(value, 10));
    expect(storage.get('piano.camera.play.v1')).toBe('{broken');
  });

  it('完全开幕后的前幕、后幕和侧翼不遮挡完整环绕视线', async () => {
    const h = await ready();
    h.bus.emit('curtain', { open: true, duration: 0 });
    frames(30);
    const audit = h.scene.auditOrbitClearance(72);
    expect(audit.ready).toBe(true);
    expect(audit.samples).toBe(72);
    expect(audit.rays).toBe(72 * 8);
    expect(audit.blockedRays, JSON.stringify(audit.blocked)).toBe(0);
    expect(audit.blocked).toEqual([]);
  });

  it('自动画质测量等待两侧前幕停稳，避免开幕中切换形态', async () => {
    const h = await ready();
    frames(130);
    expect(h.scene.snapshot().qualityDecisionMade).toBe(true);
    h.bus.emit('curtain', { open: true, duration: 6400 });
    expect(h.scene.snapshot()).toMatchObject({ qualityDecisionMade: false, benchmarkElapsedMs: 0, quality: 'high' });
    frames(60);
    expect(h.scene.snapshot()).toMatchObject({ qualityDecisionMade: false, benchmarkElapsedMs: 0, quality: 'high' });
  });
});

describe('Scene3D 自由视角控制', () => {
  it('演奏机位就绪后启用控制器，滑块可修改位置并平滑恢复默认', async () => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 101 });
    expect(h.scene.snapshot().controls).toMatchObject({ enabled: true, allowed: true, free: true,
      minDistance: 2.1, maxDistance: 6.2,
      minPolarAngle: THREE.MathUtils.degToRad(32), maxPolarAngle: THREE.MathUtils.degToRad(84),
      minAzimuthAngle: THREE.MathUtils.degToRad(-70), maxAzimuthAngle: THREE.MathUtils.degToRad(70),
      maxTargetRadius: 1.25 });
    h.scene.setCameraAxis('x', 0.7);
    h.scene.setCameraAxis('y', 2.8);
    h.scene.setCameraAxis('z', 4.2);
    expect(h.scene.snapshot().cameraPosition[0]).toBeCloseTo(0.7);
    expect(h.scene.snapshot().cameraPosition[1]).toBeCloseTo(2.8);
    expect(h.scene.snapshot().cameraPosition[2]).toBeCloseTo(4.2);
    h.scene.clearCustomCamera();
    h.bus.emit('cameraMove', { preset: 'play', duration: 900, id: 102 });
    frames(70);
    expect(h.settled).toHaveBeenLastCalledWith({ id: 102 });
    [0.27, 3.3, 4.4].forEach((value, index) => expect(h.scene.snapshot().cameraPosition[index]).toBeCloseTo(value, 10));
    [0.27, 1.25, 0.28].forEach((value, index) => expect(h.scene.snapshot().cameraTarget[index]).toBeCloseTo(value, 10));
    expect(h.scene.snapshot().controls.enabled).toBe(true);
  });

  it('减少动态效果时仍保留用户调整后的自由机位', async () => {
    media.matches = true;
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 900, id: 103 });
    expect(h.settled).toHaveBeenCalledWith({ id: 103 });
    h.scene.setCameraAxis('x', 0.7);
    h.scene.setCameraAxis('y', 2.8);
    h.scene.setCameraAxis('z', 4.2);
    frames(5);
    expect(h.scene.snapshot().cameraPosition[0]).toBeCloseTo(0.7);
    expect(h.scene.snapshot().cameraPosition[1]).toBeCloseTo(2.8);
    expect(h.scene.snapshot().cameraPosition[2]).toBeCloseTo(4.2);
    expect(h.scene.snapshot().controls.enabled).toBe(true);
    h.scene.clearCustomCamera();
    h.bus.emit('cameraMove', { preset: 'play', duration: 900, id: 104 });
    expect(h.settled).toHaveBeenLastCalledWith({ id: 104 });
    [0.27, 3.3, 4.4].forEach((value, index) => expect(h.scene.snapshot().cameraPosition[index]).toBeCloseTo(value, 10));
  });

  it('距离、极角、方位角和目标范围都受到安全限制', async () => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 111 });
    h.scene.setCameraAxis('x', 100);
    h.scene.setCameraAxis('y', 100);
    h.scene.setCameraAxis('z', 100);
    let snapshot = h.scene.snapshot();
    const offset = snapshot.cameraPosition.map((value, index) => value - snapshot.cameraTarget[index]);
    expect(Math.hypot(...offset)).toBeCloseTo(snapshot.controls.maxDistance, 5);
    h.scene.setCameraTargetAxis('x', 3);
    snapshot = h.scene.snapshot();
    expect(Math.hypot(...snapshot.cameraTarget.map((value, index) => value - [0.27, 1.25, 0.28][index]))).toBeLessThanOrEqual(snapshot.controls.maxTargetRadius + 1e-6);
    h.scene.setCameraAxis('x', snapshot.cameraTarget[0]);
    h.scene.setCameraAxis('y', snapshot.cameraTarget[1]);
    h.scene.setCameraAxis('z', snapshot.cameraTarget[2]);
    snapshot = h.scene.snapshot();
    const constrained = snapshot.cameraPosition.map((value, index) => value - snapshot.cameraTarget[index]);
    expect(Math.hypot(...constrained)).toBeCloseTo(snapshot.controls.minDistance, 5);
    const spherical = new THREE.Spherical().setFromVector3(new THREE.Vector3(...constrained));
    expect(spherical.phi).toBeGreaterThanOrEqual(snapshot.controls.minPolarAngle - 1e-6);
    expect(spherical.phi).toBeLessThanOrEqual(snapshot.controls.maxPolarAngle + 1e-6);
    expect(Math.abs(spherical.theta)).toBeLessThanOrEqual(snapshot.controls.maxAzimuthAngle + 1e-6);
  });

  it.each(['locked', 'disabled', 'hidden', 'busy', 'document'] as const)('%s 状态禁用控制但琴键输入仍可恢复', async blocked => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 121 });
    if (blocked === 'locked') h.bus.emit('cameraControls', false);
    if (blocked === 'disabled') h.bus.emit('inputEnabled', false);
    if (blocked === 'hidden') h.bus.emit('sceneVisible', false);
    if (blocked === 'busy') h.bus.emit('presentationBusy', true);
    if (blocked === 'document') { doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); }
    expect(h.scene.snapshot().controls.enabled).toBe(false);
    if (blocked === 'locked') {
      const before = h.scene.snapshot().cameraPosition;
      expect(down(h, 1).defaultPrevented).toBe(true);
      expect(h.press).toHaveBeenCalledWith('scene:1', 60);
      expect(h.scene.snapshot().cameraPosition).toEqual(before);
      h.bus.emit('cameraControls', true);
      expect(h.scene.snapshot().controls.enabled).toBe(true);
    }
  });

  it('标签使用独立前端锚点，不再与琴键拾取中心重合', async () => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 131 });
    const key = h.scene.keyScreen(60)!;
    const label = h.scene.keyLabelScreen(60)!;
    expect(label.visible).toBe(true);
    expect(Math.hypot(label.x - key.x, label.y - key.y)).toBeGreaterThan(1);
  });
});

describe('Scene3D 电影运镜接入', () => {
  it('仅在演奏 3D 机位启动，暂停冻结画面，交还控制后恢复已保存视角', async () => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 141 });
    h.scene.setCameraAxis('x', 0.62);
    h.scene.setCameraAxis('y', 2.72);
    h.scene.setCameraAxis('z', 4.15);
    h.scene.setCameraTargetAxis('x', 0.38);
    h.scene.setCameraTargetAxis('y', 2.02);
    h.scene.setCameraTargetAxis('z', 0.34);
    const saved = h.scene.snapshot();
    const stored = storage.get('piano.camera.play.v1');
    const takeovers = vi.fn();
    h.bus.on('cinematicTakeover', takeovers);
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    expect(h.scene.snapshot().cinematic).toMatchObject({ active: true, phase: 'hold', shot: 0, group: 1 });
    expect(h.scene.snapshot().controls.enabled).toBe(false);
    frames(150);
    expect(h.scene.snapshot().cinematic.phase).toBe('hold');
    expect(storage.get('piano.camera.play.v1')).toBe(stored);
    h.bus.emit('cinematicCamera', { active: true, paused: true });
    const paused = h.scene.snapshot().cinematic;
    frames(60);
    expect(h.scene.snapshot().cinematic).toEqual(paused);
    h.bus.emit('cinematicTakeover', undefined);
    expect(takeovers).toHaveBeenCalledOnce();
    expect(h.scene.snapshot().cinematic.phase).toBe('restoring');
    for (let i = 0; i < 10; i++) h.bus.emit('cinematicCamera', { active: false, paused: false });
    frames(90);
    expect(h.scene.snapshot().cinematic).toMatchObject({ active: false, running: false, phase: 'idle' });
    saved.cameraPosition.forEach((value, index) => expect(h.scene.snapshot().cameraPosition[index]).toBeCloseTo(value, 6));
    saved.cameraTarget.forEach((value, index) => expect(h.scene.snapshot().cameraTarget[index]).toBeCloseTo(value, 6));
    expect(h.scene.snapshot().controls.enabled).toBe(true);
    expect(storage.get('piano.camera.play.v1')).toBe(stored);
  });

  it('等待初始镜头结算后启动，并尊重减少动态效果、隐藏与转场状态', async () => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 900, id: 142 });
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    expect(h.scene.snapshot().cinematic.active).toBe(false);
    frames(60);
    expect(h.settled).toHaveBeenCalledWith({ id: 142 });
    expect(h.scene.snapshot().cinematic.active).toBe(false);
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    expect(h.scene.snapshot().cinematic.active).toBe(true);
    h.bus.emit('cinematicCamera', { active: false, paused: false });
    frames(90);
    media.matches = true;
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    expect(h.scene.snapshot().cinematic.active).toBe(false);
    media.matches = false;
    h.bus.emit('presentationBusy', true);
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    expect(h.scene.snapshot().cinematic.active).toBe(false);
    h.bus.emit('presentationBusy', false);
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    expect(h.scene.snapshot().cinematic.active).toBe(true);
    h.bus.emit('sceneVisible', false);
    expect(h.scene.snapshot().cinematic.active).toBe(false);
  });

  it('空白处拖拽和滚轮退出电影运镜，但琴键按压与轻微点击不打断', async () => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 143 });
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    const takeovers = vi.fn();
    h.bus.on('cinematicTakeover', takeovers);
    expect(down(h, 1).defaultPrevented).toBe(true);
    doc.dispatchEvent(pointerEvent('pointerup', 1));
    expect(takeovers).not.toHaveBeenCalled();
    expect(h.scene.snapshot().cinematic.active).toBe(true);
    h.pick.mockReturnValue(undefined);
    h.canvas.dispatchEvent(pointerEvent('pointerdown', 2));
    h.host.dispatchEvent(Object.assign(pointerEvent('pointermove', 2), { clientX: 403 }));
    expect(takeovers).not.toHaveBeenCalled();
    h.host.dispatchEvent(Object.assign(pointerEvent('pointermove', 2), { clientX: 407 }));
    expect(takeovers).toHaveBeenCalledOnce();
    expect(h.scene.snapshot().cinematic.phase).toBe('restoring');
    frames(90);
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    const wheel = Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 120 });
    h.canvas.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(takeovers).toHaveBeenCalledTimes(2);
  });

  it('导播状态事件同步组号、镜号和硬切定位', async () => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 145 });
    const states = vi.fn();
    h.bus.on('cinematicState', states);
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    expect(states).toHaveBeenLastCalledWith({ active: true, paused: false, phase: 'hold', group: 1, shot: 0, blackout: false });
    h.scene.seekCinematic(12.6);
    expect(h.scene.snapshot().cinematic).toMatchObject({ active: true, group: 2, shot: 2, timelineTime: 12.6 });
    expect(states).toHaveBeenLastCalledWith({ active: true, paused: false, phase: 'hold', group: 2, shot: 2, blackout: false });
    h.scene.seekCinematic(12.45);
    expect(states).toHaveBeenLastCalledWith({ active: true, paused: false, phase: 'blackout', group: 1, shot: 1, blackout: true });
  });

  it('相机滑块接管时立即恢复原视角，不把电影机位写入自定义相机', async () => {
    const h = await ready();
    h.bus.emit('cameraMove', { preset: 'play', duration: 0, id: 144 });
    h.bus.emit('cinematicCamera', { active: true, paused: false });
    frames(30);
    h.scene.setCameraAxis('y', 2.5);
    h.scene.setCameraAxis('z', 4.15);
    expect(h.scene.snapshot().cinematic).toMatchObject({ active: false, running: false });
    expect(h.scene.snapshot().cameraPosition[0]).toBeCloseTo(0.27, 4);
    expect(h.scene.snapshot().cameraPosition[1]).toBeCloseTo(2.5, 4);
    expect(h.scene.snapshot().cameraPosition[2]).toBeCloseTo(4.15, 4);
    expect(JSON.parse(storage.get('piano.camera.play.v1')!).eye[2]).toBeCloseTo(4.15, 6);
  });
});

describe('Scene3D pointer 的真实生命周期', () => {
  it('鼠标按住右踏板进入延音，移出、取消和隐藏都只释放一次', async () => {
    const h = await ready(true);
    expect(h.scene.snapshot().sustainPedal).toMatchObject({ ready: true, pressed: false });
    h.pick.mockReturnValue(undefined);
    h.pickSustainPedal.mockReturnValue(true);

    expect(down(h, 7).defaultPrevented).toBe(true);
    expect(h.sustain.mock.calls).toEqual([['scene:7', true]]);
    expect(h.press).not.toHaveBeenCalled();
    expect(h.scene.snapshot()).toMatchObject({ pointers: 0, sustainPointers: 1 });
    h.host.dispatchEvent(Object.assign(pointerEvent('pointermove', 7), { clientX: 20, clientY: 20 }));
    expect(h.sustain).toHaveBeenCalledOnce();
    doc.dispatchEvent(pointerEvent('pointerup', 7));
    expect(h.sustain.mock.calls).toEqual([['scene:7', true], ['scene:7', false]]);

    down(h, 8);
    h.bus.emit('sceneVisible', false);
    expect(h.sustain.mock.calls).toEqual([['scene:7', true], ['scene:7', false], ['scene:8', true], ['scene:8', false]]);
    expect(h.scene.snapshot()).toMatchObject({ sustainPointers: 0, visible: false });
    doc.dispatchEvent(pointerEvent('pointercancel', 8));
    expect(h.sustain).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['sceneVisible', 'pointerup'], ['sceneVisible', 'pointercancel'],
    ['view', 'pointerup'], ['view', 'pointercancel'],
  ] as const)('%s 隐藏保留持有，忽略 capture 丢失；document %s 精确释放', async (visibility, end) => {
    const h = await ready();
    expect(down(h, 1).defaultPrevented).toBe(true);
    expect(h.press.mock.calls).toEqual([['scene:1', 60]]);
    expect(h.canvas.hasPointerCapture(1)).toBe(true);
    h.bus.emit('cameraMove', { preset: 'top', duration: 100, id: 81 });
    hide(h, visibility);
    expect(h.cancelled.mock.calls).toEqual([[{ id: 81 }]]);
    expect(h.scene.snapshot()).toMatchObject({ pointers: 1, visible: false, cameraMoving: false });
    h.canvas.loseCapture(1);
    h.pick.mockReturnValue(64);
    h.host.dispatchEvent(pointerEvent('pointermove', 1));
    expect(down(h, 2).defaultPrevented).toBe(false);
    expect(down(h, 1).defaultPrevented).toBe(false);
    expect(h.release).not.toHaveBeenCalled();
    expect(h.press).toHaveBeenCalledOnce();
    expect(h.canvas.setPointerCapture).toHaveBeenCalledOnce();
    doc.dispatchEvent(pointerEvent(end, 999));
    expect(h.scene.snapshot().pointers).toBe(1);
    doc.dispatchEvent(pointerEvent(end, 1));
    doc.dispatchEvent(pointerEvent('pointerup', 1));
    doc.dispatchEvent(pointerEvent('pointercancel', 1));
    expect(h.release.mock.calls).toEqual([['scene:1']]);
    expect(h.scene.snapshot().pointers).toBe(0);
    h.bus.emit('sceneVisible', true);
    frames();
    expect(h.settled).not.toHaveBeenCalled();
    expect(h.release).toHaveBeenCalledOnce();
  });

  it.each(['pointerup', 'pointercancel'] as const)('presentationBusy 保留旧按压并拒绝新按下，document %s 仍释放', async end => {
    const h = await ready();
    down(h, 1);
    h.bus.emit('presentationBusy', true);
    h.bus.emit('motion', false);
    h.canvas.loseCapture(1);
    h.pick.mockReturnValue(64);
    h.host.dispatchEvent(pointerEvent('pointermove', 1));
    down(h, 1);
    down(h, 2);
    expect(h.release).not.toHaveBeenCalled();
    expect(h.press.mock.calls).toEqual([['scene:1', 60]]);
    expect(h.pick).toHaveBeenCalledOnce();
    expect(h.scene.snapshot().pointers).toBe(1);
    doc.dispatchEvent(pointerEvent(end, 1));
    expect(h.release.mock.calls).toEqual([['scene:1']]);
    expect(h.scene.snapshot().pointers).toBe(0);
    down(h, 2);
    expect(h.press).toHaveBeenCalledOnce();
    h.bus.emit('presentationBusy', false);
    down(h, 2);
    expect(h.press.mock.calls).toEqual([['scene:1', 60], ['scene:2', 64]]);
    doc.dispatchEvent(pointerEvent(end, 1));
    expect(h.scene.snapshot().pointers).toBe(1);
    doc.dispatchEvent(pointerEvent(end, 2));
    expect(h.release.mock.calls).toEqual([['scene:1'], ['scene:2']]);
  });

  it('同一 pointerId 不重复按下或改写音高，多指针独立持有，非左键与空命中不触发', async () => {
    const h = await ready();
    down(h, 1);
    h.pick.mockReturnValue(64);
    expect(down(h, 1).defaultPrevented).toBe(false);
    expect(h.pick).toHaveBeenCalledOnce();
    expect(down(h, 3, 2).defaultPrevented).toBe(false);
    expect(h.pick).toHaveBeenCalledOnce();
    h.pick.mockReturnValue(undefined);
    expect(down(h, 3).defaultPrevented).toBe(false);
    h.pick.mockReturnValue(60);
    down(h, 2);
    expect(h.press.mock.calls).toEqual([['scene:1', 60], ['scene:2', 60]]);
    expect(h.scene.snapshot().pointers).toBe(2);
    expect(h.canvas.focus).toHaveBeenCalledTimes(2);
    doc.dispatchEvent(pointerEvent('pointerup', 1));
    expect(h.release.mock.calls).toEqual([['scene:1']]);
    expect(h.scene.snapshot().pointers).toBe(1);
    doc.dispatchEvent(pointerEvent('pointercancel', 2));
    expect(h.release.mock.calls).toEqual([['scene:1'], ['scene:2']]);
    expect(h.canvas.releasePointerCapture.mock.calls).toEqual([[1], [2]]);
    expect(h.scene.snapshot().pointers).toBe(0);
  });

  it.each(['loading', 'disabled', 'hidden', 'busy', 'error'] as const)('%s 时拒绝新的 pointerdown 且不 pick/capture', async blocked => {
    const h = blocked === 'loading' || blocked === 'error' ? setup() : await ready();
    const pick = vi.spyOn(h.harness, 'pick').mockReturnValue(60);
    if (blocked === 'error') { responses('keymap'); await h.scene.load(); }
    h.bus.emit('inputEnabled', blocked !== 'disabled');
    if (blocked === 'hidden') h.bus.emit('sceneVisible', false);
    if (blocked === 'busy') h.bus.emit('presentationBusy', true);
    expect(down(h, 1).defaultPrevented).toBe(false);
    expect(pick).not.toHaveBeenCalled();
    expect(h.press).not.toHaveBeenCalled();
    expect(h.canvas.setPointerCapture).not.toHaveBeenCalled();
    expect(h.scene.snapshot().pointers).toBe(0);
  });

  it.each(['panic', 'disable', 'dispose'] as const)('%s 在隐藏且 presentationBusy 时仍释放全部 pointer，后续真实结束不重复释放', async action => {
    const h = await ready();
    down(h, 1);
    down(h, 2);
    h.bus.emit('sceneVisible', false);
    h.bus.emit('presentationBusy', true);
    const cancel = () => {
      if (action === 'panic') h.bus.emit('panic', undefined);
      else if (action === 'disable') h.bus.emit('inputEnabled', false);
      else h.scene.dispose();
    };
    cancel();
    cancel();
    expect(h.release.mock.calls).toEqual([['scene:1'], ['scene:2']]);
    expect(h.canvas.releasePointerCapture.mock.calls).toEqual([[1], [2]]);
    expect(h.canvas.captures.size).toBe(0);
    expect(h.scene.snapshot().pointers).toBe(0);
    for (const id of [1, 2]) {
      doc.dispatchEvent(pointerEvent('pointerup', id));
      doc.dispatchEvent(pointerEvent('pointercancel', id));
      h.host.dispatchEvent(pointerEvent('lostpointercapture', id));
    }
    expect(h.release).toHaveBeenCalledTimes(2);
    h.bus.emit('sceneVisible', true);
    h.bus.emit('presentationBusy', false);
    down(h, 3);
    expect(h.press).toHaveBeenCalledTimes(action === 'panic' ? 3 : 2);
    if (action === 'disable') {
      h.bus.emit('inputEnabled', true);
      down(h, 3);
      expect(h.press).toHaveBeenLastCalledWith('scene:3', 60);
    }
    if (action === 'dispose') {
      h.bus.emit('inputEnabled', true);
      down(h, 4);
      expect(h.press).toHaveBeenCalledTimes(2);
      expect(raf.size).toBe(0);
    }
  });

  it.each(['pointermove', 'lostpointercapture'] as const)('可见空闲时 %s 释放匹配 pointer，重入 captureLost 与重复事件不重复释放', async event => {
    const h = await ready();
    down(h, 1);
    h.host.dispatchEvent(pointerEvent('pointermove', 1));
    expect(h.release).not.toHaveBeenCalled();
    if (event === 'pointermove') {
      h.pick.mockReturnValue(64);
      h.host.dispatchEvent(pointerEvent(event, 1));
    } else h.canvas.loseCapture(1);
    h.host.dispatchEvent(pointerEvent(event, 1));
    doc.dispatchEvent(pointerEvent('pointerup', 1));
    expect(h.release.mock.calls).toEqual([['scene:1']]);
    expect(h.scene.snapshot().pointers).toBe(0);
    expect(h.canvas.hasPointerCapture(1)).toBe(false);
  });
});
