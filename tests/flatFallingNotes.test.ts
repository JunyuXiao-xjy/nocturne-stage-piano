import { describe, expect, it } from 'vitest';
import type { ScoreTimeline } from '../src/core/events';
import type { SongNote } from '../src/core/songTypes';
import { flatNoteGeometry, timelineSongTime, type FlatKeyRect } from '../src/views/flatFallingNotes';

const whiteKey: FlatKeyRect = { left: 100, top: 400, width: 44, height: 250, black: false };
const blackKey: FlatKeyRect = { left: 130, top: 400, width: 27, height: 158, black: true };
const note = (overrides: Partial<SongNote> = {}): SongNote => ({ midi: 60, time: 2, duration: 0.2, velocity: 0.8, ...overrides });

describe('flat falling-note geometry', () => {
  it('moves straight down at a uniform speed and aligns x with the key center', () => {
    const first = flatNoteGeometry(note(), 0.2, 1, whiteKey, 100, 400)!;
    const second = flatNoteGeometry(note(), 1.2, 1, whiteKey, 100, 400)!;
    expect(first.x + first.width / 2).toBeCloseTo(whiteKey.left + whiteKey.width / 2);
    expect(second.x).toBeCloseTo(first.x);
    expect(second.y - first.y).toBeCloseTo((400 - 100) / 1.8);
  });

  it('places the note bottom exactly on the judgment line at onset', () => {
    const geometry = flatNoteGeometry(note(), 2, 1, whiteKey, 100, 400)!;
    expect(geometry.y + geometry.height).toBeCloseTo(400);
    expect(geometry.tailHeight).toBe(0);
  });

  it('removes a tapped note after its onset', () => {
    expect(flatNoteGeometry(note(), 2.1, 1, whiteKey, 100, 400)).toBeNull();
  });

  it('keeps a hold tail vertical above the line while it shrinks', () => {
    const hold = note({ duration: 1 });
    const early = flatNoteGeometry(hold, 2.2, 1, whiteKey, 100, 400)!;
    const late = flatNoteGeometry(hold, 3, 1, whiteKey, 100, 400)!;
    expect(early.hold).toBe(true);
    expect(early.y + early.height).toBeCloseTo(400);
    expect(early.tailHeight).toBeGreaterThan(0);
    expect(late.tailHeight).toBe(0);
    expect(flatNoteGeometry(hold, 3.1, 1, whiteKey, 100, 400)).toBeNull();
  });

  it('uses narrower columns for black keys without changing their center', () => {
    const white = flatNoteGeometry(note(), 1, 1, whiteKey, 100, 400)!;
    const black = flatNoteGeometry(note({ midi: 61 }), 1, 1, blackKey, 100, 400)!;
    expect(black.width).toBeLessThan(white.width);
    expect(black.x + black.width / 2).toBeCloseTo(blackKey.left + blackKey.width / 2);
  });
});

describe('flat falling-note audio clock', () => {
  const timeline = (active: boolean, speed = 1): ScoreTimeline => ({
    song: { id: 'test', title: 'Test', artist: '', bpm: 100, timeSignature: [4, 4], duration: 10, notes: [], difficulty: '简单' },
    notes: [], mode: 'follow', origin: 10, offset: 2, speed, active, revision: 1,
  });

  it('derives song time from the audio clock while active', () => {
    expect(timelineSongTime(timeline(true), 11)).toBeCloseTo(3);
    expect(timelineSongTime(timeline(true, 1.5), 11)).toBeCloseTo(3.5);
  });

  it('freezes song time while paused', () => {
    expect(timelineSongTime(timeline(false), 12)).toBeCloseTo(2);
  });
});
