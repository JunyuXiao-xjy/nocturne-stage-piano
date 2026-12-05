// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus, type PianoState } from '../src/core/events';
import { KeyBindings3D, type KeyLabelPoint } from '../src/views/keyBindings3d';

class TestClassList {
  private readonly values = new Set<string>();
  toggle(name: string, force?: boolean) {
    const next = force ?? !this.values.has(name);
    if (next) this.values.add(name); else this.values.delete(name);
    return next;
  }
  contains(name: string) { return this.values.has(name); }
  remove(name: string) { this.values.delete(name); }
}

class TestElement extends EventTarget {
  readonly classList = new TestClassList();
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = { visibility: '', transform: '' };
  readonly children: TestElement[] = [];
  hidden = false;
  textContent = '';
  className = '';
  parent?: TestElement;
  setAttribute = vi.fn();
  append(child: TestElement) { this.children.push(child); child.parent = this; }
  replaceChildren(...children: TestElement[]) {
    for (const child of this.children) child.parent = undefined;
    this.children.splice(0, this.children.length, ...children);
    for (const child of children) child.parent = this;
  }
  remove = vi.fn(() => {
    if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = undefined;
  });
}

const instances: KeyBindings3D[] = [];
let doc: EventTarget & { hidden: boolean };
let elements: TestElement[];
let callbacks: Map<number, FrameRequestCallback>;
let frameTime: number;

beforeEach(() => {
  doc = Object.assign(new EventTarget(), { hidden: false });
  elements = [];
  callbacks = new Map();
  frameTime = 1000;
  let serial = 0;
  vi.stubGlobal('document', Object.assign(doc, {
    createElement: () => {
      const element = new TestElement();
      elements.push(element);
      return element;
    },
  }));
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    const id = ++serial;
    callbacks.set(id, callback);
    return id;
  }));
  vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => { callbacks.delete(id); }));
});

afterEach(() => {
  for (const instance of instances.splice(0)) instance.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(projectPedal?: () => KeyLabelPoint | null) {
  const host = new TestElement();
  const bus = new EventBus();
  const project = vi.fn<(midi: number) => KeyLabelPoint | null>(midi => ({ x: midi, y: midi + 1, visible: true }));
  const labels = new KeyBindings3D(host as unknown as HTMLElement, bus, project, projectPedal);
  instances.push(labels);
  const layer = host.children[0];
  return { host, bus, labels, layer, project };
}

function frame() {
  frameTime += 1000 / 60;
  const current = [...callbacks.values()];
  callbacks.clear();
  for (const callback of current) callback(frameTime);
}

function enable(h: ReturnType<typeof setup>) {
  const state: PianoState = { enabled: true, baseMidi: 48, sustain: false, active: [] };
  h.bus.emit('state', state);
  frame();
}

describe('KeyBindings3D 生命周期', () => {
  it('空闲隐藏且不启动 RAF，进入演奏后投影真实锚点', () => {
    const h = setup();
    expect(h.labels.snapshot()).toMatchObject({ active: false, layerHidden: true, running: false, visible: 0 });
    expect(callbacks.size).toBe(0);
    enable(h);
    expect(h.labels.snapshot()).toMatchObject({ active: true, layerHidden: false, running: true, mapped: 29, visible: 29 });
    expect(h.project).toHaveBeenCalledWith(60);
    expect(h.layer.children.find(child => child.dataset.midi === '60')!.style.transform).toBe('translate3d(60.00px, 61.00px, 0) translate(-50%, -50%)');
  });

  it.each([
    ['inputEnabled', (h: ReturnType<typeof setup>) => h.bus.emit('inputEnabled', false)],
    ['view', (h: ReturnType<typeof setup>) => h.bus.emit('view', 'flat')],
    ['sceneVisible', (h: ReturnType<typeof setup>) => h.bus.emit('sceneVisible', false)],
    ['presentationBusy', (h: ReturnType<typeof setup>) => h.bus.emit('presentationBusy', true)],
    ['document hidden', (h: ReturnType<typeof setup>) => { doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); }],
  ] as const)('%s 立即隐藏整层、停止 RAF 并清除全部可见标签', (_name, hide) => {
    const h = setup();
    enable(h);
    hide(h);
    expect(h.labels.snapshot()).toMatchObject({ active: false, layerHidden: true, running: false, visible: 0 });
    expect(callbacks.size).toBe(0);
    expect(h.layer.children.every(child => child.style.visibility === 'hidden')).toBe(true);
  });

  it('标签开关只淡出父层，场景退出仍彻底清理 DOM 状态', () => {
    const h = setup();
    enable(h);
    h.bus.emit('labels', false);
    expect(h.layer.classList.contains('labels-hidden')).toBe(true);
    expect(h.labels.snapshot()).toMatchObject({ active: false, layerHidden: false, running: false });
    h.bus.emit('labels', true);
    frame();
    expect(h.labels.snapshot().active).toBe(true);
    h.bus.emit('inputEnabled', false);
    expect(h.labels.snapshot()).toMatchObject({ layerHidden: true, running: false, visible: 0 });
  });

  it('projects the Space badge at the pedal and mirrors sustain feedback', () => {
    const projectPedal = vi.fn(() => ({ x: 720, y: 860, visible: true }));
    const h = setup(projectPedal);
    enable(h);
    const badge = h.layer.children.find(child => child.dataset.control === 'sustain')!;
    expect(badge.textContent).toBe('Space');
    expect(badge.hidden).toBe(false);
    expect(badge.style.transform).toBe('translate3d(720.00px, 860.00px, 0) translate(-50%, -50%)');
    expect(h.labels.snapshot()).toMatchObject({ pedalVisible: true, pedalActive: false });

    h.bus.emit('sustain', true);
    expect(badge.classList.contains('is-active')).toBe(true);
    expect(h.labels.snapshot().pedalActive).toBe(true);
    h.bus.emit('panic', undefined);
    expect(badge.classList.contains('is-active')).toBe(false);
    expect(h.labels.snapshot().pedalActive).toBe(false);
  });

  it('panic 清理播放高亮，dispose 移除层和监听且幂等', () => {
    const h = setup();
    enable(h);
    const binding = h.layer.children.find(child => child.dataset.midi === '60')!;
    h.bus.emit('noteOn', { midi: 60, source: 'keyboard', velocity: 0.8, time: 0 });
    expect(binding.classList.contains('is-player')).toBe(true);
    h.bus.emit('panic', undefined);
    expect(binding.classList.contains('is-player')).toBe(false);
    h.labels.dispose();
    h.labels.dispose();
    expect(h.layer.remove).toHaveBeenCalledOnce();
    expect(h.host.children).toEqual([]);
    expect(callbacks.size).toBe(0);
    h.bus.emit('inputEnabled', true);
    frame();
    expect(callbacks.size).toBe(0);
  });
});
