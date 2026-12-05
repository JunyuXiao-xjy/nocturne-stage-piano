import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const checks = [];
const check = async (name, fn) => { await fn(); checks.push(name); console.log(`PASS ${name}`); };
const state = page => page.evaluate(() => window.__pianoQA.snapshot());
const frames = (page, count = 8) => page.evaluate(n => new Promise(resolve => {
  let index = 0;
  const frame = () => { if (++index >= n) resolve(); else requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}), count);
const shot = (page, name, clip) => page.screenshot({ path: fileURLToPath(new URL(name, out)), fullPage: !clip, clip });
const labelEvidence = page => page.evaluate(() => {
  const badge = document.querySelector('.sustain-pedal-binding');
  const box = badge.getBoundingClientRect();
  const projected = window.__pianoQA.sustainPedalLabelScreen();
  return {
    text: badge.textContent,
    visible: badge.style.visibility === 'visible' && getComputedStyle(badge).visibility === 'visible' && getComputedStyle(badge).display !== 'none',
    active: badge.classList.contains('is-active'),
    box: { x: box.x, y: box.y, width: box.width, height: box.height },
    projected,
    topAllowsScene: !document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      || Boolean(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        .closest('canvas, .scene-host, .instrument-stage, .scene-key-labels')),
    keyLabels: window.__pianoQA.snapshot().keyLabels,
  };
});
const expectPedalLabel = async (page, mode) => {
  await expect.poll(async () => (await labelEvidence(page)).visible, { timeout: 10000 }).toBe(true);
  const label = await labelEvidence(page);
  const viewport = page.viewportSize();
  expect(label.text).toBe('Space');
  expect(label.topAllowsScene).toBe(true);
  expect(label.keyLabels.pedalVisible).toBe(true);
  expect((await state(page)).flow.mode).toBe(mode);
  expect(label.projected.visible).toBe(true);
  expect(Number.isFinite(label.projected.x)).toBe(true);
  expect(Number.isFinite(label.projected.y)).toBe(true);
  expect(label.box.x).toBeGreaterThanOrEqual(0);
  expect(label.box.y).toBeGreaterThanOrEqual(0);
  expect(label.box.width).toBeGreaterThan(20);
  expect(label.box.height).toBeGreaterThan(10);
  expect(label.box.x + label.box.width).toBeLessThanOrEqual(viewport.width);
  expect(label.box.y + label.box.height).toBeLessThanOrEqual(viewport.height);
  expect(Math.abs(label.box.x + label.box.width / 2 - label.projected.x)).toBeLessThan(5);
  expect(Math.abs(label.box.y + label.box.height / 2 - label.projected.y)).toBeLessThan(5);
  return label;
};
const enterFree = async page => {
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect.poll(async () => (await state(page)).flow.phase, { timeout: 15000 }).toBe('room');
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
};
const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await desktop.addInitScript(() => {
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
  Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
  localStorage.clear();
});
const page = await desktop.newPage();
const errors = [], requests = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
page.on('request', request => requests.push(request.url()));
await page.route('**/models/piano_keys.glb', async route => { await new Promise(resolve => setTimeout(resolve, 5000)); await route.continue(); });

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'domcontentloaded' });
  await check('visible loading progress starts while keymap and model download in parallel', async () => {
    await expect(page.locator('#loading-panel')).toBeVisible();
    const cdp = await desktop.newCDPSession(page);
    const loadingCapture = await cdp.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(fileURLToPath(new URL('immersion-loading.png', out)), Buffer.from(loadingCapture.data, 'base64'));
    await cdp.detach();
    await expect(page.locator('#loading-progress')).toHaveAttribute('aria-valuenow', /[1-9]\d*/, { timeout: 20000 });
    await expect.poll(async () => Number(await page.locator('#loading-progress').getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    expect(requests.some(url => url.endsWith('/models/keymap.json'))).toBe(true);
    expect(requests.some(url => url.endsWith('/models/piano_keys.glb'))).toBe(true);
  });
  await enterFree(page);
  await check('first-run orientation is translucent, nonblocking, and anchored inside the viewport', async () => {
    await expect(page.locator('#onboarding-play')).toBeVisible();
    await expect(page.locator('#onboarding-camera')).toBeVisible();
    const layerPointerEvents = await page.locator('#onboarding-layer').evaluate(el => getComputedStyle(el).pointerEvents);
    expect(layerPointerEvents).toBe('none');
    for (const id of ['#onboarding-play', '#onboarding-camera']) {
      const box = await page.locator(id).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(1440);
      expect(box.y + box.height).toBeLessThanOrEqual(1000);
    }
    await frames(page, 12);
    await shot(page, 'immersion-onboarding-desktop.png');
  });

  await page.evaluate(() => {
    window.__pianoQA.setQuality('high');
    window.__pianoQA.dismissOnboarding();
  });
  await expect.poll(async () => (await state(page)).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await frames(page, 20);
  await check('real Space key drives the right pedal, projected badge, and isolated gold feedback', async () => {
    const scene = (await state(page)).scene;
    expect(scene.customCamera).toBe(false);
    expect(scene.cameraPosition[0]).toBeCloseTo(0.27, 3);
    expect(scene.cameraPosition[1]).toBeCloseTo(3.3, 3);
    expect(scene.cameraPosition[2]).toBeCloseTo(4.4, 3);
    expect(scene.cameraTarget).toEqual([0.27, 1.25, 0.28]);
    await expectPedalLabel(page, 'free');
    const before = (await state(page)).scene.sustainPedal;
    await page.keyboard.down('Space');
    await expect.poll(async () => (await state(page)).scene.sustainPedal.angleDeg, { timeout: 5000 }).toBeGreaterThan(6.4);
    const pressed = (await state(page)).scene.sustainPedal;
    const label = await expectPedalLabel(page, 'free');
    expect((await state(page)).input.sustain).toBe(true);
    expect(pressed.pressed).toBe(true);
    expect(pressed.glowIntensity).toBeGreaterThan(0.45);
    expect(before.frontY - pressed.frontY).toBeGreaterThan(0.05);
    expect(label.active).toBe(true);
    await shot(page, 'immersion-sustain-space-pressed.png');
    await page.keyboard.up('Space');
    await expect.poll(async () => (await state(page)).scene.sustainPedal.angleDeg, { timeout: 5000 }).toBeLessThan(0.001);
    const released = (await state(page)).scene.sustainPedal;
    expect((await state(page)).input.sustain).toBe(false);
    expect(released.glowIntensity).toBe(0);
    expect(released.frontY).toBeCloseTo(before.frontY, 4);
    expect((await labelEvidence(page)).active).toBe(false);
  });

  await check('real projected mouse press holds, moves away, releases, and arbitrates with Space', async () => {
    const point = await page.evaluate(() => window.__pianoQA.sustainPedalScreen());
    expect(point.hittable).toBe(true);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await expect.poll(async () => (await state(page)).scene.sustainPedal.angleDeg, { timeout: 5000 }).toBeGreaterThan(6.4);
    expect((await state(page)).scene).toMatchObject({ sustainPointers: 1 });
    expect((await labelEvidence(page)).active).toBe(true);
    await page.mouse.move(point.x - 80, point.y - 60);
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    expect((await state(page)).input.sustain).toBe(true);
    await page.mouse.up();
    await expect.poll(async () => (await state(page)).input.sustain).toBe(false);
    await expect.poll(async () => (await state(page)).scene.sustainPedal.angleDeg, { timeout: 5000 }).toBeLessThan(0.1);
    expect((await state(page)).scene.sustainPointers).toBe(0);
    await shot(page, 'immersion-sustain-mouse-released.png');
  });

  await check('Music Study keeps the Space badge clear of the score library and study controls', async () => {
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible();
    await page.locator('#more-toggle').click();
    await page.locator('#settings-toggle').click();
    const cinematicToggle = page.locator('#cinematic-camera-toggle');
    if (await cinematicToggle.isChecked()) await cinematicToggle.uncheck();
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
    await page.locator('#mode-score').click();
    await expect(page.locator('#score-library')).toBeVisible({ timeout: 10000 });
    await expect.poll(async () => (await state(page)).scene.cameraMoving, { timeout: 15000 }).toBe(false);
    const libraryLabel = await expectPedalLabel(page, 'score');
    const library = await page.locator('#score-library').boundingBox();
    expect(libraryLabel.box.x).toBeGreaterThanOrEqual(library.x + library.width);
    await page.locator('.song-entry').filter({ hasText: '海阔天空' }).click();
    await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
    await expect.poll(async () => (await state(page)).scene.cameraMoving, { timeout: 15000 }).toBe(false);
    await expectPedalLabel(page, 'score');
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.down('Space');
    await expect.poll(async () => (await state(page)).input.sustain).toBe(true);
    await expect.poll(async () => (await state(page)).scene.sustainPedal.angleDeg, { timeout: 5000 }).toBeGreaterThan(6.4);
    expect((await labelEvidence(page)).active).toBe(true);
    await shot(page, 'immersion-sustain-music-study.png');
    await page.keyboard.up('Space');
    await expect.poll(async () => (await state(page)).scene.sustainPedal.angleDeg, { timeout: 5000 }).toBeLessThan(0.1);
  });

  await page.evaluate(() => { window.__pianoQA.setCamera('menu'); window.__pianoQA.setSustain(false); });
  await expect.poll(async () => (await state(page)).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await page.waitForFunction(() => {
    const scene = window.__pianoQA.snapshot().scene;
    return scene.preset === 'menu' && Math.hypot(scene.cameraPosition[0] - 6.4, scene.cameraPosition[1] - 7.6, scene.cameraPosition[2] - 8.9) < 0.002;
  }, undefined, { timeout: 20000 });
  await check('static wide camera breathes within the sub-centimetre envelope', async () => {
    const before = (await state(page)).scene.cameraPosition;
    expect((await state(page)).scene.handheld.active).toBe(true);
    await page.waitForTimeout(1200);
    const after = (await state(page)).scene.cameraPosition;
    const distance = Math.hypot(...after.map((value, index) => value - before[index]));
    expect(distance).toBeGreaterThan(0.00005);
    expect(distance).toBeLessThan(0.025);
    await shot(page, 'immersion-breathing-wide.png');
  });

  await page.evaluate(() => window.__pianoQA.setQuality('high'));
  await expect.poll(async () => (await state(page)).scene.qualityMode).toBe('manual');
  await page.waitForTimeout(4500);
  expect((await state(page)).scene.quality).toBe('high');

  await check('Music Study terminology and natural modal close copy are present', async () => {
    await expect(page.locator('#mode-score')).toHaveAttribute('aria-label', '识谱听曲 / Music Study');
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible();
    await page.locator('#more-toggle').click();
    await page.locator('#settings-toggle').click();
    await expect(page.locator('#settings-close')).toContainText('关闭');
    await expect(page.locator('#settings-close')).toHaveAttribute('aria-label', '关闭 / Close');
    await page.keyboard.press('Escape');
    await shot(page, 'immersion-copy-menu.png');
  });
  expect(errors).toEqual([]);
} finally {
  await desktop.close();
}

const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
await mobile.addInitScript(() => {
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 });
  Object.defineProperty(navigator, 'deviceMemory', { get: () => 4 });
  localStorage.clear();
});
const mobilePage = await mobile.newPage();
const mobileErrors = [], mobileRequests = [];
mobilePage.on('pageerror', error => mobileErrors.push(error.message));
mobilePage.on('console', message => { if (message.type() === 'error') mobileErrors.push(message.text()); });
mobilePage.on('request', request => mobileRequests.push(request.url()));
try {
  await mobilePage.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'domcontentloaded' });
  await expect(mobilePage.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await check('mobile starts low, skips HDRI and expensive post effects, and loads no desk lamp', async () => {
    const initial = (await state(mobilePage)).scene;
    expect(initial.deviceProfile).toMatchObject({ mobile: true, lowPower: true, constrained: true, initialQuality: 'low' });
    expect(initial.quality).toBe('low');
    expect(initial.shadowEnabled).toBe(false);
    expect(initial.pixelRatio).toBe(1);
    expect(initial.post).toMatchObject({ ao: false, bloom: false, dof: false, godrays: false });
    expect(initial.handheld.active).toBe(false);
    expect(mobileRequests.some(url => url.endsWith('.hdr'))).toBe(false);
    expect(mobileRequests.some(url => url.endsWith('/models/piano_lamp.glb'))).toBe(false);
  });
  await enterFree(mobilePage);
  await check('mobile onboarding and Space badge fit the narrow viewport while low quality remains authoritative', async () => {
    const current = (await state(mobilePage)).scene;
    expect(current.quality).toBe('low');
    expect(mobileRequests.some(url => url.endsWith('/models/piano_lamp.glb'))).toBe(false);
    for (const id of ['#onboarding-play', '#onboarding-camera']) {
      const box = await mobilePage.locator(id).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.y + box.height).toBeLessThanOrEqual(844);
    }
    await expectPedalLabel(mobilePage, 'free');
    await frames(mobilePage, 12);
    await shot(mobilePage, 'immersion-onboarding-mobile.png');
  });
  expect(mobileErrors).toEqual([]);
} finally {
  await mobile.close();
}

await writeFile(fileURLToPath(new URL('immersion-qa.json', out)), JSON.stringify({ checks, desktopRequests: requests.length, mobileRequests: mobileRequests.length, errors, mobileErrors }, null, 2));
await browser.close();
console.log(`PASS ${checks.length} immersion checks`);
