export type HandheldBreath = { x: number; y: number; z: number; roll: number };

const AMPLITUDE = { x: 0.006, y: 0.004, z: 0.003, roll: Math.PI / 1800 };

export function handheldBreath(seconds: number): HandheldBreath {
  const t = Math.max(0, seconds);
  return {
    x: (Math.sin(t * 0.73) * 0.7 + Math.sin(t * 0.19 + 1.3) * 0.3) * AMPLITUDE.x,
    y: (Math.sin(t * 0.51 + 0.4) * 0.7 + Math.sin(t * 0.17 + 2.2) * 0.3) * AMPLITUDE.y,
    z: (Math.sin(t * 0.23 + 2.1) * 0.7 + Math.sin(t * 0.41) * 0.3) * AMPLITUDE.z,
    roll: (Math.sin(t * 0.31) * 0.7 + Math.sin(t * 0.13 + 0.8) * 0.3) * AMPLITUDE.roll,
  };
}
