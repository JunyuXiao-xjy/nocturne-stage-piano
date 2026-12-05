import type { EventBus } from '../core/events';
import { labelsForMidi, MAX_MIDI, MIN_MIDI } from '../core/keyboardMap';

export type KeyLabelPoint = { x: number; y: number; visible: boolean };
const BLACK_NOTES = new Set([1, 3, 6, 8, 10]);

export class KeyBindings3D {
  private readonly layer = document.createElement('div');
  private readonly bindings = new Map<number, HTMLSpanElement>();
  private readonly pedalBinding?: HTMLSpanElement;
  private readonly player = new Set<number>();
  private readonly autoplay = new Set<number>();
  private readonly off: (() => void)[] = [];
  private baseMidi = 48;
  private labelsVisible = true;
  private view3d = true;
  private sceneVisible = true;
  private enabled = false;
  private busy = false;
  private cinematic = false;
  private sustain = false;
  private disposed = false;
  private request = 0;

  constructor(
    host: HTMLElement,
    bus: EventBus,
    private readonly project: (midi: number) => KeyLabelPoint | null,
    private readonly projectPedal?: () => KeyLabelPoint | null,
  ) {
    this.layer.className = 'scene-key-labels';
    this.layer.setAttribute('aria-hidden', 'true');
    this.layer.hidden = true;
    for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi++) {
      const binding = document.createElement('span');
      const black = BLACK_NOTES.has(midi % 12);
      binding.className = `key-binding-3d ${black ? 'black' : 'white'} ${midi % 12 === 0 ? 'is-root' : ''}`;
      binding.dataset.midi = String(midi);
      binding.hidden = true;
      this.layer.append(binding);
      this.bindings.set(midi, binding);
    }
    if (this.projectPedal) {
      this.pedalBinding = document.createElement('span');
      this.pedalBinding.className = 'key-binding-3d sustain-pedal-binding';
      this.pedalBinding.dataset.control = 'sustain';
      this.pedalBinding.textContent = 'Space';
      this.layer.append(this.pedalBinding);
    }
    host.append(this.layer);
    this.off.push(
      bus.on('state', state => {
        this.baseMidi = state.baseMidi;
        this.enabled = state.enabled;
        this.updateText();
        this.sync();
      }),
      bus.on('octave', baseMidi => { this.baseMidi = baseMidi; this.updateText(); }),
      bus.on('labels', visible => {
        this.labelsVisible = visible;
        this.layer.classList.toggle('labels-hidden', !visible);
        this.sync();
      }),
      bus.on('view', view => { this.view3d = view === '3d'; this.sync(); }),
      bus.on('sceneVisible', visible => { this.sceneVisible = visible; this.sync(); }),
      bus.on('inputEnabled', enabled => { this.enabled = enabled; this.sync(); }),
      bus.on('presentationBusy', busy => { this.busy = busy; this.sync(); }),
      bus.on('cinematicCamera', ({ active }) => { this.cinematic = active; this.sync(); }),
      bus.on('sustain', active => {
        this.sustain = active;
        this.pedalBinding?.classList.toggle('is-active', active);
      }),
      bus.on('noteOn', ({ midi, source }) => {
        (source === 'autoplay' ? this.autoplay : this.player).add(midi);
        this.renderState(midi);
      }),
      bus.on('noteOff', ({ midi }) => {
        this.player.delete(midi);
        this.autoplay.delete(midi);
        this.renderState(midi);
      }),
      bus.on('panic', () => {
        this.player.clear();
        this.autoplay.clear();
        this.sustain = false;
        this.pedalBinding?.classList.remove('is-active');
        for (const midi of this.bindings.keys()) this.renderState(midi);
      }),
    );
    this.updateText();
    document.addEventListener('visibilitychange', this.visibilityChanged);
    this.sync();
  }

  snapshot() {
    return {
      active: !this.layer.hidden && this.labelsVisible,
      layerHidden: this.layer.hidden,
      running: Boolean(this.request),
      mapped: [...this.bindings.values()].filter(binding => !binding.hidden).length,
      visible: [...this.bindings.values()].filter(binding => binding.style.visibility === 'visible').length,
      pedalVisible: this.pedalBinding?.style.visibility === 'visible',
      pedalActive: this.sustain,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop(true);
    this.off.forEach(off => off());
    document.removeEventListener('visibilitychange', this.visibilityChanged);
    this.layer.remove();
  }

  private updateText(): void {
    for (const [midi, binding] of this.bindings) {
      const labels = labelsForMidi(midi, this.baseMidi);
      binding.dataset.labels = labels.join(' ');
      binding.replaceChildren(...labels.map(label => {
        const chip = document.createElement('span');
        chip.textContent = label;
        return chip;
      }));
      binding.hidden = labels.length === 0;
    }
  }

  private renderState(midi: number): void {
    const binding = this.bindings.get(midi);
    if (!binding) return;
    binding.classList.toggle('is-player', this.player.has(midi));
    binding.classList.toggle('is-autoplay', this.autoplay.has(midi));
  }

  private readonly visibilityChanged = (): void => this.sync();

  private sync(): void {
    const available = !this.disposed && this.enabled && this.view3d && this.sceneVisible && !this.busy && !this.cinematic && !document.hidden;
    this.layer.hidden = !available;
    this.layer.classList.toggle('labels-hidden', !this.labelsVisible);
    if (!available) { this.stop(true); return; }
    if (this.labelsVisible) {
      if (!this.request) this.request = requestAnimationFrame(this.render);
    } else this.stop(false);
  }

  private stop(hideBindings: boolean): void {
    if (this.request) cancelAnimationFrame(this.request);
    this.request = 0;
    if (hideBindings) {
      for (const binding of this.bindings.values()) binding.style.visibility = 'hidden';
      if (this.pedalBinding) this.pedalBinding.style.visibility = 'hidden';
    }
  }

  private readonly render = (): void => {
    this.request = 0;
    if (this.disposed || !this.enabled || !this.view3d || !this.sceneVisible || !this.labelsVisible || this.busy || this.cinematic || document.hidden) return;
    for (const [midi, binding] of this.bindings) {
      if (binding.hidden) continue;
      const point = this.project(midi);
      const visible = Boolean(point?.visible);
      binding.style.visibility = visible ? 'visible' : 'hidden';
      if (point) binding.style.transform = `translate3d(${point.x.toFixed(2)}px, ${point.y.toFixed(2)}px, 0) translate(-50%, -50%)`;
    }
    if (this.pedalBinding && this.projectPedal) {
      const point = this.projectPedal();
      const visible = Boolean(point?.visible) && this.pedalPointIsClear(point!);
      this.pedalBinding.style.visibility = visible ? 'visible' : 'hidden';
      if (point) this.pedalBinding.style.transform = `translate3d(${point.x.toFixed(2)}px, ${point.y.toFixed(2)}px, 0) translate(-50%, -50%)`;
    }
    this.request = requestAnimationFrame(this.render);
  };

  private pedalPointIsClear(point: KeyLabelPoint): boolean {
    if (typeof document.elementsFromPoint !== 'function') return true;
    const top = document.elementsFromPoint(point.x, point.y)[0];
    return !top || Boolean(top.closest('canvas, .scene-host, .instrument-stage, .scene-key-labels'));
  }
}
