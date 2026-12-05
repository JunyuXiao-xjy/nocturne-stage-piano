import { EventBus, type NoteEvent, type NoteSource, type PianoState } from './events';
import { KEYBOARD_MAP, MAX_BASE, MAX_MIDI, MIN_BASE, MIN_MIDI } from './keyboardMap';

const keysByCode = new Map(KEYBOARD_MAP.map(key => [key.code, key]));
type Holder = Pick<NoteEvent, 'midi' | 'velocity' | 'source'>;

function isControl(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(element && (
    /^(INPUT|TEXTAREA|SELECT|OPTION|BUTTON)$/i.test(element.tagName ?? '')
    || element.isContentEditable
    || element.closest?.('input, textarea, select, button, [contenteditable]:not([contenteditable="false"])')
  ));
}

export class InputController {
  private baseMidi = 48;
  private enabled = false;
  private sustain = false;
  private sustainSources = new Set<string>();
  private holders = new Map<string, Holder>();
  private counts = new Map<number, number>();
  private subscriptions: (() => void)[] = [];
  private disconnect?: () => void;

  constructor(private readonly bus: EventBus) {
    this.subscribe();
  }

  handleKeyDown(e: KeyboardEvent): void {
    if (!this.enabled || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isControl(e.target)) return;

    const key = keysByCode.get(e.code);
    if (key) {
      e.preventDefault();
      const midi = this.baseMidi + key.row * 12 + key.offset;
      if (midi < MIN_MIDI || midi > MAX_MIDI) return;
      this.press(`keyboard:${e.code}`, midi, 'keyboard');
    } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
      this.setBaseMidi(this.baseMidi + (e.code === 'ArrowLeft' ? -12 : 12));
    } else if (e.code === 'Space') {
      e.preventDefault();
      this.setSustainSource('keyboard:Space', true);
    }
  }

  handleKeyUp(e: KeyboardEvent): void {
    const id = `keyboard:${e.code}`;
    if (this.holders.has(id)) {
      e.preventDefault();
      this.release(id);
    } else if (e.code === 'Space' && this.sustainSources.has('keyboard:Space')) {
      e.preventDefault();
      this.setSustainSource('keyboard:Space', false);
    } else if (this.enabled && !isControl(e.target) && (e.code === 'Space' || keysByCode.has(e.code))) {
      e.preventDefault();
    }
  }

  press(id: string, midi: number, source: NoteSource, velocity = 0.8): void {
    if (!this.enabled || this.holders.has(id) || !Number.isInteger(midi) || midi < MIN_MIDI || midi > MAX_MIDI) return;

    const holder: Holder = { midi, source, velocity };
    const count = this.counts.get(midi) ?? 0;
    this.holders.set(id, holder);
    this.counts.set(midi, count + 1);
    if (count === 0) this.emitNote('noteOn', holder);
    this.emitState();
  }

  release(id: string): void {
    const holder = this.holders.get(id);
    if (!holder) return;

    this.holders.delete(id);
    const count = this.counts.get(holder.midi)!;
    if (count === 1) {
      this.counts.delete(holder.midi);
      this.emitNote('noteOff', holder);
    } else {
      this.counts.set(holder.midi, count - 1);
    }
    this.emitState();
  }

  releaseAll(): void {
    const notes = new Map<number, Holder>();
    for (const holder of this.holders.values()) notes.set(holder.midi, holder);
    this.holders.clear();
    this.counts.clear();
    this.sustainSources.clear();
    this.sustain = false;
    for (const holder of notes.values()) this.emitNote('noteOff', holder);
    // 即使踏板已松开，也通知音频层清除延音。
    this.bus.emit('sustain', false);
    this.emitState();
  }

  setBaseMidi(midi: number): void {
    if (!Number.isFinite(midi)) return;
    const baseMidi = Math.max(MIN_BASE, Math.min(MAX_BASE, Math.round(midi / 12) * 12));
    if (baseMidi === this.baseMidi) return;
    this.baseMidi = baseMidi;
    this.emitState();
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (enabled) this.emitState();
    else this.releaseAll();
  }

  connect(): () => void {
    if (this.disconnect) return this.disconnect;
    this.subscribe();
    const win = typeof window === 'undefined' ? undefined : window;
    const doc = typeof document === 'undefined' ? undefined : document;
    const onKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
    const onKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
    // 由总线同时通知输入和音频，取消音频层尚未发声的任务。
    const onBlur = () => this.bus.emit('panic', undefined);
    const onVisibility = () => { if (doc?.hidden) onBlur(); };

    win?.addEventListener('keydown', onKeyDown);
    win?.addEventListener('keyup', onKeyUp);
    win?.addEventListener('blur', onBlur);
    doc?.addEventListener('visibilitychange', onVisibility);

    let cleaned = false;
    this.disconnect = () => {
      if (cleaned) return;
      cleaned = true;
      win?.removeEventListener('keydown', onKeyDown);
      win?.removeEventListener('keyup', onKeyUp);
      win?.removeEventListener('blur', onBlur);
      doc?.removeEventListener('visibilitychange', onVisibility);
      onBlur();
      for (const unsubscribe of this.subscriptions) unsubscribe();
      this.subscriptions = [];
      this.disconnect = undefined;
    };
    return this.disconnect;
  }

  snapshot(): PianoState {
    return {
      baseMidi: this.baseMidi,
      active: [...this.counts.keys()].sort((a, b) => a - b),
      sustain: this.sustain,
      enabled: this.enabled,
    };
  }

  private subscribe(): void {
    if (this.subscriptions.length) return;
    this.subscriptions = [
      this.bus.on('octave', midi => this.setBaseMidi(midi)),
      this.bus.on('inputEnabled', enabled => this.setEnabled(enabled)),
      this.bus.on('panic', () => this.releaseAll()),
    ];
  }

  setSustain(sustain: boolean): void {
    this.setSustainSource('manual', sustain);
  }

  setSustainSource(id: string, sustain: boolean): void {
    if (sustain) this.sustainSources.add(id);
    else this.sustainSources.delete(id);
    const next = this.sustainSources.size > 0;
    if (this.sustain === next) return;
    this.sustain = next;
    this.bus.emit('sustain', next);
    this.emitState();
  }

  private emitNote(event: 'noteOn' | 'noteOff', holder: Holder): void {
    this.bus.emit(event, {
      ...holder,
      time: (typeof performance === 'undefined' ? Date.now() : performance.now()) / 1000,
    });
  }

  private emitState(): void {
    this.bus.emit('state', this.snapshot());
  }
}
