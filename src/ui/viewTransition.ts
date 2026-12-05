import { type EventBus } from '../core/events';

export type Presentation = 'flat' | '3d';
export interface TransitionDriver {
  prepare(from: Presentation, to: Presentation): void;
  fade(progress: number): void;
  finish(view: Presentation): void;
  status(busy: boolean, step: 'idle' | 'camera' | 'fade'): void;
}
export type Animation = (milliseconds: number, frame: (progress: number) => void, signal: AbortSignal) => Promise<void>;

/** Time-based animation pauses in hidden tabs; no background timers or catch-up jumps. */
export const animateVisible: Animation = (duration, frame, signal) => new Promise((resolve, reject) => {
  let request = 0, elapsed = 0, previous: number | undefined, done = false;
  const cleanup = () => {
    done = true;
    cancelAnimationFrame(request); request = 0;
    document.removeEventListener('visibilitychange', visibility);
    signal.removeEventListener('abort', abort);
  };
  const fail = (error: unknown) => { if (!done) { cleanup(); reject(error); } };
  const abort = () => fail(new DOMException('Transition cancelled', 'AbortError'));
  const paint = (progress: number) => {
    try { frame(progress); } catch (error) { fail(error); }
    return !done && !signal.aborted;
  };
  const tick = (time: number) => {
    request = 0;
    if (done) return;
    if (signal.aborted) { abort(); return; }
    if (document.hidden) { previous = undefined; return; }
    if (previous !== undefined) elapsed += Math.min(50, Math.max(0, time - previous));
    previous = time;
    const progress = duration <= 0 ? 1 : Math.min(1, elapsed / duration);
    if (!paint(progress * progress * (3 - 2 * progress))) return;
    if (progress === 1) { cleanup(); resolve(); }
    else if (!document.hidden && !request) request = requestAnimationFrame(tick);
  };
  const visibility = () => {
    if (done) return;
    previous = undefined;
    if (document.hidden) { cancelAnimationFrame(request); request = 0; }
    else if (!request) request = requestAnimationFrame(tick);
  };
  if (signal.aborted) { abort(); return; }
  signal.addEventListener('abort', abort, { once: true });
  document.addEventListener('visibilitychange', visibility);
  if (paint(duration <= 0 ? 1 : 0)) {
    if (duration <= 0) { cleanup(); resolve(); }
    else if (!document.hidden && !request) request = requestAnimationFrame(tick);
  }
});

/** Coordinates presentation only. Never releases input, pedal, audio, or gameplay state. */
export class ViewTransition {
  private view: Presentation = '3d';
  private current?: AbortController;
  private serial = 0;
  private step: 'idle' | 'camera' | 'fade' = 'idle';
  private readonly off: () => void;
  constructor(private bus: EventBus, private driver: TransitionDriver,
    private available: () => boolean, private animate: Animation = animateVisible,
    private reducedMotion: () => boolean = () => matchMedia('(prefers-reduced-motion: reduce)').matches) {
    this.off = bus.on('sceneStatus', status => {
      if (status.status === 'error') this.immediate('flat');
    });
  }
  snapshot() { return { view: this.view, busy: Boolean(this.current), step: this.step, serial: this.serial }; }
  immediate(view: Presentation): void {
    this.cancel();
    this.view = view;
    this.driver.finish(view);
    this.bus.emit('view', view);
  }
  cancel(): void {
    this.current?.abort();
    this.current = undefined;
    this.step = 'idle';
    this.driver.status(false, 'idle');
  }
  async switchTo(target: Presentation): Promise<boolean> {
    if (this.current || target === this.view || (target === '3d' && !this.available())) return false;
    if (!this.available()) { this.immediate('flat'); return true; }
    const controller = new AbortController();
    this.current = controller;
    const signal = controller.signal;
    const serial = ++this.serial;
    const cameraMs = this.reducedMotion() ? 0 : 900;
    const fadeMs = this.reducedMotion() ? 0 : 500;
    try {
      this.driver.prepare(this.view, target);
      this.step = 'camera'; this.driver.status(true, this.step);
      this.bus.emit('sceneVisible', true);
      // Going flat: push in to the physical keyboard; coming back: reveal from that same pose.
      await this.move('top', target === 'flat' ? cameraMs : 0, serial * 2, signal);
      if (signal.aborted || this.current !== controller) return false;
      this.step = 'fade'; this.driver.status(true, this.step);
      await this.animate(fadeMs, progress => this.driver.fade(progress), signal);
      if (signal.aborted) return false;
      this.view = target;
      this.driver.finish(target);
      this.bus.emit('view', target);
      if (target === '3d') {
        this.step = 'camera'; this.driver.status(true, this.step);
        await this.move('play', cameraMs, serial * 2 + 1, signal);
      }
      return true;
    } catch (error) {
      if (!signal.aborted) throw error;
      return false;
    } finally {
      if (this.current === controller) {
        this.current = undefined; this.step = 'idle';
        this.driver.status(false, 'idle');
      }
    }
  }
  private move(preset: 'top' | 'play', duration: number, id: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const cleanup = () => { off(); offCancelled(); signal.removeEventListener('abort', abort); };
      const abort = () => {
        cleanup();
        this.bus.emit('cameraCancel', { id });
        reject(new DOMException('Transition cancelled', 'AbortError'));
      };
      const off = this.bus.on('cameraSettled', result => { if (result.id === id) { cleanup(); resolve(); } });
      const offCancelled = this.bus.on('cameraCancelled', result => {
        if (result.id === id) { cleanup(); reject(new Error('镜头请求被新的机位指令中断')); }
      });
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) { abort(); return; }
      try { this.bus.emit('cameraMove', { preset, duration, id }); }
      catch (error) { cleanup(); reject(error); }
    });
  }
  dispose(): void { this.cancel(); this.off(); }
}
