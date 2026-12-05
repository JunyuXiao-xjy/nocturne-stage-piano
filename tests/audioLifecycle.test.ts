import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/events';

const tone = vi.hoisted(() => {
  const instances: Record<string, { dispose: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; toDestination: ReturnType<typeof vi.fn>; gain: { value: number; rampTo: ReturnType<typeof vi.fn> } }> = {};
  const contexts: Context[] = [];
  let convolverCount = 0;
  let failConvolverAt = 0;
  class Node {
    dispose = vi.fn();
    connect = vi.fn(() => this);
    toDestination = vi.fn(() => this);
    gain = { value: 0, rampTo: vi.fn() };
    triggerAttack = vi.fn();
    triggerRelease = vi.fn();
    constructor(kind: string) {
      const nodeKind = this.constructor.name;
      if (nodeKind === 'Convolver' && ++convolverCount === failConvolverAt) throw new Error('convolver failed');
      instances[kind] = this;
    }
  }
  class Context {
    state = 'running';
    rawContext = {};
    currentTime = 0;
    lookAhead = 0.005;
    decodeAudioData = vi.fn(async () => ({}));
    close = vi.fn(async () => { this.state = 'closed'; });
    now = vi.fn(() => 0);
    resume = vi.fn(async () => {});
    constructor() { contexts.push(this); }
  }
  return {
    instances,
    contexts,
    Context,
    Sampler: class extends Node { loaded = true; constructor() { super('Sampler'); } },
    Gain: class extends Node { constructor() { super('Gain'); } },
    Limiter: class extends Node { constructor() { super('Limiter'); } },
    Convolver: class extends Node { constructor() { super('Convolver'); } },
    Analyser: class extends Node { getValue = () => new Float32Array(1024); constructor() { super('Analyser'); } },
    setContext: vi.fn(),
    start: vi.fn(async () => {}),
    now: vi.fn(() => 0),
    getContext: vi.fn(() => ({ state: 'running' })),
    resetFailure() { convolverCount = 0; failConvolverAt = 0; },
    failSecondConvolver() { convolverCount = 0; failConvolverAt = 2; },
  };
});

vi.mock('tone', () => tone);
vi.mock('../src/core/sampleMap', () => ({ sampleMap: { C4: 'C4.mp3' } }));
vi.mock('../src/core/backgroundMusic', () => ({ BackgroundMusic: class { dispose = vi.fn(); start = vi.fn(); setVolume = vi.fn(); setState = vi.fn(); snapshot = () => ({}); } }));
vi.mock('../src/core/reverb', () => ({
  REVERB_PRESETS: [{ id: 'hall' }, { id: 'room' }],
  createReverbImpulse: vi.fn(() => ({})),
  normalizeReverbMode: vi.fn(() => 'hall'),
  reverbPreset: vi.fn(() => ({ wet: 0.2 })),
}));

import { AudioEngine } from '../src/core/audio';

describe('audio resource lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(tone.instances)) delete tone.instances[key];
    tone.contexts.length = 0;
    tone.resetFailure();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ArrayBuffer(8))));
  });

  it('releases every node and closes the context after partial initialization fails', async () => {
    tone.failSecondConvolver();
    const audio = new AudioEngine(new EventBus());
    await expect(audio.initialize()).rejects.toThrow('convolver failed');
    for (const kind of ['Sampler', 'Gain', 'Limiter', 'Convolver']) expect(tone.instances[kind].dispose).toHaveBeenCalledOnce();
    expect(tone.contexts[0].close).toHaveBeenCalledOnce();
    expect(audio.snapshot()).toMatchObject({ ready: false, context: 'none' });
    await audio.initialize();
    expect(audio.snapshot()).toMatchObject({ ready: true, loaded: 1, context: 'running' });
    audio.dispose();
    audio.dispose();
    expect(tone.contexts[1].close).toHaveBeenCalledOnce();
  });

  it('emits noteAttack once per actual attack, including asynchronous context resume', async () => {
    const bus = new EventBus();
    const attacks = vi.fn();
    bus.on('noteAttack', attacks);
    const audio = new AudioEngine(bus);
    await audio.initialize();
    const event = { midi: 60, velocity: 0.8, source: 'keyboard' as const, time: 0 };
    bus.emit('noteOn', event);
    bus.emit('noteOn', event);
    expect(attacks).toHaveBeenCalledOnce();
    expect(attacks.mock.calls[0][0]).toMatchObject({ midi: 60, audioTime: 0 });
    bus.emit('noteOff', event);
    const context = tone.contexts[0];
    context.state = 'suspended';
    let resume!: () => void;
    context.resume.mockImplementationOnce(() => new Promise<void>(resolve => { resume = () => { context.state = 'running'; resolve(); }; }));
    bus.emit('noteOn', { ...event, midi: 64 });
    expect(attacks).toHaveBeenCalledOnce();
    resume();
    await Promise.resolve();
    expect(attacks).toHaveBeenCalledTimes(2);
    audio.dispose();
  });

  it('aborts pending loads and never creates audio nodes after disposal', async () => {
    let resolveFetch!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { resolveFetch = resolve; })));
    const audio = new AudioEngine(new EventBus());
    const loading = audio.initialize();
    await Promise.resolve();
    audio.dispose();
    resolveFetch(new Response(new ArrayBuffer(8)));
    await loading.catch(() => undefined);
    expect(tone.instances.Sampler).toBeUndefined();
    expect(tone.instances.Gain).toBeUndefined();
    await expect(audio.initialize()).rejects.toThrow('已释放');
  });
});
