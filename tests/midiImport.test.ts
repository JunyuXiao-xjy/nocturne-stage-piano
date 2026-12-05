import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMidi } from '../src/core/midiImport';
import type { LibraryEntry } from '../src/core/songTypes';
import libraryJson from '../public/songs/library.json';

const library = libraryJson as LibraryEntry[];
const midiBytes = new Uint8Array([
  0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 0x60,
  0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 0x19,
  0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20,
  0, 0xc0, 0,
  0, 0x90, 0x3c, 0x40,
  0x83, 0x60, 0x80, 0x3c, 0,
  0, 0xff, 0x2f, 0,
]);
const midiBuffer = () => midiBytes.buffer.slice(midiBytes.byteOffset, midiBytes.byteOffset + midiBytes.byteLength);

describe('built-in MIDI library', () => {
  it('keeps the requested song order and configured initial BPMs', () => {
    expect(library.map(entry => entry.id)).toEqual(['hai-kuo-tian-kong', 'fa-ru-xue', 'one-last-kiss']);
    expect(library.map(entry => entry.title)).toEqual(['海阔天空（钢琴版）', '发如雪（钢琴版）', 'One Last Kiss（钢琴版）']);
    expect(library.every(entry => entry.builtin)).toBe(true);
    expect(library.map(entry => entry.initialBpm)).toEqual([87, 100, 100]);
  });

  it.each(library)('retimes built-in notes to the configured tempo for $title', entry => {
    const parsed = parseMidi(midiBuffer(), entry);
    const expectedDuration = 5 * 60 / (entry.initialBpm ?? 120);
    expect(parsed.song.builtin).toBe(true);
    expect(parsed.song.bpm).toBe(entry.initialBpm);
    expect(parsed.song.notes).toHaveLength(1);
    expect(parsed.song.notes[0].time).toBe(0);
    expect(parsed.song.notes[0].duration).toBeCloseTo(expectedDuration, 6);
    expect(parsed.song.duration).toBeCloseTo(expectedDuration, 6);
  });

  it('plays 海阔天空 at a true 87 BPM instead of its source 120 BPM', () => {
    const bytes = readFileSync(new URL('../public/songs/hai-kuo-tian-kong.mid', import.meta.url));
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const parsed = parseMidi(buffer, library[0]);
    expect(parsed.song.bpm).toBe(87);
    expect(parsed.song.notes.find(note => note.time > 0)?.time).toBeCloseTo(60 / 87, 5);
    expect(parsed.song.duration).toBeCloseTo(272.446, 2);
  });

  it('preserves source tempo and note timing for local imports', () => {
    const parsed = parseMidi(midiBuffer(), {
      id: 'local-test', title: 'Local MIDI', file: 'local', initialBpm: 100,
    });
    expect(parsed.song.builtin).toBe(false);
    expect(parsed.song.bpm).toBe(120);
    expect(parsed.song.notes[0].time).toBe(0);
    expect(parsed.song.notes[0].duration).toBeCloseTo(2.5, 6);
    expect(parsed.song.duration).toBeCloseTo(2.5, 6);
  });
});
