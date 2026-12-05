import * as THREE from 'three';
import type { SceneQuality } from './quality';
import type { SceneThemeState } from './themes';
import { CYBER_NEON_COLUMNS } from './themeBackdrops';

export type BeamDustSnapshot = {
  count: number;
  capacity: number;
  visible: boolean;
  quality: SceneQuality;
  time: number;
  motion: 'brownian';
  lightMasked: boolean;
  pixelRatio: number;
  keyLevel: number;
  sideLevel: number;
  cyberLevel: number;
  comboEnergy: number;
};

export type BeamDust = {
  points: THREE.Points;
  setQuality(quality: SceneQuality): void;
  setTheme(state: SceneThemeState): void;
  setComboEnergy(amount: number): void;
  setLighting(level: number, opening: number, key: THREE.SpotLight, side: THREE.SpotLight, breath: number, sideLevel: number, cyberLevel: number): void;
  setPixelRatio(value: number): void;
  tick(dt: number, motion: boolean): void;
  snapshot(): BeamDustSnapshot;
  dispose(): void;
};

const CAPACITY = 384;
const REGION_KEY = 0;
const REGION_SIDE = 1;
const REGION_CYBER = 2;

export function createBeamDust(scene: THREE.Scene): BeamDust {
  const seeds = new Float32Array(CAPACITY * 4);
  const phases = new Float32Array(CAPACITY);
  const regions = new Float32Array(CAPACITY);
  const drift = new Float32Array(CAPACITY * 3);
  const driftVelocity = new Float32Array(CAPACITY * 3);
  let seed = 1907;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < CAPACITY; i++) {
    seeds[i * 4] = random();
    seeds[i * 4 + 1] = Math.sqrt(random());
    seeds[i * 4 + 2] = random() * Math.PI * 2;
    seeds[i * 4 + 3] = 0.55 + random() * 0.9;
    phases[i] = random() * Math.PI * 2;
    const region = i % 6;
    regions[i] = region < 4 ? REGION_KEY : region === 4 ? REGION_SIDE : REGION_CYBER;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aRegion', new THREE.BufferAttribute(regions, 1));
  const driftAttribute = new THREE.BufferAttribute(drift, 3);
  driftAttribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aDrift', driftAttribute);
  geometry.setDrawRange(0, CAPACITY);

  const columns = CYBER_NEON_COLUMNS.map(column => new THREE.Vector4(column.x, column.z, column.height, column.radius));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      time: { value: 0 },
      pixelRatio: { value: 1 },
      lightLevel: { value: 0 },
      opening: { value: 0 },
      breath: { value: 1 },
      keyOrigin: { value: new THREE.Vector3(0.2, 10, -0.72) },
      keyTarget: { value: new THREE.Vector3(0.2, 1.2, -0.72) },
      keyAngle: { value: Math.PI / 6 },
      keyColor: { value: new THREE.Color('#ffd9a8') },
      sideOrigin: { value: new THREE.Vector3(-3, 3.5, 3) },
      sideTarget: { value: new THREE.Vector3(0, 1.2, -0.3) },
      sideAngle: { value: 0.65 },
      sideLevel: { value: 0 },
      sideColor: { value: new THREE.Color('#ffc49a') },
      cyberLevel: { value: 0 },
      comboEnergy: { value: 0 },
      cyberColorA: { value: new THREE.Color('#38dcff') },
      cyberColorB: { value: new THREE.Color('#f04fd0') },
      cyberColumns: { value: columns },
    },
    vertexShader: /* glsl */`
      attribute vec4 aSeed;
      attribute float aPhase;
      attribute float aRegion;
      attribute vec3 aDrift;
      uniform float time;
      uniform float pixelRatio;
      uniform float lightLevel;
      uniform float opening;
      uniform float breath;
      uniform vec3 keyOrigin;
      uniform vec3 keyTarget;
      uniform float keyAngle;
      uniform vec3 keyColor;
      uniform vec3 sideOrigin;
      uniform vec3 sideTarget;
      uniform float sideAngle;
      uniform float sideLevel;
      uniform vec3 sideColor;
      uniform float cyberLevel;
      uniform float comboEnergy;
      uniform vec3 cyberColorA;
      uniform vec3 cyberColorB;
      uniform vec4 cyberColumns[6];
      varying float vAlpha;
      varying vec3 vColor;

      vec3 beamBasisA(vec3 axis) {
        vec3 reference = abs(axis.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        return normalize(cross(axis, reference));
      }

      void main() {
        vec3 p = vec3(0.0);
        float mask = 0.0;
        vColor = keyColor;
        float angle = aSeed.z;
        float along = 0.45 + aSeed.x * 11.8;
        float radius = aSeed.y * 0.94;

        if (aRegion < 0.5) {
          vec3 axis = normalize(keyTarget - keyOrigin);
          float beamLength = min(18.0, distance(keyOrigin, keyTarget));
          along = 0.35 + aSeed.x * max(0.5, beamLength - 0.55);
          float localRadius = tan(keyAngle) * along * radius;
          vec3 basisA = beamBasisA(axis);
          vec3 basisB = normalize(cross(axis, basisA));
          p = keyOrigin + axis * along + (basisA * cos(angle) + basisB * sin(angle)) * localRadius;
          float edge = 1.0 - smoothstep(0.72, 1.0, radius);
          float reach = 1.0 - smoothstep(beamLength * 0.78, beamLength, along);
          mask = edge * reach;
        } else if (aRegion < 1.5) {
          vec3 axis = normalize(sideTarget - sideOrigin);
          float beamLength = min(18.0, distance(sideOrigin, sideTarget));
          along = 0.3 + aSeed.x * max(0.5, beamLength - 0.45);
          float localRadius = tan(sideAngle) * along * radius;
          vec3 basisA = beamBasisA(axis);
          vec3 basisB = normalize(cross(axis, basisA));
          vec3 radialVector = (basisA * cos(angle) + basisB * sin(angle)) * localRadius;
          p = sideOrigin + axis * along + radialVector;
          float shaftAngle = atan(radialVector.z, radialVector.x);
          float shafts = pow(0.5 + 0.5 * sin(shaftAngle * 8.0 + along * 0.32), 5.0);
          mask = (1.0 - smoothstep(0.76, 1.0, radius)) * smoothstep(0.18, 0.72, shafts) * sideLevel;
          vColor = sideColor;
        } else {
          int columnIndex = int(floor(aSeed.x * 6.0));
          vec4 column = cyberColumns[0];
          if (columnIndex == 1) column = cyberColumns[1];
          else if (columnIndex == 2) column = cyberColumns[2];
          else if (columnIndex == 3) column = cyberColumns[3];
          else if (columnIndex == 4) column = cyberColumns[4];
          else if (columnIndex == 5) column = cyberColumns[5];
          float localRadius = column.w * aSeed.y;
          p = vec3(
            column.x + cos(angle) * localRadius,
            0.18 + aSeed.x * column.z,
            column.y + sin(angle) * localRadius
          );
          mask = (1.0 - smoothstep(0.55, 1.0, aSeed.y)) * cyberLevel;
          vColor = mix(cyberColorA, cyberColorB, aSeed.z / 6.28318);
        }

        p += aDrift;
        float twinkle = 0.76 + 0.24 * sin(time * (0.55 + aSeed.w * 0.35) + aPhase * 2.1);
        vAlpha = mask * clamp(lightLevel, 0.0, 1.6) * breath * (0.55 + opening * 0.45) * twinkle * 0.34 * (1.0 + comboEnergy * 0.45);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aSeed.w * pixelRatio * (54.0 / max(1.0, -mv.z)), 1.0, 3.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float radius = length(gl_PointCoord - 0.5);
        float alpha = (1.0 - smoothstep(0.04, 0.5, radius)) * vAlpha;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(vColor * 1.65, alpha);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'stage-beam-dust';
  points.frustumCulled = false;
  points.renderOrder = 1.4;
  scene.add(points);

  let quality: SceneQuality = 'high';
  let activeCount = CAPACITY;
  let comboEnergy = 0;
  let pixelRatio = 1;
  let time = 0;
  let level = 0;
  let opening = 0;
  let sideLevel = 0;
  let cyberLevel = 0;
  let disposed = false;

  const api: BeamDust = {
    points,
    setQuality(next) {
      quality = next;
      activeCount = next === 'high' ? CAPACITY : next === 'medium' ? CAPACITY / 2 : CAPACITY / 6;
      geometry.setDrawRange(0, activeCount);
      points.visible = true;
    },
    setComboEnergy(value) {
      comboEnergy = THREE.MathUtils.clamp(value, 0, 1);
      material.uniforms.comboEnergy.value = comboEnergy;
    },
    setTheme(state) {
      material.uniforms.keyColor.value.set(state.keyColor);
      material.uniforms.sideColor.value.set(state.sideColor);
      material.uniforms.cyberColorA.value.set(state.particleColorA);
      material.uniforms.cyberColorB.value.set(state.particleColorB);
    },
    setLighting(nextLevel, nextOpening, key, side, breath, nextSideLevel, nextCyberLevel) {
      level = nextLevel;
      opening = nextOpening;
      sideLevel = nextSideLevel;
      cyberLevel = nextCyberLevel;
      material.uniforms.lightLevel.value = nextLevel;
      material.uniforms.opening.value = nextOpening;
      material.uniforms.breath.value = breath;
      material.uniforms.keyOrigin.value.copy(key.position);
      material.uniforms.keyTarget.value.copy(key.target.position);
      material.uniforms.keyAngle.value = key.angle;
      material.uniforms.sideOrigin.value.copy(side.position);
      material.uniforms.sideTarget.value.copy(side.target.position);
      material.uniforms.sideAngle.value = side.angle;
      material.uniforms.sideLevel.value = nextSideLevel;
      material.uniforms.cyberLevel.value = nextCyberLevel;
    },
    setPixelRatio(value) {
      pixelRatio = value;
      material.uniforms.pixelRatio.value = value;
    },
    tick(dt, motion) {
      if (disposed) return;
      if (motion) {
        time += dt * (1 + comboEnergy * 0.85);
        const damping = Math.exp(-2.4 * dt);
        for (let i = 0; i < activeCount; i++) {
          const offset = i * 3;
          for (let axis = 0; axis < 3; axis++) {
            const index = offset + axis;
            driftVelocity[index] = (driftVelocity[index] + (random() - 0.5) * dt * 0.12) * damping;
            drift[index] = THREE.MathUtils.clamp(drift[index] + driftVelocity[index] * dt, -0.16, 0.16);
          }
        }
        driftAttribute.needsUpdate = true;
      }
      material.uniforms.time.value = time;
    },
    snapshot() {
      return {
        count: activeCount,
        capacity: CAPACITY,
        visible: points.visible,
        quality,
        time,
        motion: 'brownian',
        lightMasked: true,
        pixelRatio,
        keyLevel: level,
        sideLevel,
        cyberLevel,
        comboEnergy,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
  return api;
}
