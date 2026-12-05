import * as THREE from 'three';
import { cloneThemeState, THEME_TRANSITION_MS, type SceneThemeId, type SceneThemeState } from './themes';

const numberKeys = [
  'keyIntensity', 'rimLeftIntensity', 'rimRightIntensity', 'fillIntensity', 'bounceIntensity',
  'ambientIntensity', 'hemisphereIntensity', 'fogDensity', 'floorRoughness', 'floorMetalness',
  'floorClearcoat', 'reflection', 'sunsetFloor', 'asphalt', 'groundFog', 'cloudSea', 'cloudReflection', 'godRays',
  'curtain', 'sunsetBackground', 'cyberpunkBackground',
  'particleOpacity', 'particleSpeed', 'particleFall', 'particleSize', 'volumetricDensity',
  'bloom', 'warmth', 'saturation', 'exposure', 'sideIntensity', 'sideConeAngle',
] as const;
const colorKeys = [
  'keyColor', 'rimLeftColor', 'rimRightColor', 'fillColor', 'bounceColor', 'ambientColor',
  'hemisphereSky', 'hemisphereGround', 'fogColor', 'floorTint', 'particleColorA',
  'particleColorB', 'volumetricColor', 'cloudShadowColor', 'sideColor',
] as const;

function smootherStep(t: number): number { return t * t * t * (t * (t * 6 - 15) + 10); }

export class SceneThemeTransition {
  private current = cloneThemeState('classical');
  private target = cloneThemeState('classical');
  private from = cloneThemeState('classical');
  private targetId: SceneThemeId = 'classical';
  private elapsed = THEME_TRANSITION_MS;

  get state(): SceneThemeState { return this.current; }
  get id(): SceneThemeId { return this.targetId; }
  get progress(): number { return Math.min(1, this.elapsed / THEME_TRANSITION_MS); }
  get transitioning(): boolean { return this.elapsed < THEME_TRANSITION_MS; }

  retarget(id: SceneThemeId, immediate = false, keyColor?: string): void {
    const next = cloneThemeState(id);
    if (keyColor) next.keyColor = keyColor;
    if (id === this.targetId && !this.transitioning) {
      this.target = next;
      this.apply(this.current, this.target, 1);
      return;
    }
    this.from = this.copy(this.current);
    this.target = next;
    this.targetId = id;
    this.elapsed = immediate ? THEME_TRANSITION_MS : 0;
    if (immediate) this.apply(this.from, this.target, 1);
  }

  update(dt: number): SceneThemeState {
    if (!this.transitioning) return this.current;
    this.elapsed = Math.min(THEME_TRANSITION_MS, this.elapsed + dt * 1000);
    const t = smootherStep(this.progress);
    this.apply(this.from, this.target, t);
    return this.current;
  }

  snapshot(): { theme: SceneThemeId; transitioning: boolean; progress: number; durationMs: number } {
    return { theme: this.targetId, transitioning: this.transitioning, progress: this.progress, durationMs: THEME_TRANSITION_MS };
  }

  private copy(state: SceneThemeState): SceneThemeState {
    return { ...state, keyPosition: [...state.keyPosition], keyTarget: [...state.keyTarget],
      sidePosition: [...state.sidePosition], sideTarget: [...state.sideTarget] };
  }

  private apply(from: SceneThemeState, to: SceneThemeState, t: number): void {
    const state = this.current;
    for (const key of numberKeys) state[key] = THREE.MathUtils.lerp(from[key], to[key], t);
    for (const key of colorKeys) state[key] = new THREE.Color(from[key]).lerp(new THREE.Color(to[key]), t).getStyle();
    for (let i = 0; i < 3; i++) {
      state.keyPosition[i] = THREE.MathUtils.lerp(from.keyPosition[i], to.keyPosition[i], t);
      state.keyTarget[i] = THREE.MathUtils.lerp(from.keyTarget[i], to.keyTarget[i], t);
      state.sidePosition[i] = THREE.MathUtils.lerp(from.sidePosition[i], to.sidePosition[i], t);
      state.sideTarget[i] = THREE.MathUtils.lerp(from.sideTarget[i], to.sideTarget[i], t);
    }
  }
}
