import type { EventBus, NoteEvent } from './events';
import type { SongData, SongNote } from './songTypes';

export type PlayerState = 'idle' | 'playing' | 'paused' | 'following' | 'complete';
const AUDIO_LOOKAHEAD = 0.025;

/** 乐曲播放器：只通过事件总线发音符、运输、目标和音频时间轴。 */
export class SongPlayer {
  private song?: SongData;
  private state: PlayerState = 'idle';
  private speed = 1;
  private time = 0;
  private baseTime = 0;
  private startedAt = 0;
  private next = 0;
  private raf = 0;
  private expected = new Set<number>();
  private expectedNext = 0;
  private expectedStart = 0;
  private active = new Map<number, SongNote>();
  private timelineRevision = 0;
  private followResume = false;
  private readonly off: (() => void)[];

  constructor(private readonly bus: EventBus, private readonly clock: () => number = () => performance.now() / 1000) {
    this.off = [bus.on('noteOn', event => this.handleNote(event))];
  }

  load(song: SongData): void {
    this.stop();
    this.song = song;
    this.speed = 1;
    this.time = 0;
    this.bus.emit('songLoaded', { id: song.id, title: song.title, bpm: song.bpm });
  }

  get current(): SongData | undefined { return this.song; }
  get following(): boolean { return this.state === 'following' || (this.state === 'paused' && this.followResume); }
  get playing(): boolean { return this.state === 'playing' || this.state === 'following'; }

  play(): void {
    if (!this.song || this.playing) return;
    const resuming = this.state === 'paused';
    if (this.time >= this.song.duration - 0.05) this.time = 0;
    this.beginPlayback(this.followResume ? 'following' : 'playing', resuming);
  }

  pause(): void {
    if (this.state !== 'playing' && this.state !== 'following') return;
    this.time = this.currentTime();
    this.cancelLoop();
    this.releaseActive();
    this.state = 'paused';
    this.emitTimeline();
    this.emitTransport();
  }

  stop(): void {
    this.cancelLoop();
    this.releaseActive();
    this.expected.clear();
    this.state = 'idle';
    this.followResume = false;
    this.time = 0;
    this.next = 0;
    this.emitTimeline();
    this.emitTransport();
    this.bus.emit('expect', []);
  }

  /** 定时跟弹与示范共用音频时钟；用户输入只判定，不阻塞时间轴。 */
  startFollow(): void {
    if (!this.song) return;
    this.cancelLoop();
    this.releaseActive();
    this.time = 0;
    this.next = 0;
    this.beginPlayback('following');
  }

  seekMeasure(delta: number): void {
    if (!this.song) return;
    const beatsPerMeasure = this.song.timeSignature[0] || 4;
    const secondsPerBeat = 60 / this.song.bpm;
    const currentBeat = this.time / secondsPerBeat;
    const measure = Math.floor(currentBeat / beatsPerMeasure + 1e-6) + delta;
    const target = Math.max(0, Math.min(this.song.duration, measure * beatsPerMeasure * secondsPerBeat));
    this.seekTo(target);
  }

  setBpm(bpm: number): void {
    if (!this.song || !Number.isFinite(bpm)) return;
    const min = Math.ceil(this.song.bpm * 0.5 - 1e-6);
    const max = Math.max(min, Math.floor(this.song.bpm * 1.5 + 1e-6));
    const nextBpm = Math.max(min, Math.min(max, Math.round(bpm)));
    const next = nextBpm / this.song.bpm;
    if (Math.abs(next - this.speed) < 1e-9) return;
    if (this.state === 'playing' || this.state === 'following') this.time = this.currentTime();
    this.speed = next;
    if (this.state === 'playing' || this.state === 'following') this.restartClock();
    this.emitTransport();
  }

  restart(): void {
    if (!this.song) return;
    if (this.state === 'following') this.startFollow();
    else { this.time = 0; this.state = 'idle'; this.play(); }
  }

  snapshot() {
    const time = this.currentTime();
    return {
      songId: this.song?.id ?? null,
      title: this.song?.title ?? null,
      noteCount: this.song?.notes.length ?? 0,
      state: this.state,
      time,
      beat: this.song ? time / (60 / this.song.bpm) : 0,
      duration: this.song?.duration ?? 0,
      speed: this.speed,
      bpm: this.song ? this.song.bpm * this.speed : null,
      following: this.following,
      expected: [...this.expected],
      active: this.active.size,
      next: this.next,
    };
  }

  dispose(): void {
    this.stop();
    this.off.forEach(off => off());
    this.song = undefined;
  }

  private beginPlayback(state: 'playing' | 'following', resuming = false): void {
    if (!this.song) return;
    this.state = state;
    this.followResume = state === 'following';
    if (!resuming) this.next = this.lowerBound(this.time);
    if (state === 'following') this.setFollowGroup(resuming ? this.expectedStart : 0);
    else {
      this.expected.clear();
      this.bus.emit('expect', []);
    }
    this.restartClock();
    this.emitTransport();
    this.loop();
  }

  private restartClock(): void {
    this.baseTime = this.time;
    this.startedAt = this.clock() + AUDIO_LOOKAHEAD;
    this.emitTimeline();
    if (!this.raf) this.raf = requestAnimationFrame(this.loop);
  }

  seekTo(target: number): void {
    if (!this.song) return;
    const running = this.state === 'playing' || this.state === 'following';
    const following = this.state === 'following';
    this.cancelLoop();
    this.releaseActive();
    this.time = Math.max(0, Math.min(this.song.duration, target));
    this.next = this.lowerBound(this.time);
    this.expected.clear();
    this.bus.emit('expect', []);
    if (following) this.setFollowGroup(this.next);
    if (running) this.restartClock();
    else this.emitTimeline();
    this.emitTransport();
  }

  private setFollowGroup(index: number): void {
    if (!this.song) return;
    const notes = this.song.notes;
    if (index >= notes.length) {
      this.expected.clear();
      this.expectedNext = notes.length;
      this.bus.emit('expect', []);
      return;
    }
    const start = notes[index].time;
    this.expectedStart = index;
    const group: SongNote[] = [];
    let cursor = index;
    while (cursor < notes.length && Math.abs(notes[cursor].time - start) < 0.02) {
      group.push(notes[cursor]);
      cursor++;
    }
    this.expected = new Set(group.map(note => note.midi));
    this.expectedNext = cursor;
    this.bus.emit('expect', [...this.expected]);
  }

  private handleNote(event: NoteEvent): void {
    if (this.state !== 'following' || event.source === 'autoplay' || !this.expected.size) return;
    const correct = this.expected.delete(event.midi);
    this.bus.emit('judge', { midi: event.midi, correct });
  }

  private loop = (): void => {
    this.raf = 0;
    if ((this.state !== 'playing' && this.state !== 'following') || !this.song) return;
    const current = this.currentTime();
    this.time = Math.min(this.song.duration, current);
    if (this.state === 'following') {
      while (this.expectedNext < this.song.notes.length && this.song.notes[this.expectedNext].time <= this.time + 0.001) {
        this.setFollowGroup(this.expectedNext);
      }
    }
    for (const [index, note] of this.active) {
      if (note.time + note.duration <= this.time + 0.005) this.releaseNote(index);
    }
    while (this.next < this.song.notes.length && this.song.notes[this.next].time <= this.time + AUDIO_LOOKAHEAD * this.speed + 0.001) {
      this.startNote(this.next, this.song.notes[this.next]);
      this.next++;
    }
    this.emitTransport('play');
    if (this.time >= this.song.duration - 0.01 && this.active.size === 0) {
      const mode = this.state === 'following' ? 'follow' : 'demo';
      this.state = 'complete';
      this.expected.clear();
      this.bus.emit('expect', []);
      this.emitTimeline();
      this.emitTransport('stop');
      this.bus.emit('songComplete', { mode });
      return;
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private startNote(index: number, note: SongNote): void {
    // 预调度会让同音高的前后音符短暂重叠；先结束旧声部，避免发声器按音高去重而吞掉新音符。
    for (const [activeIndex, activeNote] of this.active) {
      if (activeNote.midi === note.midi) this.releaseNote(activeIndex);
    }
    this.active.set(index, note);
    this.bus.emit('noteOn', {
      midi: note.midi,
      velocity: note.velocity,
      source: 'autoplay',
      time: performance.now() / 1000,
      audioTime: this.startedAt + (note.time - this.baseTime) / this.speed,
    });
  }

  private releaseNote(index: number): void {
    const note = this.active.get(index);
    if (!note) return;
    this.active.delete(index);
    this.bus.emit('noteOff', {
      midi: note.midi,
      velocity: 0,
      source: 'autoplay',
      time: performance.now() / 1000,
    });
  }

  private releaseActive(): void {
    for (const index of [...this.active.keys()]) this.releaseNote(index);
  }

  private cancelLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private currentTime(): number {
    if (this.state !== 'playing' && this.state !== 'following') return this.time;
    return Math.min(this.song?.duration ?? 0, this.baseTime + Math.max(0, this.clock() - this.startedAt) * this.speed);
  }

  private lowerBound(time: number): number {
    const notes = this.song?.notes ?? [];
    let low = 0, high = notes.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (notes[middle].time < time - 0.01) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  private emitTimeline(): void {
    if (!this.song) return;
    this.bus.emit('scoreTimeline', {
      song: this.song, notes: this.song.notes,
      mode: this.following ? 'follow' : 'demo',
      origin: this.startedAt, offset: this.baseTime, speed: this.speed,
      active: this.state === 'playing' || this.state === 'following',
      revision: ++this.timelineRevision,
    });
  }

  private emitTransport(state: 'play' | 'pause' | 'stop' = this.state === 'playing' || this.state === 'following' ? 'play' : this.state === 'paused' ? 'pause' : 'stop'): void {
    const beat = this.song ? this.time / (60 / this.song.bpm) : 0;
    this.bus.emit('transport', { state, beat });
  }
}
