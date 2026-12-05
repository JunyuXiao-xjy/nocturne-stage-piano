import { describe, expect, it } from 'vitest';
import { DEFAULT_REVERB, REVERB_PRESETS, normalizeReverbMode, reverbPreset } from '../src/core/reverb';

describe('空间混响', () => {
  it('提供四种空间且默认音乐厅', () => {
    expect(REVERB_PRESETS.map(preset => preset.id)).toEqual(['studio', 'church', 'valley', 'hall']);
    expect(DEFAULT_REVERB).toBe('hall');
    expect(normalizeReverbMode(null)).toBe('hall');
  });

  it('尾音长度和湿度具有明确层次', () => {
    const studio = reverbPreset('studio');
    const hall = reverbPreset('hall');
    const valley = reverbPreset('valley');
    const church = reverbPreset('church');
    expect(studio.decay).toBeLessThan(hall.decay);
    expect(hall.decay).toBeLessThan(valley.decay);
    expect(valley.decay).toBeLessThan(church.decay);
    expect(studio.wet).toBeLessThan(hall.wet);
    expect(hall.wet).toBeLessThan(valley.wet);
    expect(valley.wet).toBeLessThan(church.wet);
  });

  it('迁移旧琴房设置到录音棚', () => {
    expect(normalizeReverbMode('room')).toBe('studio');
  });

  it('无效值回退到默认空间', () => {
    expect(normalizeReverbMode('unknown')).toBe('hall');
    expect(normalizeReverbMode(42)).toBe('hall');
  });
});
