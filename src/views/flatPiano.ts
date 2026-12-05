import { type EventBus, midiName, type PianoState } from '../core/events';
import { labelsForMidi, MAX_MIDI, MIN_MIDI } from '../core/keyboardMap';

type PianoCallbacks = {
  press: (id: string, midi: number) => void;
  release: (id: string) => void;
};

const BLACK_NOTES = new Set([1, 3, 6, 8, 10]);

export class FlatPiano {
  private readonly keybed = document.createElement('div');
  private readonly keys = new Map<number, HTMLButtonElement>();
  private readonly bindings = new Map<number, HTMLSpanElement>();
  private readonly whiteIndices = new Map<number, number>();
  private readonly player = new Set<number>();
  private readonly autoplay = new Set<number>();
  private readonly expected = new Set<number>();
  private readonly wrongTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private readonly pointers = new Map<number, HTMLButtonElement>();
  private readonly unsubscribe: (() => void)[] = [];
  private readonly resizeObserver: ResizeObserver;
  private enabled = false;
  private transitioning = false;
  private baseMidi = 48;
  private overview = false;
  private disposed = false;

  constructor(
    private readonly host: HTMLElement,
    bus: EventBus,
    private readonly callbacks: PianoCallbacks,
  ) {
    this.host.classList.add('piano');
    this.keybed.className = 'piano-keybed';
    let whiteIndex = 0;
    for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi++) {
      const black = BLACK_NOTES.has(midi % 12);
      const key = document.createElement('button');
      key.type = 'button';
      key.className = `piano-key ${black ? 'black' : 'white'}`;
      key.dataset.midi = String(midi);
      key.disabled = true;
      key.setAttribute('aria-pressed', 'false');
      key.classList.toggle('is-root', midi % 12 === 0);
      key.style.left = black
        ? `calc(${whiteIndex} * var(--white-width) - var(--white-width) * .305)`
        : `calc(${whiteIndex} * var(--white-width))`;
      if (!black) this.whiteIndices.set(midi, whiteIndex++);
      const binding = document.createElement('span');
      binding.className = 'key-binding';
      binding.setAttribute('aria-hidden', 'true');
      const note = document.createElement('span');
      note.className = 'key-note';
      note.textContent = midiName(midi);
      note.setAttribute('aria-hidden', 'true');
      key.append(binding, note);
      this.keybed.append(key);
      this.keys.set(midi, key);
      this.bindings.set(midi, binding);
    }
    this.host.replaceChildren(this.keybed);
    this.updateLabels();
    this.updateRange();
    this.host.addEventListener('pointerdown', this.onPointerDown);
    this.host.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('pointerup', this.onPointerEnd);
    document.addEventListener('pointercancel', this.onPointerEnd);
    this.host.addEventListener('lostpointercapture', this.onPointerCaptureLost);
    this.host.addEventListener('pointerleave', this.onPointerLeave, true);
    this.unsubscribe.push(
      bus.on('noteOn', ({ midi, source }) => {
        if (midi < MIN_MIDI || midi > MAX_MIDI) return;
        (source === 'autoplay' ? this.autoplay : this.player).add(midi);
        this.renderKey(midi);
      }),
      bus.on('noteOff', ({ midi }) => {
        if (midi < MIN_MIDI || midi > MAX_MIDI) return;
        // 总线按音高聚合：最后一个持有者松开时，清除该音高的全部来源。
        this.player.delete(midi);
        this.autoplay.delete(midi);
        this.renderKey(midi);
      }),
      bus.on('state', state => this.syncState(state)),
      bus.on('inputEnabled', enabled => this.setEnabled(enabled)),
      bus.on('presentationBusy', busy => { this.transitioning = busy; }),
      bus.on('octave', baseMidi => this.setBaseMidi(baseMidi)),
      bus.on('labels', visible => this.host.classList.toggle('labels-hidden', !visible)),
      bus.on('expect', notes => {
        this.expected.clear();
        for (const midi of notes) if (midi >= MIN_MIDI && midi <= MAX_MIDI) this.expected.add(midi);
        this.renderKeys();
      }),
      bus.on('judge', ({ midi, correct }) => {
        if (midi < MIN_MIDI || midi > MAX_MIDI) return;
        const key = this.keys.get(midi);
        if (!key) return;
        clearTimeout(this.wrongTimers.get(midi));
        this.wrongTimers.delete(midi);
        key.classList.toggle('is-wrong', !correct);
        if (!correct) {
          this.wrongTimers.set(midi, setTimeout(() => {
            key.classList.remove('is-wrong');
            this.wrongTimers.delete(midi);
          }, 420));
        }
      }),
      bus.on('panic', () => {
        this.releasePointers();
        this.player.clear();
        this.autoplay.clear();
        this.clearWrong();
        this.renderKeys();
      }),
    );
    this.resizeObserver = new ResizeObserver(() => {
      if (this.overview) this.fitOverview();
      else this.scrollToBase();
    });
    this.resizeObserver.observe(this.host);
    this.scrollToBase();
  }

  keyRect(midi: number): { left: number; top: number; width: number; height: number; black: boolean } | undefined {
    const key = this.keys.get(midi);
    if (!key) return undefined;
    const rect = key.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      black: key.classList.contains('black'),
    };
  }

  setOverview(overview: boolean): void {
    if (this.disposed) return;
    this.overview = overview;
    this.host.classList.toggle('is-overview', overview);
    if (overview) {
      this.fitOverview();
      this.host.scrollLeft = 0;
    } else {
      this.host.style.removeProperty('--white-width');
      this.scrollToBase();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribe) off();
    this.resizeObserver.disconnect();
    this.host.removeEventListener('pointerdown', this.onPointerDown);
    this.host.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerup', this.onPointerEnd);
    document.removeEventListener('pointercancel', this.onPointerEnd);
    this.host.removeEventListener('lostpointercapture', this.onPointerCaptureLost);
    this.host.removeEventListener('pointerleave', this.onPointerLeave, true);
    this.releasePointers();
    this.clearWrong();
    this.player.clear();
    this.autoplay.clear();
    this.expected.clear();
    this.keybed.remove();
    this.host.classList.remove('is-overview', 'labels-hidden');
    if (this.overview) this.host.style.removeProperty('--white-width');
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.enabled || this.disposed || this.host.hidden || this.transitioning || event.button !== 0 || this.pointers.has(event.pointerId)) return;
    const target = event.target;
    const key = target instanceof Element ? target.closest<HTMLButtonElement>('.piano-key') : null;
    if (!key || !this.keybed.contains(key) || key.disabled) return;
    event.preventDefault();
    key.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, key);
    this.callbacks.press(`mouse:${event.pointerId}`, Number(key.dataset.midi));
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.host.hidden || this.transitioning) return;
    const held = this.pointers.get(event.pointerId);
    if (!held) return;
    // Pointer capture suppresses normal leave events; hit-test the actual pointer location.
    const hovered = document.elementFromPoint(event.clientX, event.clientY)?.closest('.piano-key');
    if (hovered !== held) this.releasePointer(event.pointerId);
  };

  private readonly onPointerEnd = (event: PointerEvent): void => {
    this.releasePointer(event.pointerId);
  };

  private readonly onPointerCaptureLost = (event: PointerEvent): void => {
    if (!this.host.hidden && !this.transitioning) this.releasePointer(event.pointerId);
  };

  private readonly onPointerLeave = (event: PointerEvent): void => {
    if (this.host.hidden || this.transitioning) return;
    const target = event.target;
    if (target === this.host || target === this.pointers.get(event.pointerId)) {
      this.releasePointer(event.pointerId);
    }
  };

  private releasePointer(pointerId: number): void {
    const key = this.pointers.get(pointerId);
    if (!key) return;
    // 先移除持有者，避免释放捕获产生的事件再次调用 release。
    this.pointers.delete(pointerId);
    if (key.hasPointerCapture(pointerId)) key.releasePointerCapture(pointerId);
    this.callbacks.release(`mouse:${pointerId}`);
  }

  private releasePointers(): void {
    for (const pointerId of [...this.pointers.keys()]) this.releasePointer(pointerId);
  }

  private setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) this.releasePointers();
    for (const key of this.keys.values()) key.disabled = !enabled;
  }

  private setBaseMidi(baseMidi: number): void {
    if (baseMidi === this.baseMidi) return;
    this.baseMidi = baseMidi;
    this.updateLabels();
    this.updateRange();
    if (!this.overview) this.scrollToBase();
  }

  private syncState(state: PianoState): void {
    const active = new Set(state.active);
    for (const midi of this.player) if (!active.has(midi)) this.player.delete(midi);
    for (const midi of this.autoplay) if (!active.has(midi)) this.autoplay.delete(midi);
    for (const midi of active) {
      if (!this.player.has(midi) && !this.autoplay.has(midi)) this.player.add(midi);
    }
    this.setBaseMidi(state.baseMidi);
    this.setEnabled(state.enabled);
    this.renderKeys();
  }

  private updateLabels(): void {
    for (const [midi, key] of this.keys) {
      const labels = labelsForMidi(midi, this.baseMidi);
      const binding = this.bindings.get(midi)!;
      binding.replaceChildren(...labels.map(label => {
        const chip = document.createElement('span');
        chip.textContent = label;
        return chip;
      }));
      const accessibleName = `${midiName(midi)} · MIDI ${midi}${labels.length ? ` · 键盘 ${labels.join(' / ')}` : ''}`;
      key.setAttribute('aria-label', accessibleName);
      key.title = accessibleName;
    }
  }

  private renderKey(midi: number): void {
    const key = this.keys.get(midi);
    if (!key) return;
    key.classList.toggle('is-player', this.player.has(midi));
    key.classList.toggle('is-autoplay', this.autoplay.has(midi));
    key.classList.toggle('is-expected', this.expected.has(midi));
    key.setAttribute('aria-pressed', String(this.player.has(midi) || this.autoplay.has(midi)));
  }

  private renderKeys(): void {
    for (const midi of this.keys.keys()) this.renderKey(midi);
  }

  private clearWrong(): void {
    for (const [midi, timer] of this.wrongTimers) {
      clearTimeout(timer);
      this.keys.get(midi)?.classList.remove('is-wrong');
    }
    this.wrongTimers.clear();
  }

  private updateRange(): void {
    const first = this.baseMidi;
    const last = Math.min(this.baseMidi + 28, MAX_MIDI);
    for (const [midi, key] of this.keys) key.classList.toggle('is-in-range', midi >= first && midi <= last);
  }

  private fitOverview(): void {
    if (this.host.clientWidth > 0) {
      this.host.style.setProperty('--white-width', `${this.host.clientWidth / 50}px`);
    }
  }

  private scrollToBase(): void {
    const lowerC = Math.max(24, Math.min(108, Math.floor(this.baseMidi / 12) * 12));
    const index = this.whiteIndices.get(lowerC) ?? 0;
    const whiteWidth = this.keys.get(MIN_MIDI)!.getBoundingClientRect().width;
    this.host.scrollLeft = Math.max(0, (index - 2) * whiteWidth);
  }
}
