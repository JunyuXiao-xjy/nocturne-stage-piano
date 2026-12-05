import * as THREE from 'three';
import type { SceneQuality } from './quality';
import type { SceneThemeState } from './themes';

type FogSnapshot = {
  visible: boolean;
  opacity: number;
  height: number;
  maxHeight: number;
  layers: number;
  puffs: number;
  drifting: boolean;
  color: string;
  secondaryColor: string;
  technique: 'raymarched';
};

type CloudSeaSnapshot = {
  visible: boolean;
  opacity: number;
  height: number;
  maxHeight: number;
  layers: number;
  horizontalLayers: number;
  verticalLayers: number;
  drifting: boolean;
  color: string;
  shadowColor: string;
  glow: number;
  technique: 'raymarched';
};

export type StageAtmosphere = {
  points: THREE.Points;
  setQuality(quality: SceneQuality): void;
  setLighting(level: number, opening: number): void;
  setComboEnergy(amount: number): void;
  setTheme(state: SceneThemeState): void;
  tick(dt: number, motion: boolean): void;
  snapshot(): { count: number; visible: boolean; time: number; rising: boolean; blending: string; falling: number; opacity: number; speed: number; behavior: string; groundFog: FogSnapshot; cloudSea: CloudSeaSnapshot };
  dispose(): void;
};

export function createStageAtmosphere(scene: THREE.Scene): StageAtmosphere {
  const count = 64;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const riseSpeeds = new Float32Array(count);
  const tints = new Float32Array(count);
  let seed = 731;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (random() - 0.5) * 11;
    positions[i * 3 + 1] = 0.35 + random() * 8.4;
    positions[i * 3 + 2] = -4.6 + random() * 8.8;
    sizes[i] = 0.55 + random() * 0.95;
    phases[i] = random() * Math.PI * 2;
    riseSpeeds[i] = 0.055 + random() * 0.085;
    tints[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aRiseSpeed', new THREE.BufferAttribute(riseSpeeds, 1));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      time: { value: 0 }, lightLevel: { value: 0 }, opening: { value: 0 }, comboEnergy: { value: 0 },
      fall: { value: 0 }, speed: { value: 1 }, particleSize: { value: 1 }, particleOpacity: { value: 0.08 },
      colorA: { value: new THREE.Color('#ffc774') }, colorB: { value: new THREE.Color('#ebf2ff') },
      beamOrigin: { value: new THREE.Vector3(0.2, 10, -0.72) },
      beamTarget: { value: new THREE.Vector3(0.2, 1.2, -0.72) },
    },
    vertexShader: /* glsl */`
      attribute float aSize;
      attribute float aPhase;
      attribute float aRiseSpeed;
      attribute float aTint;
      uniform float time;
      uniform float lightLevel;
      uniform float opening;
      uniform float comboEnergy;
      uniform float fall;
      uniform float speed;
      uniform float particleSize;
      uniform float particleOpacity;
      uniform vec3 colorA;
      uniform vec3 colorB;
      uniform vec3 beamOrigin;
      uniform vec3 beamTarget;
      varying float vAlpha;
      varying float vTint;
      void main() {
        vec3 p = position;
        float travel = (position.y - 0.35 + time * aRiseSpeed * speed * mix(1.0, -1.0, fall));
        p.y = fall > 0.5 ? 8.75 - mod(travel, 8.4) : mod(travel, 8.4) + 0.35;
        p.x += sin(time * (0.11 + fall * 0.08) + aPhase * 1.7) * 0.09;
        p.z += cos(time * 0.08 + aPhase) * 0.065;
        vec3 axis = normalize(beamTarget - beamOrigin);
        vec3 relative = p - beamOrigin;
        float along = dot(relative, axis);
        float distanceToBeam = length(p - (beamOrigin + axis * along));
        float cone = 1.0 - smoothstep(0.25, 2.6, distanceToBeam);
        float inBeam = step(0.0, along) * (1.0 - step(12.0, along));
        float twinkle = 0.82 + 0.18 * sin(time * (0.65 + aRiseSpeed) + aPhase * 2.3);
        vAlpha = lightLevel * (0.1 + cone * inBeam * 0.5) * (0.78 + opening * 0.22) * twinkle * particleOpacity * (1.0 + comboEnergy * 0.3);
        vTint = aTint;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aSize * particleSize * (82.0 / max(1.0, -mv.z)), 0.55, 5.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying float vTint;
      uniform vec3 colorA;
      uniform vec3 colorB;
      void main() {
        float radius = length(gl_PointCoord - 0.5);
        float alpha = (1.0 - smoothstep(0.06, 0.5, radius)) * vAlpha;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(mix(colorA, colorB, vTint), alpha);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'stage-ambient-motes';
  points.frustumCulled = false;
  scene.add(points);

  let quality: SceneQuality = 'high';
  let groundFogLevel = 0;
  let cloudSeaLevel = 0;
  let fogColor = '#ffb24d';
  let secondaryFogColor = '#ffe1a3';
  let cloudShadowColor = '#334b78';
  let glow = 1;
  let time = 0;
  let lightLevel = 0;
  let opening = 0;
  const api: StageAtmosphere = {
    points,
    setQuality(next) {
      quality = next;
      geometry.setDrawRange(0, next === 'high' ? count : next === 'medium' ? 32 : 16);
      points.visible = true;
    },
    setLighting(level, progress) { lightLevel = level; opening = progress; },
    setComboEnergy(value) { material.uniforms.comboEnergy.value = THREE.MathUtils.clamp(value, 0, 1); },
    setTheme(state) {
      material.uniforms.fall.value = state.particleFall;
      material.uniforms.speed.value = state.particleSpeed;
      material.uniforms.particleSize.value = state.particleSize;
      material.uniforms.particleOpacity.value = state.particleOpacity;
      material.uniforms.colorA.value.set(state.particleColorA);
      material.uniforms.colorB.value.set(state.particleColorB);
      groundFogLevel = state.groundFog;
      cloudSeaLevel = state.cloudSea;
      fogColor = state.volumetricColor;
      secondaryFogColor = state.particleColorA;
      cloudShadowColor = state.cloudShadowColor;
      glow = 2.4 + state.godRays * 0.65;
    },
    tick(dt, motion) {
      if (motion) time += dt;
      material.uniforms.time.value = time;
    },
    snapshot() {
      const visibleCount = quality === 'high' ? count : quality === 'medium' ? 32 : 16;
      const fogVisible = quality !== 'low' && groundFogLevel > 0.002;
      return { count: visibleCount, visible: points.visible, time, rising: material.uniforms.fall.value < 0.5,
        falling: material.uniforms.fall.value, blending: 'additive', opacity: material.uniforms.particleOpacity.value,
        speed: material.uniforms.speed.value, behavior: material.uniforms.fall.value > 0.5 ? 'falling' : material.uniforms.speed.value > 1.5 ? 'data' : 'dust',
        groundFog: { visible: fogVisible, opacity: groundFogLevel, height: 0, maxHeight: 1.15,
          layers: 0, puffs: 0, drifting: true, color: `#${new THREE.Color(fogColor).getHexString()}`,
          secondaryColor: `#${new THREE.Color(secondaryFogColor).getHexString()}`, technique: 'raymarched' },
        cloudSea: { visible: quality !== 'low' && cloudSeaLevel > 0.002, opacity: cloudSeaLevel,
          height: 0.16, maxHeight: 5.8, layers: 0, horizontalLayers: 0, verticalLayers: 0,
          drifting: true, color: `#${new THREE.Color(fogColor).getHexString()}`,
          shadowColor: `#${new THREE.Color(cloudShadowColor).getHexString()}`, glow, technique: 'raymarched' } };
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
  return api;
}
