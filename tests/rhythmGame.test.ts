import { describe, expect, it } from 'vitest';
import { EventBus, type NoteEvent } from '../src/core/events';
import { gradeFor, HOLD_THRESHOLD, isHoldNote, PERFECT_WINDOW, RhythmGame } from '../src/core/rhythmGame';
import type { SongData } from '../src/core/songTypes';

const song: SongData = {
  id: 'rhythm', title: 'Rhythm', artist: 'Local', bpm: 120, timeSignature: [4, 4],
  duration: 4, difficulty: '简单',
  notes: [
    { midi: 60, time: 1, duration: 0.2, velocity: 0.8 },
    { midi: 64, time: 2, duration: 1, velocity: 0.8 },
    { midi: 67, time: 3.5, duration: 0.2, velocity: 0.8 },
  ],
};
const note = (midi: number): NoteEvent => ({ midi, velocity: 0.8, source: 'keyboard', time: 0 });

describe('rhythm game', () => {
  it('classifies sustained notes and grades accuracy', () => {
    expect(isHoldNote({ ...song.notes[0], duration: HOLD_THRESHOLD })).toBe(true);
    expect(isHoldNote({ ...song.notes[0], duration: HOLD_THRESHOLD - 0.001 })).toBe(false);
    expect([gradeFor(100), gradeFor(95), gradeFor(85), gradeFor(70), gradeFor(69.9)]).toEqual(['S', 'S', 'A', 'B', 'C']);
    expect(PERFECT_WINDOW).toBeLessThan(0.1);
  });

  it('judges precise taps and accumulates combo and max combo', () => {
    const bus = new EventBus();
    const game = new RhythmGame(bus);
    game.start({ ...song, notes: [song.notes[0], song.notes[2]] });
    game.update(1);
    bus.emit('noteOn', note(60));
    expect(game.snapshot()).toMatchObject({ combo: 1, maxCombo: 1, perfect: 1, miss: 0, accuracy: 100 });
    game.update(1.2);
    bus.emit('noteOff', note(60));
    game.update(3.5);
    bus.emit('noteOn', note(67));
    expect(game.snapshot()).toMatchObject({ combo: 2, maxCombo: 2, perfect: 2, accuracy: 100 });
    game.dispose();
  });

  it('completes a hold only after its tail reaches the key line', () => {
    const bus = new EventBus();
    const game = new RhythmGame(bus);
    game.start({ ...song, notes: [song.notes[1]] });
    game.update(2);
    bus.emit('noteOn', note(64));
    game.update(2.8);
    expect(game.snapshot()).toMatchObject({ perfect: 0, combo: 0, judged: 0 });
    game.update(3);
    expect(game.snapshot()).toMatchObject({ perfect: 1, combo: 1, judged: 1, accuracy: 100 });
    game.dispose();
  });

  it('cuts audio and fails a hold released before its tail', () => {
    const bus = new EventBus();
    const game = new RhythmGame(bus);
    let cuts = 0;
    bus.on('noteCut', () => cuts++);
    game.start({ ...song, notes: [song.notes[1]] });
    game.update(2);
    bus.emit('noteOn', note(64));
    game.update(2.4);
    bus.emit('noteOff', note(64));
    expect(cuts).toBe(1);
    expect(game.snapshot()).toMatchObject({ perfect: 0, miss: 1, judged: 1, combo: 0, accuracy: 0, grade: 'C' });
    game.dispose();
  });

  it('resets scoring when the follow timeline seeks backward', () => {
    const bus = new EventBus();
    const game = new RhythmGame(bus);
    game.start({ ...song, notes: [song.notes[0]] });
    game.update(1);
    bus.emit('noteOn', note(60));
    expect(game.snapshot().combo).toBe(1);
    bus.emit('scoreTimeline', { song, notes: song.notes, mode: 'follow', origin: 0, offset: 0.5, speed: 1, active: true, revision: 2 });
    expect(game.snapshot()).toMatchObject({ active: true, combo: 0, judged: 0, accuracy: 100 });
    game.dispose();
  });

  it('uses the live audio clock for input between animation frames', () => {
    const bus = new EventBus();
    let clock = 1;
    const game = new RhythmGame(bus, () => clock);
    game.start({ ...song, notes: [song.notes[0]] });
    game.update(0.5);
    bus.emit('noteOn', note(60));
    expect(game.snapshot()).toMatchObject({ perfect: 1, combo: 1 });
    clock = 1.3;
    bus.emit('noteOff', note(60));
    expect(game.snapshot()).toMatchObject({ perfect: 1, miss: 0 });
    game.dispose();
  });

  it('marks unhit notes missed and resets combo immediately', () => {
    const bus = new EventBus();
    const game = new RhythmGame(bus);
    game.start({ ...song, notes: [song.notes[0], song.notes[1]] });
    game.update(1);
    bus.emit('noteOn', note(60));
    game.update(2.3);
    expect(game.snapshot()).toMatchObject({ combo: 0, miss: 1, accuracy: 50, grade: 'C' });
    game.update(4);
    game.finish();
    expect(game.snapshot()).toMatchObject({ active: false, judged: 2, miss: 1, accuracy: 50, grade: 'C' });
    game.dispose();
  });
});
