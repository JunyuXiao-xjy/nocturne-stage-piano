import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus, type NoteEvent } from '../src/core/events';
import { PerformanceRecorder } from '../src/core/performanceRecorder';

const note = (midi: number, time: number, source: NoteEvent['source'] = 'keyboard', velocity = 0.8): NoteEvent => ({ midi, time, source, velocity });

afterEach(() => vi.restoreAllMocks());

describe('演奏录制与电影回放', () => {
  it('录制用户音符并忽略自动播放事件', () => {
    const bus = new EventBus();
    const recorder = new PerformanceRecorder(bus);
    recorder.startRecording();
    bus.emit('noteOn', note(60, 10));
    bus.emit('noteOn', note(64, 10.2));
    bus.emit('noteOff', note(60, 10.5));
    bus.emit('noteOn', note(67, 10.6, 'autoplay'));
    vi.spyOn(performance, 'now').mockReturnValue(10_700);
    recorder.stopRecording();
    expect(recorder.snapshot()).toMatchObject({ phase: 'replaying', eventCount: 4, noteCount: 2 });
    expect(recorder.snapshot().duration).toBeCloseTo(1.9);
    recorder.dispose();
  });

  it('按原始时间与力度回放音符', () => {
    const bus = new EventBus();
    const recorder = new PerformanceRecorder(bus);
    const replayed: NoteEvent[] = [];
    bus.on('noteOn', event => replayed.push(event));
    bus.on('noteOff', event => replayed.push(event));
    recorder.startRecording();
    bus.emit('noteOn', note(60, 20, 'midi', 0.65));
    bus.emit('noteOff', note(60, 20.4));
    vi.spyOn(performance, 'now').mockReturnValue(21_000);
    recorder.stopRecording();
    replayed.length = 0;
    recorder.update(21);
    expect(replayed).toHaveLength(1);
    expect(replayed[0]).toMatchObject({ midi: 60, velocity: 0.65, source: 'autoplay' });
    recorder.update(21.5);
    expect(replayed).toHaveLength(2);
    expect(replayed[1]).toMatchObject({ midi: 60, source: 'autoplay' });
    recorder.dispose();
  });

  it('停止回放保留录音并释放全部音符', () => {
    const bus = new EventBus();
    const recorder = new PerformanceRecorder(bus);
    let panics = 0;
    bus.on('panic', () => panics++);
    recorder.startRecording();
    bus.emit('noteOn', note(60, 30));
    vi.spyOn(performance, 'now').mockReturnValue(31_000);
    recorder.stopRecording();
    recorder.stopReplay();
    expect(recorder.snapshot()).toMatchObject({ phase: 'idle', eventCount: 2, noteCount: 1 });
    expect(panics).toBe(1);
    recorder.dispose();
  });

  it('取消录制会清空数据', () => {
    const bus = new EventBus();
    const recorder = new PerformanceRecorder(bus);
    recorder.startRecording();
    bus.emit('noteOn', note(60, 40));
    recorder.cancel(true);
    expect(recorder.snapshot()).toMatchObject({ phase: 'idle', eventCount: 0, noteCount: 0, duration: 0 });
    recorder.dispose();
  });

  it('空录制不会进入回放', () => {
    const bus = new EventBus();
    const recorder = new PerformanceRecorder(bus);
    recorder.startRecording();
    recorder.stopRecording();
    expect(recorder.snapshot()).toMatchObject({ phase: 'idle', eventCount: 0, noteCount: 0 });
    recorder.dispose();
  });
});
