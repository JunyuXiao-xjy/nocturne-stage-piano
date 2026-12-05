import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1200 } });
const page = await context.newPage();
const errors = [], warnings = [], requests = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); if (message.type() === 'warning') warnings.push(message.text()); });
page.on('request', request => requests.push(request.url()));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const keys = async () => (await state()).scene.animation.keys;
const key = async midi => (await keys()).find(k => k.midi === midi);
const frames = async (count = 30) => page.evaluate(n => new Promise(resolve => {
  let i = 0; const frame = () => { if (++i >= n) resolve(); else requestAnimationFrame(frame); }; requestAnimationFrame(frame);
}), count);
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await page.keyboard.down('KeyQ');
  await expect.poll(async () => (await state()).scene?.status, { timeout: 60000 }).toBe('ready');
  await frames(45);
  await check('GLB loads 88 independent keys and synchronizes held state in free play', async () => {
    const s = await state();
    expect(s.scene.animation.keys).toHaveLength(88);
    expect(s.scene.animation.uniqueMaterials).toBe(88);
    expect(s.scene.animation.cloneCount).toBe(88);
    expect((await key(60)).pressed).toBe(true);
    expect((await key(60)).highlight).toBeGreaterThan(0.9);
  });
  await check('自由弹奏使用完整容纳钢琴、踏板、标识和琴凳的演奏机位', async () => {
    await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 10000 }).toBe(false);
    const s = await state();
    expect(s.scene.preset).toBe('play');
    expect(s.scene.cameraMoving).toBe(false);
    expect(s.scene.cameraPosition[0]).toBeCloseTo(0.27);
    expect(s.scene.cameraPosition[1]).toBeCloseTo(3.3);
    expect(s.scene.cameraPosition[2]).toBeCloseTo(4.4);
    expect(s.scene.cameraTarget).toEqual([0.27, 1.25, 0.28]);
  });
  await check('3D 键位与 Space 踏板提示默认显示、跟随真实几何并随按下高亮', async () => {
    await expect(page.locator('#labels-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.key-binding-3d')).toHaveCount(86);
    await expect(page.locator('.key-binding-3d:not([hidden])')).toHaveCount(30);
    await expect(page.locator('.sustain-pedal-binding')).toHaveText('Space');
    await expect(page.locator('.sustain-pedal-binding')).toBeVisible();
    await expect(page.locator('.key-binding-3d[data-midi="60"]')).toHaveAttribute('data-labels', ', Q');
    await expect(page.locator('.key-binding-3d[data-midi="60"]')).toHaveClass(/is-player/);
    await expect(page.locator('.key-binding-3d[data-midi="61"]')).toHaveClass(/black/);
    const anchor = await page.evaluate(() => window.__pianoQA.keyLabelScreen(60));
    const label = await page.locator('.key-binding-3d[data-midi="60"]').boundingBox();
    expect(Math.abs(label.x + label.width / 2 - anchor.x)).toBeLessThan(8);
    expect(Math.abs(label.y + label.height / 2 - anchor.y)).toBeLessThan(8);
    expect(await page.locator('.scene-key-labels').evaluate(el => getComputedStyle(el).opacity)).toBe('1');
    await page.locator('#scene-host').screenshot({ path: fileURLToPath(new URL('milestone-2-bindings.png', out)) });
  });
  await check('键位提示开关淡出淡入，八度切换后标签重新映射', async () => {
    await page.keyboard.up('KeyQ');
    await page.locator('#more-toggle').click();
    await page.locator('#labels-toggle').click();
    await expect(page.locator('.scene-key-labels')).toHaveClass(/labels-hidden/);
    await expect.poll(async () => page.locator('.scene-key-labels').evaluate(el => Number(getComputedStyle(el).opacity))).toBe(0);
    await page.locator('#more-toggle').click();
    await page.locator('#labels-toggle').click();
    await expect(page.locator('.scene-key-labels')).not.toHaveClass(/labels-hidden/);
    await expect.poll(async () => page.locator('.scene-key-labels').evaluate(el => Number(getComputedStyle(el).opacity))).toBe(1);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.key-binding-3d[data-midi="72"]')).toHaveAttribute('data-labels', ', Q');
    await page.keyboard.press('ArrowLeft');
    await frames(45);
  });
  await check('solid shell and key materials are opaque DoubleSide with a 0.01 near plane', async () => {
    const diagnostics = await page.evaluate(() => window.__pianoQA.diagnostics());
    expect(diagnostics.cameraNear).toBe(0.01);
    expect(diagnostics.cameraFar).toBe(100);
    expect(diagnostics.shells).toHaveLength(5);
    expect(diagnostics.shells.every(shell => shell.side === 2 && !shell.transparent
      && shell.opacity === 1 && shell.depthWrite && shell.alphaTest === 0)).toBe(true);
    expect(diagnostics.keyMeshes).toBe(88);
    expect(diagnostics.opaqueDoubleSidedKeys).toBe(88);
  });
  await check('fully opened curtains clear every sampled orbit sightline', async () => {
    const audit = await page.evaluate(() => window.__pianoQA.auditOrbitClearance(360));
    expect(audit.ready).toBe(true);
    expect(audit.samples).toBe(360);
    expect(audit.rays).toBe(360 * 8);
    expect(audit.blockedRays, JSON.stringify(audit.blocked)).toBe(0);
  });
  const keyEdge = await page.evaluate(() => window.__pianoQA.keyScreen(60));
  await page.locator('#scene-host').screenshot({ path: fileURLToPath(new URL('milestone-2-key-edge.png', out)),
    clip: { x: keyEdge.x - 180, y: keyEdge.y - 110, width: 360, height: 220 } });
  await page.keyboard.up('KeyQ'); await frames(45);
  await check('3D C1–C8 sound range, A0–B0 are unpressable and static', async () => {
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
    await page.keyboard.down('KeyZ'); await frames(35);
    expect((await state()).audio.held).toEqual([24]);
    expect((await key(24)).highlight).toBeGreaterThan(0.9);
    await page.keyboard.up('KeyZ'); await frames(35);
    expect((await state()).audio.held).toEqual([]);
    const a0 = await page.evaluate(() => window.__pianoQA.keyScreen(21));
    await page.mouse.move(a0.x, a0.y); await page.mouse.down();
    expect((await state()).input.active).toEqual([]);
    await page.mouse.up();
    expect(await key(21)).toMatchObject({ pressed: false, highlight: 0, angleDeg: 0, targetDeg: 0 });
    for (const midi of [22,23]) expect(await key(midi)).toMatchObject({ pressed: false, highlight: 0, angleDeg: 0, targetDeg: 0 });
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    expect((await state()).input.baseMidi).toBe(96);
    await page.keyboard.down('KeyQ'); await page.keyboard.down('KeyP');
    expect((await state()).audio.held).toEqual([108]);
    expect((await key(108)).pressed).toBe(true);
    await page.keyboard.up('KeyQ'); await page.keyboard.up('KeyP');
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
    expect((await state()).input.baseMidi).toBe(48);
  });
  await page.locator('#scene-host').screenshot({ path: fileURLToPath(new URL('milestone-2-stage.png', out)) });
  await page.evaluate(() => window.__pianoQA.setCamera('play')); await frames(80);
  await check('six-note chord: sampler attacks, positive X rotation and independent emissive', async () => {
    const before = (await state()).audio.attacks;
    for (const code of ['KeyZ', 'KeyC', 'KeyB', 'KeyQ', 'KeyE', 'KeyT']) await page.keyboard.down(code);
    await frames(30);
    expect((await state()).audio.attacks - before).toBe(6);
    expect((await state()).audio.held).toEqual([48,52,55,60,64,67]);
    for (const midi of [48,52,55,60,64,67]) {
      const k = await key(midi);
      expect(k.angleDeg).toBeGreaterThan(1.9); expect(k.angleDeg).toBeLessThanOrEqual(k.maxDeg);
      expect(k.highlight).toBeGreaterThan(0.95); expect(k.emissive[0]).toBeGreaterThan(1);
      expect(k.materialUuid).not.toBe(k.originalMaterialUuid);
    }
    expect((await key(62)).highlight).toBe(0); expect((await key(62)).angleDeg).toBe(0);
    await page.locator('#scene-host').screenshot({ path: fileURLToPath(new URL('milestone-2-chord.png', out)) });
    for (const code of ['KeyZ', 'KeyC', 'KeyB', 'KeyQ', 'KeyE', 'KeyT']) await page.keyboard.up(code);
    await frames(90);
    await expect.poll(async () => (await key(60)).highlight).toBeLessThan(0.001); expect((await key(60)).angleDeg).toBeLessThan(0.001);
  });
  await check('zero-degree E5/F5/G5 remain still but fade in and out emissive', async () => {
    await page.keyboard.press('ArrowRight');
    for (const code of ['KeyE','KeyR','KeyT']) await page.keyboard.down(code);
    await frames(30);
    for (const midi of [76,77,79]) {
      const k = await key(midi); expect(k.maxDeg).toBe(0); expect(k.angleDeg).toBe(0);
      expect(k.highlight).toBeGreaterThan(0.95);
    }
    expect((await state()).audio.held).toEqual([76,77,79]);
    await page.locator('#scene-host').screenshot({ path: fileURLToPath(new URL('milestone-2-highlight-only.png', out)) });
    for (const code of ['KeyE','KeyR','KeyT']) await page.keyboard.up(code);
    await frames(70);
    await expect.poll(async () => (await key(76)).highlight).toBeLessThan(0.001);
    await page.keyboard.press('ArrowLeft');
  });
  await check('B4 clamps at 1.5 degrees and black keys at 2 degrees', async () => {
    await page.keyboard.down('KeyU'); await page.keyboard.down('Digit2'); await frames(30);
    expect((await key(71)).angleDeg).toBeGreaterThan(1.49); expect((await key(71)).angleDeg).toBeLessThanOrEqual(1.5);
    expect((await key(61)).angleDeg).toBeGreaterThan(1.9); expect((await key(61)).angleDeg).toBeLessThanOrEqual(2);
    await page.keyboard.up('KeyU'); await page.keyboard.up('Digit2');
  });
  await check('3D/flat switch preserves held notes, octave and pedal; hidden 3D stops rendering', async () => {
    await page.keyboard.down('Space'); await page.keyboard.down('KeyQ'); await frames(20);
    const before = await state();
    // DOM click avoids changing keyboard focus while holding physical keys.
    await page.locator('#view-flat').click();
    await expect.poll(async () => (await state()).transition.busy).toBe(false);
    const flat = await state(); expect(flat.input).toEqual(before.input);
    expect(flat.scene.running).toBe(false);
    await expect(page.locator('.piano-key[data-midi="60"]')).toHaveClass(/is-player/);
    await page.locator('#view-3d').click();
    await expect.poll(async () => (await state()).transition.busy).toBe(false); await frames(30);
    expect((await key(60)).pressed).toBe(true);
    await page.keyboard.up('KeyQ'); await page.keyboard.up('Space');
  });
  await check('top camera uses finite quaternion, mouse picks real C4 then drag releases', async () => {
    await page.evaluate(() => window.__pianoQA.setCamera('top')); await frames(90);
    expect((await state()).scene.cameraQuaternion.every(Number.isFinite)).toBe(true);
    const point = await page.evaluate(() => window.__pianoQA.keyScreen(60));
    await page.mouse.move(point.x, point.y); await page.mouse.down();
    expect((await state()).input.active).toEqual([60]);
    await page.mouse.move(point.x + 150, point.y); expect((await state()).input.active).toEqual([]);
    await page.mouse.up();
    await page.locator('#scene-host').screenshot({ path: fileURLToPath(new URL('milestone-2-top.png', out)) });
  });
  await check('automatic quality benchmarks first two seconds, low tier turns costly effects off', async () => {
    await expect.poll(async () => (await state()).scene.qualityDecisionMade, { timeout: 5000 }).toBe(true);
    const auto = (await state()).scene;
    expect(auto.benchmarkElapsedMs).toBeGreaterThanOrEqual(2000);
    expect(['high', 'medium', 'low']).toContain(auto.quality);
    await page.locator('#more-toggle').click();
    await page.locator('#settings-toggle').click(); await expect(page.locator('#settings-dialog')).toBeVisible();
    await page.locator('#scene-quality').selectOption('low'); await frames(20);
    const low = (await state()).scene;
    expect(low.quality).toBe('low'); expect(low.qualityMode).toBe('manual');
    expect(low.shadowEnabled).toBe(false); expect(low.light.beamVisible).toBe(true);
    expect(low.curtain.dynamicFolds).toBe(false); expect(low.pixelRatio).toBeLessThanOrEqual(1);
    await page.locator('#scene-quality').selectOption('auto'); await page.locator('#settings-close').click();
  });
  await check('orbit camera moves and blur clears sound plus 3D glow', async () => {
    await page.evaluate(() => window.__pianoQA.setCamera('orbit'));
    const before = (await state()).scene.cameraPosition; await frames(60);
    expect((await state()).scene.cameraPosition).not.toEqual(before);
    await page.locator('#scene-host').screenshot({ path: fileURLToPath(new URL('milestone-2-orbit-side.png', out)) });
    await page.keyboard.down('KeyQ');
    await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await frames(90);
    expect((await state()).audio.held).toEqual([]); await expect.poll(async () => (await key(60)).highlight).toBeLessThan(0.001);
    await page.keyboard.up('KeyQ');
  });
  const metrics = (await state()).scene;
  await check('runtime resource requests are local and normal scene has no console errors', async () => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
  });
  const bad = await context.newPage();
  await bad.route('**/models/piano_keys.glb', route => route.fulfill({ status: 404, body: 'missing model' }));
  await bad.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(bad.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await bad.locator('#start-button').click(); await expect(bad.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await bad.locator('#mode-free').click();
  expect(await bad.evaluate(() => window.__pianoQA.snapshot().scene.status)).toBe('error');
  await expect(bad.locator('#piano')).toBeVisible();
  await bad.keyboard.down('KeyQ');
  expect(await bad.evaluate(() => window.__pianoQA.snapshot().audio.held)).toEqual([60]);
  await bad.keyboard.up('KeyQ'); await bad.close();
  checks.push('missing-model failure falls back to fully playable flat piano');
  await writeFile(new URL('scene-results.json', out), JSON.stringify({ passed: checks.length, checks, errors, warnings,
    metrics: { fps: metrics.fps, frameP95Ms: metrics.frameP95Ms, drawCalls: metrics.drawCalls, triangles: metrics.triangles, quality: metrics.quality, renderer: 'Chromium headless; not an integrated GPU acceptance test' },
    allCombinationCollisionValidation: 'not tested', physicalDeviceListening: 'not tested' }, null, 2));
  console.log(`${checks.length} scene checks passed; ${warnings.length} warnings. Measured fps ${metrics.fps.toFixed(1)}, p95 ${metrics.frameP95Ms.toFixed(1)}ms.`);
} catch (error) {
  console.error(errors, warnings);
  console.error(JSON.stringify(await state(), null, 2).slice(0, 1500));
  await page.screenshot({ path: fileURLToPath(new URL('scene-failure.png', out)), fullPage: true });
  throw error;
} finally { await browser.close(); }
