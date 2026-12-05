export type CameraFocusMode = 'dynamic' | 'deep' | 'cinematic' | 'manual';

export interface CameraFocusSettings {
  mode: CameraFocusMode;
  focusDistance: number;
  blur: number;
}

export const DEFAULT_CAMERA_FOCUS: CameraFocusSettings = {
  mode: 'dynamic',
  focusDistance: 5.5,
  blur: 0.45,
};

const MODES: CameraFocusMode[] = ['dynamic', 'deep', 'cinematic', 'manual'];

export function normalizeCameraFocus(value: unknown): CameraFocusSettings {
  if (!value || typeof value !== 'object') return { ...DEFAULT_CAMERA_FOCUS };
  const candidate = value as Partial<CameraFocusSettings>;
  const mode = MODES.includes(candidate.mode as CameraFocusMode)
    ? candidate.mode as CameraFocusMode
    : DEFAULT_CAMERA_FOCUS.mode;
  const focusDistance = typeof candidate.focusDistance === 'number' && Number.isFinite(candidate.focusDistance)
    ? Math.min(20, Math.max(1, candidate.focusDistance))
    : DEFAULT_CAMERA_FOCUS.focusDistance;
  const blur = typeof candidate.blur === 'number' && Number.isFinite(candidate.blur)
    ? Math.min(1, Math.max(0, candidate.blur))
    : DEFAULT_CAMERA_FOCUS.blur;
  return { mode, focusDistance, blur };
}
