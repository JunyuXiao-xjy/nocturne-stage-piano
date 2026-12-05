export type LightingPresetId = 'studio' | 'moonlight' | 'cyberpunk' | 'golden' | 'sunset' | 'custom';

export interface StageLightingSettings {
  preset: LightingPresetId;
  color: string;
  intensity: number;
  beamWidth: number;
}

export interface LightingPreset {
  id: Exclude<LightingPresetId, 'custom'>;
  zh: string;
  en: string;
  color: string;
  intensity: number;
  beamWidth: number;
}

export const LIGHTING_PRESETS: readonly LightingPreset[] = [
  { id: 'studio', zh: '影棚默认', en: 'Studio', color: '#ffd9a8', intensity: 1, beamWidth: 30 },
  { id: 'moonlight', zh: '静谧月色', en: 'Moonlight', color: '#8eb8ff', intensity: 0.78, beamWidth: 24 },
  { id: 'cyberpunk', zh: '赛博朋克', en: 'Cyberpunk', color: '#ff4fc8', intensity: 1.18, beamWidth: 20 },
  { id: 'golden', zh: '金色大厅', en: 'Golden Hall', color: '#ffc15a', intensity: 1.08, beamWidth: 34 },
  { id: 'sunset', zh: '夕阳斜照', en: 'Sunset', color: '#ff8a5b', intensity: 0.92, beamWidth: 38 },
];

export const DEFAULT_LIGHTING: StageLightingSettings = {
  preset: 'studio', color: '#ffd9a8', intensity: 1, beamWidth: 30,
};

const presetIds = new Set<string>(LIGHTING_PRESETS.map(preset => preset.id));

export function lightingFromPreset(id: LightingPreset['id']): StageLightingSettings {
  const preset = LIGHTING_PRESETS.find(item => item.id === id) ?? LIGHTING_PRESETS[0];
  return { preset: preset.id, color: preset.color, intensity: preset.intensity, beamWidth: preset.beamWidth };
}

export function normalizeLighting(value: unknown): StageLightingSettings {
  if (!value || typeof value !== 'object') return { ...DEFAULT_LIGHTING };
  const candidate = value as Partial<StageLightingSettings>;
  const preset = typeof candidate.preset === 'string' && (presetIds.has(candidate.preset) || candidate.preset === 'custom')
    ? candidate.preset as LightingPresetId
    : DEFAULT_LIGHTING.preset;
  const color = typeof candidate.color === 'string' && /^#[0-9a-f]{6}$/i.test(candidate.color)
    ? candidate.color.toLowerCase()
    : DEFAULT_LIGHTING.color;
  const intensity = typeof candidate.intensity === 'number' && Number.isFinite(candidate.intensity)
    ? Math.min(1.8, Math.max(0.2, candidate.intensity))
    : DEFAULT_LIGHTING.intensity;
  const beamWidth = typeof candidate.beamWidth === 'number' && Number.isFinite(candidate.beamWidth)
    ? Math.min(55, Math.max(12, candidate.beamWidth))
    : DEFAULT_LIGHTING.beamWidth;
  return { preset, color, intensity, beamWidth };
}
