import { describe, expect, it } from 'vitest';
import { DEFAULT_LIGHTING, LIGHTING_PRESETS, lightingFromPreset, normalizeLighting } from '../src/scene/lighting';

describe('互动舞台灯光', () => {
  it('提供五种可实时应用的预设', () => {
    expect(LIGHTING_PRESETS.map(preset => preset.id)).toEqual(['studio', 'moonlight', 'cyberpunk', 'golden', 'sunset']);
    expect(normalizeLighting(null)).toEqual(DEFAULT_LIGHTING);
  });

  it('预设生成独立且有效的设置', () => {
    for (const preset of LIGHTING_PRESETS) {
      expect(lightingFromPreset(preset.id)).toEqual({
        preset: preset.id, color: preset.color, intensity: preset.intensity, beamWidth: preset.beamWidth,
      });
    }
    expect(lightingFromPreset('studio')).not.toBe(DEFAULT_LIGHTING);
  });

  it('接受自定义颜色并统一为小写', () => {
    expect(normalizeLighting({ preset: 'custom', color: '#FF4FC8', intensity: 1.2, beamWidth: 25 })).toEqual({
      preset: 'custom', color: '#ff4fc8', intensity: 1.2, beamWidth: 25,
    });
  });

  it('拒绝无效颜色、预设和非有限数值', () => {
    expect(normalizeLighting({ preset: 'bad', color: 'red', intensity: Number.NaN, beamWidth: Number.POSITIVE_INFINITY })).toEqual(DEFAULT_LIGHTING);
  });

  it('钳制灯光强度与光束宽度', () => {
    expect(normalizeLighting({ preset: 'custom', color: '#8eb8ff', intensity: 9, beamWidth: 2 })).toEqual({
      preset: 'custom', color: '#8eb8ff', intensity: 1.8, beamWidth: 12,
    });
    expect(normalizeLighting({ preset: 'custom', color: '#8eb8ff', intensity: 0, beamWidth: 90 })).toEqual({
      preset: 'custom', color: '#8eb8ff', intensity: 0.2, beamWidth: 55,
    });
  });

  it('不修改调用方传入的对象', () => {
    const input = { preset: 'custom' as const, color: '#123456', intensity: 0.8, beamWidth: 40 };
    const result = normalizeLighting(input);
    result.intensity = 1.5;
    expect(input.intensity).toBe(0.8);
  });
});
