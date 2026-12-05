import { describe, expect, it } from 'vitest';
import { adaptiveQuality, detectDeviceProfile, qualityForDevice } from '../src/scene/quality';

describe('scene quality policy', () => {
  it('starts coarse-pointer and low-memory devices at low quality', () => {
    expect(detectDeviceProfile({ hardwareConcurrency: 8 }, true).initialQuality).toBe('low');
    expect(detectDeviceProfile({ deviceMemory: 4, hardwareConcurrency: 8 }).initialQuality).toBe('low');
    expect(detectDeviceProfile({ deviceMemory: 2, hardwareConcurrency: 6 }).lowPower).toBe(true);
    expect(detectDeviceProfile({ deviceMemory: 8, hardwareConcurrency: 8 }).initialQuality).toBe('high');
  });

  it('caps automatic quality on constrained devices', () => {
    const profile = detectDeviceProfile({ hardwareConcurrency: 4 });
    expect(qualityForDevice('high', profile)).toBe('low');
    expect(qualityForDevice('medium', profile)).toBe('low');
  });

  it('downgrades sustained slow frames one tier at a time', () => {
    expect(adaptiveQuality('high', 20)).toBe('high');
    expect(adaptiveQuality('high', 23)).toBe('medium');
    expect(adaptiveQuality('medium', 20)).toBe('medium');
    expect(adaptiveQuality('medium', 31)).toBe('low');
    expect(adaptiveQuality('low', 40)).toBe('low');
    expect(adaptiveQuality('high', Number.NaN)).toBe('high');
  });
});
