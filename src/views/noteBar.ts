import type { SongData } from '../core/songTypes';

/** 音符条：横向时间轴 + 音符块 + 暖金播放线。只负责画，不含播放逻辑。 */
export class NoteBar {
  private song?: SongData;
  private time = 0;
  private trackWidth = 0;
  private readonly observer: ResizeObserver;
  private readonly context: CanvasRenderingContext2D | null;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly scroll: HTMLElement) {
    this.context = canvas.getContext('2d');
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(scroll);
  }

  render(song: SongData): void {
    this.song = song;
    this.time = 0;
    this.trackWidth = 0;
    this.resize();
    this.draw();
  }

  update(time: number): void {
    this.time = Math.max(0, time);
    if (!this.song) return;
    const width = this.requiredWidth();
    if (width !== this.trackWidth) this.resize();
    this.draw();
    const x = this.time * this.pxPerSecond();
    const view = this.scroll.clientWidth;
    const target = Math.max(0, x - view * 0.38);
    if (Math.abs(this.scroll.scrollLeft - target) > 24) this.scroll.scrollLeft = target;
  }

  clear(): void {
    this.song = undefined;
    this.time = 0;
    this.trackWidth = 0;
    if (this.context) this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  dispose(): void {
    this.observer.disconnect();
    this.clear();
  }

  private pxPerSecond(): number { return 4; }

  private requiredWidth(): number {
    return Math.max(this.scroll.clientWidth || 720, (this.song?.duration ?? 0) * this.pxPerSecond());
  }

  private resize(): void {
    if (!this.song) return;
    const width = this.requiredWidth();
    if (!width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const height = this.scroll.clientHeight || 96;
    this.trackWidth = width;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(96 * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.context?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private draw(): void {
    const ctx = this.context;
    const song = this.song;
    if (!ctx || !song) return;
    const width = this.trackWidth || this.requiredWidth();
    if (!width) return;
    ctx.clearRect(0, 0, width, 96);
    ctx.fillStyle = 'rgba(10, 6, 6, .34)';
    ctx.fillRect(0, 0, width, 96);

    // 小节线
    const secondsPerBeat = 60 / song.bpm;
    const beatsPerMeasure = song.timeSignature[0] || 4;
    const measureSeconds = secondsPerBeat * beatsPerMeasure;
    ctx.strokeStyle = 'rgba(244, 237, 225, .10)';
    ctx.lineWidth = 1;
    for (let t = 0; t <= song.duration; t += measureSeconds) {
      const x = Math.round(t * this.pxPerSecond()) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, 90); ctx.stroke();
    }

    for (const note of song.notes) {
      const x = note.time * this.pxPerSecond();
      const w = Math.max(2, note.duration * this.pxPerSecond());
      const y = 9 + (108 - note.midi) / 84 * 72;
      const active = note.time <= this.time + 0.05 && note.time + note.duration >= this.time;
      ctx.fillStyle = active ? '#e6b566' : 'rgba(244, 237, 225, .58)';
      ctx.fillRect(x, y, w, 2.5);
    }

    const x = this.time * this.pxPerSecond();
    ctx.strokeStyle = '#e6b566';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 96); ctx.stroke();
    ctx.fillStyle = '#e6b566';
    ctx.fillRect(x - 2, 0, 4, 3);
  }
}
