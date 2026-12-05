import type { EventBus, ScoreTimeline } from '../core/events';
import { isHoldNote } from '../core/rhythmGame';
import type { SongNote } from '../core/songTypes';
import type { SceneQuality } from '../scene/quality';

const LEAD_TIME = 1.8;
const NOTE_HEIGHT = 14;
const MAX_PARTICLES = 320;

export type FlatKeyRect = { left: number; top: number; width: number; height: number; black: boolean };
export type FlatNoteGeometry = { x: number; y: number; width: number; height: number; tailTop: number; tailHeight: number; hold: boolean };
type Particle = { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number; warm: boolean };
type Impact = { midi: number; noteTime: number; audioTime: number; errorMs: number };
type VisibleSample = { midi: number; noteTime: number; x: number; y: number; width: number; height: number; black: boolean; hold: boolean };

export function timelineSongTime(timeline: ScoreTimeline | undefined, audioNow: number): number {
  if (!timeline) return 0;
  return timeline.active ? timeline.offset + Math.max(0, audioNow - timeline.origin) * timeline.speed : timeline.offset;
}

export function flatNoteGeometry(
  note: SongNote,
  songTime: number,
  speed: number,
  key: FlatKeyRect,
  laneTop: number,
  hitY: number,
): FlatNoteGeometry | null {
  const start = note.time - songTime;
  const end = start + note.duration / speed;
  const hold = isHoldNote(note);
  if (start > LEAD_TIME || (!hold && start < -0.001) || end < -0.02) return null;
  const pixelsPerSecond = (hitY - laneTop) / LEAD_TIME;
  const headBottom = hitY - start * pixelsPerSecond;
  const tailBottom = hitY - end * pixelsPerSecond;
  const width = Math.max(8, key.width * (key.black ? 0.62 : 0.78));
  const clampedHead = start <= 0 ? hitY : headBottom;
  const tailTop = Math.min(tailBottom, hitY);
  return {
    x: key.left + key.width / 2 - width / 2,
    y: clampedHead - NOTE_HEIGHT,
    width,
    height: NOTE_HEIGHT,
    tailTop,
    tailHeight: hold ? Math.max(0, clampedHead - tailTop) : 0,
    hold,
  };
}

function lowerBound(notes: SongNote[], time: number): number {
  let low = 0, high = notes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (notes[middle].time < time) low = middle + 1;
    else high = middle;
  }
  return low;
}

export class FlatFallingNotes {
  private readonly context: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;
  private readonly particles: Particle[] = [];
  private readonly recentImpacts: Impact[] = [];
  private readonly off: (() => void)[];
  private timeline?: ScoreTimeline;
  private frame = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private laneTop = 120;
  private hitY = 0;
  private layoutDirty = true;
  private visible = false;
  private disposed = false;
  private quality: SceneQuality = 'high';
  private impactCount = 0;
  private impactCursor = 0;
  private maxHoldSeconds = 0;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly keyRect: (midi: number) => FlatKeyRect | undefined,
    bus: EventBus,
    private readonly now: () => number,
  ) {
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) throw new Error('Canvas 2D is unavailable');
    this.context = context;
    this.canvas.hidden = true;
    this.resizeObserver = new ResizeObserver(() => { this.layoutDirty = true; });
    this.resizeObserver.observe(this.canvas.parentElement!);
    document.addEventListener('scroll', this.onScroll, true);
    window.addEventListener('resize', this.onResize);
    this.off = [
      bus.on('scoreTimeline', timeline => this.setTimeline(timeline)),
      bus.on('quality', quality => { this.quality = quality === 'auto' ? 'high' : quality; }),
    ];
    this.frame = requestAnimationFrame(this.tick);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.canvas.hidden = !visible;
    this.layoutDirty = true;
    if (!visible) {
      this.context.clearRect(0, 0, this.width, this.height);
      this.particles.length = 0;
      this.visibleNoteCount = this.visibleWhiteNotes = this.visibleBlackNotes = this.visibleHolds = 0;
      this.visibleSamples.length = 0;
    }
  }

  snapshot() {
    const audioNow = this.now();
    const songTime = timelineSongTime(this.timeline, audioNow);
    return {
      active: Boolean(this.timeline?.active && this.timeline.mode === 'follow' && this.visible),
      engaged: Boolean(this.timeline?.mode === 'follow' && this.visible),
      visible: this.visible,
      quality: this.quality,
      leadTime: LEAD_TIME,
      fallSpeed: (this.hitY - this.laneTop) / LEAD_TIME * (this.timeline?.speed ?? 1),
      audioTime: audioNow,
      songTime,
      laneTop: this.laneTop,
      hitY: this.hitY,
      visibleNotes: this.visibleNoteCount,
      whiteNotes: this.visibleWhiteNotes,
      blackNotes: this.visibleBlackNotes,
      holdColumns: this.visibleHolds,
      impacts: this.impactCount,
      particlesAlive: this.particles.length,
      recentImpacts: [...this.recentImpacts],
      samples: this.visibleSamples.slice(0, 24),
      renderer: 'canvas-2d',
      direction: 'vertical-down',
      reflection: false,
      trail: false,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    document.removeEventListener('scroll', this.onScroll, true);
    window.removeEventListener('resize', this.onResize);
    this.off.forEach(off => off());
    this.particles.length = 0;
  }

  private visibleNoteCount = 0;
  private visibleWhiteNotes = 0;
  private visibleBlackNotes = 0;
  private visibleHolds = 0;
  private readonly visibleSamples: VisibleSample[] = [];

  private readonly onScroll = (): void => { this.layoutDirty = true; };
  private readonly onResize = (): void => { this.layoutDirty = true; };

  private setTimeline(timeline: ScoreTimeline): void {
    const previous = this.timeline;
    const songTime = timelineSongTime(timeline, this.now());
    const restarting = !previous || previous.song !== timeline.song || previous.mode !== timeline.mode
      || Math.abs(timeline.offset - previous.offset) > 0.1 || timeline.offset < previous.offset - 0.001;
    this.timeline = timeline;
    if (restarting) {
      this.impactCursor = lowerBound(timeline.notes, songTime);
      this.maxHoldSeconds = timeline.notes.reduce((longest, note) => isHoldNote(note) ? Math.max(longest, note.duration) : longest, 0);
      this.particles.length = 0;
      this.recentImpacts.length = 0;
      this.impactCount = 0;
    }
    this.layoutDirty = true;
  }

  private readonly tick = (): void => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
    if (!this.visible || !this.canvas.parentElement) return;
    if (this.layoutDirty || !this.width || !this.height) this.resize();
    const timeline = this.timeline;
    this.context.clearRect(0, 0, this.width, this.height);
    this.visibleNoteCount = this.visibleWhiteNotes = this.visibleBlackNotes = this.visibleHolds = 0;
    this.visibleSamples.length = 0;
    if (!timeline || timeline.mode !== 'follow' || !this.hitY) return;
    const audioNow = this.now();
    const songTime = timelineSongTime(timeline, audioNow);
    if (timeline.active) {
      while (this.impactCursor < timeline.notes.length && timeline.notes[this.impactCursor].time <= songTime + 0.001) {
        this.burst(timeline.notes[this.impactCursor], timeline, audioNow);
        this.impactCursor++;
      }
    }
    this.updateParticles(songTime);
    this.drawJudgmentLine();
    this.drawNotes(timeline, songTime);
    this.drawParticles();
  };

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(0, rect.width);
    this.height = Math.max(0, rect.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const anchor = this.keyRect(60) ?? this.keyRect(48);
    if (anchor) this.hitY = Math.max(80, anchor.top - 7);
    const panel = document.querySelector<HTMLElement>('#score-panel');
    const collapsed = document.querySelector('#score-study')?.classList.contains('is-collapsed');
    const panelBottom = panel && !collapsed ? panel.getBoundingClientRect().bottom : 0;
    this.laneTop = Math.max(96, Math.min(panelBottom + 14, this.hitY - 72), this.hitY - Math.max(150, this.height * 0.48));
    this.layoutDirty = false;
  }

  private drawJudgmentLine(): void {
    const ctx = this.context;
    const gradient = ctx.createLinearGradient(0, 0, this.width, 0);
    gradient.addColorStop(0, 'rgba(121, 231, 220, 0)');
    gradient.addColorStop(0.08, 'rgba(121, 231, 220, .28)');
    gradient.addColorStop(0.5, 'rgba(182, 255, 247, .7)');
    gradient.addColorStop(0.92, 'rgba(121, 231, 220, .28)');
    gradient.addColorStop(1, 'rgba(121, 231, 220, 0)');
    ctx.save();
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1;
    ctx.shadowColor = 'rgba(121, 231, 220, .55)';
    ctx.shadowBlur = this.reducedMotion.matches ? 0 : 9;
    ctx.beginPath();
    ctx.moveTo(0, this.hitY + 0.5);
    ctx.lineTo(this.width, this.hitY + 0.5);
    ctx.stroke();
    ctx.restore();
  }

  private drawNotes(timeline: ScoreTimeline, songTime: number): void {
    const start = lowerBound(timeline.notes, songTime - Math.max(this.maxHoldSeconds / timeline.speed, 0.08));
    const end = lowerBound(timeline.notes, songTime + LEAD_TIME + 0.02);
    for (let index = start; index < end; index++) {
      const note = timeline.notes[index];
      const key = this.keyRect(note.midi);
      if (!key || key.left + key.width < 0 || key.left > this.width) continue;
      const geometry = flatNoteGeometry(note, songTime, timeline.speed, key, this.laneTop, this.hitY);
      if (!geometry) continue;
      this.visibleNoteCount++;
      if (key.black) this.visibleBlackNotes++; else this.visibleWhiteNotes++;
      if (geometry.hold) this.visibleHolds++;
      if (this.visibleSamples.length < 24) this.visibleSamples.push({
        midi: note.midi,
        noteTime: note.time,
        x: geometry.x,
        y: geometry.y,
        width: geometry.width,
        height: geometry.height,
        black: key.black,
        hold: geometry.hold,
      });
      this.drawNote(geometry, key.black);
    }
  }

  private drawNote(geometry: FlatNoteGeometry, black: boolean): void {
    const ctx = this.context;
    ctx.save();
    if (geometry.tailHeight > 0) {
      ctx.fillStyle = 'rgba(90, 224, 211, .24)';
      ctx.strokeStyle = 'rgba(151, 255, 244, .72)';
      ctx.lineWidth = 1;
      ctx.shadowColor = 'rgba(121, 231, 220, .6)';
      ctx.shadowBlur = this.reducedMotion.matches ? 0 : 10;
      ctx.beginPath();
      ctx.roundRect(geometry.x + geometry.width * 0.18, geometry.tailTop, geometry.width * 0.64, geometry.tailHeight, 4);
      ctx.fill();
      ctx.stroke();
    }
    const gradient = ctx.createLinearGradient(geometry.x, 0, geometry.x + geometry.width, 0);
    gradient.addColorStop(0, black ? 'rgba(83, 218, 205, .78)' : 'rgba(225, 255, 252, .82)');
    gradient.addColorStop(0.5, black ? 'rgba(173, 255, 247, .98)' : 'rgba(255, 255, 255, .98)');
    gradient.addColorStop(1, black ? 'rgba(83, 218, 205, .78)' : 'rgba(202, 255, 248, .82)');
    ctx.fillStyle = gradient;
    ctx.strokeStyle = black ? 'rgba(202, 255, 249, .95)' : 'rgba(255, 255, 255, .98)';
    ctx.lineWidth = 1;
    ctx.shadowColor = black ? 'rgba(89, 239, 221, .95)' : 'rgba(210, 255, 249, .95)';
    ctx.shadowBlur = this.reducedMotion.matches ? 0 : 15;
    ctx.beginPath();
    ctx.roundRect(geometry.x, geometry.y, geometry.width, geometry.height, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private burst(note: SongNote, timeline: ScoreTimeline, audioNow: number): void {
    const key = this.keyRect(note.midi);
    if (!key) return;
    const audioTime = timeline.origin + (note.time - timeline.offset) / timeline.speed;
    this.impactCount++;
    this.recentImpacts.push({ midi: note.midi, noteTime: note.time, audioTime, errorMs: (audioNow - audioTime) * 1000 });
    if (this.recentImpacts.length > 24) this.recentImpacts.shift();
    const count = this.quality === 'low' || this.reducedMotion.matches ? 5 : this.quality === 'medium' ? 10 : 16;
    for (let index = 0; index < count; index++) {
      const angle = Math.PI + Math.random() * Math.PI;
      const speed = 28 + Math.random() * 76;
      this.particles.push({
        x: key.left + key.width / 2,
        y: this.hitY - 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 12,
        born: timelineSongTime(timeline, audioNow),
        life: 0.38 + Math.random() * 0.28,
        size: 1 + Math.random() * 1.8,
        warm: note.midi % 12 === 0,
      });
    }
    if (this.particles.length > MAX_PARTICLES) this.particles.splice(0, this.particles.length - MAX_PARTICLES);
  }

  private updateParticles(songTime: number): void {
    for (let index = this.particles.length - 1; index >= 0; index--) {
      const particle = this.particles[index];
      const age = songTime - particle.born;
      if (age >= particle.life || age < 0) this.particles.splice(index, 1);
    }
  }

  private drawParticles(): void {
    const songTime = timelineSongTime(this.timeline, this.now());
    const ctx = this.context;
    ctx.save();
    ctx.shadowBlur = this.reducedMotion.matches ? 0 : 7;
    for (const particle of this.particles) {
      const age = Math.max(0, songTime - particle.born);
      const alpha = Math.max(0, 1 - age / particle.life);
      const x = particle.x + particle.vx * age;
      const y = particle.y + particle.vy * age + 95 * age * age;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.warm ? '#f3c979' : '#cafff8';
      ctx.shadowColor = ctx.fillStyle;
      ctx.beginPath();
      ctx.arc(x, y, particle.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
