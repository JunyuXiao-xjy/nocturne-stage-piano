export type SceneQuality = 'high' | 'medium' | 'low';
export type QualityMode = 'auto' | 'manual';

export type DeviceProfile = {
  mobile: boolean;
  lowPower: boolean;
  constrained: boolean;
  initialQuality: SceneQuality;
};

type NavigatorHints = {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  maxTouchPoints?: number;
};

export function detectDeviceProfile(
  hints: NavigatorHints = typeof navigator === 'undefined' ? {} : navigator as NavigatorHints,
  coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
): DeviceProfile {
  const memory = hints.deviceMemory ?? 0;
  const cores = hints.hardwareConcurrency ?? 0;
  const mobile = coarsePointer || (hints.maxTouchPoints ?? 0) > 1;
  const lowPower = (memory > 0 && memory <= 4) || (cores > 0 && cores <= 4);
  const constrained = mobile || lowPower;
  return { mobile, lowPower, constrained, initialQuality: constrained ? 'low' : 'high' };
}

export function qualityForDevice(quality: SceneQuality, profile: DeviceProfile): SceneQuality {
  return profile.constrained ? 'low' : quality;
}

export function adaptiveQuality(current: SceneQuality, averageFrameMs: number): SceneQuality {
  if (!Number.isFinite(averageFrameMs) || current === 'low') return current;
  if (current === 'high' && averageFrameMs > 22) return 'medium';
  if (averageFrameMs > 30) return 'low';
  return current;
}

/** Thresholds target full shadows at ~55 fps or better, reduced effects at ~38 fps or better. */
export function chooseQuality(averageFrameMs: number): SceneQuality {
  if (!Number.isFinite(averageFrameMs) || averageFrameMs <= 18) return 'high';
  if (averageFrameMs <= 26) return 'medium';
  return 'low';
}
