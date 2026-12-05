import { describe, it, expect, vi } from 'vitest';
import { EventBus, type NoteEvent } from '../src/core/events';
import { VoiceState } from '../src/core/voiceState';
const note = (midi = 60): NoteEvent => ({ midi, velocity: 0.8, source: 'keyboard', time: 0 });
function setup() {
  const bus = new EventBus();
  const sink = { attack: vi.fn(), release: vi.fn(), panic: vi.fn() };
  const state = new VoiceState(bus, sink);
  return { bus, sink, state };
}
describe('sampler voice and sustain state', () => {
  it('attacks and releases separately, never a fixed duration', () => {
    const { bus, sink } = setup();
    bus.emit('noteOn', note());
    expect(sink.attack).toHaveBeenCalledWith(note());
    expect(sink.release).not.toHaveBeenCalled();
    bus.emit('noteOff', note());
    expect(sink.release).toHaveBeenCalledWith(60);
  });
  it('rejects A0–B0 and notes beyond C8 so they cannot reach the audio sink', () => {
    const { bus, state, sink } = setup();
    for (const midi of [21, 22, 23, 109, 124]) {
      bus.emit('noteOn', note(midi));
      bus.emit('noteOff', note(midi));
    }
    expect(state.held.size).toBe(0);
    expect(state.deferred.size).toBe(0);
    expect(sink.attack).not.toHaveBeenCalled();
    expect(sink.release).not.toHaveBeenCalled();
  });
  it('supports six notes in a chord', () => {
    const { bus, state, sink } = setup();
    [48, 52, 55, 60, 64, 67].forEach(midi => bus.emit('noteOn', note(midi)));
    expect(state.held.size).toBe(6);
    expect(sink.attack).toHaveBeenCalledTimes(6);
  });
  it('defers release only while sustain is down', () => {
    const { bus, state, sink } = setup();
    bus.emit('sustain', true);
    bus.emit('noteOn', note());
    bus.emit('noteOff', note());
    expect(state.held.size).toBe(0);
    expect(state.deferred.has(60)).toBe(true);
    expect(sink.release).not.toHaveBeenCalled();
    bus.emit('sustain', false);
    expect(sink.release).toHaveBeenCalledWith(60);
    expect(state.deferred.size).toBe(0);
  });
  it('rearticulates an already sustained pitch without accumulating old attacks', () => {
    const { bus, state, sink } = setup();
    bus.emit('sustain', true);
    bus.emit('noteOn', note()); bus.emit('noteOff', note()); bus.emit('noteOn', note());
    expect(state.deferred.size).toBe(0);
    expect(state.held.has(60)).toBe(true);
    expect(sink.release).toHaveBeenCalledTimes(1);
    bus.emit('sustain', false);
    expect(sink.release).toHaveBeenCalledTimes(1);
  });
  it('force-cuts a held or deferred pitch despite sustain', () => {
    const { bus, state, sink } = setup();
    bus.emit('sustain', true);
    bus.emit('noteOn', note());
    bus.emit('noteCut', note());
    expect(state.held.size).toBe(0);
    expect(sink.release).toHaveBeenCalledWith(60);
    bus.emit('noteOn', note()); bus.emit('noteOff', note());
    bus.emit('noteCut', note());
    expect(state.deferred.size).toBe(0);
    expect(sink.release).toHaveBeenCalledTimes(2);
  });
  it('panic resets held and deferred voices and pedal', () => {
    const { bus, state, sink } = setup();
    bus.emit('sustain', true);
    bus.emit('noteOn', note()); bus.emit('noteOff', note()); bus.emit('noteOn', note(64));
    bus.emit('panic', undefined);
    expect(state.held.size + state.deferred.size).toBe(0);
    expect(state.sustain).toBe(false);
    expect(sink.panic).toHaveBeenCalledTimes(1);
  });
});
