import { describe, expect, it } from 'vitest';
import { SceneThemeTransition } from '../src/scene/themeTransition';
import { normalizeSceneTheme, SCENE_THEMES, themeForLightingPreset, THEME_TRANSITION_MS } from '../src/scene/themes';

describe('全场景主题', () => {
  it('提供三套完整主题与固定 1.5 秒时长', () => {
    expect(Object.keys(SCENE_THEMES)).toEqual(['classical', 'sunset', 'cyberpunk']);
    expect(THEME_TRANSITION_MS).toBe(1500);
    for (const theme of Object.values(SCENE_THEMES)) {
      expect(theme.state.fogDensity).toBeGreaterThan(0);
      expect(theme.state.keyPosition).toHaveLength(3);
      expect(theme.state.particleOpacity).toBeGreaterThan(0);
    }
  });

  it('灯光预设映射到兼容主题', () => {
    expect(themeForLightingPreset('sunset')).toBe('sunset');
    expect(themeForLightingPreset('cyberpunk')).toBe('cyberpunk');
    expect(themeForLightingPreset('studio')).toBe('classical');
    expect(themeForLightingPreset('moonlight')).toBe('classical');
    expect(themeForLightingPreset('custom')).toBe('classical');
    expect(normalizeSceneTheme('bad')).toBe('classical');
  });

  it('在 1.5 秒内从当前状态平滑完成主题切换', () => {
    const transition = new SceneThemeTransition();
    transition.retarget('sunset');
    expect(transition.transitioning).toBe(true);
    transition.update(0.75);
    expect(transition.progress).toBeCloseTo(0.5);
    expect(transition.state.curtain).toBeGreaterThan(0);
    expect(transition.state.curtain).toBeLessThan(1);
    transition.update(0.75);
    expect(transition.transitioning).toBe(false);
    expect(transition.state.curtain).toBe(0);
    expect(transition.state.sunsetBackground).toBe(1);
    expect(transition.state.sunsetFloor).toBe(1);
    expect(transition.state.groundFog).toBe(0.32);
    expect(transition.state.cloudSea).toBe(0.18);
    expect(transition.state.cloudReflection).toBe(0);
    expect(transition.state.godRays).toBe(1.4);
    expect(transition.state.sideIntensity).toBe(1);
    expect(transition.state.sidePosition).toEqual([-3, 3.5, 3]);
    expect(transition.state.sideTarget).toEqual([0, 1.2, -0.3]);
    expect(transition.state.particleFall).toBe(1);
  });

  it('中途改切从当前插值状态继续，不跳变', () => {
    const transition = new SceneThemeTransition();
    transition.retarget('sunset');
    transition.update(0.6);
    const interruptedCurtain = transition.state.curtain;
    transition.retarget('cyberpunk');
    expect(transition.state.curtain).toBe(interruptedCurtain);
    transition.update(1.5);
    expect(transition.id).toBe('cyberpunk');
    expect(transition.state.asphalt).toBe(1);
    expect(transition.state.cyberpunkBackground).toBe(1);
    expect(transition.state.reflection).toBeCloseTo(SCENE_THEMES.cyberpunk.state.reflection);
  });

  it('夕阳花海使用低角度暖光、暗绿地面与无反射花海参数', () => {
    const sunset = SCENE_THEMES.sunset.state;
    expect(sunset.keyPosition[1]).toBeLessThan(4);
    expect(sunset.keyPosition[2]).toBeLessThan(-8);
    expect(sunset.ambientIntensity).toBeLessThan(0.05);
    expect(sunset.hemisphereIntensity).toBeLessThan(0.12);
    expect(sunset.floorRoughness).toBeCloseTo(0.95);
    expect(sunset.floorMetalness).toBe(0);
    expect(sunset.floorTint).toBe('#26321f');
    expect(sunset.groundFog).toBe(0.32);
    expect(sunset.cloudSea).toBe(0.18);
    expect(sunset.cloudShadowColor).toBe('#241a29');
    expect(sunset.cloudReflection).toBe(0);
    expect(sunset.godRays).toBeGreaterThan(1.3);
    expect(sunset.sideIntensity).toBe(1);
    expect(sunset.sidePosition[0]).toBeGreaterThan(-4);
    expect(sunset.sidePosition[2]).toBe(3);
    expect(sunset.sideColor).toBe('#ffc49a');
    expect(sunset.sideConeAngle).toBeCloseTo(0.65);
    expect(SCENE_THEMES.classical.state.sideIntensity).toBe(0);
    expect(SCENE_THEMES.cyberpunk.state.sideIntensity).toBe(0);
    expect(sunset.fogColor).toBe('#211713');
  });

  it('赛博朋克使用湿柏油 PBR 与紫蓝贴地雾', () => {
    const cyberpunk = SCENE_THEMES.cyberpunk.state;
    expect(cyberpunk.floorRoughness).toBeCloseTo(0.24);
    expect(cyberpunk.floorMetalness).toBeLessThan(0.2);
    expect(cyberpunk.floorClearcoat).toBeGreaterThan(0.9);
    expect(cyberpunk.groundFog).toBeGreaterThan(0.8);
    expect(cyberpunk.volumetricColor).toBe('#647cff');
  });

  it('减少动态效果时立即抵达目标', () => {
    const transition = new SceneThemeTransition();
    transition.retarget('cyberpunk', true);
    expect(transition.transitioning).toBe(false);
    expect(transition.state.curtain).toBe(0);
    expect(transition.state.particleSpeed).toBe(SCENE_THEMES.cyberpunk.state.particleSpeed);
  });
});
