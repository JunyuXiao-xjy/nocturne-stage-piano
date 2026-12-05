import * as THREE from 'three';
import type { SceneQuality } from './quality';
import type { SceneThemeState } from './themes';

export type MeadowSnapshot = {
  visible: boolean;
  quality: SceneQuality;
  technique: string;
  terrain: { shape: 'radial-circle'; radius: number; rings: number; segments: number; minHeight: number; maxHeight: number; vertexColored: boolean; edgeFade: [number, number] };
  grass: { count: number; capacity: number; trianglesPerInstance: number };
  flowers: { count: number; capacity: number; trianglesPerInstance: number };
  petals: { count: number; capacity: number };
  wind: { time: number; strength: number; shaderDriven: boolean };
  clearance: { keyboard: boolean; musicStand: boolean; playerCorridor: boolean };
};

export type StageMeadow = {
  group: THREE.Group;
  setQuality(quality: SceneQuality): void;
  setTheme(state: SceneThemeState): void;
  tick(dt: number, motion: boolean): void;
  snapshot(): MeadowSnapshot;
  dispose(): void;
};

const GRASS_CAPACITY = 36000;
const FLOWER_CAPACITY = 1800;
const PETAL_CAPACITY = 180;
const TERRAIN_RADIUS = 38;
const TERRAIN_RINGS = 92;
const TERRAIN_SEGMENTS = 160;
const EDGE_FADE: [number, number] = [27, 38];

function randomGenerator(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function smoothstep(min: number, max: number, value: number): number {
  const t = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

export function meadowHeightAt(x: number, z: number): number {
  const radius = Math.hypot(x, z);
  const clearing = 1 - smoothstep(3.1, 6.8, radius);
  const rolling = Math.sin(x * 0.2 + z * 0.075) * 0.34
    + Math.cos(z * 0.23 - x * 0.06) * 0.24
    + Math.sin((x + z) * 0.41) * 0.09;
  const backRise = Math.max(0, -z - 4) * 0.038;
  const sideRise = Math.max(0, Math.abs(x) - 6) * 0.018;
  return -0.02 + (1 - clearing) * (0.14 + rolling + backRise + sideRise);
}

function protectedRegion(x: number, z: number): 'keyboard' | 'bench' | 'piano' | null {
  if (Math.abs(x) < 1.42 && z > 0.12 && z < 1.22) return 'keyboard';
  if (x > -1.05 && x < 1.55 && z > 1.2 && z < 2.65) return 'bench';
  if (Math.abs(x) < 1.95 && z > -3.45 && z < 1.18) return 'piano';
  return null;
}

function createTerrainGeometry(): THREE.BufferGeometry {
  const positions: number[] = [0, meadowHeightAt(0, 0), 0];
  const colors: number[] = [];
  const indices: number[] = [];
  const lowColor = new THREE.Color('#182219');
  const highColor = new THREE.Color('#51452c');
  const earthColor = new THREE.Color('#392a24');
  const color = new THREE.Color();
  const writeColor = (x: number, z: number, y: number): void => {
    const variation = (Math.sin(x * 1.31 + z * 0.73) + Math.cos(z * 1.07 - x * 0.47)) * 0.25 + 0.5;
    color.copy(lowColor).lerp(highColor, THREE.MathUtils.clamp(variation * 0.48 + y * 0.08, 0, 1));
    color.lerp(earthColor, smoothstep(0.7, 1.6, Math.abs(x)) * 0.18);
    colors.push(color.r, color.g, color.b);
  };
  writeColor(0, 0, positions[1]);
  for (let ring = 1; ring <= TERRAIN_RINGS; ring++) {
    const radius = ring / TERRAIN_RINGS * TERRAIN_RADIUS;
    for (let segment = 0; segment < TERRAIN_SEGMENTS; segment++) {
      const angle = segment / TERRAIN_SEGMENTS * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = meadowHeightAt(x, z);
      positions.push(x, y, z);
      writeColor(x, z, y);
    }
  }
  for (let segment = 0; segment < TERRAIN_SEGMENTS; segment++) {
    indices.push(0, 1 + (segment + 1) % TERRAIN_SEGMENTS, 1 + segment);
  }
  for (let ring = 1; ring < TERRAIN_RINGS; ring++) {
    const inner = 1 + (ring - 1) * TERRAIN_SEGMENTS;
    const outer = 1 + ring * TERRAIN_SEGMENTS;
    for (let segment = 0; segment < TERRAIN_SEGMENTS; segment++) {
      const next = (segment + 1) % TERRAIN_SEGMENTS;
      indices.push(inner + segment, outer + next, outer + segment, inner + segment, inner + next, outer + next);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createBladeGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const segments = 4;
  for (const angle of [0, Math.PI / 2]) {
    const offset = positions.length / 3;
    const sideX = Math.cos(angle);
    const sideZ = Math.sin(angle);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const width = 0.019 * (1 - t) + 0.0015;
      const bend = t * t * 0.17;
      positions.push(bend - sideX * width, t, -sideZ * width, bend + sideX * width, t, sideZ * width);
    }
    for (let i = 0; i < segments; i++) {
      const a = offset + i * 2;
      indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createFlowerHeadGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(0.5, 0);
  geometry.scale(1, 0.78, 1);
  geometry.computeVertexNormals();
  return geometry;
}

function addMeadowShader(material: THREE.MeshStandardMaterial, time: { value: number }, strength: { value: number }, mode: 'blade' | 'head' | 'terrain'): void {
  material.onBeforeCompile = shader => {
    shader.uniforms.meadowTime = time;
    shader.uniforms.meadowWind = strength;
    shader.vertexShader = `attribute float aPhase;\nuniform float meadowTime;\nuniform float meadowWind;\nvarying vec2 vMeadowWorld;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 meadowBase = instanceMatrix[3].xyz;
      #else
        vec3 meadowBase = vec3(position.x, 0.0, position.z);
      #endif
      vMeadowWorld = meadowBase.xz;
      ${mode === 'terrain' ? '' : `
        float meadowHeight = ${mode === 'blade' ? 'clamp(position.y, 0.0, 1.0)' : '1.0'};
        float meadowWave = sin(meadowTime * 1.55 - meadowBase.z * 0.42 + meadowBase.x * 0.16 + aPhase * 0.18);
        float meadowRipple = sin(meadowTime * 0.72 + meadowBase.x * 0.23 - meadowBase.z * 0.31 + aPhase) * 0.5 + 0.5;
        float meadowSway = (meadowWave * 0.17 + meadowRipple * 0.085) * meadowWind;
        transformed.x += meadowSway * meadowHeight * meadowHeight;
        transformed.z += cos(meadowTime * 1.1 + meadowBase.x * 0.35 + aPhase) * 0.055 * meadowWind * meadowHeight * meadowHeight;
      `}
    `);
    shader.fragmentShader = `varying vec2 vMeadowWorld;\n${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', /* glsl */`
      float meadowFade = 1.0 - smoothstep(${EDGE_FADE[0].toFixed(1)}, ${EDGE_FADE[1].toFixed(1)}, length(vMeadowWorld));
      if (meadowFade < 0.012) discard;
      diffuseColor.a *= meadowFade;
      #include <alphatest_fragment>
    `);
  };
  material.customProgramCacheKey = () => `meadow-radial-wind-${mode}`;
}

function createPetalMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      meadowTime: time,
      opacity: { value: 0 },
      colorA: { value: new THREE.Color('#d8b98a') },
      colorB: { value: new THREE.Color('#a96f62') },
      pixelRatio: { value: 1 },
    },
    vertexShader: /* glsl */`
      attribute vec4 aSeed;
      uniform float meadowTime;
      uniform float pixelRatio;
      varying float vTint;
      varying float vAlpha;
      void main() {
        float fall = mod(aSeed.x * 6.4 + meadowTime * (0.1 + aSeed.w * 0.07), 6.4);
        vec3 p = position;
        p.y = 6.4 - fall;
        p.x += sin(meadowTime * 0.31 + aSeed.y * 12.0) * 0.72 + sin(meadowTime * 0.12 + aSeed.z * 8.0) * 0.28;
        p.z += cos(meadowTime * 0.24 + aSeed.z * 10.0) * 0.58;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((1.8 + aSeed.w * 2.8) * pixelRatio * (5.0 / max(1.0, -mv.z)), 1.0, 6.0);
        gl_Position = projectionMatrix * mv;
        vTint = aSeed.y;
        vAlpha = smoothstep(0.0, 0.65, p.y) * (1.0 - smoothstep(5.4, 6.4, p.y));
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 colorA;
      uniform vec3 colorB;
      uniform float opacity;
      varying float vTint;
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float angle = vTint * 6.28318;
        p = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * p;
        float petal = length(p * vec2(1.0, 1.7));
        float alpha = (1.0 - smoothstep(0.16, 0.46, petal)) * opacity * vAlpha;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(mix(colorA, colorB, vTint), alpha);
      }
    `,
  });
}

export function createStageMeadow(scene: THREE.Scene): StageMeadow {
  const group = new THREE.Group();
  group.name = 'theme-sunset-meadow';
  group.visible = false;
  scene.add(group);

  const time = { value: 0 };
  const wind = { value: 1 };
  let quality: SceneQuality = 'high';
  let blend = 0;

  const terrainGeometry = createTerrainGeometry();
  const terrainPositions = terrainGeometry.getAttribute('position') as THREE.BufferAttribute;
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  for (let i = 0; i < terrainPositions.count; i++) {
    const y = terrainPositions.getY(i);
    minHeight = Math.min(minHeight, y);
    maxHeight = Math.max(maxHeight, y);
  }
  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.98, metalness: 0, transparent: true, opacity: 0, depthWrite: false,
  });
  addMeadowShader(terrainMaterial, time, wind, 'terrain');
  const terrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
  terrain.name = 'sunset-meadow-terrain';
  terrain.receiveShadow = true;
  group.add(terrain);

  const random = randomGenerator(481516);
  const dummy = new THREE.Object3D();
  const grassGeometry = createBladeGeometry();
  const grassPhases = new Float32Array(GRASS_CAPACITY);
  grassGeometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(grassPhases, 1));
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.94, metalness: 0, side: THREE.DoubleSide,
    transparent: true, opacity: 0, depthWrite: false,
  });
  addMeadowShader(grassMaterial, time, wind, 'blade');
  const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, GRASS_CAPACITY);
  grass.name = 'sunset-meadow-grass';
  grass.frustumCulled = false;
  const grassPalette = ['#263321', '#394329', '#55482c', '#493329', '#302b35'].map(value => new THREE.Color(value));
  let grassCount = 0;
  while (grassCount < GRASS_CAPACITY) {
    const radius = Math.sqrt(random()) * 36.5;
    const angle = random() * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const protectedZone = protectedRegion(x, z);
    if (protectedZone === 'keyboard' || protectedZone === 'bench') continue;
    const y = meadowHeightAt(x, z);
    const height = protectedZone === 'piano' ? 0.07 + random() * 0.07 : 0.28 + random() * 0.58;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, random() * Math.PI, (random() - 0.5) * 0.13);
    dummy.scale.set(0.7 + random() * 0.75, height, 0.7 + random() * 0.75);
    dummy.updateMatrix();
    grass.setMatrixAt(grassCount, dummy.matrix);
    grass.setColorAt(grassCount, grassPalette[Math.floor(random() * grassPalette.length)]);
    grassPhases[grassCount] = random() * Math.PI * 2;
    grassCount++;
  }
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  group.add(grass);

  const stemGeometry = new THREE.PlaneGeometry(0.014, 1, 1, 3);
  stemGeometry.translate(0, 0.5, 0);
  const stemPhases = new Float32Array(FLOWER_CAPACITY);
  stemGeometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(stemPhases, 1));
  const stemMaterial = new THREE.MeshStandardMaterial({
    color: '#344029', roughness: 0.92, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false,
  });
  addMeadowShader(stemMaterial, time, wind, 'blade');
  const stems = new THREE.InstancedMesh(stemGeometry, stemMaterial, FLOWER_CAPACITY);
  stems.name = 'sunset-meadow-flower-stems';
  stems.frustumCulled = false;

  const headGeometry = createFlowerHeadGeometry();
  const headPhases = new Float32Array(FLOWER_CAPACITY);
  headGeometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(headPhases, 1));
  const headMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.76, metalness: 0, side: THREE.DoubleSide,
    emissive: '#2c1b16', emissiveIntensity: 0.12, transparent: true, opacity: 0, depthWrite: false,
  });
  addMeadowShader(headMaterial, time, wind, 'head');
  const heads = new THREE.InstancedMesh(headGeometry, headMaterial, FLOWER_CAPACITY);
  heads.name = 'sunset-meadow-flower-heads';
  heads.frustumCulled = false;
  const flowerPalette = ['#c8b994', '#a97968', '#8f7d98', '#ae9158', '#d1c8b4'].map(value => new THREE.Color(value));
  const clusters = Array.from({ length: 72 }, () => {
    const radius = Math.sqrt(random()) * 32;
    const angle = random() * Math.PI * 2;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, radius: 0.8 + random() * 2.2 };
  });
  let flowerCount = 0;
  while (flowerCount < FLOWER_CAPACITY) {
    const cluster = clusters[Math.floor(random() * clusters.length)];
    const radius = Math.sqrt(random()) * cluster.radius;
    const angle = random() * Math.PI * 2;
    const x = cluster.x + Math.cos(angle) * radius;
    const z = cluster.z + Math.sin(angle) * radius;
    if (Math.hypot(x, z) > 35.5 || protectedRegion(x, z)) continue;
    const y = meadowHeightAt(x, z);
    const height = 0.3 + random() * 0.42;
    const width = 0.065 + random() * 0.075;
    const rotation = random() * Math.PI * 2;
    const phase = random() * Math.PI * 2;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotation, (random() - 0.5) * 0.08);
    dummy.scale.set(1, height, 1);
    dummy.updateMatrix();
    stems.setMatrixAt(flowerCount, dummy.matrix);
    dummy.position.set(x, y + height, z);
    dummy.rotation.set((random() - 0.5) * 0.55, rotation, (random() - 0.5) * 0.25);
    dummy.scale.set(width, width, width);
    dummy.updateMatrix();
    heads.setMatrixAt(flowerCount, dummy.matrix);
    heads.setColorAt(flowerCount, flowerPalette[Math.floor(random() * flowerPalette.length)]);
    stemPhases[flowerCount] = phase;
    headPhases[flowerCount] = phase;
    flowerCount++;
  }
  stems.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  group.add(stems, heads);

  const petalPositions = new Float32Array(PETAL_CAPACITY * 3);
  const petalSeeds = new Float32Array(PETAL_CAPACITY * 4);
  for (let i = 0; i < PETAL_CAPACITY; i++) {
    const radius = Math.sqrt(random()) * 16;
    const angle = random() * Math.PI * 2;
    petalPositions[i * 3] = Math.cos(angle) * radius;
    petalPositions[i * 3 + 1] = 0;
    petalPositions[i * 3 + 2] = Math.sin(angle) * radius;
    petalSeeds[i * 4] = random();
    petalSeeds[i * 4 + 1] = random();
    petalSeeds[i * 4 + 2] = random();
    petalSeeds[i * 4 + 3] = random();
  }
  const petalGeometry = new THREE.BufferGeometry();
  petalGeometry.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3));
  petalGeometry.setAttribute('aSeed', new THREE.BufferAttribute(petalSeeds, 4));
  const petalMaterial = createPetalMaterial(time);
  const petals = new THREE.Points(petalGeometry, petalMaterial);
  petals.name = 'sunset-meadow-petals';
  petals.frustumCulled = false;
  group.add(petals);

  const setOpacity = (value: number): void => {
    const opaque = value > 0.65;
    for (const material of [terrainMaterial, grassMaterial, stemMaterial, headMaterial]) {
      material.opacity = value;
      const depthWrite = opaque && material !== terrainMaterial;
      if (material.depthWrite !== depthWrite) {
        material.depthWrite = depthWrite;
        material.needsUpdate = true;
      }
    }
  };

  const api: StageMeadow = {
    group,
    setQuality(next) {
      quality = next;
      grass.count = next === 'high' ? GRASS_CAPACITY : next === 'medium' ? 16000 : 6000;
      stems.count = heads.count = next === 'high' ? FLOWER_CAPACITY : next === 'medium' ? 800 : 320;
      petalGeometry.setDrawRange(0, next === 'high' ? PETAL_CAPACITY : next === 'medium' ? 90 : 40);
      const devicePixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
      petalMaterial.uniforms.pixelRatio.value = Math.min(devicePixelRatio, next === 'high' ? 2 : next === 'medium' ? 1.5 : 1);
    },
    setTheme(state) {
      blend = THREE.MathUtils.clamp(state.sunsetFloor, 0, 1);
      group.visible = blend > 0.002;
      setOpacity(blend);
      petalMaterial.uniforms.opacity.value = blend * 0.58;
      petalMaterial.uniforms.colorA.value.set(state.particleColorA);
      petalMaterial.uniforms.colorB.value.set(state.particleColorB);
      wind.value = 0.95 + state.godRays * 0.3;
    },
    tick(dt, motion) {
      if (motion) time.value += dt;
    },
    snapshot() {
      const petalCount = quality === 'high' ? PETAL_CAPACITY : quality === 'medium' ? 90 : 40;
      return {
        visible: group.visible, quality, technique: 'instanced-low-poly-meadow',
        terrain: { shape: 'radial-circle', radius: TERRAIN_RADIUS, rings: TERRAIN_RINGS, segments: TERRAIN_SEGMENTS, minHeight, maxHeight, vertexColored: true, edgeFade: EDGE_FADE },
        grass: { count: grass.count, capacity: GRASS_CAPACITY, trianglesPerInstance: 16 },
        flowers: { count: heads.count, capacity: FLOWER_CAPACITY, trianglesPerInstance: 20 },
        petals: { count: petalCount, capacity: PETAL_CAPACITY },
        wind: { time: time.value, strength: wind.value, shaderDriven: true },
        clearance: { keyboard: true, musicStand: true, playerCorridor: true },
      };
    },
    dispose() {
      group.removeFromParent();
      terrainGeometry.dispose(); terrainMaterial.dispose();
      grassGeometry.dispose(); grassMaterial.dispose();
      stemGeometry.dispose(); stemMaterial.dispose();
      headGeometry.dispose(); headMaterial.dispose();
      petalGeometry.dispose(); petalMaterial.dispose();
    },
  };
  api.setQuality('high');
  return api;
}
