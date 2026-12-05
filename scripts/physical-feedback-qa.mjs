import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [], checks = [], evidence = {};
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const settleTheme = async theme => {
  await expect.poll(async () => (await state()).scene.theme, { timeout: 10000 }).toMatchObject({ theme, transitioning: false, progress: 1 });
};

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await expect.poll(async () => (await state()).audio.ready, { timeout: 30000 }).toBe(true);

  await check('Space 同时驱动三角钢琴踏板旋转与 Y 轴下压，松开后复位', async () => {
    await page.keyboard.down('Space');
    await expect.poll(async () => (await state()).scene.sustainPedal.yDrop).toBeGreaterThan(0.011);
    const pressed = (await state()).scene.sustainPedal;
    expect(pressed.angleDeg).toBeGreaterThan(6);
    expect(pressed.frontY).toBeLessThan(pressed.pivot[1]);
    await page.keyboard.up('Space');
    await expect.poll(async () => (await state()).scene.sustainPedal.yDrop).toBeLessThan(0.0001);
    evidence.pianoPedal = pressed;
  });

  await check('真实和弦触发 3–5 个粒子/键与 50ms 微震，基础机位保持不变', async () => {
    const before = await state();
    await page.keyboard.down('z');
    await page.keyboard.down('x');
    await page.keyboard.down('c');
    await expect.poll(async () => (await state()).scene.keyImpacts.impacts).toBeGreaterThanOrEqual(before.scene.keyImpacts.impacts + 3);
    await expect.poll(async () => (await state()).scene.keyImpacts.shakeApplications).toBeGreaterThan(before.scene.keyImpacts.shakeApplications);
    const during = await state();
    expect(during.scene.keyImpacts.particlesAlive).toBeGreaterThanOrEqual(9);
    expect(during.scene.keyImpacts.particlesAlive).toBeLessThanOrEqual(15);
    expect(during.scene.keyImpacts).toMatchObject({ durationMs: 50 });
    expect(during.scene.keyImpacts.amplitude).toBeLessThanOrEqual(0.0028);
    await page.keyboard.up('z'); await page.keyboard.up('x'); await page.keyboard.up('c');
    await page.waitForTimeout(120);
    const after = await state();
    expect(after.scene.keyImpacts.active).toBe(false);
    expect(Math.hypot(...after.scene.cameraPosition.map((value, index) => value - before.scene.cameraPosition[index]))).toBeLessThan(0.003);
    await expect.poll(async () => (await state()).scene.keyImpacts.particlesAlive, { timeout: 2000 }).toBe(0);
    evidence.chord = during.scene.keyImpacts;
  });

  await page.keyboard.down('z');
  await page.keyboard.down('x');
  await page.keyboard.down('c');
  await expect.poll(async () => (await state()).scene.keyImpacts.impacts).toBeGreaterThanOrEqual(6);
  await page.screenshot({ path: fileURLToPath(new URL('physical-feedback-chord.png', out)), fullPage: true });
  evidence.afterScreenshot = (await state()).scene.keyImpacts;
  await page.keyboard.up('z'); await page.keyboard.up('x'); await page.keyboard.up('c');

  await check('赛博合成器踏板与按键粒子使用对应乐器锚点', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('cyberpunk'));
    await settleTheme('cyberpunk');
    await page.keyboard.down('Space');
    await expect.poll(async () => (await state()).scene.sustainPedal.yDrop).toBeGreaterThan(0.011);
    await page.keyboard.up('Space');
    await expect.poll(async () => (await state()).scene.sustainPedal.yDrop).toBeLessThan(0.0001);
    const before = (await state()).scene.keyImpacts.impacts;
    await page.keyboard.down('z');
    await expect.poll(async () => (await state()).scene.keyImpacts.impacts).toBeGreaterThan(before);
    expect((await state()).scene.keyImpacts.particlesAlive).toBeGreaterThanOrEqual(3);
    await page.keyboard.up('z');
    evidence.synthPedal = (await state()).scene.sustainPedal;
  });

  await check('减少动态效果时禁用震动和粒子', async () => {
    await page.keyboard.down('z');
    await expect.poll(async () => (await state()).scene.keyImpacts.particlesAlive).toBeGreaterThan(0);
    await page.keyboard.up('z');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(async () => (await state()).scene.keyImpacts.particlesAlive).toBe(0);
    const before = await state();
    await page.keyboard.down('z');
    await page.waitForTimeout(120);
    const after = await state();
    expect(after.scene.keyImpacts).toMatchObject({ active: false, reducedMotion: true });
    expect(after.scene.keyImpacts.particlesAlive).toBe(before.scene.keyImpacts.particlesAlive);
    expect(after.scene.keyImpacts.impacts).toBe(before.scene.keyImpacts.impacts);
    expect(after.scene.cameraPosition).toEqual(before.scene.cameraPosition);
    await page.keyboard.up('z');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  expect(errors).toEqual([]);
  await writeFile(fileURLToPath(new URL('physical-feedback-results.json', out)), JSON.stringify({ checks, errors, evidence }, null, 2));
  console.log(`PASS ${checks.length} physical feedback checks`);
} finally {
  await browser.close();
}
