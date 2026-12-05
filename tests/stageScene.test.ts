// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { StageCurtain } from '../src/scene/curtain';
import { createBeamDust } from '../src/scene/beamDust';
import { createStageAtmosphere } from '../src/scene/atmosphere';
import { CYBER_NEON_COLUMNS, createThemeBackdrops } from '../src/scene/themeBackdrops';
import { createStageFloor } from '../src/scene/floor';
import { createStageMeadow, meadowHeightAt } from '../src/scene/meadow';
import { createStageLights } from '../src/scene/lights';
import { DEFAULT_LIGHTING } from '../src/scene/lighting';
import { chooseQuality } from '../src/scene/quality';
import { SCENE_THEMES } from '../src/scene/themes';

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); vi.restoreAllMocks(); });

function stage() {
  const scene = new THREE.Scene();
  const floor = createStageFloor(scene);
  const curtain = new StageCurtain(scene);
  const lights = createStageLights(scene, floor);
  cleanups.push(() => { curtain.dispose(); lights.dispose(); floor.dispose(); });
  return { scene, floor, curtain, lights };
}

describe('v2 自动画质分档', () => {
  it.each([[0, 'high'], [16.7, 'high'], [18, 'high'], [18.01, 'medium'], [22, 'medium'], [26, 'medium'], [26.01, 'low'], [40, 'low'], [NaN, 'high']] as const)
    ('average frame time %s ms selects %s', (frameMs, expected) => {
      expect(chooseQuality(frameMs)).toBe(expected);
    });
});

describe('procedural stage assets', () => {
  it('starts with separated center edges, depth layers and stable opaque materials', () => {
    const { curtain, scene } = stage();
    const closed = curtain.snapshot();
    expect(closed.seamGap).toBeCloseTo(0.06);
    expect(closed.cloth.leaderX).toBeCloseTo(-5.5);
    expect(closed.cloth.tailX).toBeCloseTo(-0.03);
    expect(closed.clothRight.leaderX).toBeCloseTo(5.5);
    expect(closed.clothRight.tailX).toBeCloseTo(0.03);
    expect(closed.clothRight.leaderZ - closed.cloth.leaderZ).toBeCloseTo(0.08);
    for (const name of ['stage-curtain-cloth-left-mesh', 'stage-curtain-cloth-left-back', 'stage-curtain-cloth-right-mesh', 'stage-curtain-cloth-right-back']) {
      const material = (scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
      expect(material.depthWrite).toBe(true);
      expect(material.transparent).toBe(false);
      expect(material.polygonOffset).toBe(true);
      expect(material.polygonOffsetFactor).toBe(1);
      expect(material.polygonOffsetUnits).toBe(1);
    }
  });

  it('adds fine velvet detail and weighted fringe without increasing the solver grid', () => {
    const { curtain, scene } = stage();
    const mesh = scene.getObjectByName('stage-curtain-cloth-left-mesh') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;
    expect(mesh.geometry.parameters.widthSegments).toBe(39);
    expect(mesh.geometry.parameters.heightSegments).toBe(23);
    const bump = mesh.material.bumpMap as THREE.DataTexture;
    expect(bump.image.width).toBe(128);
    expect(curtain.snapshot().cloth).toMatchObject({ fringeCount: 20, microDetail: 1 });
    curtain.setQuality('medium');
    expect(curtain.snapshot().cloth.microDetail).toBe(0.65);
    curtain.setQuality('low');
    expect(curtain.snapshot().cloth).toMatchObject({ fringeCount: 20, microDetail: 0, simulate: false });
    const fringe = scene.getObjectByName('stage-curtain-cloth-left-fringe') as THREE.InstancedMesh;
    expect(fringe.visible).toBe(false);
  });

  it('keeps a small additive field of slow rising motes across quality tiers', () => {
    const scene = new THREE.Scene();
    const atmosphere = createStageAtmosphere(scene);
    cleanups.push(() => atmosphere.dispose());
    expect(atmosphere.points.name).toBe('stage-ambient-motes');
    expect(atmosphere.snapshot()).toMatchObject({ count: 64, visible: true, rising: true, blending: 'additive' });
    const material = atmosphere.points.material as THREE.ShaderMaterial;
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.depthWrite).toBe(false);
    const positions = atmosphere.points.geometry.attributes.position.array;
    const rise = atmosphere.points.geometry.attributes.aRiseSpeed.array;
    expect(Array.from(positions).every(Number.isFinite)).toBe(true);
    expect(Math.min(...rise)).toBeGreaterThanOrEqual(0.055);
    expect(Math.max(...rise)).toBeLessThanOrEqual(0.14);
    atmosphere.tick(0.2, false);
    expect(atmosphere.snapshot().time).toBe(0);
    atmosphere.tick(0.2, true);
    expect(atmosphere.snapshot().time).toBeCloseTo(0.2);
    atmosphere.setQuality('medium');
    expect(atmosphere.snapshot().count).toBe(32);
    atmosphere.setQuality('low');
    expect(atmosphere.snapshot()).toMatchObject({ count: 16, visible: true });
  });

  it('masks Brownian dust to key, sunset shafts and shared cyber neon columns', () => {
    const scene = new THREE.Scene();
    const dust = createBeamDust(scene);
    const key = new THREE.SpotLight();
    const side = new THREE.SpotLight();
    key.position.set(0, 10, 0); side.position.set(-3, 3, 3);
    scene.add(key, key.target, side, side.target);
    cleanups.push(() => { dust.dispose(); key.dispose(); side.dispose(); });
    expect(dust.snapshot()).toMatchObject({ count: 384, capacity: 384, quality: 'high', visible: true, motion: 'brownian', lightMasked: true });
    const material = dust.points.material as THREE.ShaderMaterial;
    expect(material.fragmentShader).toContain('gl_PointCoord');
    expect(material.vertexShader).toContain('float edge = 1.0 - smoothstep(0.72, 1.0, radius)');
    expect(material.vertexShader).toContain('* smoothstep(0.18, 0.72, shafts) * sideLevel');
    expect(material.vertexShader).toContain('mask = (1.0 - smoothstep(0.55, 1.0, aSeed.y)) * cyberLevel');
    expect(material.uniforms.cyberColumns.value).toHaveLength(6);
    expect(CYBER_NEON_COLUMNS).toHaveLength(6);
    dust.setLighting(1, 0.8, key, side, 1.02, 0.6, 0.4);
    expect(dust.snapshot()).toMatchObject({ keyLevel: 1, sideLevel: 0.6, cyberLevel: 0.4 });
    expect(material.uniforms.keyOrigin.value.toArray()).toEqual([0, 10, 0]);
    expect(material.uniforms.breath.value).toBeCloseTo(1.02);
    const drift = dust.points.geometry.getAttribute('aDrift') as THREE.BufferAttribute;
    expect(Array.from(drift.array).every(value => value === 0)).toBe(true);
    dust.tick(0.016, true);
    expect(Array.from(drift.array).some(value => value !== 0)).toBe(true);
    expect(Array.from(drift.array).every(value => Math.abs(value) <= 0.16 && Number.isFinite(value))).toBe(true);
    expect(dust.snapshot().time).toBeCloseTo(0.016);
    dust.tick(0.016, false);
    expect(dust.snapshot().time).toBeCloseTo(0.016);
    dust.setQuality('medium');
    expect(dust.snapshot().count).toBe(192);
    dust.setQuality('low');
    expect(dust.snapshot()).toMatchObject({ count: 64, quality: 'low' });
    dust.setPixelRatio(1.5);
    expect(material.uniforms.pixelRatio.value).toBe(1.5);
    dust.dispose();
    expect(dust.points.parent).toBeNull();
    expect(scene.children).not.toContain(dust.points);
    dust.dispose();
  });

  it('keeps the sunset side light but removes geometric Tyndall cones', () => {
    const { scene, lights } = stage();
    lights.setTheme(SCENE_THEMES.sunset.state);
    lights.setQuality('high');
    lights.tick(0.016, false);
    expect(scene.getObjectByName('sunset-side-light')).toBe(lights.side);
    expect(lights.snapshot()).toMatchObject({ sideIntensity: 180, sideBeamsVisible: 0 });
    expect(scene.getObjectByName('sunset-tyndall-beams')).toBeUndefined();
  });

  it('renders sunset as one seamless analytic-gradient skybox without noise, ridges or city blocks', () => {
    const scene = new THREE.Scene();
    const backdrops = createThemeBackdrops(scene);
    cleanups.push(() => backdrops.dispose());
    const sky = scene.getObjectByName('theme-sunset-skybox') as THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    expect(backdrops.snapshot()).toMatchObject({ skybox: true, sunsetLayers: 1, sunsetWindows: 0, sunsetCloudProjection: 'analytic-gradient' });
    expect(sky.material.fragmentShader).toContain('smoothstep(-0.16, -0.015, h)');
    expect(sky.material.fragmentShader).not.toMatch(/noise|fbm|atan\s*\(|texture/);
    expect(sky.material.fog).toBe(false);
    expect(sky.material.side).toBe(THREE.BackSide);
    expect(sky.material.uniforms.time).toBeDefined();
    backdrops.tick(0.5, true);
    expect(backdrops.snapshot().sunsetTime).toBeCloseTo(0.5);
    backdrops.tick(0.5, false);
    expect(backdrops.snapshot().sunsetTime).toBeCloseTo(0.5);
    expect(scene.getObjectByName('theme-sunset-distant-city')).toBeUndefined();
    expect(scene.getObjectByName('theme-sunset-ridge-1')).toBeUndefined();
  });

  it('builds rolling meadow terrain with instanced low-poly grass, flowers and petals', () => {
    const scene = new THREE.Scene();
    const meadow = createStageMeadow(scene);
    cleanups.push(() => meadow.dispose());
    meadow.setTheme(SCENE_THEMES.sunset.state);
    expect(meadow.snapshot()).toMatchObject({ visible: true, quality: 'high', technique: 'instanced-low-poly-meadow',
      terrain: { shape: 'radial-circle', radius: 38, rings: 92, segments: 160, vertexColored: true, edgeFade: [27, 38] },
      grass: { count: 36000, capacity: 36000, trianglesPerInstance: 16 },
      flowers: { count: 1800, capacity: 1800, trianglesPerInstance: 20 },
      petals: { count: 180, capacity: 180 },
      wind: { shaderDriven: true }, clearance: { keyboard: true, musicStand: true, playerCorridor: true } });
    expect(meadowHeightAt(0, 0)).toBeCloseTo(-0.02, 6);
    expect(meadowHeightAt(10, -10)).toBeGreaterThan(0.2);
    expect(scene.getObjectByName('sunset-meadow-terrain')).toBeDefined();
    expect(scene.getObjectByName('sunset-meadow-grass')).toBeInstanceOf(THREE.InstancedMesh);
    expect(scene.getObjectByName('sunset-meadow-flower-heads')).toBeInstanceOf(THREE.InstancedMesh);
    expect(scene.getObjectByName('sunset-meadow-petals')).toBeInstanceOf(THREE.Points);
    meadow.tick(0.2, false);
    expect(meadow.snapshot().wind.time).toBe(0);
    meadow.tick(0.2, true);
    expect(meadow.snapshot().wind.time).toBeCloseTo(0.2);
    meadow.setQuality('medium');
    expect(meadow.snapshot()).toMatchObject({ grass: { count: 16000 }, flowers: { count: 800 }, petals: { count: 90 } });
    meadow.setQuality('low');
    expect(meadow.snapshot()).toMatchObject({ grass: { count: 6000 }, flowers: { count: 320 }, petals: { count: 40 } });
    meadow.setTheme(SCENE_THEMES.classical.state);
    expect(meadow.snapshot().visible).toBe(false);
  });

  it('adds six additive cyber neon shafts aligned with dust columns', () => {
    const scene = new THREE.Scene();
    const backdrops = createThemeBackdrops(scene);
    cleanups.push(() => backdrops.dispose());
    expect(backdrops.snapshot().neonShafts).toBe(6);
    const shafts = scene.getObjectByName('theme-cyberpunk-backdrop')?.children.filter(object => object.name === 'theme-cyberpunk-neon-shaft') ?? [];
    expect(shafts).toHaveLength(6);
    for (const [index, shaft] of shafts.entries()) {
      expect(shaft.position.x).toBeCloseTo(CYBER_NEON_COLUMNS[index].x);
      expect((shaft as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>).material.blending).toBe(THREE.AdditiveBlending);
    }
  });

  it('wraps the stage in static velvet walls outside the menu orbit', () => {
    const { curtain, scene } = stage();
    expect(curtain.snapshot().environment).toEqual({ walls: 5, backZ: -14.5, sideX: 12.8 });
    const back = scene.getObjectByName('stage-curtain-environment-back') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    const left = scene.getObjectByName('stage-curtain-environment-left') as THREE.Mesh;
    const right = scene.getObjectByName('stage-curtain-environment-right') as THREE.Mesh;
    expect(back.position.toArray()).toEqual([0, 7, -14.5]);
    expect(left.position.x).toBe(-12.8);
    expect(right.position.x).toBe(12.8);
    expect(scene.getObjectByName('stage-curtain-environment-return-left')).toBeDefined();
    expect(scene.getObjectByName('stage-curtain-environment-return-right')).toBeDefined();
    expect(back.material.side).toBe(THREE.DoubleSide);
    const z = Array.from(back.geometry.attributes.position.array).filter((_, index) => index % 3 === 2);
    expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.4);
  });

  it('generates a local wooden plank floor texture, dark seams and a spotlight pool', () => {
    const { scene, floor } = stage();
    expect(floor.floor.name).toBe('stage-wood-floor');
    expect(floor.floor.rotation.x).toBeCloseTo(-Math.PI / 2);
    expect(floor.floor.material.map).toBe(floor.texture);
    expect(floor.floor.material.roughness).toBe(0.68);
    expect(floor.floor.material.clearcoat).toBe(0.12);
    expect(floor.floor.material.normalMap).toBe(floor.normalMap);
    expect(floor.floor.material.roughnessMap).toBe(floor.roughnessMap);
    expect(floor.floor.material.aoMap).toBe(floor.aoMap);
    expect(floor.contact.name).toBe('piano-contact-shadow');
    expect(floor.reflection.visible).toBe(true);
    expect(floor.reflectionOpacity).toBe(0.22);
    expect(floor.snapshot().reflection).toMatchObject({ opacity: 0.22, woodModulated: 1, realtime: true, fresnel: true });
    expect((floor.reflection.material as THREE.ShaderMaterial).uniforms.blur.value.toArray()).toEqual([1 / 420, 1 / 240]);
    floor.setQuality('high');
    expect(floor.snapshot().reflection).toMatchObject({ textureWidth: 768, textureHeight: 512 });
    floor.setQuality('medium');
    expect(floor.snapshot().reflection).toMatchObject({ visible: true, opacity: 0.22 * 0.75, textureWidth: 512, textureHeight: 320 });
    floor.setQuality('low');
    expect(floor.reflection.visible).toBe(false);
    expect(floor.texture.image.width).toBe(256);
    expect(floor.texture.image.height).toBe(256);
    expect(floor.texture.repeat.toArray()).toEqual([4, 4]);
    expect(floor.pool.name).toBe('spotlight-floor-pool');
    expect(floor.pool.material.uniforms.opacity.value).toBe(0);
    expect(scene.children.some(object => object.name === 'stage-wood-floor')).toBe(true);
  });

  it('removes the sunset flat floor and delegates the ground to the meadow', () => {
    const { scene, floor } = stage();
    floor.setTheme(SCENE_THEMES.sunset.state);
    expect(floor.snapshot()).toMatchObject({ woodFloorVisible: false, edgeFeathered: true });
    expect(scene.getObjectByName('theme-sunset-stone')).toBeUndefined();
    expect(floor.snapshot()).not.toHaveProperty('sunsetStone');
    expect(floor.contact.position.y).toBeCloseTo(0.006);
    expect(floor.snapshot().cloudGlow).toMatchObject({ visible: false, opacity: 0, color: '#ffb24d', shadowColor: '#241a29' });
    expect(floor.reflectionOpacity).toBe(0);
    expect(floor.reflection.visible).toBe(false);
    floor.setQuality('medium');
    floor.setTheme(SCENE_THEMES.sunset.state);
    expect(floor.reflectionOpacity).toBe(0);

    const atmosphere = createStageAtmosphere(scene);
    cleanups.push(() => atmosphere.dispose());
    atmosphere.setTheme(SCENE_THEMES.sunset.state);
    expect(atmosphere.snapshot().groundFog).toMatchObject({ visible: true, maxHeight: 1.15, layers: 0, puffs: 0, drifting: true, color: '#ffb24d', technique: 'raymarched' });
    expect(atmosphere.snapshot().cloudSea).toMatchObject({ visible: true, layers: 0, horizontalLayers: 0, verticalLayers: 0,
      height: 0.16, maxHeight: 5.8, drifting: true, color: '#ffb24d', shadowColor: '#241a29', technique: 'raymarched' });
    expect(scene.children.some(object => object.name.startsWith('theme-cloud-sea-'))).toBe(false);
    expect(scene.children.some(object => object.name.startsWith('theme-ground-fog-'))).toBe(false);
    expect(scene.children.some(object => object instanceof THREE.Sprite)).toBe(false);
    atmosphere.setQuality('low');
    expect(atmosphere.snapshot().cloudSea.visible).toBe(false);
    expect(atmosphere.snapshot().groundFog.visible).toBe(false);
  });

  it('gives cyberpunk wet asphalt PBR maps and a feathered edge without fog sprites', () => {
    const { scene, floor } = stage();
    floor.setTheme(SCENE_THEMES.cyberpunk.state);
    expect(floor.snapshot()).toMatchObject({ woodFloorVisible: false, edgeFeathered: true });
    expect(floor.snapshot().cyberpunkAsphalt).toMatchObject({ visible: true, opacity: 1, roughness: 0.24, metalness: 0.12, normalMapped: true, roughnessMapped: true, clearcoat: 0.95, alphaMapped: true });
    const asphalt = scene.getObjectByName('theme-cyberpunk-asphalt') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;
    expect(asphalt.material.roughnessMap).toBeTruthy();
    expect(asphalt.material.aoMap).toBeTruthy();
    const atmosphere = createStageAtmosphere(scene);
    cleanups.push(() => atmosphere.dispose());
    atmosphere.setTheme(SCENE_THEMES.cyberpunk.state);
    expect(atmosphere.snapshot().groundFog).toMatchObject({ visible: true, layers: 0, puffs: 0, color: '#647cff', secondaryColor: '#42d9ff', technique: 'raymarched' });
    expect(scene.children.some(object => object instanceof THREE.Sprite)).toBe(false);
  });

  it('opens and closes velvet curtains with smooth progress and preserves static folds on low quality', () => {
    const { curtain, scene } = stage();
    expect(curtain.snapshot()).toMatchObject({ progress: 0, target: 0, dynamicFolds: true });
    curtain.setOpen(true, 1800);
    curtain.tick(0.9);
    expect(curtain.snapshot().progress).toBeGreaterThan(0.45);
    expect(curtain.snapshot().progress).toBeLessThan(0.55);
    curtain.setQuality('low');
    const version = ((curtain as unknown as { panels: { geometry: THREE.BufferGeometry }[] }).panels[0].geometry.attributes.position as THREE.BufferAttribute).version;
    curtain.tick(1);
    expect(curtain.snapshot()).toMatchObject({ dynamicFolds: false, target: 1, progress: 1 });
    expect(((curtain as unknown as { panels: { geometry: THREE.BufferGeometry }[] }).panels[0].geometry.attributes.position as THREE.BufferAttribute).version).toBe(version);
    curtain.setOpen(false, 1400); curtain.tick(0.7); curtain.tick(0.7);
    expect(curtain.snapshot()).toMatchObject({ progress: 0, target: 0 });
    curtain.dispose();
    expect(scene.children.filter(object => object.name.startsWith('stage-curtain-'))).toHaveLength(0);
  });

  it('front cloth keeps non-mirrored ring inertia, changing folds and finite particle positions', () => {
    const { curtain, scene } = stage();
    curtain.setOpen(true, 6400);
    let previous = 0, maxRingSpeed = 0, minFold = Infinity, maxFold = -Infinity, minSway = Infinity, maxSway = -Infinity;
    let asymmetric = false;
    for (let frame = 0; frame < 130; frame++) {
      curtain.tick(0.05);
      const state = curtain.snapshot();
      expect(state.seamGap, JSON.stringify({ frame, left: state.cloth, right: state.clothRight })).toBeGreaterThanOrEqual(0.06);
      expect(state.cloth.leaderX).toBeLessThanOrEqual(state.cloth.tailX);
      expect(state.clothRight.leaderX).toBeGreaterThanOrEqual(state.clothRight.tailX);
      expect(state.cloth.tailX).toBeLessThanOrEqual(-0.03);
      expect(state.clothRight.tailX).toBeGreaterThanOrEqual(0.03);
      expect(state.cloth.u).toBeGreaterThanOrEqual(previous);
      previous = state.cloth.u;
      maxRingSpeed = Math.max(maxRingSpeed, state.cloth.ringSpeed, state.clothRight.ringSpeed);
      minFold = Math.min(minFold, state.cloth.foldDepth, state.clothRight.foldDepth);
      maxFold = Math.max(maxFold, state.cloth.foldDepth, state.clothRight.foldDepth);
      minSway = Math.min(minSway, state.cloth.bottomSway, state.clothRight.bottomSway);
      maxSway = Math.max(maxSway, state.cloth.bottomSway, state.clothRight.bottomSway);
      if (frame === 64) asymmetric = Math.abs(state.cloth.leaderX + state.clothRight.leaderX) > 0.01;
      for (const name of ['stage-curtain-cloth-left-mesh', 'stage-curtain-cloth-right-mesh']) {
        const positions = (scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry>).geometry.attributes.position.array;
        expect(Array.from(positions).every(Number.isFinite)).toBe(true);
      }
    }
    curtain.tick(0.05);
    const state = curtain.snapshot();
    expect(asymmetric).toBe(true);
    expect(maxRingSpeed).toBeGreaterThan(0.2);
    expect(maxFold - minFold).toBeGreaterThan(0.01);
    expect(maxSway - minSway).toBeGreaterThan(0.005);
    expect(state).toMatchObject({ progress: 1, target: 1 });
    expect(state.cloth.leaderX).toBeCloseTo(-13.8);
    expect(state.cloth.tailX).toBeCloseTo(-12);
    expect(state.clothRight.leaderX).toBeCloseTo(13.8);
    expect(state.clothRight.tailX).toBeCloseTo(12);
    expect(state.cloth.leaderZ).toBeCloseTo(2.04);
    expect(state.clothRight.leaderZ).toBeCloseTo(2.12);
    curtain.setQuality('low');
    curtain.setOpen(false, 1600);
    for (let frame = 0; frame < 34; frame++) curtain.tick(0.05);
    expect(curtain.snapshot()).toMatchObject({ progress: 0, target: 0, cloth: { u: 0, simulate: false }, clothRight: { u: 0, simulate: false } });
    expect(curtain.snapshot().seamGap).toBeCloseTo(0.06);
    expect(curtain.snapshot().clothRight.leaderZ - curtain.snapshot().cloth.leaderZ).toBeCloseTo(0.08);
  });

  it('gathers all curtains outside the complete menu orbit instead of pushing their rings outward', () => {
    const { curtain, scene } = stage();
    curtain.setOpen(true, 0);
    const state = curtain.snapshot();
    expect(state.cloth.u).toBe(1);
    expect(state.cloth.leaderX).toBeCloseTo(-13.8);
    expect(state.cloth.tailX).toBeCloseTo(-12);
    expect(state.clothRight.u).toBe(1);
    expect(state.clothRight.leaderX).toBeCloseTo(13.8);
    expect(state.clothRight.tailX).toBeCloseTo(12);
    expect(scene.getObjectByName('stage-curtain-rear-left')?.position.x).toBeCloseTo(-12.15);
    expect(scene.getObjectByName('stage-curtain-rear-right')?.position.x).toBeCloseTo(12.15);
    expect(scene.getObjectByName('stage-curtain-wing-left')?.position.x).toBeCloseTo(-13.8);
    expect(scene.getObjectByName('stage-curtain-wing-right')?.position.x).toBeCloseTo(13.8);
  });

  it('builds a soft key, paired top rims, low cool fills and a warm floor bounce', () => {
    const { lights, scene } = stage();
    lights.setIntensity(1); lights.tick(1, true);
    const baseline = lights.snapshot();
    expect(baseline.intensity).toBeGreaterThan(334);
    expect(baseline.intensity).toBeLessThan(340);
    expect(baseline.penumbra).toBe(1);
    expect(lights.spot.position.toArray()).toEqual([0.2, 10, -0.72]);
    expect(lights.spot.angle).toBeCloseTo(Math.PI / 6);
    expect(lights.spot.castShadow).toBe(true);
    expect(baseline.rimLeftPosition[0]).toBeLessThan(0);
    expect(baseline.rimRightPosition[0]).toBeGreaterThan(0);
    expect(baseline.rimLeftPosition[1]).toBe(8);
    expect(baseline.rimRightPosition[1]).toBe(8);
    expect(baseline.rimLeftIntensity).toBeGreaterThan(0);
    expect(baseline.rimRightIntensity).toBeGreaterThan(baseline.rimLeftIntensity);
    expect(baseline.rimLeftColor).toBe('#b7c8e2');
    expect(baseline.rimRightColor).toBe('#9db9dc');
    expect(baseline.fillLeftPosition[1]).toBeLessThan(2);
    expect(baseline.fillRightPosition[1]).toBeLessThan(2);
    expect(baseline.fillLeftIntensity).toBeLessThan(baseline.intensity / 10);
    expect(baseline.fillRightIntensity).toBeLessThan(baseline.intensity / 10);
    expect(baseline.bouncePosition[1]).toBeLessThan(0.3);
    expect(baseline.bounceIntensity).toBeLessThan(baseline.fillLeftIntensity);
    expect(baseline.bounceColor).toBe('#ffd39a');
    expect(scene.getObjectByName('studio-fill-left')).toBeInstanceOf(THREE.PointLight);
    expect(scene.getObjectByName('studio-fill-right')).toBeInstanceOf(THREE.PointLight);
    expect(scene.getObjectByName('studio-floor-bounce')).toBeInstanceOf(THREE.PointLight);
    expect(baseline.shadowCasters).toBe(1);
    expect(baseline.auxiliaryShadowCasters).toBe(0);

    lights.setCinematic(1); lights.tick(1, true);
    const cinematic = lights.snapshot();
    expect(cinematic.intensity).toBeGreaterThan(226);
    expect(cinematic.intensity).toBeLessThan(232);
    expect(cinematic.intensity).toBeLessThan(baseline.intensity);
    expect(cinematic.rimLeftIntensity).toBeGreaterThan(baseline.rimLeftIntensity);
    expect(cinematic.rimRightIntensity).toBeGreaterThan(baseline.rimRightIntensity);
    expect(cinematic.fillLeftIntensity).toBeLessThan(baseline.fillLeftIntensity);
    expect(cinematic.fillRightIntensity).toBeLessThan(baseline.fillRightIntensity);
    expect(cinematic.ambientIntensity).toBeCloseTo(0.0189);
    expect(cinematic.hemisphereIntensity).toBeCloseTo(0.072);
    lights.setCinematic(0); lights.tick(1, false);
    expect(lights.snapshot().ambientIntensity).toBeCloseTo(0.045);
  });

  it('breathes the key light smoothly from 95 to 105 percent and freezes for reduced motion', () => {
    const { lights } = stage();
    lights.setIntensity(1);
    const ratios: number[] = [];
    for (let frame = 0; frame < 220; frame++) {
      lights.tick(0.05, false);
      const state = lights.snapshot();
      ratios.push(state.intensity / state.baseIntensity);
      expect(state.intensity / state.baseIntensity).toBeCloseTo(state.breath);
    }
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(0.95);
    expect(Math.max(...ratios)).toBeLessThanOrEqual(1.05);
    expect(Math.min(...ratios)).toBeLessThan(0.955);
    expect(Math.max(...ratios)).toBeGreaterThan(1.045);
    expect(lights.snapshot().breathAmplitude).toBe(0.05);
    const before = lights.snapshot().intensity;
    lights.tick(1, true);
    expect(lights.snapshot().breath).toBe(1);
    expect(lights.snapshot().intensity).toBeCloseTo(lights.snapshot().baseIntensity);
    expect(lights.snapshot().intensity).not.toBe(before);
    lights.tick(3, true);
    expect(lights.snapshot().breath).toBe(1);
    expect(lights.snapshot().intensity).toBeCloseTo(lights.snapshot().baseIntensity);
  });

  it('brightens and warms only the key with combo energy, then restores persisted lighting immediately', () => {
    const { lights } = stage();
    const settings = { ...DEFAULT_LIGHTING, intensity: 0.63, color: '#aabbcc' };
    lights.setLighting(settings);
    lights.setIntensity(0.8); lights.tick(0, true);
    const baseline = lights.snapshot();
    const baselineHsl = lights.spot.color.getHSL({ h: 0, s: 0, l: 0 });
    const baselineWarmth = lights.spot.color.r / lights.spot.color.b;

    lights.setComboEnergy(1); lights.tick(0, true);
    const energized = lights.snapshot();
    const energizedHsl = lights.spot.color.getHSL({ h: 0, s: 0, l: 0 });
    expect(energized.comboEnergy).toBe(1);
    expect(energized.intensity).toBeCloseTo(baseline.intensity * 1.18);
    expect(energizedHsl.s).toBeGreaterThanOrEqual(baselineHsl.s - 1e-6);
    expect(lights.spot.color.r / lights.spot.color.b).toBeGreaterThan(baselineWarmth);
    expect(energized.color).not.toBe(baseline.color);
    expect(energized.rimLeftIntensity).toBe(baseline.rimLeftIntensity);
    expect(energized.rimRightIntensity).toBe(baseline.rimRightIntensity);
    expect(energized.fillLeftIntensity).toBe(baseline.fillLeftIntensity);
    expect(energized.fillRightIntensity).toBe(baseline.fillRightIntensity);
    expect(energized.bounceIntensity).toBe(baseline.bounceIntensity);
    expect(energized.auxiliaryShadowCasters).toBe(0);

    lights.setComboEnergy(0); lights.tick(0, true);
    expect(lights.snapshot()).toMatchObject({ intensity: baseline.intensity, color: baseline.color, comboEnergy: 0,
      intensityLevel: settings.intensity, preset: settings.preset });
    lights.setQuality('low'); lights.setComboEnergy(1); lights.tick(0, true);
    expect(lights.snapshot()).toMatchObject({ shadowCasters: 0, auxiliaryShadowCasters: 0 });
  });

  it('keeps combo dust within quality caps and resets its transient energy', () => {
    const scene = new THREE.Scene();
    const dust = createBeamDust(scene);
    cleanups.push(() => dust.dispose());
    const key = new THREE.SpotLight();
    const side = new THREE.SpotLight();
    scene.add(key, key.target, side, side.target);
    cleanups.push(() => { key.dispose(); side.dispose(); });
    dust.setLighting(1, 1, key, side, 1, 0, 0);
    const material = dust.points.material as THREE.ShaderMaterial;
    expect(dust.points.geometry.drawRange.count).toBe(384);
    dust.setComboEnergy(0.5);
    expect(material.uniforms.comboEnergy.value).toBe(0.5);
    expect(dust.points.geometry.drawRange.count).toBe(384);
    dust.setQuality('medium');
    expect(dust.snapshot()).toMatchObject({ count: 192, capacity: 384, comboEnergy: 0.5 });
    dust.setQuality('low');
    expect(dust.snapshot()).toMatchObject({ count: 64, capacity: 384, quality: 'low' });
    dust.setComboEnergy(2);
    expect(material.uniforms.comboEnergy.value).toBe(1);
    expect(dust.snapshot().count).toBe(64);
    dust.tick(0.1, true);
    expect(dust.snapshot().time).toBeCloseTo(0.185);
    dust.setComboEnergy(0);
    expect(dust.snapshot()).toMatchObject({ count: 64, comboEnergy: 0 });
    expect(dust.points.geometry.drawRange.count).toBe(64);
    const time = dust.snapshot().time;
    dust.tick(0.1, false);
    expect(dust.snapshot().time).toBe(time);
  });

  it('adds only a bounded transient glow to ambient motes', () => {
    const scene = new THREE.Scene();
    const atmosphere = createStageAtmosphere(scene);
    cleanups.push(() => atmosphere.dispose());
    atmosphere.setLighting(1, 1);
    const material = atmosphere.points.material as THREE.ShaderMaterial;
    expect(material.uniforms.comboEnergy.value).toBe(0);
    atmosphere.setComboEnergy(1);
    expect(material.uniforms.comboEnergy.value).toBe(1);
    expect(material.fragmentShader).toContain('mix(colorA, colorB, vTint)');
    atmosphere.setComboEnergy(0);
    expect(material.uniforms.comboEnergy.value).toBe(0);
    expect(atmosphere.snapshot().count).toBe(64);
  });

  it('fades and focuses the warm spotlight while only the key casts shadows', () => {
    const { lights, floor } = stage();
    lights.setIntensity(1); lights.tick(1, false);
    expect(lights.spot.intensity).toBeGreaterThan(150);
    expect(lights.snapshot().rimRightIntensity).toBeGreaterThan(0);
    expect(floor.pool.material.uniforms.opacity.value).toBeGreaterThan(0.05);
    const wide = lights.spot.angle;
    lights.setFocus(true, 1200); lights.tick(1.2, false);
    expect(lights.snapshot().angle).toBeLessThan(wide);
    expect(lights.snapshot().focused).toBe(true);
    lights.setQuality('medium');
    expect(lights.spot.castShadow).toBe(true);
    expect(lights.spot.shadow.mapSize.x).toBe(1024);
    expect(lights.snapshot().shadowCasters).toBe(1);
    lights.setQuality('low');
    expect(lights.beam.visible).toBe(true);
    expect(lights.spot.castShadow).toBe(false);
    expect(lights.snapshot().shadowCasters).toBe(0);
    lights.tick(1, true);
    expect(lights.snapshot().beamVisible).toBe(true);
    expect(lights.snapshot().fillLeftIntensity).toBe(10);
    expect(lights.snapshot().fillRightIntensity).toBe(12);
    expect(lights.snapshot().bounceIntensity).toBe(2.5);
  });
});
