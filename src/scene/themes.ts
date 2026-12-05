export type SceneThemeId = 'classical' | 'sunset' | 'cyberpunk';
export type ThemeTuple = [number, number, number];

export interface SceneThemeState {
  keyColor: string;
  keyIntensity: number;
  rimLeftColor: string;
  rimRightColor: string;
  rimLeftIntensity: number;
  rimRightIntensity: number;
  fillColor: string;
  fillIntensity: number;
  bounceColor: string;
  bounceIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  hemisphereSky: string;
  hemisphereGround: string;
  hemisphereIntensity: number;
  fogColor: string;
  fogDensity: number;
  floorTint: string;
  floorRoughness: number;
  floorMetalness: number;
  floorClearcoat: number;
  reflection: number;
  sunsetFloor: number;
  asphalt: number;
  groundFog: number;
  cloudSea: number;
  cloudShadowColor: string;
  cloudReflection: number;
  godRays: number;
  curtain: number;
  sunsetBackground: number;
  cyberpunkBackground: number;
  particleColorA: string;
  particleColorB: string;
  particleOpacity: number;
  particleSpeed: number;
  particleFall: number;
  particleSize: number;
  volumetricColor: string;
  volumetricDensity: number;
  bloom: number;
  warmth: number;
  saturation: number;
  exposure: number;
  keyPosition: ThemeTuple;
  keyTarget: ThemeTuple;
  sideColor: string;
  sideIntensity: number;
  sidePosition: ThemeTuple;
  sideTarget: ThemeTuple;
  sideConeAngle: number;
}

export interface SceneTheme {
  id: SceneThemeId;
  name: string;
  nameEn: string;
  state: SceneThemeState;
}

export const THEME_IDS: SceneThemeId[] = ['classical', 'sunset', 'cyberpunk'];
export const THEME_TRANSITION_MS = 1500;

export const SCENE_THEMES: Record<SceneThemeId, SceneTheme> = {
  classical: {
    id: 'classical', name: '古典剧院', nameEn: 'Classical Theater',
    state: {
      keyColor: '#ffd9a8', keyIntensity: 1.08,
      rimLeftColor: '#b7c8e2', rimRightColor: '#9db9dc', rimLeftIntensity: 72, rimRightIntensity: 88,
      fillColor: '#b9c9df', fillIntensity: 13, bounceColor: '#ffd39a', bounceIntensity: 4.5,
      ambientColor: '#d9c2ad', ambientIntensity: 0.045,
      hemisphereSky: '#c8d4e2', hemisphereGround: '#170609', hemisphereIntensity: 0.16,
      fogColor: '#080506', fogDensity: 0.006, floorTint: '#ffffff', floorRoughness: 0.68,
      floorMetalness: 0, floorClearcoat: 0.12, reflection: 0.22, sunsetFloor: 0, asphalt: 0, groundFog: 0,
      cloudSea: 0, cloudShadowColor: '#24334d', cloudReflection: 0, godRays: 1,
      curtain: 1, sunsetBackground: 0, cyberpunkBackground: 0,
      particleColorA: '#ffc774', particleColorB: '#ebf2ff', particleOpacity: 0.08,
      particleSpeed: 1, particleFall: 0, particleSize: 1,
      volumetricColor: '#ffd39a', volumetricDensity: 0.5, bloom: 0.018, warmth: 0.01,
      saturation: 1, exposure: 0, keyPosition: [0.2, 10, -0.72], keyTarget: [0.2, 1.2, -0.72],
      sideColor: '#ffd39a', sideIntensity: 0, sidePosition: [-3, 3.5, 3], sideTarget: [0, 1.2, -0.3], sideConeAngle: 0.65,
    },
  },
  sunset: {
    id: 'sunset', name: '夕阳花海', nameEn: 'Sunset Meadow',
    state: {
      keyColor: '#ffb54d', keyIntensity: 2.35,
      rimLeftColor: '#ff8a3d', rimRightColor: '#ffd27a', rimLeftIntensity: 34, rimRightIntensity: 42,
      fillColor: '#6689c9', fillIntensity: 5.5, bounceColor: '#ff9b52', bounceIntensity: 2.2,
      ambientColor: '#526b98', ambientIntensity: 0.035,
      hemisphereSky: '#3f5f91', hemisphereGround: '#0c0b14', hemisphereIntensity: 0.1,
      fogColor: '#211713', fogDensity: 0.008, floorTint: '#26321f', floorRoughness: 0.95,
      floorMetalness: 0, floorClearcoat: 0, reflection: 0, sunsetFloor: 1, asphalt: 0, groundFog: 0.32,
      cloudSea: 0.18, cloudShadowColor: '#241a29', cloudReflection: 0, godRays: 1.4,
      curtain: 0, sunsetBackground: 1, cyberpunkBackground: 0,
      particleColorA: '#ffe1a3', particleColorB: '#ff9e7d', particleOpacity: 0.16,
      particleSpeed: 0.35, particleFall: 1, particleSize: 1.15,
      volumetricColor: '#ffb24d', volumetricDensity: 1.1, bloom: 0.065, warmth: 0.16,
      saturation: 1.08, exposure: 0, keyPosition: [-8.5, 3.8, -10], keyTarget: [0, 0.9, -0.5],
      sideColor: '#ffc49a', sideIntensity: 1, sidePosition: [-3, 3.5, 3], sideTarget: [0, 1.2, -0.3], sideConeAngle: 0.65,
    },
  },
  cyberpunk: {
    id: 'cyberpunk', name: '赛博朋克', nameEn: 'Cyberpunk',
    state: {
      keyColor: '#ff4fc8', keyIntensity: 1.12,
      rimLeftColor: '#39d9ff', rimRightColor: '#7868ff', rimLeftIntensity: 96, rimRightIntensity: 108,
      fillColor: '#4bc8ff', fillIntensity: 18, bounceColor: '#f044c8', bounceIntensity: 4,
      ambientColor: '#52628e', ambientIntensity: 0.045,
      hemisphereSky: '#6177b5', hemisphereGround: '#090318', hemisphereIntensity: 0.16,
      fogColor: '#11132f', fogDensity: 0.017, floorTint: '#28303c', floorRoughness: 0.24,
      floorMetalness: 0.12, floorClearcoat: 0.95, reflection: 0.34, sunsetFloor: 0, asphalt: 1, groundFog: 0.82,
      cloudSea: 0, cloudShadowColor: '#29355f', cloudReflection: 0, godRays: 1,
      curtain: 0, sunsetBackground: 0, cyberpunkBackground: 1,
      particleColorA: '#42d9ff', particleColorB: '#a679ff', particleOpacity: 0.65,
      particleSpeed: 2.8, particleFall: 0, particleSize: 0.72,
      volumetricColor: '#647cff', volumetricDensity: 1.05, bloom: 0.095, warmth: -0.06,
      saturation: 1.16, exposure: -0.01, keyPosition: [-2.5, 8, 1.5], keyTarget: [0.2, 1.2, -0.72],
      sideColor: '#ffc49a', sideIntensity: 0, sidePosition: [-3, 3.5, 3], sideTarget: [0, 1.2, -0.3], sideConeAngle: 0.65,
    },
  },
};

export function normalizeSceneTheme(value: unknown): SceneThemeId {
  return typeof value === 'string' && THEME_IDS.includes(value as SceneThemeId) ? value as SceneThemeId : 'classical';
}

export function themeForLightingPreset(preset: string): SceneThemeId {
  return preset === 'sunset' ? 'sunset' : preset === 'cyberpunk' ? 'cyberpunk' : 'classical';
}

export function cloneThemeState(id: SceneThemeId): SceneThemeState {
  return { ...SCENE_THEMES[id].state, keyPosition: [...SCENE_THEMES[id].state.keyPosition], keyTarget: [...SCENE_THEMES[id].state.keyTarget],
    sidePosition: [...SCENE_THEMES[id].state.sidePosition], sideTarget: [...SCENE_THEMES[id].state.sideTarget] };
}
