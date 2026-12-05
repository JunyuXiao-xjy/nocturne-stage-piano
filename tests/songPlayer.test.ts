import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus, type NoteEvent, type ScoreTimeline } from '../src/core/events';
import { SongPlayer } from '../src/core/songPlayer';
import { VoiceState } from '../src/core/voiceState';
import type { SongData } from '../src/core/songTypes';

const song: SongData = {
  id: 'timing-test', title: 'Timing', artist: 'Local', bpm: 120,
  timeSignature: [4, 4], duration: 4, difficulty: '简单',
  notes: [
    { midi: 60, time: 0, duration: 0.2, velocity: 0.8 },
    { midi: 64, time: 0, duration: 0.2, velocity: 0.8 },
    { midi: 67, time: 1, duration: 0.2, velocity: 0.8 },
  ],
};

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  }));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const bus = new EventBus();
  let now = 100;
  const player = new SongPlayer(bus, () => now);
  const attacks: NoteEvent[] = [];
  const timelines: ScoreTimeline[] = [];
  const events: string[] = [];
  bus.on('noteOn', event => {
    events.push(`on:${event.midi}`);
    if (event.source === 'autoplay') attacks.push(event);
  });
  bus.on('noteOff', event => events.push(`off:${event.midi}`));
  bus.on('scoreTimeline', timeline => timelines.push(timeline));
  player.load(song);
  return { bus, player, attacks, timelines, events, advance: (seconds: number) => { now += seconds; }, frame: () => frames.shift()?.(0) };
}

describe('audio-clocked song player', () => {
  it('schedules follow attacks and falling visuals from the same origin', () => {
    const { player, attacks, timelines } = setup();
    player.startFollow();
    expect(player.snapshot().state).toBe('following');
    expect(attacks.map(event => event.midi)).toEqual([60, 64]);
    expect(attacks[0].audioTime).toBeCloseTo(100.025, 6);
    expect(timelines.at(-1)).toMatchObject({ mode: 'follow', origin: 100.025, offset: 0, speed: 1, active: true });
  });

  it('releases an ending pitch before retriggering it at the same timestamp', () => {
    const { bus, player, events, advance, frame } = setup();
    const sink = { attack: vi.fn(), release: vi.fn(), panic: vi.fn() };
    const voices = new VoiceState(bus, sink);
    player.load({
      ...song,
      notes: [
        { midi: 60, time: 0, duration: 0.1, velocity: 0.8 },
        { midi: 60, time: 0.1, duration: 0.2, velocity: 0.8 },
      ],
    });
    player.play();
    advance(0.125);
    frame();
    expect(events).toEqual(['on:60', 'off:60', 'on:60']);
    expect(sink.attack).toHaveBeenCalledTimes(2);
    expect(sink.release).toHaveBeenCalledTimes(1);
    voices.dispose();
  });

  it('attacks every note when a coarse frame crosses several zero-gap notes', () => {
    const { bus, player, advance, frame } = setup();
    const sink = { attack: vi.fn(), release: vi.fn(), panic: vi.fn() };
    const voices = new VoiceState(bus, sink);
    player.load({
      ...song,
      notes: [0, 0.03, 0.06].map(time => ({ midi: 64, time, duration: 0.03, velocity: 0.8 })),
    });
    player.play();
    advance(0.125);
    frame();
    expect(sink.attack).toHaveBeenCalledTimes(3);
    expect(player.snapshot().next).toBe(3);
    voices.dispose();
  });

  it('freezes on pause and resumes without replaying earlier notes or resetting targets', () => {
    const { bus, player, attacks, timelines, advance } = setup();
    const targets: number[][] = [];
    bus.on('expect', expected => targets.push(expected));
    player.startFollow();
    advance(0.5);
    player.pause();
    const paused = player.snapshot();
    expect(paused.state).toBe('paused');
    expect(paused.following).toBe(true);
    expect(paused.time).toBeCloseTo(0.475, 5);
    expect(targets.at(-1)).toEqual([60, 64]);
    advance(2);
    expect(player.snapshot().time).toBeCloseTo(paused.time, 5);
    player.play();
    expect(player.snapshot().state).toBe('following');
    expect(player.snapshot().time).toBeCloseTo(0.475, 5);
    expect(attacks).toHaveLength(2);
    expect(targets.at(-1)).toEqual([60, 64]);
    expect(timelines.at(-1)?.mode).toBe('follow');
    expect(timelines.at(-1)?.offset).toBeCloseTo(0.475, 6);
    expect(timelines.at(-1)?.active).toBe(true);
  });
});
