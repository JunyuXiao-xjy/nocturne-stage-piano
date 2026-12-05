import { describe, expect, it } from 'vitest';
import { handheldBreath } from '../src/views/cameraBreathing';

describe('handheld camera breathing', () => {
  it('stays within a six millimetre, 0.1 degree per-axis envelope', () => {
    for (let t = 0; t < 120; t += 0.05) {
      const breath = handheldBreath(t);
      expect(Math.abs(breath.x)).toBeLessThanOrEqual(0.006001);
      expect(Math.abs(breath.y)).toBeLessThanOrEqual(0.004001);
      expect(Math.abs(breath.z)).toBeLessThanOrEqual(0.003001);
      expect(Math.abs(breath.roll)).toBeLessThanOrEqual(Math.PI / 1800 + 1e-8);
    }
  });

  it('is deterministic and clamps negative time', () => {
    expect(handheldBreath(12.5)).toEqual(handheldBreath(12.5));
    expect(handheldBreath(-1)).toEqual(handheldBreath(0));
  });
});
