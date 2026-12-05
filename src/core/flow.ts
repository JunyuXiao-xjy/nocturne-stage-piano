import type { EventBus, Events } from './events';

export type FlowPhase = 'loading' | 'intro' | 'audio-loading' | 'audio-error' | 'menu' | 'room';
export interface FlowSnapshot {
  phase: FlowPhase;
  mode: 'free' | 'score' | null;
  scene: 'loading' | 'ready' | 'error';
  audio: 'idle' | 'loading' | 'ready' | 'error';
  modelProgress: number;
  audioLoaded: number;
  audioTotal: number;
  view: 'flat' | '3d';
  sceneError?: string;
  audioError?: string;
}

export class AppFlow {
  private state: FlowSnapshot = {
    phase: 'loading', mode: null, scene: 'loading', audio: 'idle',
    modelProgress: 0, audioLoaded: 0, audioTotal: 0, view: '3d',
  };
  private listeners = new Set<(state: FlowSnapshot) => void>();
  private unsubscribe: (() => void)[];
  private disposed = false;

  constructor(private readonly bus: EventBus) {
    this.unsubscribe = [
      bus.on('sceneStatus', status => this.sceneStatus(status)),
      bus.on('audioStatus', status => this.audioStatus(status)),
    ];
  }

  snapshot(): FlowSnapshot { return { ...this.state }; }

  onChange(handler: (state: FlowSnapshot) => void): () => void {
    if (this.disposed) return () => {};
    this.listeners.add(handler);
    handler(this.snapshot());
    return () => { this.listeners.delete(handler); };
  }

  enter(): boolean {
    if (this.disposed || this.state.phase !== 'intro') return false;
    this.update({ phase: 'audio-loading', audio: 'loading' });
    return true;
  }

  selectView(view: FlowSnapshot['view']): boolean {
    if (this.disposed || this.state.phase !== 'menu' || (view === '3d' && this.state.scene === 'error')) return false;
    this.update({ view });
    return true;
  }

  openFree(): boolean {
    if (this.disposed || this.state.phase !== 'menu' || this.state.audio !== 'ready') return false;
    this.update({ phase: 'room', mode: 'free', view: this.state.scene === 'error' ? 'flat' : '3d' });
    return true;
  }

  openScore(): boolean {
    if (this.disposed || this.state.phase !== 'menu' || this.state.audio !== 'ready') return false;
    this.update({ phase: 'room', mode: 'score', view: this.state.scene === 'error' ? 'flat' : '3d' });
    return true;
  }

  returnMenu(): boolean {
    if (this.disposed || this.state.phase !== 'room') return false;
    // 回到菜单后再进入模式时，默认重新从舞台 3D 视角开始。
    this.update({ phase: 'menu', mode: null, view: this.state.scene === 'error' ? 'flat' : '3d' }, () => {
      this.bus.emit('panic', undefined);
      this.bus.emit('inputEnabled', false);
    });
    return true;
  }

  setRoomView(view: FlowSnapshot['view']): boolean {
    if (this.disposed || this.state.phase !== 'room' || (view === '3d' && this.state.scene === 'error')) return false;
    this.update({ view });
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribe.forEach(unsubscribe => unsubscribe());
    this.unsubscribe = [];
    this.listeners.clear();
  }

  private sceneStatus(status: Events['sceneStatus']): void {
    if (this.disposed || this.state.scene === 'error') return;
    if (status.status === 'loading') {
      if (this.state.scene !== 'loading') return;
      const progress = Number.isFinite(status.progress) ? status.progress : this.state.modelProgress;
      this.update({ modelProgress: Math.max(this.state.modelProgress, Math.min(1, Math.max(0, progress))) });
      return;
    }
    if (status.status === 'ready' && this.state.scene !== 'loading') return;
    const changes: Partial<FlowSnapshot> = { scene: status.status, modelProgress: 1 };
    if (this.state.phase === 'loading') changes.phase = 'intro';
    if (status.status === 'error') {
      changes.view = 'flat';
      changes.sceneError = status.error;
    }
    this.update(changes);
  }

  private audioStatus(status: Events['audioStatus']): void {
    if (this.disposed || this.state.phase !== 'audio-loading' || this.state.audio !== 'loading' || status.status === 'idle') return;
    const total = Number.isFinite(status.total) ? Math.max(0, status.total) : this.state.audioTotal;
    const audioTotal = Math.max(this.state.audioTotal, total);
    const loaded = Number.isFinite(status.loaded) ? status.loaded : this.state.audioLoaded;
    const audioLoaded = Math.max(this.state.audioLoaded, Math.min(audioTotal, Math.max(0, loaded)));
    const changes: Partial<FlowSnapshot> = { audio: status.status, audioLoaded, audioTotal };
    if (status.status === 'ready') changes.phase = 'menu';
    if (status.status === 'error') {
      changes.phase = 'audio-error';
      changes.audioError = status.error;
    }
    this.update(changes);
  }

  private update(changes: Partial<FlowSnapshot>, beforeNotify?: () => void): void {
    if (!Object.entries(changes).some(([key, value]) => this.state[key as keyof FlowSnapshot] !== value)) return;
    this.state = { ...this.state, ...changes };
    beforeNotify?.();
    this.listeners.forEach(handler => handler(this.snapshot()));
  }
}
