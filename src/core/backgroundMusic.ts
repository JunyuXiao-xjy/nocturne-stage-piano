import * as Tone from 'tone';
import { THEME_TRANSITION_MS, type SceneThemeId } from '../scene/themes';

const CROSSFADE_SECONDS = THEME_TRANSITION_MS / 1000;
const STOP_FADE_SECONDS = CROSSFADE_SECONDS;
const BGM_LEVEL = 0.23;
export const BGM_TRACK_URLS: Record<SceneThemeId, string> = {
  classical: 'audio/bgm/clair-de-lune.mp3',
  sunset: 'audio/bgm/sunset-mozart-k331.mp3',
  cyberpunk: 'audio/bgm/cyberpunk-electronic-synth.mp3',
};

interface BgmLayer {
  theme: SceneThemeId;
  player: Tone.Player;
  gain: Tone.Gain;
  active: boolean;
  playback: 'playing' | 'pausing' | 'paused';
  stopsAt?: number;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

export class BackgroundMusic {
  private readonly buffers = new Map<SceneThemeId, Promise<Tone.ToneAudioBuffer>>();
  private readonly loadedThemes = new Set<SceneThemeId>();
  private readonly layers = new Set<BgmLayer>();
  private master?: Tone.Gain;
  private current?: BgmLayer;
  private theme: SceneThemeId = 'classical';
  private volume = 1;
  private enabled = true;
  private active = false;
  private disposed = false;
  private loading = false;
  private transitionStartedAt = 0;
  private transitionEndsAt = 0;
  private activationToken = 0;

  constructor(private readonly output: Tone.InputNode) {}

  start(initialTheme: SceneThemeId): void {
    if (this.master || this.disposed) return;
    this.theme = initialTheme;
    this.master = new Tone.Gain(0).connect(this.output);
    document.addEventListener('visibilitychange', this.visibilityChanged);
    this.update();
  }

  setTheme(theme: SceneThemeId): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.update();
  }

  setState(enabled: boolean, active: boolean): void {
    this.enabled = enabled;
    this.active = active;
    this.update();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.updateMaster();
  }

  snapshot() {
    return {
      enabled: this.enabled,
      active: this.active,
      gain: this.isAudible() && this.current ? this.volume : 0,
      theme: this.theme,
      url: BGM_TRACK_URLS[this.theme],
      route: 'limiter-direct',
      loading: this.loading,
      preloaded: [...this.loadedThemes],
      transitioning: Tone.now() < this.transitionEndsAt,
      transitionStartedAt: this.transitionStartedAt,
      transitionEndsAt: this.transitionEndsAt,
      layers: [...this.layers].map(layer => ({ theme: layer.theme, url: BGM_TRACK_URLS[layer.theme], active: layer.active,
        playback: layer.active ? 'playing' : layer.stopsAt !== undefined && Tone.now() >= layer.stopsAt ? 'paused' : 'pausing',
        stopsAt: layer.stopsAt, gain: Number(layer.gain.gain.value.toFixed(3)) })),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.activationToken++;
    this.transitionStartedAt = 0;
    this.transitionEndsAt = 0;
    document.removeEventListener('visibilitychange', this.visibilityChanged);
    for (const layer of this.layers) {
      if (layer.cleanupTimer !== undefined) clearTimeout(layer.cleanupTimer);
      layer.player.dispose();
      layer.gain.dispose();
    }
    this.layers.clear();
    this.current = undefined;
    this.master?.dispose();
    for (const buffer of this.buffers.values()) void buffer.then(value => value.dispose()).catch(() => undefined);
    this.buffers.clear();
    this.loadedThemes.clear();
  }

  private readonly visibilityChanged = (): void => this.update();

  private isAudible(): boolean {
    return this.enabled && this.active && !document.hidden && Tone.getContext().state === 'running';
  }

  private update(): void {
    if (!this.master || this.disposed) return;
    if (!this.isAudible()) {
      this.stopPlayback();
      this.updateMaster();
      return;
    }
    this.updateMaster();
    if (this.current?.theme === this.theme && this.current.active) return;
    const token = ++this.activationToken;
    const requestedTheme = this.theme;
    this.loading = true;
    void this.loadBuffer(requestedTheme).then(buffer => {
      if (token !== this.activationToken || this.disposed || !this.isAudible() || this.theme !== requestedTheme) return;
      this.loading = false;
      this.startLayer(requestedTheme, buffer);
      for (const theme of Object.keys(BGM_TRACK_URLS) as SceneThemeId[]) {
        if (theme !== requestedTheme) void this.loadBuffer(theme).catch(() => undefined);
      }
    }).catch(() => {
      if (token === this.activationToken) this.loading = false;
    });
  }

  private loadBuffer(theme: SceneThemeId): Promise<Tone.ToneAudioBuffer> {
    let pending = this.buffers.get(theme);
    if (!pending) {
      const url = `${import.meta.env.BASE_URL}${BGM_TRACK_URLS[theme]}`;
      pending = Tone.ToneAudioBuffer.fromUrl(url).then(buffer => {
        this.loadedThemes.add(theme);
        return buffer;
      });
      this.buffers.set(theme, pending);
    }
    return pending;
  }

  private startLayer(theme: SceneThemeId, buffer: Tone.ToneAudioBuffer): void {
    if (!this.master || this.disposed) return;
    const now = Tone.now() + 0.03;
    for (const layer of [...this.layers]) {
      if (!layer.active && layer.stopsAt !== undefined && Tone.now() >= layer.stopsAt) {
        if (layer.cleanupTimer !== undefined) clearTimeout(layer.cleanupTimer);
        layer.player.dispose();
        layer.gain.dispose();
        this.layers.delete(layer);
      }
    }
    const outgoing = this.current?.active ? this.current : undefined;
    if (outgoing) this.fadeOutLayer(outgoing, now, CROSSFADE_SECONDS, true);
    for (const layer of [...this.layers]) {
      if (layer.active || layer === outgoing) continue;
      const stopAt = now + 0.12;
      this.rampLayer(layer, layer.gain.gain.getValueAtTime(now), 0, now, 0.12);
      layer.player.stop(stopAt);
      layer.stopsAt = stopAt;
      this.scheduleLayerCleanup(layer, 220);
    }
    const player = new Tone.Player({ url: buffer, loop: true, fadeIn: 0, fadeOut: 0 });
    const gain = new Tone.Gain(0).connect(this.master);
    player.connect(gain);
    const layer: BgmLayer = { theme, player, gain, active: true, playback: 'playing' };
    this.layers.add(layer);
    this.current = layer;
    player.start(now);
    this.rampLayer(layer, 0, 1, now, CROSSFADE_SECONDS);
    this.transitionStartedAt = now;
    this.transitionEndsAt = now + CROSSFADE_SECONDS;
  }

  private stopPlayback(): void {
    this.activationToken++;
    this.loading = false;
    this.transitionStartedAt = 0;
    this.transitionEndsAt = 0;
    this.current = undefined;
    const now = Tone.now() + 0.03;
    for (const layer of [...this.layers]) {
      if (!layer.active) continue;
      this.fadeOutLayer(layer, now, STOP_FADE_SECONDS);
    }
  }

  private fadeOutLayer(layer: BgmLayer, now: number, duration: number, retain = false): void {
    if (!layer.active) return;
    layer.active = false;
    layer.playback = 'pausing';
    layer.stopsAt = now + duration;
    this.rampLayer(layer, layer.gain.gain.getValueAtTime(now), 0, now, duration);
    layer.player.stop(layer.stopsAt);
    this.scheduleLayerCleanup(layer, duration * 1000 + (retain ? 6000 : 100));
  }

  private scheduleLayerCleanup(layer: BgmLayer, delay: number): void {
    if (layer.cleanupTimer !== undefined) clearTimeout(layer.cleanupTimer);
    layer.cleanupTimer = setTimeout(() => {
      if (!this.layers.delete(layer)) return;
      layer.cleanupTimer = undefined;
      layer.player.dispose();
      layer.gain.dispose();
    }, delay);
  }

  private rampLayer(layer: BgmLayer, from: number, to: number, now: number, duration: number): void {
    const start = Math.max(0, Math.min(1, from));
    const curve = Array.from({ length: 64 }, (_, index) => {
      const progress = index / 63;
      if (to === 0) return from * Math.cos(progress * Math.PI / 2);
      if (from === 0) return Math.sin(progress * Math.PI / 2);
      return from + (to - from) * progress;
    });
    layer.gain.gain.cancelAndHoldAtTime(now);
    layer.gain.gain.setValueCurveAtTime(curve, now, duration);
  }

  private updateMaster(): void {
    if (!this.master || this.disposed) return;
    const target = !document.hidden && Tone.getContext().state === 'running' ? this.volume * BGM_LEVEL : 0;
    this.master.gain.cancelScheduledValues(Tone.now());
    this.master.gain.linearRampToValueAtTime(target, Tone.now() + 0.03);
  }
}
