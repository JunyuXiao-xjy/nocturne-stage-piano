import { chromium, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error' || /Feedback loop formed/i.test(message.text())) errors.push(message.text());
});
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => {
    window.__pianoQA.setQuality('high');
    window.__pianoQA.setCamera('play');
    window.__pianoQA.setCameraAxis('x', 3.6);
    window.__pianoQA.setCameraAxis('y', 0.72);
    window.__pianoQA.setCameraAxis('z', 4.6);
    window.__pianoQA.setCameraTargetAxis('x', 0);
    window.__pianoQA.setCameraTargetAxis('y', 0.28);
    window.__pianoQA.setCameraTargetAxis('z', 0);
  });

  await check('金色大厅实时木纹倒影、受光灰尘与主光呼吸', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('classical'));
    await expect.poll(async () => (await state()).scene.theme, { timeout: 6000 }).toMatchObject({ theme: 'classical', transitioning: false, progress: 1 });
    await page.waitForTimeout(800);
    const scene = (await state()).scene;
    expect(scene.beamDust).toMatchObject({ count: 384, capacity: 384, quality: 'high', visible: true, motion: 'brownian', lightMasked: true, sideLevel: 0, cyberLevel: 0 });
    expect(scene.floorSurface.reflection).toMatchObject({ visible: true, opacity: 0.22, textureWidth: 768, textureHeight: 512, woodModulated: 1, realtime: true, fresnel: true });
    expect(scene.floorReflectionOpacity).toBeCloseTo(0.22);
    expect(scene.light.breathAmplitude).toBe(0.05);
    expect(scene.light.intensity / scene.light.baseIntensity).toBeGreaterThanOrEqual(0.95);
    expect(scene.light.intensity / scene.light.baseIntensity).toBeLessThanOrEqual(1.05);
    const breathStart = scene.light.breath;
    const dustStart = scene.beamDust.time;
    await page.waitForTimeout(900);
    const animated = (await state()).scene;
    expect(animated.light.breath).not.toBe(breathStart);
    expect(animated.beamDust.time).toBeGreaterThan(dustStart);
    await page.screenshot({ path: fileURLToPath(new URL('micro-detail-01-hall-reflection.png', out)), fullPage: true });
    await page.keyboard.down('a');
    await page.waitForTimeout(180);
    await page.screenshot({ path: fileURLToPath(new URL('micro-detail-02-hall-key-reflection.png', out)), fullPage: true });
    await page.keyboard.up('a');
  });

  await check('夕阳低机位呈现起伏花海、实例化花草与低角度逆光', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('sunset'));
    await expect.poll(async () => (await state()).scene.theme, { timeout: 6000 }).toMatchObject({ theme: 'sunset', transitioning: false, progress: 1 });
    await page.waitForTimeout(800);
    const scene = (await state()).scene;
    expect(scene.atmosphere.groundFog).toMatchObject({ visible: true, layers: 0, puffs: 0, maxHeight: 1.15, drifting: true, color: '#ffb24d', technique: 'raymarched' });
    expect(scene.beamDust).toMatchObject({ count: 384, visible: true, lightMasked: true });
    expect(scene.beamDust.sideLevel).toBeCloseTo(1);
    expect(scene.beamDust.cyberLevel).toBe(0);
    expect(scene.atmosphere.cloudSea).toMatchObject({ visible: true, layers: 0, horizontalLayers: 0, verticalLayers: 0,
      height: 0.16, maxHeight: 5.8, color: '#ffb24d', shadowColor: '#241a29', technique: 'raymarched' });
    expect(scene.post.volumeFog).toMatchObject({ active: true, technique: 'raymarched-3d', steps: 24, cloudSea: 0.18, groundFog: 0.32, color: '#ffb24d', shadowColor: '#241a29' });
    expect(scene.meadow).toMatchObject({ visible: true, quality: 'high', technique: 'instanced-low-poly-meadow',
      terrain: { shape: 'radial-circle', radius: 38, edgeFade: [27, 38] },
      grass: { count: 36000, capacity: 36000, trianglesPerInstance: 16 },
      flowers: { count: 1800, capacity: 1800, trianglesPerInstance: 20 },
      petals: { count: 180, capacity: 180 }, wind: { shaderDriven: true },
      clearance: { keyboard: true, musicStand: true, playerCorridor: true } });
    expect(scene.meadow.terrain.maxHeight).toBeGreaterThan(scene.meadow.terrain.minHeight + 0.5);
    expect(scene.floorSurface).toMatchObject({ woodFloorVisible: false, edgeFeathered: true });
    expect(scene.floorSurface.sunsetStone).toBeUndefined();
    expect(scene.floorSurface.cloudGlow).toMatchObject({ visible: false, opacity: 0 });
    expect(scene.floorReflection).toBe(false);
    expect(scene.floorReflectionOpacity).toBe(0);
    expect(scene.light.keyPosition[2]).toBeCloseTo(-10);
    expect(scene.light.ambientIntensity).toBeLessThan(0.05);
    expect(scene.post.godraysActive).toBe(true);
    expect(scene.post.sideGodrays).toBe(true);
    expect(scene.post.sideVolumetricStrength).toBe(1);
    expect(scene.post.sideVolumetricColor).toBe('#ffc49a');
    expect(scene.light.sideIntensity).toBeCloseTo(180);
    expect(scene.light.sideColor).toBe('#ffc49a');
    expect(scene.light.sidePosition).toEqual([-3, 3.5, 3]);
    expect(scene.light.sideAngle).toBeCloseTo(0.65);
    expect(scene.light.sideBeamsVisible).toBe(0);
    expect(scene.backdrops).toMatchObject({ sunset: 1, skybox: true, sunsetLayers: 1, sunsetWindows: 0, sunsetCloudProjection: 'analytic-gradient' });
    expect(scene.bench.heightCm).toBeCloseTo(46.1, 1);
    expect(scene.bench.keyboardGapCm).toBeCloseTo(13.3, 1);
    expect(scene.light.shadowCasters).toBe(1);
    expect(scene.post.godraysActive).toBe(true);
    expect(scene.post.volumetricStrength).toBeGreaterThan(1);
    const flowStart = scene.post.volumeFog.time;
    const windStart = scene.meadow.wind.time;
    await page.waitForTimeout(600);
    expect((await state()).scene.post.volumeFog.time).toBeGreaterThan(flowStart);
    expect((await state()).scene.meadow.wind.time).toBeGreaterThan(windStart);
    await page.screenshot({ path: fileURLToPath(new URL('meadow-01-sunset-low-camera.png', out)), fullPage: true });
    await page.screenshot({ path: fileURLToPath(new URL('meadow-02-sunset-side.png', out)), fullPage: true });
    await page.waitForTimeout(3200);
    await page.screenshot({ path: fileURLToPath(new URL('meadow-03-sunset-wind.png', out)), fullPage: true });
    await page.evaluate(() => {
      window.__pianoQA.setCameraAxis('x', 5.5);
      window.__pianoQA.setCameraAxis('y', 1.6);
      window.__pianoQA.setCameraAxis('z', 7.5);
      window.__pianoQA.setCameraTargetAxis('y', 1.1);
    });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: fileURLToPath(new URL('sunset-side-godrays-wide.png', out)), fullPage: true });
  });

  await check('夕阳俯视、拉远与移动端保持花海地形且无透明棋盘格', async () => {
    await page.evaluate(() => {
      window.__pianoQA.setQuality('high');
      window.__pianoQA.setCamera('top');
    });
    await expect.poll(async () => (await state()).scene.preset, { timeout: 10000 }).toBe('top');
    await page.waitForTimeout(700);
    await page.screenshot({ path: fileURLToPath(new URL('sunset-overhead-after-top.png', out)), fullPage: true });
    await page.evaluate(() => {
      window.__pianoQA.setCamera('menu');
      window.__pianoQA.setCameraAxis('x', 7.5);
      window.__pianoQA.setCameraAxis('y', 10);
      window.__pianoQA.setCameraAxis('z', 11.5);
      window.__pianoQA.setCameraTargetAxis('x', 0);
      window.__pianoQA.setCameraTargetAxis('y', 0.6);
      window.__pianoQA.setCameraTargetAxis('z', 0);
    });
    await page.waitForTimeout(700);
    await page.screenshot({ path: fileURLToPath(new URL('sunset-overhead-after-far.png', out)), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.__pianoQA.setCamera('top'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: fileURLToPath(new URL('sunset-overhead-after-mobile.png', out)), fullPage: true });
    expect((await state()).scene.meadow).toMatchObject({ visible: true,
      grass: { count: 36000 }, flowers: { count: 1800 }, technique: 'instanced-low-poly-meadow' });
    await page.setViewportSize({ width: 1440, height: 1000 });
  });

  await check('赛博低机位呈现紫蓝薄雾与湿柏油反射', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('cyberpunk'));
    await expect.poll(async () => (await state()).scene.theme, { timeout: 6000 }).toMatchObject({ theme: 'cyberpunk', transitioning: false, progress: 1 });
    await page.waitForTimeout(800);
    const scene = (await state()).scene;
    expect(scene.beamDust).toMatchObject({ count: 384, visible: true, lightMasked: true, sideLevel: 0 });
    expect(scene.beamDust.cyberLevel).toBeCloseTo(1);
    expect(scene.backdrops.neonShafts).toBe(6);
    expect(scene.atmosphere.groundFog).toMatchObject({ visible: true, layers: 0, puffs: 0, color: '#647cff', secondaryColor: '#42d9ff', technique: 'raymarched' });
    expect(scene.post.volumeFog).toMatchObject({ active: true, technique: 'raymarched-3d', steps: 24, cloudSea: 0, groundFog: 0.82, color: '#647cff' });
    expect(scene.meadow.visible).toBe(false);
    expect(scene.light.sideIntensity).toBe(0);
    expect(scene.light.sideBeamsVisible).toBe(0);
    expect(scene.post.sideGodrays).toBe(false);
    expect(scene.post.sideVolumetricStrength).toBe(0);
    expect(scene.floorSurface.cyberpunkAsphalt).toMatchObject({ roughness: 0.24, metalness: 0.12, roughnessMapped: true, clearcoat: 0.95, alphaMapped: true });
    expect(scene.floorReflectionOpacity).toBeCloseTo(0.34);
    await page.screenshot({ path: fileURLToPath(new URL('floor-02-cyberpunk-low-camera.png', out)), fullPage: true });
  });

  await check('中画质以 12 步保留体积雾与主题联动', async () => {
    await page.evaluate(() => window.__pianoQA.setQuality('medium'));
    await expect.poll(async () => (await state()).scene.quality).toBe('medium');
    const scene = (await state()).scene;
    expect(scene.post.volumeFog).toMatchObject({ active: true, technique: 'raymarched-3d', steps: 12, cloudSea: 0, groundFog: 0.82 });
    expect(scene.beamDust).toMatchObject({ count: 192, quality: 'medium' });
    expect(scene.atmosphere.cloudSea.visible).toBe(false);
    expect(scene.meadow.visible).toBe(false);
  });

  await check('低画质保留花海并关闭体积雾、反射与体积光', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('sunset'));
    await expect.poll(async () => (await state()).scene.theme, { timeout: 6000 }).toMatchObject({ theme: 'sunset', transitioning: false, progress: 1 });
    await page.evaluate(() => window.__pianoQA.setQuality('low'));
    await expect.poll(async () => (await state()).scene.quality).toBe('low');
    const scene = (await state()).scene;
    expect(scene.atmosphere.groundFog.visible).toBe(false);
    expect(scene.atmosphere.cloudSea.visible).toBe(false);
    expect(scene.beamDust).toMatchObject({ count: 64, quality: 'low', visible: true });
    expect(scene.post.volumeFog).toMatchObject({ active: false, steps: 0 });
    expect(scene.meadow).toMatchObject({ visible: true, grass: { count: 6000 }, flowers: { count: 320 }, petals: { count: 40 } });
    expect(scene.floorSurface.cloudGlow.visible).toBe(false);
    expect(scene.floorReflection).toBe(false);
    expect(scene.post.godrays).toBe(false);
    expect(scene.post.sideGodrays).toBe(false);
    expect(scene.light.sideIntensity).toBeCloseTo(180);
    expect(scene.light.sideBeamsVisible).toBe(0);
    expect(scene.light.shadowCasters).toBe(0);
    await page.screenshot({ path: fileURLToPath(new URL('meadow-04-sunset-low-quality.png', out)), fullPage: true });
  });

  await check('减少动态效果时冻结灰尘与主光呼吸', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(async () => (await state()).scene.cinematic.reducedMotion).toBe(true);
    await expect.poll(async () => (await state()).scene.light.breath).toBe(1);
    const scene = (await state()).scene;
    expect(scene.motion).toBe(false);
    expect(scene.beamDust.visible).toBe(true);
    const dustTime = scene.beamDust.time;
    const intensity = scene.light.intensity;
    const skyTime = scene.backdrops.sunsetTime;
    const meadowTime = scene.meadow.wind.time;
    await page.waitForTimeout(700);
    expect((await state()).scene.beamDust.time).toBe(dustTime);
    expect((await state()).scene.light.intensity).toBeCloseTo(intensity);
    expect((await state()).scene.backdrops.sunsetTime).toBe(skyTime);
    expect((await state()).scene.meadow.wind.time).toBe(meadowTime);
  });

  expect(errors).toEqual([]);
  console.log(`FLOOR QA: ${checks.length} checks passed`);
} finally {
  await browser.close();
}
