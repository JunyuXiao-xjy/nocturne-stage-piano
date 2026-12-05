export type ReverbMode = 'studio' | 'church' | 'valley' | 'hall';

export interface ReverbPreset {
  id: ReverbMode;
  zh: string;
  en: string;
  decay: number;
  preDelay: number;
  wet: number;
  diffusion: number;
  reflections: number;
}

export const REVERB_PRESETS: readonly ReverbPreset[] = [
  { id: 'studio', zh: '录音棚', en: 'Studio', decay: 0.55, preDelay: 0.004, wet: 0.08, diffusion: 0.35, reflections: 3 },
  { id: 'church', zh: '大教堂', en: 'Grand Church', decay: 4.6, preDelay: 0.028, wet: 0.34, diffusion: 0.8, reflections: 7 },
  { id: 'valley', zh: '空旷山谷', en: 'Open Valley', decay: 3.4, preDelay: 0.065, wet: 0.28, diffusion: 0.65, reflections: 5 },
  { id: 'hall', zh: '音乐厅', en: 'Concert Hall', decay: 2.8, preDelay: 0.018, wet: 0.22, diffusion: 0.72, reflections: 6 },
];

export const DEFAULT_REVERB: ReverbMode = 'hall';

export function reverbPreset(mode: ReverbMode): ReverbPreset {
  return REVERB_PRESETS.find(preset => preset.id === mode) ?? REVERB_PRESETS.find(preset => preset.id === DEFAULT_REVERB)!;
}

export function normalizeReverbMode(value: unknown): ReverbMode {
  if (value === 'room') return 'studio';
  return REVERB_PRESETS.some(preset => preset.id === value) ? value as ReverbMode : DEFAULT_REVERB;
}

export function createReverbImpulse(context: BaseAudioContext, mode: ReverbMode): AudioBuffer {
  const preset = reverbPreset(mode);
  const sampleRate = context.sampleRate;
  const duration = preset.decay + preset.preDelay + 0.12;
  const impulse = context.createBuffer(2, Math.ceil(sampleRate * duration), sampleRate);
  let seed = 0x6d2b79f5 ^ [...mode].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const random = (): number => {
    seed = Math.imul(seed ^ seed >>> 15, 1 | seed);
    seed ^= seed + Math.imul(seed ^ seed >>> 7, 61 | seed);
    return ((seed ^ seed >>> 14) >>> 0) / 4294967296;
  };
  for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
    const data = impulse.getChannelData(channel);
    const preDelaySamples = Math.floor(preset.preDelay * sampleRate);
    let smoothed = 0;
    for (let index = 0; index < data.length; index++) {
      if (index < preDelaySamples) continue;
      const elapsed = (index - preDelaySamples) / sampleRate;
      const attack = Math.min(1, elapsed / 0.008);
      const envelope = attack * Math.exp(-6.9 * elapsed / preset.decay);
      const noise = random() * 2 - 1;
      smoothed += (noise - smoothed) * preset.diffusion;
      data[index] = smoothed * envelope * 0.42;
    }
    for (let reflection = 0; reflection < preset.reflections; reflection++) {
      const delay = preset.preDelay + 0.009 + reflection * (0.011 + preset.diffusion * 0.008) + random() * 0.006;
      const index = Math.floor(delay * sampleRate);
      if (index >= data.length) continue;
      const gain = (0.32 - reflection * 0.025) * (0.65 + random() * 0.35);
      data[index] += gain * (channel === 0 ? 1 : -1);
    }
  }
  return impulse;
}
