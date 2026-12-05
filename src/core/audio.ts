import * as Tone from 'tone';
import { type EventBus, type NoteEvent, midiName } from './events';
import { REVERB_PRESETS, createReverbImpulse, normalizeReverbMode, reverbPreset, type ReverbMode } from './reverb';
import { sampleMap } from './sampleMap';
import { MAX_MIDI, MIN_MIDI } from './keyboardMap';
import { VoiceState } from './voiceState';
import { BackgroundMusic } from './backgroundMusic';
import type { SceneThemeId } from '../scene/themes';

export class AudioEngine {
  private context?: Tone.Context;
  private sampler?: Tone.Sampler;
  private gain?: Tone.Gain;
  private readonly reverbBranches = new Map<ReverbMode, { convolver: Tone.Convolver; wet: Tone.Gain }>();
  private limiter?: Tone.Limiter;
  private analyser?: Tone.Analyser;
  private backgroundMusic?: BackgroundMusic;
  private bgmEnabled = true;
  private bgmActive = false;
  private sceneTheme: SceneThemeId = 'classical';
  private readonly off: (() => void)[] = [];
  private volume = 0.72;
  private reverbMode: ReverbMode = 'hall';
  private loaded = 0;
  private ready = false;
  private initialization?: Promise<void>;
  private loadAbort?: AbortController;
  private disposed = false;
  private generation = 0;
  private attacks = 0;
  private releases = 0;
  private buffers: Record<string, AudioBuffer> = {};
  private readonly requested = new Map<number, NoteEvent>();
  readonly voices: VoiceState;

  constructor(private readonly bus: EventBus) {
    this.voices = new VoiceState(bus, {
      attack: event => this.attack(event),
      release: midi => this.release(midi),
      panic: () => this.panic(),
    });
    this.off.push(
      bus.on('volume', volume => this.setVolume(volume)),
      bus.on('reverb', mode => this.setReverb(mode)),
      bus.on('bgm', enabled => this.setBackgroundMusic(enabled, this.bgmActive)),
      bus.on('noteOn', () => this.pauseBackgroundMusic()),
      bus.on('transport', transport => { if (transport.state === 'play') this.pauseBackgroundMusic(); }),
      bus.on('sceneTheme', theme => this.setSceneTheme(theme)),
    );
  }

  /** Call directly from the Enter button handler: no decode or playback before a gesture. */
  initialize(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('音频引擎已释放'));
    if (!this.initialization) {
      this.loaded = 0;
      const initialization = this.load();
      this.initialization = initialization;
      void initialization.catch(() => {
        if (this.initialization === initialization) this.initialization = undefined;
      });
    }
    return this.initialization;
  }

  private async load(): Promise<void> {
    const total = Object.keys(sampleMap).length;
    const abort = new AbortController();
    this.loadAbort = abort;
    const timeout = setTimeout(() => abort.abort(), 60000);
    try {
      const context = new Tone.Context({ latencyHint: 'interactive', lookAhead: 0.005 });
      this.context = context;
      Tone.setContext(context);
      this.bus.emit('audioStatus', { status: 'loading', loaded: 0, total });
      await Tone.start();
      this.assertLoading();
      const entries = Object.entries(sampleMap);
      let cursor = 0;
      // Limit parallel decoding to avoid a large memory spike on laptops.
      const worker = async (): Promise<void> => {
        while (cursor < entries.length) {
          this.assertLoading();
          const [note, filename] = entries[cursor++];
          const response = await fetch(`${import.meta.env.BASE_URL}samples/${filename}`, { signal: abort.signal });
          if (!response.ok) throw new Error(`${filename}：HTTP ${response.status}`);
          const buffer = await context.decodeAudioData(await response.arrayBuffer());
          this.assertLoading();
          this.buffers[note] = buffer;
          this.loaded++;
          this.bus.emit('audioStatus', { status: 'loading', loaded: this.loaded, total });
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));
      this.assertLoading();
      this.sampler = new Tone.Sampler({ urls: this.buffers, attack: 0.003, release: 0.85, curve: 'exponential', volume: -7 });
      if (!this.sampler.loaded) throw new Error('采样解码未完成');
      this.gain = new Tone.Gain(this.volume);
      this.limiter = new Tone.Limiter(-1).toDestination();
      this.sampler.connect(this.gain);
      this.gain.connect(this.limiter);
      for (const preset of REVERB_PRESETS) {
        const convolver = new Tone.Convolver({ url: createReverbImpulse(context.rawContext, preset.id) });
        const wet = new Tone.Gain(0).connect(this.limiter);
        convolver.connect(wet);
        this.gain.connect(convolver);
        this.reverbBranches.set(preset.id, { convolver, wet });
      }
      this.setReverb(this.reverbMode, true);
      if (import.meta.env.DEV) {
        this.analyser = new Tone.Analyser('waveform', 1024);
        this.limiter.connect(this.analyser);
      }
      this.backgroundMusic = new BackgroundMusic(this.limiter);
      this.backgroundMusic.start(this.sceneTheme);
      this.backgroundMusic.setVolume(this.volume);
      this.backgroundMusic.setState(this.bgmEnabled, this.bgmActive);
      this.ready = true;
      this.bus.emit('audioStatus', { status: 'ready', loaded: total, total });
    } catch (error) {
      abort.abort();
      this.ready = false;
      this.releaseResources();
      if (this.disposed) return;
      const message = error instanceof Error ? error.message : String(error);
      this.bus.emit('inputEnabled', false);
      this.bus.emit('audioStatus', { status: 'error', loaded: this.loaded, total, error: `${message}。已停止，不替换为合成音色。` });
      throw error;
    } finally {
      clearTimeout(timeout);
      if (this.loadAbort === abort) this.loadAbort = undefined;
    }
  }

  private assertLoading(): void {
    if (this.disposed) throw new Error('音频引擎已释放');
  }

  private releaseResources(): void {
    this.backgroundMusic?.dispose();
    this.backgroundMusic = undefined;
    this.sampler?.dispose();
    this.sampler = undefined;
    for (const { convolver, wet } of this.reverbBranches.values()) {
      convolver.buffer?.dispose();
      convolver.dispose();
      wet.dispose();
    }
    this.reverbBranches.clear();
    this.gain?.dispose();
    this.gain = undefined;
    this.limiter?.dispose();
    this.limiter = undefined;
    this.analyser?.dispose();
    this.analyser = undefined;
    this.buffers = {};
    const context = this.context;
    this.context = undefined;
    if (context && context.state !== 'closed') void context.close();
  }

  get currentTime(): number { return this.context?.currentTime ?? 0; }

  noteOn(event: NoteEvent): void {
    if (!Number.isInteger(event.midi) || event.midi < MIN_MIDI || event.midi > MAX_MIDI) return;
    this.voices.noteOn(event);
  }
  noteOff(event: NoteEvent): void {
    if (!Number.isInteger(event.midi) || event.midi < MIN_MIDI || event.midi > MAX_MIDI) return;
    this.voices.noteOff(event.midi);
  }
  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.gain?.gain.rampTo(this.volume, 0.02);
    this.backgroundMusic?.setVolume(this.volume);
  }
  setSceneTheme(theme: SceneThemeId): void {
    this.sceneTheme = theme;
    this.backgroundMusic?.setTheme(theme);
  }
  setBackgroundMusic(enabled: boolean, active: boolean): void {
    this.bgmEnabled = enabled;
    this.bgmActive = active;
    this.backgroundMusic?.setState(enabled, active);
  }
  private pauseBackgroundMusic(): void {
    if (this.bgmActive) this.setBackgroundMusic(this.bgmEnabled, false);
  }
  setReverb(mode: ReverbMode, immediate = false): void {
    if (!REVERB_PRESETS.some(preset => preset.id === mode)) return;
    this.reverbMode = mode;
    const preset = reverbPreset(mode);
    for (const [id, branch] of this.reverbBranches) {
      branch.wet.gain.rampTo(id === mode ? preset.wet : 0, immediate ? 0 : 0.25);
    }
  }

  private attack(event: NoteEvent): void {
    if (!this.ready || !this.context || !this.sampler) return;
    this.requested.set(event.midi, event);
    if (this.context.state === 'running') {
      const audioTime = event.audioTime ?? this.context.now();
      this.sampler.triggerAttack(midiName(event.midi), audioTime, event.velocity);
      this.attacks++;
      this.bus.emit('noteAttack', { ...event, audioTime });
    } else {
      const generation = this.generation;
      void this.context.resume().then(() => {
        if (this.generation !== generation || this.requested.get(event.midi) !== event) return;
        const audioTime = this.context!.now();
        this.sampler!.triggerAttack(midiName(event.midi), audioTime, event.velocity);
        this.attacks++;
        this.bus.emit('noteAttack', { ...event, audioTime });
      }).catch(() => this.bus.emit('panic', undefined));
    }
  }
  private release(midi: number): void {
    this.requested.delete(midi);
    if (!this.ready || !this.context) return;
    this.sampler?.triggerRelease(midiName(midi), this.context.now());
    this.releases++;
  }
  private panic(): void {
    this.generation++;
    this.requested.clear();
    if (this.sampler && this.context) {
      const release = this.sampler.release;
      this.sampler.release = 0.04;
      this.sampler.releaseAll(this.context.now());
      this.sampler.release = release;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadAbort?.abort();
    this.generation++;
    this.ready = false;
    this.releaseResources();
    this.voices.dispose();
    this.off.forEach(off => off());
    this.off.length = 0;
  }

  /** Read-only dev diagnostics. Never used by a view or by gameplay. */
  snapshot(): object {
    const waveform = this.analyser?.getValue() as Float32Array | undefined;
    let peak = 0;
    if (waveform) for (const value of waveform) peak = Math.max(peak, Math.abs(value));
    return { ready: this.ready, loaded: this.loaded, context: this.context?.state ?? 'none', currentTime: this.currentTime, lookAhead: this.context?.lookAhead,
      volume: this.volume, pianoGain: this.gain?.gain.value ?? 0, reverb: this.reverbMode, reverbWet: this.reverbBranches.get(this.reverbMode)?.wet.gain.value ?? 0,
      reverbBranches: Object.fromEntries([...this.reverbBranches].map(([id, branch]) => [id, branch.wet.gain.value])),
      bgm: this.backgroundMusic?.snapshot() ?? { enabled: this.bgmEnabled, active: this.bgmActive, gain: 0, theme: this.sceneTheme, route: 'limiter-direct', loading: false, transitioning: false, layers: [] },
      held: [...this.voices.held], deferred: [...this.voices.deferred], requested: [...this.requested.keys()], sustain: this.voices.sustain,
      attacks: this.attacks, releases: this.releases, peak };
  }
}
