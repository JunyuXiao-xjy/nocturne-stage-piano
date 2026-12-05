import type { EventBus, NoteEvent, RhythmGrade, RhythmJudge, RhythmSnapshot } from './events';
import type { SongData, SongNote } from './songTypes';

export const HOLD_THRESHOLD = 0.45;
export const PERFECT_WINDOW = 0.075;
export const HIT_WINDOW = 0.18;
const RELEASE_GRACE = 0.035;

type NoteState = 'pending' | 'holding' | 'perfect' | 'missed';

export function isHoldNote(note: SongNote): boolean {
  return note.duration >= HOLD_THRESHOLD;
}

export function gradeFor(accuracy: number): RhythmGrade {
  if (accuracy >= 95) return 'S';
  if (accuracy >= 85) return 'A';
  if (accuracy >= 70) return 'B';
  return 'C';
}

export class RhythmGame {
  private song?: SongData;
  private states: NoteState[] = [];
  private active = false;
  private combo = 0;
  private maxCombo = 0;
  private perfect = 0;
  private miss = 0;
  private time = 0;
  private readonly off: (() => void)[];

  constructor(private readonly bus: EventBus, private readonly clock?: () => number) {
    this.off = [
      bus.on('noteOn', event => this.noteOn(event)),
      bus.on('noteOff', event => this.noteOff(event)),
      bus.on('scoreTimeline', timeline => {
        if (this.active && timeline.mode === 'follow' && timeline.offset < this.time - 0.05) this.start(timeline.song);
      }),
      bus.on('panic', () => this.stop()),
    ];
  }

  start(song: SongData): void {
    this.song = song;
    this.states = song.notes.map(() => 'pending');
    this.active = true;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfect = 0;
    this.miss = 0;
    this.time = 0;
    this.emitSnapshot();
  }

  stop(): void {
    if (!this.active && !this.song) return;
    this.active = false;
    this.song = undefined;
    this.states = [];
    this.combo = 0;
    this.time = 0;
    this.emitSnapshot();
  }

  update(time: number): void {
    if (!this.active || !this.song) return;
    this.time = time;
    for (let index = 0; index < this.song.notes.length; index++) {
      const note = this.song.notes[index];
      const state = this.states[index];
      if (state === 'pending' && time > note.time + HIT_WINDOW) this.judge(index, false, 'head', HIT_WINDOW);
      else if (state === 'holding' && time >= note.time + note.duration - RELEASE_GRACE) this.judge(index, true, 'hold', 0);
    }
    this.emitSnapshot();
  }

  finish(): void {
    if (!this.active || !this.song) return;
    for (let index = 0; index < this.song.notes.length; index++) {
      const state = this.states[index];
      if (state === 'pending' || state === 'holding') this.judge(index, false, state === 'holding' ? 'hold' : 'head', HIT_WINDOW);
    }
    this.active = false;
    this.emitSnapshot();
  }

  snapshot(): RhythmSnapshot {
    return this.result();
  }

  dispose(): void {
    this.stop();
    this.off.forEach(off => off());
  }

  private result(): RhythmSnapshot {
    const judged = this.perfect + this.miss;
    const accuracy = judged ? this.perfect / judged * 100 : 100;
    return { active: this.active, combo: this.combo, maxCombo: this.maxCombo,
      accuracy, grade: gradeFor(accuracy), perfect: this.perfect, miss: this.miss, judged };
  }

  private noteOn(event: NoteEvent): void {
    if (!this.active || !this.song || event.source === 'autoplay') return;
    const time = this.clock?.() ?? this.time;
    const index = this.song.notes.findIndex((note, cursor) => this.states[cursor] === 'pending'
      && note.midi === event.midi && Math.abs(note.time - time) <= HIT_WINDOW);
    if (index < 0) {
      const wrong = this.song.notes.some((note, cursor) => this.states[cursor] === 'pending'
        && note.midi !== event.midi && Math.abs(note.time - time) <= HIT_WINDOW);
      if (wrong) this.breakCombo();
      return;
    }
    const error = Math.abs(this.song.notes[index].time - time);
    this.judge(index, true, 'head', error);
  }

  private noteOff(event: NoteEvent): void {
    if (!this.active || !this.song || event.source === 'autoplay') return;
    const time = this.clock?.() ?? this.time;
    for (let index = 0; index < this.song.notes.length; index++) {
      const note = this.song.notes[index];
      if (this.states[index] !== 'holding' || note.midi !== event.midi) continue;
      if (time < note.time + note.duration - RELEASE_GRACE) {
        this.bus.emit('noteCut', event);
        this.judge(index, false, 'hold', time - note.time);
      } else this.judge(index, true, 'hold', 0);
    }
  }

  private judge(index: number, correct: boolean, phase: RhythmJudge['phase'], error: number): void {
    if (!this.song || this.states[index] === 'perfect' || this.states[index] === 'missed') return;
    const note = this.song.notes[index];
    const completing = phase === 'hold' || !isHoldNote(note);
    if (correct) {
      this.states[index] = phase === 'hold' ? 'perfect' : isHoldNote(note) ? 'holding' : 'perfect';
      if (completing) {
        this.perfect++;
        this.combo++;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
      }
    } else {
      this.states[index] = 'missed';
      if (phase === 'head' || completing) this.miss++;
      this.breakCombo();
    }
    const event: RhythmJudge = { index, midi: note.midi, result: correct ? 'Perfect' : 'Miss', phase, errorMs: error * 1000 };
    this.bus.emit('rhythmJudge', event);
    if (phase === 'head') this.bus.emit('judge', { midi: note.midi, correct });
  }

  private breakCombo(): void {
    this.combo = 0;
  }

  private emitSnapshot(): void {
    this.bus.emit('rhythmSnapshot', this.result());
  }
}
