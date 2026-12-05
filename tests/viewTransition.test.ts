// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus, type Events } from '../src/core/events';
import { InputController } from '../src/core/input';
import { animateVisible, ViewTransition, type Animation, type Presentation, type TransitionDriver } from '../src/ui/viewTransition';

async function flushMicrotasks() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

function deferredAnimation(log: string[]) {
  const runs: {
    milliseconds: number;
    signal: AbortSignal;
    tick: (progress: number) => void;
    complete: () => void;
    resolveLate: () => void;
    abort: ReturnType<typeof vi.fn>;
    cleanup: ReturnType<typeof vi.fn>;
  }[] = [];
  const animate = vi.fn<Animation>((milliseconds, frame, signal) => {
    log.push(`animation:${milliseconds}`);
    return new Promise<void>((resolve, reject) => {
      let active = true;
      const cleanup = vi.fn(() => {
        active = false;
        signal.removeEventListener('abort', abort);
      });
      const abort = vi.fn(() => {
        cleanup();
        reject(Object.assign(new Error('过渡已取消'), { name: 'AbortError' }));
      });
      const tick = (progress: number) => { if (active) frame(progress); };
      const complete = () => {
        if (!active) return;
        tick(1);
        cleanup();
        log.push('animation:resolved');
        resolve();
      };
      runs.push({ milliseconds, signal, tick, complete, resolveLate: resolve, abort, cleanup });
      if (signal.aborted) { abort(); return; }
      signal.addEventListener('abort', abort, { once: true });
      tick(0);
    });
  });
  return { animate, runs };
}

const transitions: ViewTransition[] = [];
afterEach(() => {
  for (const transition of transitions.splice(0)) transition.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setupVisibleAnimation(initialHidden = false) {
  let hidden = initialHidden;
  let nextId = 0;
  const document = new EventTarget();
  Object.defineProperty(document, 'hidden', { get: () => hidden });
  const controller = new AbortController();
  const documentAdd = vi.spyOn(document, 'addEventListener');
  const documentRemove = vi.spyOn(document, 'removeEventListener');
  const signalAdd = vi.spyOn(controller.signal, 'addEventListener');
  const signalRemove = vi.spyOn(controller.signal, 'removeEventListener');
  const callbacks = new Map<number, FrameRequestCallback>();
  const request = vi.fn((callback: FrameRequestCallback) => {
    const id = ++nextId;
    callbacks.set(id, callback);
    return id;
  });
  const cancel = vi.fn((id: number) => { callbacks.delete(id); });
  vi.stubGlobal('document', document);
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  const setHidden = (value: boolean) => {
    hidden = value;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const nextFrame = (time: number) => {
    expect(callbacks.size).toBe(1);
    const [id, callback] = callbacks.entries().next().value!;
    callbacks.delete(id);
    callback(time);
  };
  const expectClean = () => {
    expect(callbacks.size).toBe(0);
    expect(documentAdd).toHaveBeenCalledExactlyOnceWith('visibilitychange', expect.any(Function));
    expect(documentRemove).toHaveBeenCalledExactlyOnceWith('visibilitychange', documentAdd.mock.calls[0][1]);
    expect(signalAdd).toHaveBeenCalledExactlyOnceWith('abort', expect.any(Function), { once: true });
    expect(signalRemove).toHaveBeenCalledExactlyOnceWith('abort', signalAdd.mock.calls[0][1]);
    const requests = request.mock.calls.length;
    const cancellations = cancel.mock.calls.length;
    setHidden(true);
    setHidden(false);
    controller.signal.dispatchEvent(new Event('abort'));
    expect(request).toHaveBeenCalledTimes(requests);
    expect(cancel).toHaveBeenCalledTimes(cancellations);
    expect(callbacks.size).toBe(0);
  };
  return { controller, callbacks, request, cancel, setHidden, nextFrame, expectClean };
}

function setup(ready = true) {
  const bus = new EventBus();
  const log: string[] = [];
  const subscriptions: { event: keyof Events; off: ReturnType<typeof vi.fn> }[] = [];
  const on = bus.on.bind(bus);
  vi.spyOn(bus, 'on').mockImplementation((event, handler) => {
    const off = vi.fn(on(event, handler));
    subscriptions.push({ event, off });
    return off;
  });
  const driver = {
    prepare: vi.fn((from: Presentation, to: Presentation) => log.push(`prepare:${from}->${to}`)),
    fade: vi.fn((progress: number) => log.push(`fade:${progress}`)),
    finish: vi.fn((view: Presentation) => log.push(`finish:${view}`)),
    status: vi.fn<TransitionDriver['status']>((busy, step) => log.push(`status:${busy}:${step}`)),
  } satisfies TransitionDriver;
  const animation = deferredAnimation(log);
  const available = vi.fn(() => ready);
  const reducedMotion = vi.fn(() => false);
  const transition = new ViewTransition(bus, driver, available, animation.animate, reducedMotion);
  transitions.push(transition);
  const moves: Events['cameraMove'][] = [];
  const view = vi.fn((value: Presentation) => log.push(`view:${value}`));
  const visible = vi.fn((value: boolean) => log.push(`visible:${value}`));
  bus.on('cameraMove', move => {
    moves.push(move);
    log.push(`cameraMove:${move.preset}:${move.duration}:${move.id}`);
  });
  bus.on('cameraSettled', result => log.push(`cameraSettled:${result.id}`));
  bus.on('view', view);
  bus.on('sceneVisible', visible);
  const forbidden = {
    inputEnabled: vi.fn(), sustain: vi.fn(), noteOn: vi.fn(),
    noteOff: vi.fn(), panic: vi.fn(), state: vi.fn(),
  };
  bus.on('inputEnabled', forbidden.inputEnabled);
  bus.on('sustain', forbidden.sustain);
  bus.on('noteOn', forbidden.noteOn);
  bus.on('noteOff', forbidden.noteOff);
  bus.on('panic', forbidden.panic);
  bus.on('state', forbidden.state);
  const cameraOffs = () => subscriptions.filter(subscription => subscription.event === 'cameraSettled').slice(1);
  const cameraCancelledOffs = () => subscriptions.filter(subscription => subscription.event === 'cameraCancelled');
  const settle = async (id: number) => {
    bus.emit('cameraSettled', { id });
    await flushMicrotasks();
  };
  const startFlat = () => {
    transition.immediate('flat');
    log.length = 0;
    driver.finish.mockClear();
    driver.status.mockClear();
    view.mockClear();
  };
  return { bus, transition, driver, log, ...animation, available, reducedMotion, moves, view, visible,
    forbidden, subscriptions, cameraOffs, cameraCancelledOffs, settle, startFlat };
}

function expectNoInputEvents(forbidden: ReturnType<typeof setup>['forbidden']) {
  for (const listener of Object.values(forbidden)) expect(listener).not.toHaveBeenCalled();
}

describe('animateVisible node 环境', () => {
  it('初始 frame(0) 抛错时原样 reject，且不残留 RAF 或监听', async () => {
    const h = setupVisibleAnimation();
    const error = new Error('初始帧失败');
    const frame = vi.fn(() => { throw error; });
    await expect(animateVisible(100, frame, h.controller.signal)).rejects.toBe(error);
    expect(frame).toHaveBeenCalledExactlyOnceWith(0);
    expect(h.request).not.toHaveBeenCalled();
    h.expectClean();
    expect(frame).toHaveBeenCalledOnce();
  });

  it.each([0.5, 1])('后续 progress=%s 帧抛错时 reject 并清理，迟到回调无效', async progress => {
    const h = setupVisibleAnimation();
    const error = new Error('后续帧失败');
    const frame = vi.fn((value: number) => { if (value === progress) throw error; });
    const pending = animateVisible(100, frame, h.controller.signal);
    const rejection = expect(pending).rejects.toBe(error);
    h.nextFrame(1000);
    if (progress === 1) h.nextFrame(1050);
    const late = [...h.callbacks.values()][0];
    expect(() => h.nextFrame(progress === 1 ? 1100 : 1050)).not.toThrow();
    await rejection;
    expect(frame.mock.calls.map(([value]) => value)).toEqual(progress === 1 ? [0, 0, 0.5, 1] : [0, 0, 0.5]);
    const count = frame.mock.calls.length;
    const requests = h.request.mock.calls.length;
    late(5000);
    expect(frame).toHaveBeenCalledTimes(count);
    expect(h.request).toHaveBeenCalledTimes(requests);
    h.expectClean();
  });

  it('初始 frame 内 abort 时 reject，不能继续排 RAF', async () => {
    const h = setupVisibleAnimation();
    const frame = vi.fn(() => h.controller.abort());
    await expect(animateVisible(100, frame, h.controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(frame).toHaveBeenCalledExactlyOnceWith(0);
    expect(h.request).not.toHaveBeenCalled();
    h.expectClean();
    expect(frame).toHaveBeenCalledOnce();
  });

  it.each([0.5, 1])('progress=%s 帧内 abort 时 reject，不再排帧或误 resolve', async progress => {
    const h = setupVisibleAnimation();
    const frame = vi.fn((value: number) => { if (value === progress) h.controller.abort(); });
    const pending = animateVisible(100, frame, h.controller.signal);
    const rejection = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    h.nextFrame(1000);
    if (progress === 1) h.nextFrame(1050);
    const requests = h.request.mock.calls.length;
    h.nextFrame(progress === 1 ? 1100 : 1050);
    await rejection;
    expect(frame.mock.calls.map(([value]) => value)).toEqual(progress === 1 ? [0, 0, 0.5, 1] : [0, 0, 0.5]);
    expect(h.request).toHaveBeenCalledTimes(requests);
    h.expectClean();
  });

  it('外部 abort 取消待执行 RAF，强制执行迟到已取消回调也无影响', async () => {
    const h = setupVisibleAnimation();
    const frame = vi.fn();
    const pending = animateVisible(100, frame, h.controller.signal);
    const rejection = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    h.nextFrame(1000);
    const [id, late] = h.callbacks.entries().next().value!;
    h.controller.abort();
    await rejection;
    expect(h.cancel).toHaveBeenCalledWith(id);
    expect(h.callbacks.size).toBe(0);
    const requests = h.request.mock.calls.length;
    late(1050);
    late(10000);
    expect(frame.mock.calls).toEqual([[0], [0]]);
    expect(h.request).toHaveBeenCalledTimes(requests);
    h.expectClean();
  });

  it('隐藏时暂停并取消 RAF，恢复后不计入后台经过时间', async () => {
    const h = setupVisibleAnimation();
    const frame = vi.fn();
    const completed = vi.fn();
    const pending = animateVisible(100, frame, h.controller.signal);
    void pending.then(completed);
    h.nextFrame(1000);
    h.nextFrame(1025);
    expect(frame).toHaveBeenLastCalledWith(0.15625);
    const [id, late] = h.callbacks.entries().next().value!;
    h.setHidden(true);
    expect(h.cancel).toHaveBeenCalledWith(id);
    expect(h.callbacks.size).toBe(0);
    const count = frame.mock.calls.length;
    late(10000);
    expect(frame).toHaveBeenCalledTimes(count);
    expect(h.callbacks.size).toBe(0);
    await flushMicrotasks();
    expect(completed).not.toHaveBeenCalled();
    h.setHidden(false);
    h.setHidden(false);
    expect(h.callbacks.size).toBe(1);
    h.nextFrame(20000);
    expect(frame).toHaveBeenLastCalledWith(0.15625);
    h.nextFrame(20025);
    expect(frame).toHaveBeenLastCalledWith(0.5);
    h.nextFrame(20050);
    expect(frame).toHaveBeenLastCalledWith(0.84375);
    await flushMicrotasks();
    expect(completed).not.toHaveBeenCalled();
    h.nextFrame(20075);
    await expect(pending).resolves.toBeUndefined();
    expect(frame.mock.calls.map(([value]) => value)).toEqual([0, 0, 0.15625, 0.15625, 0.5, 0.84375, 1]);
    expect(completed).toHaveBeenCalledOnce();
    h.expectClean();
  });

  it('初始隐藏时仅 frame(0)，恢复后的首帧从零累计可见时间', async () => {
    const h = setupVisibleAnimation(true);
    const frame = vi.fn();
    const pending = animateVisible(50, frame, h.controller.signal);
    expect(frame).toHaveBeenCalledExactlyOnceWith(0);
    expect(h.request).not.toHaveBeenCalled();
    h.setHidden(false);
    h.nextFrame(10000);
    expect(frame.mock.calls).toEqual([[0], [0]]);
    h.nextFrame(10025);
    expect(frame).toHaveBeenLastCalledWith(0.5);
    h.nextFrame(10050);
    await expect(pending).resolves.toBeUndefined();
    expect(frame.mock.calls).toEqual([[0], [0], [0.5], [1]]);
    h.expectClean();
  });

  it.each([false, true])('duration=0、hidden=%s 时同步 frame(1) 并立即完成，不排 RAF', async hidden => {
    const h = setupVisibleAnimation(hidden);
    const frame = vi.fn();
    const pending = animateVisible(0, frame, h.controller.signal);
    expect(frame).toHaveBeenCalledExactlyOnceWith(1);
    expect(h.request).not.toHaveBeenCalled();
    h.expectClean();
    await expect(pending).resolves.toBeUndefined();
    expect(frame).toHaveBeenCalledOnce();
  });
});

function expectCameraClean(h: ReturnType<typeof setup>, moves: number) {
  expect(h.cameraOffs()).toHaveLength(moves);
  expect(h.cameraCancelledOffs()).toHaveLength(moves);
  for (const subscription of [...h.cameraOffs(), ...h.cameraCancelledOffs()]) {
    expect(subscription.off).toHaveBeenCalledOnce();
  }
}

describe('ViewTransition cameraCancelled 与 cameraCancel', () => {
  it.each(['top', 'play'] as const)('匹配 %s 的 cameraCancelled 拒绝请求并将 busy 恢复 idle', async phase => {
    const h = setup();
    h.startFlat();
    const add = vi.spyOn(AbortSignal.prototype, 'addEventListener');
    const remove = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    const cancelled = vi.fn();
    h.bus.on('cameraCancel', cancelled);
    const pending = h.transition.switchTo('3d');
    if (phase === 'play') {
      await h.settle(h.moves[0].id);
      h.runs[0].complete();
      await flushMicrotasks();
    }
    const id = h.moves.at(-1)!.id;
    const abort = add.mock.calls.at(-1)![1];
    const signal = add.mock.contexts.at(-1)! as AbortSignal;
    expect(h.transition.snapshot()).toMatchObject({ busy: true, step: 'camera' });
    const rejection = expect(pending).rejects.toThrow('镜头请求被新的机位指令中断');
    h.bus.emit('cameraCancelled', { id });
    await rejection;
    const snapshot = h.transition.snapshot();
    expect(snapshot).toMatchObject({ view: phase === 'top' ? 'flat' : '3d', busy: false, step: 'idle' });
    expect(h.driver.status).toHaveBeenLastCalledWith(false, 'idle');
    expect(h.view.mock.calls).toEqual(phase === 'top' ? [] : [['3d']]);
    expect(h.runs).toHaveLength(phase === 'top' ? 0 : 1);
    expect(signal.aborted).toBe(false);
    expect(remove).toHaveBeenCalledWith('abort', abort);
    expectCameraClean(h, h.moves.length);
    const removals = remove.mock.calls.length;
    const statuses = h.driver.status.mock.calls.length;
    const fades = h.driver.fade.mock.calls.length;
    h.bus.emit('cameraCancelled', { id });
    await h.settle(id);
    signal.dispatchEvent(new Event('abort'));
    expect(h.transition.snapshot()).toEqual(snapshot);
    expect(h.driver.status).toHaveBeenCalledTimes(statuses);
    expect(h.driver.fade).toHaveBeenCalledTimes(fades);
    expect(remove).toHaveBeenCalledTimes(removals);
    expect(cancelled).not.toHaveBeenCalled();
    expectCameraClean(h, h.moves.length);
    expectNoInputEvents(h.forbidden);
  });

  it.each(['top', 'play'] as const)('不匹配 %s 的 cameraCancelled 被忽略，匹配 settled 仍能完成', async phase => {
    const h = setup();
    h.startFlat();
    const completed = vi.fn();
    const pending = h.transition.switchTo('3d');
    void pending.then(completed);
    if (phase === 'play') {
      await h.settle(h.moves[0].id);
      h.runs[0].complete();
      await flushMicrotasks();
    }
    const id = h.moves.at(-1)!.id;
    const snapshot = h.transition.snapshot();
    const abortOff = h.cameraCancelledOffs().at(-1)!.off;
    const settledOff = h.cameraOffs().at(-1)!.off;
    const fades = h.driver.fade.mock.calls.length;
    h.bus.emit('cameraCancelled', { id: id + 1000 });
    if (phase === 'play') h.bus.emit('cameraCancelled', { id: h.moves[0].id });
    await flushMicrotasks();
    expect(h.transition.snapshot()).toEqual(snapshot);
    expect(completed).not.toHaveBeenCalled();
    expect(h.driver.fade).toHaveBeenCalledTimes(fades);
    expect(abortOff).not.toHaveBeenCalled();
    expect(settledOff).not.toHaveBeenCalled();
    await h.settle(id);
    if (phase === 'top') {
      h.runs[0].complete();
      await flushMicrotasks();
      await h.settle(h.moves[1].id);
    }
    await expect(pending).resolves.toBe(true);
    expect(completed).toHaveBeenCalledExactlyOnceWith(true);
    expect(h.transition.snapshot()).toMatchObject({ view: '3d', busy: false, step: 'idle' });
    expectCameraClean(h, 2);
    expectNoInputEvents(h.forbidden);
  });

  it.each(['top', 'play'] as const)('取消 %s 等待时只发送当前 cameraCancel id，并在同步反馈前清理监听', async phase => {
    const h = setup();
    h.startFlat();
    const add = vi.spyOn(AbortSignal.prototype, 'addEventListener');
    const remove = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    const pending = h.transition.switchTo('3d');
    if (phase === 'play') {
      await h.settle(h.moves[0].id);
      h.runs[0].complete();
      await flushMicrotasks();
    }
    const id = h.moves.at(-1)!.id;
    const abort = add.mock.calls.at(-1)![1];
    const cancelled = vi.fn((result: Events['cameraCancel']) => {
      expectCameraClean(h, h.moves.length);
      expect(remove).toHaveBeenCalledWith('abort', abort);
      h.bus.emit('cameraCancelled', result);
      h.bus.emit('cameraSettled', result);
    });
    h.bus.on('cameraCancel', cancelled);
    h.transition.cancel();
    expect(cancelled).toHaveBeenCalledExactlyOnceWith({ id });
    await expect(pending).resolves.toBe(false);
    const snapshot = h.transition.snapshot();
    expect(snapshot).toMatchObject({ busy: false, step: 'idle' });
    const commits = h.view.mock.calls.length;
    const fades = h.driver.fade.mock.calls.length;
    for (const move of h.moves) {
      h.bus.emit('cameraCancelled', { id: move.id });
      await h.settle(move.id);
    }
    h.transition.cancel();
    expect(cancelled).toHaveBeenCalledOnce();
    expect(h.transition.snapshot()).toEqual(snapshot);
    expect(h.view).toHaveBeenCalledTimes(commits);
    expect(h.driver.fade).toHaveBeenCalledTimes(fades);
    expectCameraClean(h, h.moves.length);
    expectNoInputEvents(h.forbidden);
  });

  it('匹配 settled 后移除两类相机监听与 abort 监听，淡出期间取消不发旧 cameraCancel', async () => {
    const h = setup();
    const add = vi.spyOn(AbortSignal.prototype, 'addEventListener');
    const remove = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    const cancelled = vi.fn();
    h.bus.on('cameraCancel', cancelled);
    const pending = h.transition.switchTo('flat');
    const id = h.moves[0].id;
    const abort = add.mock.calls[0][1];
    await h.settle(id);
    expectCameraClean(h, 1);
    expect(remove).toHaveBeenCalledExactlyOnceWith('abort', abort);
    h.bus.emit('cameraCancelled', { id });
    await flushMicrotasks();
    expect(h.transition.snapshot()).toMatchObject({ busy: true, step: 'fade' });
    h.transition.cancel();
    await expect(pending).resolves.toBe(false);
    expect(cancelled).not.toHaveBeenCalled();
    expect(h.runs[0].abort).toHaveBeenCalledOnce();
    expectCameraClean(h, 1);
    expectNoInputEvents(h.forbidden);
  });
});

describe('ViewTransition 顺序与提交', () => {
  it('默认 3d 空闲；请求相同视图无任何副作用', async () => {
    const h = setup();
    expect(h.transition.snapshot()).toEqual({ view: '3d', busy: false, step: 'idle', serial: 0 });
    await expect(h.transition.switchTo('3d')).resolves.toBe(false);
    expect(h.log).toEqual([]);
    expect(h.animate).not.toHaveBeenCalled();
    expectNoInputEvents(h.forbidden);
  });

  it('3d→top900→匹配 settled→fade→flat；淡出结束前不提交视图', async () => {
    const h = setup();
    const completed = vi.fn();
    const pending = h.transition.switchTo('flat');
    void pending.then(completed);
    const top = h.moves[0];
    expect(top).toEqual({ preset: 'top', duration: 900, id: 2 });
    expect(h.transition.snapshot()).toEqual({ view: '3d', busy: true, step: 'camera', serial: 1 });
    expect(h.animate).not.toHaveBeenCalled();
    expect(h.log).toEqual(['prepare:3d->flat', 'status:true:camera', 'visible:true', 'cameraMove:top:900:2']);

    await h.settle(top.id + 1000);
    expect(h.transition.snapshot().step).toBe('camera');
    expect(h.animate).not.toHaveBeenCalled();
    await h.settle(top.id);
    expect(h.runs).toHaveLength(1);
    expect(h.runs[0].milliseconds).toBe(500);
    h.runs[0].tick(0.5);
    await flushMicrotasks();
    expect(h.driver.fade.mock.calls).toEqual([[0], [0.5]]);
    expect(h.transition.snapshot()).toMatchObject({ view: '3d', busy: true, step: 'fade' });
    expect(h.view).not.toHaveBeenCalled();
    expect(h.driver.finish).not.toHaveBeenCalled();
    expect(completed).not.toHaveBeenCalled();

    h.runs[0].complete();
    await expect(pending).resolves.toBe(true);
    expect(h.log).toEqual([
      'prepare:3d->flat', 'status:true:camera', 'visible:true', 'cameraMove:top:900:2',
      'cameraSettled:1002', 'cameraSettled:2', 'status:true:fade', 'animation:500',
      'fade:0', 'fade:0.5', 'fade:1', 'animation:resolved', 'finish:flat', 'view:flat', 'status:false:idle',
    ]);
    expect(h.transition.snapshot()).toEqual({ view: 'flat', busy: false, step: 'idle', serial: 1 });
    expect(h.view).toHaveBeenCalledExactlyOnceWith('flat');
    expect(h.visible).toHaveBeenCalledExactlyOnceWith(true);
    expect(h.runs[0].signal.aborted).toBe(false);
    expect(h.runs[0].cleanup).toHaveBeenCalledOnce();
    expect(h.runs[0].abort).not.toHaveBeenCalled();
    for (const subscription of h.cameraOffs()) expect(subscription.off).toHaveBeenCalledOnce();
    expectNoInputEvents(h.forbidden);
  });

  it('flat→top0→fade→3d→play900→settled；返回相机完成前仍忙碌', async () => {
    const h = setup();
    h.startFlat();
    const completed = vi.fn();
    const pending = h.transition.switchTo('3d');
    void pending.then(completed);
    expect(h.moves).toEqual([{ preset: 'top', duration: 0, id: 2 }]);
    expect(h.view).not.toHaveBeenCalled();
    expect(h.animate).not.toHaveBeenCalled();
    await h.settle(2);
    expect(h.transition.snapshot()).toMatchObject({ view: 'flat', busy: true, step: 'fade' });
    expect(h.view).not.toHaveBeenCalled();
    h.runs[0].tick(0.75);
    await flushMicrotasks();
    expect(h.driver.finish).not.toHaveBeenCalled();
    expect(h.moves).toHaveLength(1);
    h.runs[0].complete();
    await flushMicrotasks();
    expect(h.view).toHaveBeenCalledExactlyOnceWith('3d');
    expect(h.moves).toEqual([{ preset: 'top', duration: 0, id: 2 }, { preset: 'play', duration: 900, id: 3 }]);
    expect(h.transition.snapshot()).toMatchObject({ view: '3d', busy: true, step: 'camera' });
    expect(completed).not.toHaveBeenCalled();
    await expect(h.transition.switchTo('flat')).resolves.toBe(false);
    await h.settle(2);
    expect(completed).not.toHaveBeenCalled();
    expect(h.transition.snapshot().busy).toBe(true);
    await h.settle(3);
    await expect(pending).resolves.toBe(true);
    expect(h.log).toEqual([
      'prepare:flat->3d', 'status:true:camera', 'visible:true', 'cameraMove:top:0:2',
      'cameraSettled:2', 'status:true:fade', 'animation:500', 'fade:0', 'fade:0.75',
      'fade:1', 'animation:resolved', 'finish:3d', 'view:3d', 'status:true:camera',
      'cameraMove:play:900:3', 'cameraSettled:2', 'cameraSettled:3', 'status:false:idle',
    ]);
    expect(h.transition.snapshot()).toMatchObject({ view: '3d', busy: false, step: 'idle' });
    expectNoInputEvents(h.forbidden);
  });

  it('当前请求在相机与淡出阶段均拒绝快速第二次请求', async () => {
    const h = setup();
    const pending = h.transition.switchTo('flat');
    const cameraSnapshot = h.transition.snapshot();
    await expect(h.transition.switchTo('flat')).resolves.toBe(false);
    await expect(h.transition.switchTo('3d')).resolves.toBe(false);
    expect(h.transition.snapshot()).toEqual(cameraSnapshot);
    expect(h.driver.prepare).toHaveBeenCalledOnce();
    await h.settle(h.moves[0].id);
    const fadeSnapshot = h.transition.snapshot();
    await expect(h.transition.switchTo('flat')).resolves.toBe(false);
    await expect(h.transition.switchTo('3d')).resolves.toBe(false);
    expect(h.transition.snapshot()).toEqual(fadeSnapshot);
    expect(h.animate).toHaveBeenCalledOnce();
    h.runs[0].complete();
    await expect(pending).resolves.toBe(true);
    expect(h.moves).toHaveLength(1);
    expectNoInputEvents(h.forbidden);
  });

  it('相机监听先于发出请求注册，支持微任务回调完成相机', async () => {
    const h = setup();
    h.startFlat();
    h.bus.on('cameraMove', move => queueMicrotask(() => h.bus.emit('cameraSettled', { id: move.id })));
    const pending = h.transition.switchTo('3d');
    await flushMicrotasks();
    expect(h.transition.snapshot()).toMatchObject({ view: 'flat', busy: true, step: 'fade' });
    expect(h.runs).toHaveLength(1);
    h.runs[0].complete();
    await expect(pending).resolves.toBe(true);
    expect(h.moves.map(move => [move.preset, move.duration])).toEqual([['top', 0], ['play', 900]]);
    expect(h.transition.snapshot()).toMatchObject({ view: '3d', busy: false, step: 'idle' });
  });
});

describe('ViewTransition 可用性与输入隔离', () => {
  it('available=false 时即使收到 ready 也拒绝切换 3d，且不启动动画', async () => {
    const h = setup(false);
    h.startFlat();
    h.bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    await expect(h.transition.switchTo('3d')).resolves.toBe(false);
    expect(h.transition.snapshot()).toEqual({ view: 'flat', busy: false, step: 'idle', serial: 0 });
    expect(h.available).toHaveBeenCalled();
    expect(h.log).toEqual([]);
    expect(h.driver.prepare).not.toHaveBeenCalled();
    expect(h.animate).not.toHaveBeenCalled();
    expectNoInputEvents(h.forbidden);
  });

  it('场景不可用时请求 flat 直接提交，不等待相机或淡出', async () => {
    const h = setup(false);
    await expect(h.transition.switchTo('flat')).resolves.toBe(true);
    expect(h.log).toEqual(['status:false:idle', 'finish:flat', 'view:flat']);
    expect(h.transition.snapshot()).toEqual({ view: 'flat', busy: false, step: 'idle', serial: 0 });
    expect(h.moves).toEqual([]);
    expect(h.animate).not.toHaveBeenCalled();
    expectNoInputEvents(h.forbidden);
  });

  it.each(['完成往返', '场景失败'] as const)('%s 保留 InputController 的启用、持有音符与延音状态', async mode => {
    const h = setup();
    const input = new InputController(h.bus);
    const keyEvent = (code: string): KeyboardEvent => ({
      code, target: null, repeat: false, ctrlKey: false, metaKey: false, altKey: false,
      preventDefault: vi.fn(),
    } as unknown as KeyboardEvent);
    h.bus.emit('inputEnabled', true);
    const keyDown = keyEvent('KeyZ');
    const spaceDown = keyEvent('Space');
    input.handleKeyDown(keyDown);
    input.press('pointer:held', 48, 'mouse');
    input.press('midi:held', 72, 'midi');
    input.handleKeyDown(spaceDown);
    expect(keyDown.preventDefault).toHaveBeenCalledOnce();
    expect(spaceDown.preventDefault).toHaveBeenCalledOnce();
    expect(h.forbidden.noteOn.mock.calls.map(([note]) => [note.midi, note.source])).toEqual([
      [48, 'keyboard'], [72, 'midi'],
    ]);
    expect(h.forbidden.sustain.mock.calls).toEqual([[true]]);
    const before = input.snapshot();
    expect(before).toEqual({ baseMidi: 48, active: [48, 72], sustain: true, enabled: true });
    for (const listener of Object.values(h.forbidden)) listener.mockClear();
    const releaseAll = vi.spyOn(input, 'releaseAll');
    const pending = h.transition.switchTo('flat');
    expect(input.snapshot()).toEqual(before);
    await h.settle(h.moves[0].id);
    expect(input.snapshot()).toEqual(before);
    if (mode === '场景失败') {
      h.bus.emit('sceneStatus', { status: 'error', progress: 0, error: '渲染失败' });
      await expect(pending).resolves.toBe(false);
    } else {
      h.runs[0].complete();
      await expect(pending).resolves.toBe(true);
      const returning = h.transition.switchTo('3d');
      await h.settle(h.moves[1].id);
      expect(input.snapshot()).toEqual(before);
      h.runs[1].complete();
      await flushMicrotasks();
      expect(input.snapshot()).toEqual(before);
      await h.settle(h.moves[2].id);
      await expect(returning).resolves.toBe(true);
    }
    expect(input.snapshot()).toEqual(before);
    expect(releaseAll).not.toHaveBeenCalled();
    expectNoInputEvents(h.forbidden);
    input.handleKeyDown(keyEvent('KeyZ'));
    input.handleKeyDown(keyEvent('Space'));
    expectNoInputEvents(h.forbidden);
    const keyUp = keyEvent('KeyZ');
    input.handleKeyUp(keyUp);
    expect(keyUp.preventDefault).toHaveBeenCalledOnce();
    expect(input.snapshot().active).toEqual([48, 72]);
    expect(h.forbidden.noteOff).not.toHaveBeenCalled();
    input.release('pointer:held');
    expect(input.snapshot()).toMatchObject({ active: [72], enabled: true, sustain: true });
    expect(h.forbidden.noteOff).toHaveBeenCalledOnce();
    expect(h.forbidden.noteOff).toHaveBeenLastCalledWith(expect.objectContaining({ midi: 48, source: 'mouse' }));
    const spaceUp = keyEvent('Space');
    input.handleKeyUp(spaceUp);
    expect(spaceUp.preventDefault).toHaveBeenCalledOnce();
    expect(h.forbidden.sustain.mock.calls).toEqual([[false]]);
    expect(input.snapshot()).toMatchObject({ active: [72], enabled: true, sustain: false });
    input.release('midi:held');
    expect(h.forbidden.noteOff).toHaveBeenCalledTimes(2);
    expect(input.snapshot()).toEqual({ baseMidi: 48, active: [], sustain: false, enabled: true });
  });
});

describe('ViewTransition 取消、失败与清理', () => {
  it.each(['loading', 'ready'] as const)('sceneStatus=%s 不取消当前相机等待', async status => {
    const h = setup();
    const pending = h.transition.switchTo('flat');
    const before = h.transition.snapshot();
    h.bus.emit('sceneStatus', { status, progress: 0.5 });
    expect(h.transition.snapshot()).toEqual(before);
    expect(h.view).not.toHaveBeenCalled();
    await h.settle(h.moves[0].id);
    h.runs[0].complete();
    await expect(pending).resolves.toBe(true);
  });

  it.each(['top', 'fade', 'play'] as const)('sceneStatus=error 在 %s 阶段取消旧请求并提交 flat，迟到回调不能翻回 3d', async phase => {
    const h = setup();
    h.startFlat();
    const pending = h.transition.switchTo('3d');
    if (phase !== 'top') await h.settle(h.moves[0].id);
    if (phase === 'play') { h.runs[0].complete(); await flushMicrotasks(); }
    const commitsBeforeError = h.view.mock.calls.length;
    h.bus.emit('sceneStatus', { status: 'error', progress: 0, error: '场景失效' });
    expect(h.transition.snapshot()).toMatchObject({ view: 'flat', busy: false, step: 'idle' });
    expect(h.driver.status).toHaveBeenLastCalledWith(false, 'idle');
    expect(h.driver.finish).toHaveBeenLastCalledWith('flat');
    expect(h.view).toHaveBeenLastCalledWith('flat');
    const finishCount = h.driver.finish.mock.calls.length;
    const fadeCount = h.driver.fade.mock.calls.length;
    for (const move of h.moves) await h.settle(move.id);
    if (h.runs[0]) {
      const run = h.runs[0];
      expect(run.signal.aborted).toBe(true);
      expect(run.cleanup).toHaveBeenCalledOnce();
      expect(run.abort).toHaveBeenCalledTimes(phase === 'fade' ? 1 : 0);
      run.tick(1);
      run.complete();
      run.resolveLate();
    }
    await expect(pending).resolves.toBe(false);
    await flushMicrotasks();
    expect(h.transition.snapshot()).toMatchObject({ view: 'flat', busy: false, step: 'idle' });
    expect(h.view).toHaveBeenCalledTimes(commitsBeforeError + 1);
    expect(h.driver.finish).toHaveBeenCalledTimes(finishCount);
    expect(h.driver.fade).toHaveBeenCalledTimes(fadeCount);
    expect(h.moves).toHaveLength(phase === 'play' ? 2 : 1);
    expect(h.runs).toHaveLength(phase === 'top' ? 0 : 1);
    for (const subscription of h.cameraOffs()) expect(subscription.off).toHaveBeenCalledOnce();
    expectNoInputEvents(h.forbidden);
  });

  it.each(['cancel', 'immediate'] as const)('%s 在相机阶段同步清除忙碌状态并解绑等待', async action => {
    const h = setup();
    const pending = h.transition.switchTo('flat');
    if (action === 'cancel') h.transition.cancel();
    else h.transition.immediate('flat');
    expect(h.transition.snapshot()).toMatchObject({ view: action === 'cancel' ? '3d' : 'flat', busy: false, step: 'idle' });
    expect(h.driver.status).toHaveBeenLastCalledWith(false, 'idle');
    for (const subscription of h.cameraOffs()) expect(subscription.off).toHaveBeenCalledOnce();
    await h.settle(h.moves[0].id);
    await expect(pending).resolves.toBe(false);
    expect(h.animate).not.toHaveBeenCalled();
    expect(h.view.mock.calls).toEqual(action === 'cancel' ? [] : [['flat']]);
    expect(h.driver.finish.mock.calls).toEqual(action === 'cancel' ? [] : [['flat']]);
    expect(h.driver.status.mock.calls).toEqual([[true, 'camera'], [false, 'idle']]);
    expectNoInputEvents(h.forbidden);
  });

  it.each(['cancel', 'immediate'] as const)('%s 在淡出阶段触发 AbortSignal 清理，迟到帧和完成均无效', async action => {
    const h = setup();
    const pending = h.transition.switchTo('flat');
    await h.settle(h.moves[0].id);
    const run = h.runs[0];
    run.tick(0.25);
    if (action === 'cancel') h.transition.cancel();
    else h.transition.immediate('3d');
    expect(run.signal.aborted).toBe(true);
    expect(run.abort).toHaveBeenCalledOnce();
    expect(run.cleanup).toHaveBeenCalledOnce();
    expect(h.transition.snapshot()).toMatchObject({ view: '3d', busy: false, step: 'idle' });
    const fadeCount = h.driver.fade.mock.calls.length;
    run.tick(0.9);
    run.complete();
    run.resolveLate();
    await expect(pending).resolves.toBe(false);
    expect(h.driver.fade).toHaveBeenCalledTimes(fadeCount);
    expect(run.cleanup).toHaveBeenCalledOnce();
    expect(h.view.mock.calls).toEqual(action === 'cancel' ? [] : [['3d']]);
    expect(h.driver.status).toHaveBeenLastCalledWith(false, 'idle');
    expectNoInputEvents(h.forbidden);
  });

  it.each(['cancel', 'immediate'] as const)('%s 中断返回 play 相机，不等待旧确认或追加提交', async action => {
    const h = setup();
    h.startFlat();
    const pending = h.transition.switchTo('3d');
    await h.settle(h.moves[0].id);
    h.runs[0].complete();
    await flushMicrotasks();
    const play = h.moves[1];
    expect(play).toEqual({ preset: 'play', duration: 900, id: 3 });
    expect(h.transition.snapshot()).toMatchObject({ view: '3d', busy: true, step: 'camera' });
    expect(h.view.mock.calls).toEqual([['3d']]);

    if (action === 'cancel') h.transition.cancel();
    else h.transition.immediate('flat');
    const snapshot = h.transition.snapshot();
    expect(snapshot).toMatchObject({ view: action === 'cancel' ? '3d' : 'flat', busy: false, step: 'idle' });
    for (const subscription of h.cameraOffs()) expect(subscription.off).toHaveBeenCalledOnce();
    const logBeforeLateAck = [...h.log];
    await expect(pending).resolves.toBe(false);
    expect(h.log).toEqual(logBeforeLateAck);
    await h.settle(play.id);
    await h.settle(h.moves[0].id);
    expect(h.transition.snapshot()).toEqual(snapshot);
    expect(h.view.mock.calls).toEqual(action === 'cancel' ? [['3d']] : [['3d'], ['flat']]);
    expect(h.driver.finish.mock.calls).toEqual(h.view.mock.calls);
    expect(h.driver.status).toHaveBeenLastCalledWith(false, 'idle');
    expect(h.moves).toHaveLength(2);
    expect(h.runs).toHaveLength(1);
    expectNoInputEvents(h.forbidden);
  });

  it.each(['camera', 'fade'] as const)('取消 %s 后立即重启；旧 finally 和旧 settled 不得清除新请求', async phase => {
    const h = setup();
    const old = h.transition.switchTo('flat');
    const oldId = h.moves[0].id;
    if (phase === 'fade') await h.settle(oldId);
    h.transition.cancel();
    const pending = h.transition.switchTo('flat');
    const newId = h.moves[1].id;
    expect(newId).not.toBe(oldId);
    await expect(old).resolves.toBe(false);
    await h.settle(oldId);
    if (phase === 'fade') { h.runs[0].resolveLate(); h.runs[0].tick(1); await flushMicrotasks(); }
    expect(h.transition.snapshot()).toEqual({ view: '3d', busy: true, step: 'camera', serial: 2 });
    expect(h.driver.status).toHaveBeenLastCalledWith(true, 'camera');
    expect(h.view).not.toHaveBeenCalled();
    expect(h.runs).toHaveLength(phase === 'fade' ? 1 : 0);
    await h.settle(newId);
    h.runs.at(-1)!.complete();
    await expect(pending).resolves.toBe(true);
    expect(h.view).toHaveBeenCalledExactlyOnceWith('flat');
    expect(h.transition.snapshot()).toEqual({ view: 'flat', busy: false, step: 'idle', serial: 2 });
  });

  it('淡出已 resolve 但续体尚未执行时 immediate 阻止旧视图提交', async () => {
    const h = setup();
    const pending = h.transition.switchTo('flat');
    await h.settle(h.moves[0].id);
    h.runs[0].complete();
    h.transition.immediate('3d');
    await expect(pending).resolves.toBe(false);
    expect(h.view).toHaveBeenCalledExactlyOnceWith('3d');
    expect(h.transition.snapshot()).toMatchObject({ view: '3d', busy: false, step: 'idle' });
    expect(h.runs[0].cleanup).toHaveBeenCalledOnce();
    expect(h.runs[0].abort).not.toHaveBeenCalled();
  });

  it.each(['camera', 'fade'] as const)('dispose 在 %s 阶段取消请求并解绑 sceneStatus，不响应迟到事件', async phase => {
    const h = setup();
    const pending = h.transition.switchTo('flat');
    if (phase === 'fade') await h.settle(h.moves[0].id);
    h.transition.dispose();
    const snapshot = h.transition.snapshot();
    expect(snapshot).toMatchObject({ view: '3d', busy: false, step: 'idle' });
    const sceneOff = h.subscriptions.find(subscription => subscription.event === 'sceneStatus')!.off;
    expect(sceneOff).toHaveBeenCalledOnce();
    for (const subscription of h.cameraOffs()) expect(subscription.off).toHaveBeenCalledOnce();
    const statuses = h.driver.status.mock.calls.length;
    h.bus.emit('sceneStatus', { status: 'error', progress: 0 });
    await h.settle(h.moves[0].id);
    if (h.runs[0]) {
      expect(h.runs[0].signal.aborted).toBe(true);
      expect(h.runs[0].abort).toHaveBeenCalledOnce();
      expect(h.runs[0].cleanup).toHaveBeenCalledOnce();
      h.runs[0].tick(1);
      h.runs[0].resolveLate();
    }
    await expect(pending).resolves.toBe(false);
    expect(h.transition.snapshot()).toEqual(snapshot);
    expect(h.driver.status).toHaveBeenCalledTimes(statuses);
    expect(h.driver.finish).not.toHaveBeenCalled();
    expect(h.view).not.toHaveBeenCalled();
    expect(h.runs).toHaveLength(phase === 'fade' ? 1 : 0);
    expectNoInputEvents(h.forbidden);
  });

  it.each(['cancel', 'immediate', 'sceneStatus:error'] as const)('相机已确认但续体尚未执行时 %s 必须保持 idle，不启动过期淡出', async action => {
    const h = setup();
    const pending = h.transition.switchTo('flat');
    h.bus.emit('cameraSettled', { id: h.moves[0].id });
    if (action === 'cancel') h.transition.cancel();
    else if (action === 'immediate') h.transition.immediate('flat');
    else h.bus.emit('sceneStatus', { status: 'error', progress: 0, error: '相机完成后场景失效' });
    const snapshot = h.transition.snapshot();
    expect(snapshot).toMatchObject({ view: action === 'cancel' ? '3d' : 'flat', busy: false, step: 'idle' });
    await expect(pending).resolves.toBe(false);
    await flushMicrotasks();
    expect(h.view.mock.calls).toEqual(action === 'cancel' ? [] : [['flat']]);
    expect(h.driver.finish.mock.calls).toEqual(h.view.mock.calls);
    for (const subscription of h.cameraOffs()) expect(subscription.off).toHaveBeenCalledOnce();
    expectNoInputEvents(h.forbidden);
    expect.soft(h.transition.snapshot()).toEqual(snapshot);
    expect.soft(h.driver.status).toHaveBeenLastCalledWith(false, 'idle');
    expect.soft(h.animate).not.toHaveBeenCalled();
  });
});
