import { describe, expect, it } from 'vitest';
import { DEFAULT_CAMERA_FOCUS, normalizeCameraFocus, type CameraFocusSettings } from '../src/views/cameraFocus';

describe('镜头对焦设置', () => {
  it('默认使用动态跟焦', () => {
    expect(DEFAULT_CAMERA_FOCUS).toEqual({ mode: 'dynamic', focusDistance: 5.5, blur: 0.45 });
    expect(normalizeCameraFocus(null)).toEqual(DEFAULT_CAMERA_FOCUS);
    expect(normalizeCameraFocus(undefined)).toEqual(DEFAULT_CAMERA_FOCUS);
    expect(normalizeCameraFocus('dynamic')).toEqual(DEFAULT_CAMERA_FOCUS);
  });

  it('接受全部四种模式并保留有效数值', () => {
    for (const mode of ['dynamic', 'deep', 'cinematic', 'manual'] as const) {
      const settings: CameraFocusSettings = { mode, focusDistance: 8.25, blur: 0.3 };
      expect(normalizeCameraFocus(settings)).toEqual(settings);
    }
  });

  it('将无效模式回退到动态跟焦', () => {
    expect(normalizeCameraFocus({ mode: 'unknown', focusDistance: 4, blur: 0.2 })).toEqual({
      mode: 'dynamic', focusDistance: 4, blur: 0.2,
    });
  });

  it('钳制对焦距离和模糊程度，并处理非有限数值', () => {
    expect(normalizeCameraFocus({ mode: 'manual', focusDistance: -2, blur: 2 })).toEqual({
      mode: 'manual', focusDistance: 1, blur: 1,
    });
    expect(normalizeCameraFocus({ mode: 'manual', focusDistance: 99, blur: -1 })).toEqual({
      mode: 'manual', focusDistance: 20, blur: 0,
    });
    expect(normalizeCameraFocus({ mode: 'manual', focusDistance: Number.NaN, blur: Number.POSITIVE_INFINITY })).toEqual({
      mode: 'manual', focusDistance: DEFAULT_CAMERA_FOCUS.focusDistance, blur: DEFAULT_CAMERA_FOCUS.blur,
    });
  });

  it('缺失数值使用默认值且不修改输入对象', () => {
    const input = { mode: 'manual' as const };
    expect(normalizeCameraFocus(input)).toEqual({
      mode: 'manual', focusDistance: DEFAULT_CAMERA_FOCUS.focusDistance, blur: DEFAULT_CAMERA_FOCUS.blur,
    });
    expect(input).toEqual({ mode: 'manual' });
  });
});
