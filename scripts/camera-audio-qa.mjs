import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [], warnings = [], requests = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.type() === 'warning') warnings.push(message.text());
});
page.on('request', request => requests.push(request.url()));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const frames = async (count = 30) => page.evaluate(n => new Promise(resolve => {
  let i = 0;
  const frame = () => { if (++i >= n) resolve(); else requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}), count);
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const distance = snapshot => Math.hypot(...snapshot.scene.cameraPosition.map((value, index) => value - snapshot.scene.cameraTarget[index]));
const shot = name => page.screenshot({ path: fileURLToPath(new URL(name, out)), fullPage: true });
const setRange = async (id, value) => page.locator(`#${id}`).evaluate((element, next) => {
  element.value = String(next);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const labelLayout = () => page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.key-binding-3d')]
    .filter(element => !element.hidden && getComputedStyle(element).visibility === 'visible')
    .map(element => ({ midi: element.dataset.midi, rect: element.getBoundingClientRect() }));
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i].rect, b = boxes[j].rect;
    if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlaps.push([boxes[i].midi, boxes[j].midi]);
  }
  return { count: boxes.length, overlaps };
});

async function enterFree() {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await expect.poll(async () => (await state()).scene.status, { timeout: 60000 }).toBe('ready');
  await frames(45);
}

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await check('首页不会在用户手势前解码采样或启动 BGM', async () => {
    expect(requests.filter(url => /\.(mp3|wav)$/.test(url))).toHaveLength(0);
    expect((await state()).audio).toMatchObject({ context: 'none', ready: false });
    expect((await state()).audio.bgm).toMatchObject({ gain: 0, theme: 'classical', loading: false, transitioning: false, layers: [] });
  });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await check('菜单 BGM 在采样就绪后淡入并播放本地古典剧院曲目', async () => {
    await expect.poll(async () => (await state()).audio.bgm.gain, { timeout: 30000 }).toBeGreaterThan(0.7);
    const bgm = (await state()).audio.bgm;
    expect(bgm).toMatchObject({ enabled: true, active: true, theme: 'classical', route: 'limiter-direct', loading: false });
    expect(bgm.layers).toContainEqual(expect.objectContaining({ theme: 'classical', active: true }));
    await shot('camera-audio-01-menu-bgm.png');
  });
  await page.locator('#more-toggle').click();
  await page.locator('#bgm-toggle').click();
  await check('BGM 开关关闭时淡出并停止本地曲目', async () => {
    await expect.poll(async () => (await state()).audio.bgm.gain, { timeout: 5000 }).toBeLessThan(0.02);
    expect((await state()).audio.bgm).toMatchObject({ enabled: false, active: true, theme: 'classical' });
    await expect.poll(async () => (await state()).audio.bgm.layers.filter(layer => layer.active).length, { timeout: 5000 }).toBe(0);
  });
  await page.locator('#more-toggle').click();
  await page.locator('#bgm-toggle').click();
  await expect.poll(async () => (await state()).audio.bgm.gain, { timeout: 30000 }).toBeGreaterThan(0.7);
  await page.locator('#mode-free').click();
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await expect.poll(async () => (await state()).scene.status, { timeout: 60000 }).toBe('ready');
  await frames(45);
  await check('进入弹奏但尚未发声时 BGM 保持播放，键位标签清晰不重叠且层级隔离', async () => {
    expect((await state()).audio.bgm).toMatchObject({ enabled: true, active: true, theme: 'classical' });
    expect((await state()).audio.bgm.gain).toBeGreaterThan(0.7);
    expect((await state()).audio.bgm.layers).toContainEqual(expect.objectContaining({ theme: 'classical', active: true, playback: 'playing' }));
    expect((await state()).keyLabels).toMatchObject({ active: true, layerHidden: false, running: true });
    const layers = await page.evaluate(() => ({
      host: getComputedStyle(document.getElementById('scene-host')).isolation,
      label: Number(getComputedStyle(document.querySelector('.scene-key-labels')).zIndex),
      ui: Number(getComputedStyle(document.querySelector('.ui-layer')).zIndex),
      events: getComputedStyle(document.querySelector('.scene-key-labels')).pointerEvents,
    }));
    expect(layers).toEqual({ host: 'isolate', label: 1, ui: 4, events: 'none' });
    expect(await labelLayout()).toEqual({ count: 30, overlaps: [] });
    await shot('camera-audio-02-default-play.png');
  });
  await check('1280×800 下增大字号后相邻标签仍零重叠', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await frames(10);
    expect(await labelLayout()).toEqual({ count: 30, overlaps: [] });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await frames(10);
  });
  await check('点击真实琴键只发声并触发 1.5 秒 BGM 渐弱，不改变相机或启动旋转', async () => {
    const before = await state();
    const point = await page.evaluate(() => window.__pianoQA.keyScreen(60));
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    expect((await state()).input.active).toEqual([60]);
    await expect.poll(async () => (await state()).scene.keyImpacts.impacts).toBeGreaterThan(0);
    await expect.poll(async () => (await state()).scene.keyImpacts.shakeApplications).toBeGreaterThan(before.scene.keyImpacts.shakeApplications);
    const fading = await state();
    expect((await state()).scene.keyImpacts.particlesAlive).toBeGreaterThanOrEqual(3);
    expect((await state()).scene.keyImpacts.particlesAlive).toBeLessThanOrEqual(5);
    await frames(8);
    const settled = await state();
    expect(Math.hypot(...settled.scene.cameraPosition.map((value, index) => value - before.scene.cameraPosition[index]))).toBeLessThan(0.003);
    expect(settled.scene.cameraTarget).toEqual(before.scene.cameraTarget);
    expect(fading.audio.bgm).toMatchObject({ enabled: true, active: false, theme: 'classical' });
    const outgoing = fading.audio.bgm.layers.find(layer => layer.theme === 'classical');
    expect(outgoing).toMatchObject({ active: false, playback: 'pausing' });
    expect(outgoing.gain).toBeGreaterThan(0.05);
    expect(outgoing.stopsAt - fading.audio.currentTime).toBeGreaterThan(1.2);
    expect(outgoing.stopsAt - fading.audio.currentTime).toBeLessThan(1.8);
    await page.mouse.up();
    expect((await state()).input.active).toEqual([]);
    await expect.poll(async () => (await state()).audio.bgm.layers.length, { timeout: 4000 }).toBe(0);
  });
  await check('左键拖空白旋转、滚轮缩放、右键平移且保持安全距离', async () => {
    const before = await state();
    await page.mouse.move(1180, 760);
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(1080, 700, { steps: 12 });
    await page.mouse.up({ button: 'left' });
    await frames(30);
    const rotated = await state();
    expect(rotated.scene.cameraPosition).not.toEqual(before.scene.cameraPosition);
    expect(rotated.scene.controls.enabled).toBe(true);
    await page.mouse.wheel(0, -500);
    await frames(30);
    const zoomed = await state();
    expect(distance(zoomed)).toBeLessThan(distance(rotated));
    expect(distance(zoomed)).toBeGreaterThanOrEqual(zoomed.scene.controls.minDistance - 1e-5);
    await page.mouse.move(1160, 760);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(1080, 720, { steps: 10 });
    await page.mouse.up({ button: 'right' });
    await frames(30);
    expect((await state()).scene.cameraTarget).not.toEqual(zoomed.scene.cameraTarget);
    const constrained = await state();
    expect(distance(constrained)).toBeLessThanOrEqual(constrained.scene.controls.maxDistance + 1e-5);
    const offset = constrained.scene.cameraPosition.map((value, index) => value - constrained.scene.cameraTarget[index]);
    const spherical = { phi: Math.acos(offset[1] / Math.hypot(...offset)), theta: Math.atan2(offset[0], offset[2]) };
    expect(spherical.phi).toBeGreaterThanOrEqual(constrained.scene.controls.minPolarAngle - 1e-3);
    expect(spherical.phi).toBeLessThanOrEqual(constrained.scene.controls.maxPolarAngle + 1e-3);
    expect(Math.abs(spherical.theta)).toBeLessThanOrEqual(constrained.scene.controls.maxAzimuthAngle + 1e-3);
    await shot('camera-audio-03-orbit-controls.png');
  });
  await check('独立视角面板提供实时读数、滑块、锁定与平滑默认恢复', async () => {
    await page.locator('#camera-toggle').click();
    await expect(page.locator('#camera-dialog')).toBeVisible();
    expect((await state()).scene.controls.enabled).toBe(false);
    expect((await state()).keyLabels.layerHidden).toBe(true);
    await setRange('camera-x', 0.6);
    await setRange('camera-y', 2.7);
    await setRange('camera-z', 4.1);
    await expect.poll(async () => (await state()).scene.cameraPosition[0]).toBeCloseTo(0.6, 2);
    await expect(page.locator('#camera-readout')).toContainText('Position: 0.60 / 2.70 / 4.10');
    await page.locator('#camera-controls-toggle').uncheck();
    expect((await state()).scene.controls.allowed).toBe(false);
    await page.locator('#camera-reset').click();
    await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 5000 }).toBe(false);
    const reset = await state();
    [0.27, 3.3, 4.4].forEach((value, index) => expect(reset.scene.cameraPosition[index]).toBeCloseTo(value, 3));
    expect(reset.scene.cameraTarget).toEqual([0.27, 1.25, 0.28]);
    await shot('camera-audio-04-camera-panel.png');
    await page.locator('#camera-close').click();
    await expect(page.locator('#camera-dialog')).toBeHidden();
    expect((await state()).scene.controls.enabled).toBe(false);
    const locked = (await state()).scene.cameraPosition;
    await page.mouse.move(1180, 760); await page.mouse.down(); await page.mouse.move(1080, 700, { steps: 8 }); await page.mouse.up();
    await frames(10);
    expect((await state()).scene.cameraPosition).toEqual(locked);
    const point = await page.evaluate(() => window.__pianoQA.keyScreen(60));
    await page.mouse.move(point.x, point.y); await page.mouse.down();
    expect((await state()).input.active).toEqual([60]);
    await page.mouse.up();
    await page.locator('#camera-toggle').click();
    await page.locator('#camera-controls-toggle').check();
    await page.locator('#camera-close').click();
    await expect(page.locator('#camera-dialog')).toBeHidden();
    expect((await state()).scene.controls.enabled).toBe(true);
  });
  await check('切平面、页面后台和返回菜单都会立即清除 3D 字母', async () => {
    await page.locator('#view-flat').click();
    await expect.poll(async () => (await state()).transition.busy).toBe(false);
    expect((await state()).keyLabels).toMatchObject({ layerHidden: true, running: false, visible: 0 });
    await page.locator('#view-3d').click();
    await expect.poll(async () => (await state()).transition.busy).toBe(false);
    await expect.poll(async () => (await state()).keyLabels.active).toBe(true);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect((await state()).keyLabels.layerHidden).toBe(true);
    expect((await state()).scene.controls.enabled).toBe(false);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await state()).keyLabels.active).toBe(true);
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 15000 });
    expect((await state()).keyLabels).toMatchObject({ layerHidden: true, running: false, visible: 0 });
    await expect(page.locator('.scene-key-labels')).toBeHidden();
    await expect.poll(async () => (await state()).audio.bgm.gain, { timeout: 5000 }).toBeGreaterThan(0.7);
    expect((await state()).audio.bgm.active).toBe(true);
    await shot('camera-audio-05-menu-labels-cleared.png');
  });
  await check('识谱听曲曲库保持 BGM，开始示范时才淡出，返回菜单后恢复', async () => {
    await page.locator('#mode-score').click();
    await expect(page.locator('#score-library')).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await state()).audio.bgm.gain, { timeout: 5000 }).toBeGreaterThan(0.7);
    expect((await state()).audio.bgm.active).toBe(true);
    await page.locator('.song-entry').first().click();
    await expect(page.locator('#score-study')).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await state()).player.state).toBe('playing');
    expect((await state()).audio.bgm.active).toBe(false);
    await expect.poll(async () => (await state()).audio.bgm.layers.length, { timeout: 4000 }).toBe(0);
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await state()).audio.bgm.gain, { timeout: 5000 }).toBeGreaterThan(0.7);
    expect((await state()).audio.bgm.active).toBe(true);
  });

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const touchPage = await mobile.newPage();
  const touchErrors = [];
  touchPage.on('pageerror', error => touchErrors.push(error.message));
  const touchState = () => touchPage.evaluate(() => window.__pianoQA.snapshot());
  const touchFrames = async (count = 20) => touchPage.evaluate(n => new Promise(resolve => {
    let i = 0; const frame = () => { if (++i >= n) resolve(); else requestAnimationFrame(frame); }; requestAnimationFrame(frame);
  }), count);
  const cdp = await mobile.newCDPSession(touchPage);
  const touch = async (type, points) => cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map(([x, y, id]) => ({ x, y, id, radiusX: 2, radiusY: 2, force: 1 })),
  });
  try {
    await touchPage.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
    await expect(touchPage.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await touchPage.locator('#start-button').tap();
    await expect(touchPage.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    await touchPage.locator('#mode-free').tap();
    await expect.poll(async () => (await touchState()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
    await expect.poll(async () => (await touchState()).scene.status, { timeout: 60000 }).toBe('ready');
    await touchFrames(30);
    await check('触屏单指点击琴键发声且不转相机', async () => {
      const before = await touchState();
      const point = await touchPage.evaluate(() => window.__pianoQA.keyScreen(60));
      await touch('touchStart', [[point.x, point.y, 1]]);
      expect((await touchState()).input.active).toEqual([60]);
      expect((await touchState()).scene.cameraPosition).toEqual(before.scene.cameraPosition);
      await touch('touchEnd', []);
      expect((await touchState()).input.active).toEqual([]);
    });
    await check('触屏单指滑空白旋转、双指缩放或平移', async () => {
      const before = await touchState();
      await touch('touchStart', [[110, 680, 1]]);
      await touch('touchMove', [[175, 625, 1]]);
      await touch('touchEnd', []);
      await touchFrames(25);
      const rotated = await touchState();
      expect(rotated.scene.cameraPosition).not.toEqual(before.scene.cameraPosition);
      await touch('touchStart', [[120, 680, 1], [270, 680, 2]]);
      await touch('touchMove', [[95, 650, 1], [295, 710, 2]]);
      await touch('touchEnd', []);
      await touchFrames(25);
      const gestured = await touchState();
      expect(Math.hypot(...gestured.scene.cameraPosition.map((value, index) => value - rotated.scene.cameraPosition[index]))).toBeGreaterThan(0.01);
      expect(touchErrors).toEqual([]);
    });
    await touchPage.screenshot({ path: fileURLToPath(new URL('camera-audio-06-mobile-play.png', out)), fullPage: true });
  } finally { await mobile.close(); }

  await check('全部运行时资源保持本地且正常流程无控制台错误', async () => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
  });
  await writeFile(new URL('camera-audio-results.json', out), JSON.stringify({ passed: checks.length, checks, errors, warnings,
    actualDeviceListening: 'not tested', mobile: 'Chromium touch emulation; physical iOS/Android devices not tested' }, null, 2));
  console.log(`${checks.length} camera/audio checks passed; ${warnings.length} browser autoplay warnings.`);
} catch (error) {
  console.error(errors, warnings);
  console.error(JSON.stringify(await state(), null, 2).slice(0, 2000));
  await shot('camera-audio-failure.png');
  throw error;
} finally { await browser.close(); }
