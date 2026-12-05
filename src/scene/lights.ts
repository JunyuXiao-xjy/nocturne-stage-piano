import * as THREE from 'three';
import type { SceneQuality } from './quality';
import type { StageFloor } from './floor';
import { DEFAULT_LIGHTING, type LightingPresetId, type StageLightingSettings } from './lighting';
import { cloneThemeState, type SceneThemeState } from './themes';

type LightSnapshot = {
  intensity: number; angle: number; penumbra: number; focused: boolean; beamVisible: boolean;
  poolOpacity: number; opening: number; ambientIntensity: number; hemisphereIntensity: number; cinematic: number;
  rimLeftIntensity: number; rimRightIntensity: number; rimLeftColor: string; rimRightColor: string;
  rimLeftPosition: [number, number, number]; rimRightPosition: [number, number, number];
  keyPosition: [number, number, number]; keyTarget: [number, number, number];
  sideIntensity: number; sideColor: string; sidePosition: [number, number, number]; sideTarget: [number, number, number]; sideAngle: number;
  sideBeamsVisible: number;
  fillLeftIntensity: number; fillRightIntensity: number; fillLeftColor: string; fillRightColor: string;
  fillLeftPosition: [number, number, number]; fillRightPosition: [number, number, number];
  bounceIntensity: number; bounceColor: string; bouncePosition: [number, number, number];
  shadowCasters: number; auxiliaryShadowCasters: number;
  preset: LightingPresetId; color: string; intensityLevel: number; beamWidth: number;
  breath: number; breathAmplitude: number; baseIntensity: number; comboEnergy: number;
};

type LightRig = {
  readonly spot: THREE.SpotLight;
  readonly side: THREE.SpotLight;
  readonly beam: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>;
  readonly breath: number;
  setIntensity(level: number): void;
  setOpening(progress: number): void;
  setFocus(focused: boolean, durationMs: number): void;
  setCinematic(amount: number): void;
  setComboEnergy(amount: number): void;
  setLighting(settings: StageLightingSettings): void;
  setTheme(state: SceneThemeState): void;
  setQuality(quality: SceneQuality): void;
  tick(dt: number, reducedMotion: boolean): void;
  snapshot(): LightSnapshot;
  dispose(): void;
};

const BREATH_AMPLITUDE = 0.05;

const BEAM_VERTEX = /* glsl */`
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vView;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vView = -mv.xyz;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const BEAM_FRAGMENT = /* glsl */`
  uniform float opacity;
  uniform float time;
  uniform float detail;
  uniform vec3 lightColor;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vView;
  varying float vDepth;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
  }
  void main() {
    float facing = abs(dot(normalize(vNormalView), normalize(vView)));
    float softEdge = smoothstep(0.02, 0.68, facing);
    float vertical = pow(clamp(vUv.y, 0.0, 1.0), 0.65);
    float drift = noise(vUv * vec2(5.0, 8.0) + vec2(time * 0.025, -time * 0.04));
    float body = mix(0.82, 0.68 + drift * 0.32, detail);
    float depthFade = 1.0 - smoothstep(15.0, 28.0, vDepth);
    float alpha = opacity * softEdge * vertical * body * depthFade;
    if (alpha < 0.001) discard;
    gl_FragColor = vec4(lightColor, alpha);
  }
`;

export function createStageLights(scene: THREE.Scene, floor: StageFloor): LightRig {
  const spot = new THREE.SpotLight(0xffd9a8, 0, 32, Math.PI / 6, 1, 2);
  spot.name = 'studio-key';
  spot.position.set(0.2, 10, -0.72);
  spot.target.name = 'studio-key-target';
  spot.target.position.set(0.2, 1.2, -0.72);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.bias = -0.00008;
  spot.shadow.normalBias = 0.018;
  spot.shadow.radius = 4;
  spot.shadow.blurSamples = 8;
  spot.shadow.camera.near = 1;
  spot.shadow.camera.far = 27;
  scene.add(spot, spot.target);

  const side = new THREE.SpotLight(0xffc49a, 0, 24, 0.65, 0.9, 2);
  side.name = 'sunset-side-light';
  side.position.set(-3, 3.5, 3);
  side.target.name = 'sunset-side-light-target';
  side.target.position.set(0, 1.2, -0.3);
  side.castShadow = false;
  scene.add(side, side.target);

  const ambient = new THREE.AmbientLight(0xd9c2ad, 0.06);
  const hemisphere = new THREE.HemisphereLight(0xc8d4e2, 0x170609, 0.2);
  scene.add(ambient, hemisphere);

  const rimLeft = new THREE.SpotLight(0xb7c8e2, 0, 22, THREE.MathUtils.degToRad(25), 0.92, 2);
  rimLeft.name = 'studio-rim-left';
  rimLeft.position.set(-3.6, 8, -3.2);
  rimLeft.target.name = 'studio-rim-left-target';
  rimLeft.target.position.set(-0.45, 1.25, -0.55);
  rimLeft.castShadow = false;
  scene.add(rimLeft, rimLeft.target);

  const rimRight = new THREE.SpotLight(0x9db9dc, 0, 22, THREE.MathUtils.degToRad(25), 0.92, 2);
  rimRight.name = 'studio-rim-right';
  rimRight.position.set(3.6, 8, -3.2);
  rimRight.target.name = 'studio-rim-right-target';
  rimRight.target.position.set(0.45, 1.25, -0.55);
  rimRight.castShadow = false;
  scene.add(rimRight, rimRight.target);

  const fillLeft = new THREE.PointLight(0xb9c9df, 0, 9, 2);
  fillLeft.name = 'studio-fill-left';
  fillLeft.position.set(-3.4, 1.45, 3.6);
  fillLeft.castShadow = false;
  scene.add(fillLeft);

  const fillRight = new THREE.PointLight(0xc6d4e5, 0, 9, 2);
  fillRight.name = 'studio-fill-right';
  fillRight.position.set(3.4, 1.45, 3.6);
  fillRight.castShadow = false;
  scene.add(fillRight);

  const bounce = new THREE.PointLight(0xffd39a, 0, 6, 2);
  bounce.name = 'studio-floor-bounce';
  bounce.position.set(0, 0.22, -0.15);
  bounce.castShadow = false;
  scene.add(bounce);

  const bottom = new THREE.Vector3(0.2, 0.05, -0.72);
  const direction = bottom.clone().sub(spot.position).normalize();
  const length = spot.position.distanceTo(bottom);
  const beamAxis = direction.clone().negate();
  const beamMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { opacity: { value: 0 }, time: { value: 0 }, detail: { value: 1 }, lightColor: { value: new THREE.Color(DEFAULT_LIGHTING.color) } },
    vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT,
  });
  const radius = Math.tan(spot.angle) * length * 1.08;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(radius, length, 64, 1, true), beamMaterial);
  beam.name = 'spotlight-cone';
  beam.position.copy(spot.position).add(bottom).multiplyScalar(0.5);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamAxis);
  beam.renderOrder = 1;
  scene.add(beam);

  let level = 1;
  let levelTarget = 1;
  let opening = 0;
  let focusProgress = 0;
  let focusFrom = 0;
  let focusTarget = 0;
  let focusElapsed = 0;
  let focusDuration = 0;
  let time = 0;
  let currentBreath = 1;
  let quality: SceneQuality = 'high';
  let cinematic = 0;
  let comboEnergy = 0;
  const comboKeyColor = new THREE.Color();
  const comboWarmColor = new THREE.Color('#ffc978');
  const comboHsl = { h: 0, s: 0, l: 0 };
  const baseHsl = { h: 0, s: 0, l: 0 };
  let lighting: StageLightingSettings = { ...DEFAULT_LIGHTING };
  let theme = cloneThemeState('classical');
  let disposed = false;
  const api: LightRig = {
    spot, side, beam,
    get breath() { return currentBreath; },
    setIntensity(value) { level = levelTarget = THREE.MathUtils.clamp(value, 0, 1); },
    setOpening(value) { opening = THREE.MathUtils.clamp(value, 0, 1); },
    setFocus(focused, durationMs) {
      focusFrom = focusProgress; focusTarget = focused ? 1 : 0; focusElapsed = 0;
      focusDuration = Math.max(0, durationMs);
      if (!focusDuration) focusProgress = focusTarget;
    },
    setCinematic(value) { cinematic = THREE.MathUtils.clamp(value, 0, 1); },
    setComboEnergy(value) { comboEnergy = THREE.MathUtils.clamp(value, 0, 1); },
    setLighting(value) { lighting = { ...value }; },
    setTheme(value) { theme = value; },
    setQuality(value) {
      quality = value;
      beam.visible = true;
      beamMaterial.uniforms.detail.value = value === 'high' ? 1 : 0;
      spot.castShadow = value !== 'low';
      spot.shadow.mapSize.set(value === 'high' ? 2048 : 1024, value === 'high' ? 2048 : 1024);
      spot.shadow.radius = value === 'high' ? 4 : 2;
      spot.shadow.blurSamples = value === 'high' ? 8 : 4;
      spot.shadow.map?.dispose(); spot.shadow.map = null;
      spot.shadow.needsUpdate = true;
    },
    tick(dt, reducedMotion) {
      if (disposed) return;
      if (!reducedMotion) time += dt;
      const alpha = reducedMotion ? 1 : 1 - Math.exp(-2 * dt);
      level += (levelTarget - level) * alpha;
      if (focusProgress !== focusTarget) {
        focusElapsed += dt * 1000;
        const t = focusDuration === 0 || reducedMotion ? 1 : Math.min(1, focusElapsed / focusDuration);
        const ease = t * t * (3 - 2 * t);
        focusProgress = focusFrom + (focusTarget - focusFrom) * ease;
      }
      currentBreath = reducedMotion ? 1 : 1 + Math.sin(time * 0.42) * BREATH_AMPLITUDE;
      spot.color.set(theme.keyColor);
      if (comboEnergy > 0) {
        spot.color.getHSL(baseHsl);
        comboKeyColor.copy(spot.color).offsetHSL(0, comboEnergy * 0.14, comboEnergy * 0.025);
        comboKeyColor.lerp(comboWarmColor, comboEnergy * 0.45).getHSL(comboHsl);
        spot.color.setHSL(comboHsl.h, Math.max(baseHsl.s, comboHsl.s), comboHsl.l);
      }
      beamMaterial.uniforms.lightColor.value.copy(spot.color);
      rimLeft.color.set(theme.rimLeftColor); rimRight.color.set(theme.rimRightColor);
      fillLeft.color.set(theme.fillColor); fillRight.color.set(theme.fillColor);
      bounce.color.set(theme.bounceColor); ambient.color.set(theme.ambientColor);
      hemisphere.color.set(theme.hemisphereSky); hemisphere.groundColor.set(theme.hemisphereGround);
      spot.position.fromArray(theme.keyPosition); spot.target.position.fromArray(theme.keyTarget);
      side.color.set(theme.sideColor); side.position.fromArray(theme.sidePosition); side.target.position.fromArray(theme.sideTarget);
      side.angle = theme.sideConeAngle;
      beamAxis.copy(spot.target.position).sub(spot.position).normalize();
      beam.position.copy(spot.position).add(spot.target.position).multiplyScalar(0.5);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamAxis);
      spot.intensity = (312 - cinematic * 100) * level * lighting.intensity * theme.keyIntensity * currentBreath * (1 + comboEnergy * 0.18);
      side.intensity = 180 * theme.sideIntensity * level;
      rimLeft.intensity = (quality === 'low' ? 42 : theme.rimLeftIntensity + cinematic * 18) * level;
      rimRight.intensity = (quality === 'low' ? 52 : theme.rimRightIntensity + cinematic * 22) * level;
      fillLeft.intensity = (quality === 'low' ? 10 : theme.fillIntensity - cinematic * 4) * level;
      fillRight.intensity = (quality === 'low' ? 12 : theme.fillIntensity + 4 - cinematic * 5) * level;
      bounce.intensity = (quality === 'low' ? 2.5 : theme.bounceIntensity - cinematic * 0.8) * level;
      ambient.intensity = theme.ambientIntensity * (1 - cinematic * 0.58);
      hemisphere.intensity = theme.hemisphereIntensity * (1 - cinematic * 0.55);
      spot.angle = THREE.MathUtils.degToRad(lighting.beamWidth) - focusProgress * THREE.MathUtils.degToRad(4);
      const widthScale = Math.tan(spot.angle) / Math.tan(Math.PI / 6);
      const beamLength = spot.position.distanceTo(spot.target.position) / length;
      const beamScale = widthScale * (1 - focusProgress * 0.15);
      beam.scale.set(beamScale, beamLength, beamScale);
      beamMaterial.uniforms.time.value = time;
      const beamOpacity = quality === 'low'
        ? 0.025 + opening * 0.03
        : (quality === 'high' ? 0.006 : 0.009) + opening * (quality === 'high' ? 0.009 : 0.013);
      beamMaterial.uniforms.opacity.value = level * beamOpacity * theme.godRays * currentBreath * (1 - focusProgress * 0.18) * (1 - cinematic * 0.15);
      floor.pool.material.uniforms.opacity.value = 0.08 * level;
      floor.pool.scale.setScalar((0.8 + opening * 0.2) * (1 - focusProgress * 0.12));
    },
    snapshot() {
      const auxiliary = [rimLeft, rimRight, fillLeft, fillRight, bounce];
      return {
        intensity: spot.intensity, angle: spot.angle, penumbra: spot.penumbra, focused: focusProgress > 0.5,
        beamVisible: beam.visible, poolOpacity: floor.pool.material.uniforms.opacity.value, opening,
        rimLeftIntensity: rimLeft.intensity, rimRightIntensity: rimRight.intensity,
        rimLeftColor: `#${rimLeft.color.getHexString()}`, rimRightColor: `#${rimRight.color.getHexString()}`,
        rimLeftPosition: rimLeft.position.toArray() as [number, number, number],
        rimRightPosition: rimRight.position.toArray() as [number, number, number],
        keyPosition: spot.position.toArray() as [number, number, number], keyTarget: spot.target.position.toArray() as [number, number, number],
        sideIntensity: side.intensity, sideColor: `#${side.color.getHexString()}`,
        sidePosition: side.position.toArray() as [number, number, number], sideTarget: side.target.position.toArray() as [number, number, number], sideAngle: side.angle,
        sideBeamsVisible: 0,
        fillLeftIntensity: fillLeft.intensity, fillRightIntensity: fillRight.intensity,
        fillLeftColor: `#${fillLeft.color.getHexString()}`, fillRightColor: `#${fillRight.color.getHexString()}`,
        fillLeftPosition: fillLeft.position.toArray() as [number, number, number],
        fillRightPosition: fillRight.position.toArray() as [number, number, number],
        bounceIntensity: bounce.intensity, bounceColor: `#${bounce.color.getHexString()}`,
        bouncePosition: bounce.position.toArray() as [number, number, number],
        ambientIntensity: ambient.intensity, hemisphereIntensity: hemisphere.intensity, cinematic, comboEnergy,
        preset: lighting.preset, color: `#${spot.color.getHexString()}`, intensityLevel: lighting.intensity,
        beamWidth: THREE.MathUtils.radToDeg(spot.angle),
        breath: currentBreath, breathAmplitude: BREATH_AMPLITUDE,
        baseIntensity: (312 - cinematic * 100) * level * lighting.intensity * theme.keyIntensity,
        shadowCasters: Number(spot.castShadow) + auxiliary.filter(light => light.castShadow).length,
        auxiliaryShadowCasters: auxiliary.filter(light => light.castShadow).length,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.remove(spot, spot.target, side, side.target, ambient, hemisphere, rimLeft, rimLeft.target, rimRight, rimRight.target,
        fillLeft, fillRight, bounce, beam);
      side.dispose();
      beam.geometry.dispose(); beam.material.dispose();
      spot.shadow.dispose();
    },
  };
  return api;
}
