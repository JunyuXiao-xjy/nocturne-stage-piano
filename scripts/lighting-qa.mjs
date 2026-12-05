import { chromium, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const frames = (count = 4) => page.evaluate(n => new Promise(resolve => {
  let i = 0;
  const frame = () => { if (++i >= n) resolve(); else requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}), count);
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const openSettings = async () => {
  await page.locator('#more-toggle').click();
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
};
const setRange = async (id, value) => page.locator(`#${id}`).evaluate((element, next) => {
  element.value = String(next);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const settleTheme = async theme => {
  const started = Date.now();
  try {
    await expect.poll(async () => (await state()).scene.theme, { timeout: 15000 }).toMatchObject({ theme, transitioning: false });
  } catch (error) {
    const snapshot = await state();
    console.error('Theme did not settle', { waitedMs: Date.now() - started, scene: snapshot.scene });
    throw error;
  }
};

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
  await openSettings();

  await check('默认影棚灯光同步到主聚光灯', async () => {
    await expect(page.locator('#lighting-preset')).toHaveValue('studio');
    await expect(page.locator('#lighting-color')).toHaveValue('#ffd9a8');
    await expect(page.locator('#lighting-intensity')).toHaveValue('1');
    await expect(page.locator('#lighting-beam')).toHaveValue('30');
    expect((await state()).scene.lighting.beamWidth).toBe(30);
    expect((await state()).scene.light).toMatchObject({ preset: 'studio', color: '#ffd9a8', intensityLevel: 1 });
    expect((await state()).scene.light.beamWidth).toBeLessThanOrEqual(30);
    await page.screenshot({ path: fileURLToPath(new URL('lighting-01-studio.png', out)), fullPage: true });
  });

  await check('静谧蓝预设实时改变主灯颜色、强度和光锥', async () => {
    await page.locator('#lighting-preset').selectOption('moonlight');
    await frames();
    expect((await state()).scene.light).toMatchObject({ preset: 'moonlight', color: '#8eb8ff', intensityLevel: 0.78 });
    expect((await state()).scene.light.beamWidth).toBeLessThanOrEqual(24);
    await expect(page.locator('#lighting-preset')).toHaveValue('moonlight');
    await expect(page.locator('#settings-dialog .settings-note')).toHaveCount(0);
    await page.screenshot({ path: fileURLToPath(new URL('lighting-02-moonlight.png', out)), fullPage: true });
  });

  await check('赛博粉和古典金预设切换正确', async () => {
    await page.locator('#lighting-preset').selectOption('cyberpunk');
    await settleTheme('cyberpunk');
    await frames();
    expect((await state()).scene.light).toMatchObject({ preset: 'cyberpunk', color: '#ff4fc8', intensityLevel: 1.18 });
    await page.locator('#lighting-preset').selectOption('golden');
    await settleTheme('classical');
    await frames();
    expect((await state()).scene.light).toMatchObject({ preset: 'golden', color: '#ffc15a', intensityLevel: 1.08 });
  });

  await check('自定义颜色、强度和光束宽度实时生效', async () => {
    await page.locator('#lighting-color').evaluate(element => {
      element.value = '#24d6a1';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await setRange('lighting-intensity', 1.42);
    await setRange('lighting-beam', 48);
    await frames();
    expect((await state()).scene.lighting).toEqual({ preset: 'custom', color: '#24d6a1', intensity: 1.42, beamWidth: 48 });
    expect((await state()).scene.light).toMatchObject({ preset: 'custom', color: '#24d6a1', intensityLevel: 1.42 });
    expect((await state()).scene.light.beamWidth).toBeLessThanOrEqual(48);
    await expect(page.locator('#lighting-intensity-value')).toHaveText('142%');
    await expect(page.locator('#lighting-beam-value')).toHaveText('48°');
    await page.screenshot({ path: fileURLToPath(new URL('lighting-03-custom.png', out)), fullPage: true });
  });

  await check('自定义灯光持久化并在刷新后恢复', async () => {
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('piano.lighting')));
    expect(stored).toEqual({ preset: 'custom', color: '#24d6a1', intensity: 1.42, beamWidth: 48 });
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await page.locator('#start-button').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    await page.locator('#mode-free').click();
    await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
    await openSettings();
    await expect(page.locator('#lighting-preset')).toHaveValue('custom');
    await expect(page.locator('#lighting-color')).toHaveValue('#24d6a1');
    await expect(page.locator('#lighting-intensity')).toHaveValue('1.42');
    await expect(page.locator('#lighting-beam')).toHaveValue('48');
  });

  await check('移动端设置无横向溢出且控件保持触控高度', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await frames();
    const layout = await page.locator('#settings-dialog').evaluate(dialog => ({
      scrollWidth: dialog.scrollWidth,
      clientWidth: dialog.clientWidth,
      heights: ['lighting-preset', 'lighting-color', 'lighting-intensity', 'lighting-beam'].map(id => document.getElementById(id).getBoundingClientRect().height),
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
    for (const height of layout.heights) expect(height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: fileURLToPath(new URL('lighting-04-mobile.png', out)), fullPage: true });
  });

  expect(errors).toEqual([]);
  console.log(JSON.stringify({ checks, screenshots: ['lighting-01-studio.png', 'lighting-02-moonlight.png', 'lighting-03-custom.png', 'lighting-04-mobile.png'], errors }, null, 2));
} finally {
  await browser.close();
}
