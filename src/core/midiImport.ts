import { Midi } from '@tonejs/midi';
import type { SongData, SongDifficulty, SongNote } from './songTypes';
import { MAX_MIDI, MIN_MIDI } from './keyboardMap';

export interface MidiMeta {
  id: string;
  title?: string;
  artist?: string;
  arranger?: string;
  file?: string;
  builtin?: boolean;
  initialBpm?: number;
}

export interface ParsedMidi {
  song: SongData;
  outOfRange: number;
  drumsSkipped: number;
}

function difficultyFor(notes: SongNote[], duration: number): SongDifficulty {
  if (!notes.length) return '待定';
  const density = notes.length / Math.max(1, duration);
  let min = Infinity, max = -Infinity;
  for (const note of notes) { min = Math.min(min, note.midi); max = Math.max(max, note.midi); }
  const span = max - min;
  if (density >= 4 || span >= 48) return '较难';
  if (density >= 1.5 || span >= 30) return '中等';
  return '简单';
}

/** 合并所有非打击乐轨道；音高超出 C1–C8 的音只计数，不进入可弹数据。 */
export function parseMidi(buffer: ArrayBuffer, meta: MidiMeta): ParsedMidi {
  const midi = new Midi(buffer);
  const sourceBpm = midi.header.tempos[0]?.bpm ?? 120;
  const bpm = meta.builtin ? (meta.initialBpm ?? sourceBpm) : sourceBpm;
  const secondsPerTick = meta.builtin ? 60 / bpm / midi.header.ppq : undefined;
  let drumsSkipped = 0;
  let outOfRange = 0;
  const raw: SongNote[] = [];
  for (const track of midi.tracks) {
    if (track.channel === 9) { drumsSkipped += track.notes.length; continue; }
    for (const note of track.notes) {
      if (note.midi < MIN_MIDI || note.midi > MAX_MIDI) { outOfRange++; continue; }
      raw.push({
        midi: note.midi,
        time: secondsPerTick === undefined ? note.time : note.ticks * secondsPerTick,
        duration: Math.max(0.03, secondsPerTick === undefined ? note.duration : note.durationTicks * secondsPerTick),
        velocity: Math.max(0.05, Math.min(1, note.velocity)),
      });
    }
  }

  // 同一音高重叠时合并为一个更长的音，避免 Sampler 的同一音高被提前释放。
  raw.sort((a, b) => a.time - b.time || a.midi - b.midi);
  const merged: SongNote[] = [];
  const lastByMidi = new Map<number, SongNote>();
  for (const note of raw) {
    const previous = lastByMidi.get(note.midi);
    if (previous && note.time <= previous.time + previous.duration - 0.005) {
      previous.duration = Math.max(previous.duration, note.time + note.duration - previous.time);
      previous.velocity = Math.max(previous.velocity, note.velocity);
    } else {
      const copy = { ...note };
      merged.push(copy);
      lastByMidi.set(note.midi, copy);
    }
  }
  merged.sort((a, b) => a.time - b.time || a.midi - b.midi);

  const end = merged.length ? Math.max(...merged.map(note => note.time + note.duration)) : 0;
  const sourceDuration = secondsPerTick === undefined ? midi.duration : midi.durationTicks * secondsPerTick;
  const duration = Math.max(end, sourceDuration, 0.1);
  const reportedBpm = Math.round(bpm * 1000) / 1000;
  const timeSignature = midi.header.timeSignatures[0]?.timeSignature ?? [4, 4];
  return {
    song: {
      id: meta.id,
      title: meta.title || meta.id,
      artist: meta.artist || '',
      arranger: meta.arranger,
      file: meta.file,
      builtin: meta.builtin ?? false,
      bpm: reportedBpm,
      timeSignature: [timeSignature[0], timeSignature[1]],
      duration,
      notes: merged,
      difficulty: difficultyFor(merged, duration),
    },
    outOfRange,
    drumsSkipped,
  };
}
