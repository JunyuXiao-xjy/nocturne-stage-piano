import { describe, it, expect, vi } from 'vitest';
import { EventBus } from '../src/core/events';
import { AppFlow, type FlowSnapshot } from '../src/core/flow';

function setup() {
  const bus = new EventBus();
  const flow = new AppFlow(bus);
  const changes = vi.fn();
  flow.onChange(changes);
  return { bus, flow, changes };
}

function menu() {
  const context = setup();
  context.bus.emit('sceneStatus', { status: 'ready', progress: 1 });
  expect(context.flow.enter()).toBe(true);
  context.bus.emit('audioStatus', { status: 'ready', loaded: 24, total: 24 });
  return context;
}

describe('AppFlow 纯领域状态', () => {
  it('初始化加载状态并立即向订阅者提供独立快照', () => {
    const { flow, changes } = setup();
    expect(flow.snapshot()).toEqual({
      phase: 'loading', mode: null, scene: 'loading', audio: 'idle',
      modelProgress: 0, audioLoaded: 0, audioTotal: 0, view: '3d',
    });
    expect(changes).toHaveBeenCalledExactlyOnceWith(flow.snapshot());
    const snapshot = flow.snapshot();
    snapshot.phase = 'room';
    changes.mock.calls[0][0].view = 'flat';
    expect(flow.snapshot()).toMatchObject({ phase: 'loading', view: '3d' });
  });

  it('场景完成前拒绝进入和提前音频事件，不授权音频初始化', () => {
    const { bus, flow, changes } = setup();
    const initialize = vi.fn();
    if (flow.enter()) initialize();
    for (const status of ['idle', 'loading', 'ready', 'error'] as const) {
      bus.emit('audioStatus', { status, loaded: 24, total: 24, error: '迟到事件' });
    }
    expect(initialize).not.toHaveBeenCalled();
    expect(flow.snapshot()).toMatchObject({ phase: 'loading', audio: 'idle', audioLoaded: 0, audioTotal: 0 });
    expect(changes).toHaveBeenCalledTimes(1);
    bus.emit('sceneStatus', { status: 'ready', progress: 0.2 });
    bus.emit('audioStatus', { status: 'ready', loaded: 24, total: 24 });
    expect(flow.snapshot()).toMatchObject({ phase: 'intro', modelProgress: 1, audio: 'idle' });
  });

  it('enter 同步锁定音频加载，重复点击不再授权初始化', () => {
    const { bus, flow, changes } = setup();
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    changes.mockClear();
    const initialize = vi.fn(() => {
      expect(flow.snapshot()).toMatchObject({ phase: 'audio-loading', audio: 'loading' });
      expect(flow.enter()).toBe(false);
    });
    if (flow.enter()) initialize();
    if (flow.enter()) initialize();
    expect(initialize).toHaveBeenCalledTimes(1);
    expect(changes).toHaveBeenCalledTimes(1);
    bus.emit('audioStatus', { status: 'idle', loaded: 0, total: 0 });
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('音频 ready 只进入菜单，不自动打开琴房或启用输入', () => {
    const { bus, flow } = setup();
    const input = vi.fn();
    bus.on('inputEnabled', input);
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    flow.enter();
    expect(flow.openFree()).toBe(false);
    bus.emit('audioStatus', { status: 'ready', loaded: 24, total: 24 });
    expect(flow.snapshot()).toMatchObject({ phase: 'menu', audio: 'ready', audioLoaded: 24, audioTotal: 24 });
    expect(flow.enter()).toBe(false);
    expect(input).not.toHaveBeenCalled();
  });

  it('模型失败也完成加载，采样成功后平面琴房仍可使用', () => {
    const { bus, flow } = setup();
    bus.emit('sceneStatus', { status: 'error', progress: 0, error: '模型失败' });
    expect(flow.snapshot()).toMatchObject({ phase: 'intro', scene: 'error', modelProgress: 1, view: 'flat', audio: 'idle', sceneError: '模型失败' });
    expect(flow.enter()).toBe(true);
    bus.emit('audioStatus', { status: 'ready', loaded: 24, total: 24 });
    expect(flow.selectView('3d')).toBe(false);
    expect(flow.selectView('flat')).toBe(true);
    expect(flow.openFree()).toBe(true);
    expect(flow.setRoomView('3d')).toBe(false);
    expect(flow.snapshot()).toMatchObject({ phase: 'room', audio: 'ready', view: 'flat', sceneError: '模型失败' });
  });

  it('视图选择仅限菜单，琴房视图使用独立 API，均不提交总线视图或输入', () => {
    const { bus, flow, changes } = menu();
    const view = vi.fn();
    const input = vi.fn();
    bus.on('view', view);
    bus.on('inputEnabled', input);
    expect(flow.setRoomView('flat')).toBe(false);
    expect(flow.selectView('flat')).toBe(true);
    expect(flow.snapshot().view).toBe('flat');
    changes.mockClear();
    expect(flow.selectView('flat')).toBe(true);
    expect(changes).not.toHaveBeenCalled();
    expect(flow.selectView('3d')).toBe(true);
    expect(flow.openFree()).toBe(true);
    expect(flow.openFree()).toBe(false);
    expect(flow.selectView('flat')).toBe(false);
    expect(flow.setRoomView('flat')).toBe(true);
    expect(flow.setRoomView('3d')).toBe(true);
    expect(flow.snapshot()).toMatchObject({ phase: 'room', view: '3d' });
    changes.mockClear();
    expect(flow.setRoomView('3d')).toBe(true);
    expect(changes).not.toHaveBeenCalled();
    expect(view).not.toHaveBeenCalled();
    expect(input).not.toHaveBeenCalled();
  });

  it('加载、介绍和音频加载阶段拒绝菜单与琴房操作', () => {
    const { bus, flow } = setup();
    const reject = () => {
      expect(flow.selectView('flat')).toBe(false);
      expect(flow.setRoomView('flat')).toBe(false);
      expect(flow.openFree()).toBe(false);
      expect(flow.returnMenu()).toBe(false);
    };
    reject();
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    reject();
    flow.enter();
    reject();
  });

  it('采样错误禁止进入琴房、选择视图和重入，保留真实进度', () => {
    const { bus, flow, changes } = setup();
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    flow.enter();
    bus.emit('audioStatus', { status: 'loading', loaded: 5, total: 24 });
    changes.mockClear();
    bus.emit('audioStatus', { status: 'error', loaded: 6, total: 24, error: '解码失败' });
    expect(flow.snapshot()).toMatchObject({ phase: 'audio-error', audio: 'error', audioLoaded: 6, audioTotal: 24, audioError: '解码失败' });
    expect(flow.enter()).toBe(false);
    expect(flow.openFree()).toBe(false);
    expect(flow.selectView('flat')).toBe(false);
    expect(flow.setRoomView('flat')).toBe(false);
    expect(flow.returnMenu()).toBe(false);
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('返回菜单在 onChange 前依序 panic 和关闭输入，仅执行一次', () => {
    const { bus, flow, changes } = menu();
    flow.openFree();
    const order: string[] = [];
    const panic = vi.fn(() => {
      expect(flow.snapshot().phase).toBe('menu');
      order.push('panic');
    });
    const disable = vi.fn((enabled: boolean) => {
      expect(enabled).toBe(false);
      order.push('disable');
    });
    bus.on('panic', panic);
    bus.on('inputEnabled', disable);
    flow.onChange(state => { if (state.phase === 'menu') order.push('change'); });
    order.length = 0;
    changes.mockClear();
    expect(flow.returnMenu()).toBe(true);
    expect(order).toEqual(['panic', 'disable', 'change']);
    expect(panic).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(disable).toHaveBeenCalledExactlyOnceWith(false);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(flow.returnMenu()).toBe(false);
    expect(order).toEqual(['panic', 'disable', 'change']);
    expect(flow.openFree()).toBe(true);
  });

  it('模型进度单调且限制为 0..1，重复和无效值不触发通知', () => {
    const { bus, flow, changes } = setup();
    changes.mockClear();
    for (const progress of [-1, NaN, Infinity, 0]) bus.emit('sceneStatus', { status: 'loading', progress });
    expect(changes).not.toHaveBeenCalled();
    for (const progress of [0.4, 0.2, 0.4, 2]) bus.emit('sceneStatus', { status: 'loading', progress });
    expect(flow.snapshot()).toMatchObject({ modelProgress: 1, phase: 'loading', scene: 'loading' });
    expect(changes).toHaveBeenCalledTimes(2);
    bus.emit('sceneStatus', { status: 'ready', progress: 0 });
    expect(changes).toHaveBeenCalledTimes(3);
    expect(flow.snapshot().phase).toBe('intro');
  });

  it('采样数量单调且限制为 0..total，不把采样进度当成模型比例', () => {
    const { bus, flow, changes } = setup();
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    flow.enter();
    changes.mockClear();
    bus.emit('audioStatus', { status: 'loading', loaded: -4, total: 24 });
    expect(flow.snapshot()).toMatchObject({ audioLoaded: 0, audioTotal: 24 });
    bus.emit('audioStatus', { status: 'loading', loaded: 7, total: 24 });
    expect(flow.snapshot()).toMatchObject({ audioLoaded: 7, audioTotal: 24, modelProgress: 1 });
    for (const [loaded, total] of [[3, 24], [7, 24], [0, 0], [NaN, Infinity], [-1, -1]]) {
      bus.emit('audioStatus', { status: 'loading', loaded, total });
    }
    expect(changes).toHaveBeenCalledTimes(2);
    bus.emit('audioStatus', { status: 'loading', loaded: 99, total: 24 });
    expect(flow.snapshot()).toMatchObject({ audioLoaded: 24, audioTotal: 24, phase: 'audio-loading' });
    expect(changes).toHaveBeenCalledTimes(3);
    bus.emit('audioStatus', { status: 'loading', loaded: 25, total: 30 });
    expect(flow.snapshot()).toMatchObject({ audioLoaded: 25, audioTotal: 30 });
  });

  it('ready 使用事件中的合法采样数量，不捏造完成数', () => {
    const { bus, flow } = setup();
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    flow.enter();
    bus.emit('audioStatus', { status: 'ready', loaded: 12, total: 24 });
    expect(flow.snapshot()).toMatchObject({ phase: 'menu', audio: 'ready', audioLoaded: 12, audioTotal: 24 });
  });

  it.each(['ready', 'error'] as const)('音频 %s 后忽略重复、迟到 loading 和冲突终态', terminal => {
    const { bus, flow, changes } = setup();
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    flow.enter();
    bus.emit('audioStatus', { status: terminal, loaded: 10, total: 24, error: '采样失败' });
    const snapshot = flow.snapshot();
    changes.mockClear();
    for (const status of ['idle', 'loading', 'ready', 'error'] as const) {
      bus.emit('audioStatus', { status, loaded: 99, total: 100, error: '迟到错误' });
    }
    expect(flow.snapshot()).toEqual(snapshot);
    expect(changes).not.toHaveBeenCalled();
  });

  it.each(['ready', 'error'] as const)('场景 %s 后忽略重复和迟到 loading/ready', terminal => {
    const { bus, flow, changes } = setup();
    bus.emit('sceneStatus', { status: terminal, progress: 0, error: '模型失败' });
    const snapshot = flow.snapshot();
    changes.mockClear();
    bus.emit('sceneStatus', { status: 'loading', progress: 0.3 });
    bus.emit('sceneStatus', { status: terminal, progress: 0.4, error: '迟到错误' });
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    expect(flow.snapshot()).toEqual(snapshot);
    expect(changes).not.toHaveBeenCalled();
  });

  it.each(['menu', 'room'] as const)('场景运行时失败保留 %s 和音频，强制平面而不触碰输入', phase => {
    const { bus, flow, changes } = menu();
    if (phase === 'room') flow.openFree();
    const input = vi.fn();
    const panic = vi.fn();
    bus.on('inputEnabled', input);
    bus.on('panic', panic);
    changes.mockClear();
    bus.emit('sceneStatus', { status: 'error', progress: 0, error: '渲染失败' });
    expect(flow.snapshot()).toMatchObject({ phase, scene: 'error', view: 'flat', modelProgress: 1, audio: 'ready', audioLoaded: 24, audioTotal: 24, sceneError: '渲染失败' });
    expect(changes).toHaveBeenCalledTimes(1);
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    expect(flow.snapshot().phase).toBe(phase);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(input).not.toHaveBeenCalled();
    expect(panic).not.toHaveBeenCalled();
  });

  it('场景失败保留音频加载状态及音频错误，迟到成功不清除错误', () => {
    const { bus, flow } = setup();
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    flow.enter();
    bus.emit('audioStatus', { status: 'loading', loaded: 8, total: 24 });
    bus.emit('sceneStatus', { status: 'error', progress: 0, error: '模型失败' });
    expect(flow.snapshot()).toMatchObject({ phase: 'audio-loading', audio: 'loading', audioLoaded: 8, audioTotal: 24 });
    bus.emit('audioStatus', { status: 'error', loaded: 8, total: 24, error: '音频失败' });
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    expect(flow.snapshot()).toMatchObject({ phase: 'audio-error', sceneError: '模型失败', audioError: '音频失败', view: 'flat' });
    const other = setup();
    other.bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    other.flow.enter();
    other.bus.emit('audioStatus', { status: 'error', loaded: 4, total: 24, error: '解码失败' });
    other.bus.emit('sceneStatus', { status: 'error', progress: 0, error: '渲染失败' });
    expect(other.flow.snapshot()).toMatchObject({ phase: 'audio-error', audio: 'error', audioLoaded: 4, audioTotal: 24, audioError: '解码失败', sceneError: '渲染失败' });
  });

  it('通知快照彼此独立，取消订阅后不再调用', () => {
    const { bus, flow } = setup();
    flow.onChange(state => { state.phase = 'room'; state.modelProgress = 0; });
    const listener = vi.fn<(state: FlowSnapshot) => void>();
    const unsubscribe = flow.onChange(listener);
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'intro', modelProgress: 1 }));
    expect(flow.snapshot().phase).toBe('intro');
    unsubscribe();
    unsubscribe();
    flow.enter();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('dispose 解除总线订阅与监听，后续事件和操作均不产生状态变化', () => {
    const bus = new EventBus();
    const sceneUnsubscribe = vi.fn();
    const audioUnsubscribe = vi.fn();
    const on = bus.on.bind(bus);
    vi.spyOn(bus, 'on').mockImplementation((event, handler) => {
      const unsubscribe = on(event, handler);
      return () => {
        if (event === 'sceneStatus') sceneUnsubscribe();
        if (event === 'audioStatus') audioUnsubscribe();
        unsubscribe();
      };
    });
    const flow = new AppFlow(bus);
    const changes = vi.fn();
    flow.onChange(changes);
    const snapshot = flow.snapshot();
    flow.dispose();
    flow.dispose();
    bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    bus.emit('audioStatus', { status: 'ready', loaded: 24, total: 24 });
    expect(flow.snapshot()).toEqual(snapshot);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(sceneUnsubscribe).toHaveBeenCalledTimes(1);
    expect(audioUnsubscribe).toHaveBeenCalledTimes(1);
    const late = vi.fn();
    flow.onChange(late)();
    expect(late).not.toHaveBeenCalled();
    expect(flow.enter()).toBe(false);
    expect(flow.selectView('flat')).toBe(false);
    expect(flow.openFree()).toBe(false);
    expect(flow.returnMenu()).toBe(false);
    expect(flow.setRoomView('flat')).toBe(false);
    const active = menu();
    active.flow.dispose();
    expect(active.flow.openFree()).toBe(false);
    expect(active.flow.selectView('flat')).toBe(false);
  });
});
