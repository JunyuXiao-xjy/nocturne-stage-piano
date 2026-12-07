import type { EventBus, NoteEvent, RecordingState } from './events';

type RecordedEvent = { type: 'on' | 'off'; midi: number; velocity: number; time: number };
const REPLAY_TAIL_SECONDS = 1.2;
const nowSeconds = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now()) / 1000;

export class PerformanceRecorder {
  private phase: RecordingState['phase'] = 'idle';
  private events: RecordedEvent[] = [];
  private readonly held = new Map<number, RecordedEvent>();
  private readonly recordedNotes = new Set<number>();
  private origin?: number;
  private duration = 0;
  private elapsed = 0;
  private cursor = 0;
  private lastStateEmit = -1;
  private readonly off: (() => void)[];

  constructor(private readonly bus: EventBus) {
    this.off = [
      bus.on('noteOn', event => this.record(event, 'on')),
      bus.on('noteOff', event => this.record(event, 'off')),
      bus.on('panic', () => this.cancel(true)),
    ];
  }

  startRecording(): void {
    if (this.phase !== 'idle') return;
    this.events = [];
    this.held.clear();
    this.recordedNotes.clear();
    this.origin = undefined;
    this.duration = 0;
    this.elapsed = 0;
    this.cursor = 0;
    this.phase = 'recording';
    this.emitState();
  }

  stopRecording(): void {
    if (this.phase !== 'recording') return;
    const stopTime = nowSeconds();
    for (const event of this.held.values()) {
      this.events.push({ ...event, type: 'off', time: Math.max(stopTime - this.origin!, event.time) });
    }
    this.held.clear();
    if (!this.events.length) {
      this.phase = 'idle';
      this.emitState();
      return;
    }
    this.duration = Math.max(...this.events.map(event => event.time)) + REPLAY_TAIL_SECONDS;
    this.startReplay();
  }

  replay(): void {
    if (this.phase !== 'idle' || !this.events.length) return;
    this.startReplay();
  }

  stopReplay(): void {
    if (this.phase !== 'replaying') return;
    this.phase = 'idle';
    this.elapsed = 0;
    this.bus.emit('panic', undefined);
    this.emitState();
  }

  cancel(clear = false): void {
    if (this.phase === 'idle') return;
    this.phase = 'idle';
    this.held.clear();
    this.elapsed = 0;
    if (clear) {
      this.events = [];
      this.duration = 0;
      this.recordedNotes.clear();
    }
    this.bus.emit('panic', undefined);
    this.emitState();
  }

  update(now: number): void {
    if (this.phase !== 'replaying') return;
    this.elapsed = Math.max(0, now - this.replayOrigin);
    while (this.cursor < this.events.length && this.events[this.cursor].time <= this.elapsed) {
      this.emit(this.events[this.cursor++]);
    }
    if (this.elapsed - this.lastStateEmit >= 0.1) {
      this.lastStateEmit = this.elapsed;
      this.emitState();
    }
    if (this.elapsed >= this.duration) {
      this.phase = 'idle';
      this.elapsed = 0;
      this.bus.emit('panic', undefined);
      this.emitState();
    }
  }

  snapshot(): RecordingState {
    return {
      phase: this.phase,
      eventCount: this.events.length,
      noteCount: this.recordedNotes.size,
      duration: this.duration,
      elapsed: this.elapsed,
    };
  }

  dispose(): void {
    this.cancel(true);
    this.off.forEach(unsubscribe => unsubscribe());
    this.off.length = 0;
  }

  private replayOrigin = 0;

  private startReplay(): void {
    this.phase = 'replaying';
    this.elapsed = 0;
    this.cursor = 0;
    this.lastStateEmit = -1;
    this.replayOrigin = nowSeconds();
    this.emitState();
  }

  private record(event: NoteEvent, type: RecordedEvent['type']): void {
    if (this.phase !== 'recording' || event.source === 'autoplay') return;
    if (this.origin === undefined) this.origin = event.time;
    const recorded: RecordedEvent = {
      type,
      midi: event.midi,
      velocity: Math.max(0, Math.min(1, event.velocity)),
      time: Math.max(0, event.time - this.origin),
    };
    if (type === 'on') {
      if (this.held.has(event.midi)) return;
      this.held.set(event.midi, recorded);
    } else {
      if (!this.held.delete(event.midi)) return;
    }
    this.events.push(recorded);
    if (type === 'on') this.recordedNotes.add(event.midi);
    this.emitState();
  }

  private emit(event: RecordedEvent): void {
    const payload: NoteEvent = { midi: event.midi, velocity: event.velocity, source: 'autoplay', time: nowSeconds() };
    this.bus.emit(event.type === 'on' ? 'noteOn' : 'noteOff', payload);
  }

  private emitState(): void {
    this.bus.emit('recordingState', this.snapshot());
  }
}
