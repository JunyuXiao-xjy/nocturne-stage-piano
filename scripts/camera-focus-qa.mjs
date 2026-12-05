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
const frames = (count = 3) => page.evaluate(n => new Promise(resolve => {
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

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => window.__pianoQA.setQuality('high'));
  await frames();
  await openSettings();
  await check('动态跟焦为默认模式且不显示辅助说明', async () => {
    await expect(page.locator('#camera-focus-mode')).toHaveValue('dynamic');
    await expect(page.locator('#camera-focus-manual')).toBeHidden();
    await expect(page.locator('#settings-dialog .settings-note')).toHaveCount(0);
    expect((await state()).scene.cameraFocus.mode).toBe('dynamic');
    await page.screenshot({ path: fileURLToPath(new URL('focus-01-dynamic.png', out)), fullPage: true });
  });

  await check('全局清晰关闭景深，动态模式恢复运镜跟焦', async () => {
    await page.locator('#camera-focus-mode').selectOption('deep');
    await frames();
    expect((await state()).scene.post).toMatchObject({ quality: 'high', dofActive: false, aperture: 0 });
    await expect(page.locator('#camera-focus-mode')).toHaveValue('deep');
    await page.locator('#camera-focus-mode').selectOption('dynamic');
    await frames();
    expect((await state()).scene.cameraFocus.mode).toBe('dynamic');
    expect((await state()).scene.post.quality).toBe('high');
  });

  await check('氛围模糊应用固定柔和景深', async () => {
    await page.locator('#camera-focus-mode').selectOption('cinematic');
    await frames();
    const post = (await state()).scene.post;
    expect(post).toMatchObject({ dofActive: true, aperture: 0.0022, maxBlur: 0.008 });
    await page.screenshot({ path: fileURLToPath(new URL('focus-02-cinematic.png', out)), fullPage: true });
  });

  await check('手动模式显示滑杆并实时应用距离与模糊', async () => {
    await page.locator('#camera-focus-mode').selectOption('manual');
    await expect(page.locator('#camera-focus-manual')).toBeVisible();
    await setRange('camera-focus-distance', 7.2);
    await setRange('camera-focus-blur', 0.62);
    await frames();
    const snapshot = (await state()).scene;
    expect(snapshot.cameraFocus).toEqual({ mode: 'manual', focusDistance: 7.2, blur: 0.62 });
    expect(snapshot.post).toMatchObject({ dofActive: true, focusDistance: 7.2, aperture: 0.00372, maxBlur: 0.012 });
    await expect(page.locator('#camera-focus-distance-value')).toHaveText('7.2 m');
    await expect(page.locator('#camera-focus-blur-value')).toHaveText('62%');
    await page.screenshot({ path: fileURLToPath(new URL('focus-03-manual.png', out)), fullPage: true });
  });

  await check('景深仅在高档启用，切回高档保留手动参数', async () => {
    await page.evaluate(() => window.__pianoQA.setQuality('medium'));
    await frames();
    expect((await state()).scene.post).toMatchObject({ quality: 'medium', dofActive: false, aperture: 0 });
    await page.evaluate(() => window.__pianoQA.setQuality('high'));
    await frames();
    expect((await state()).scene.post).toMatchObject({ quality: 'high', dofActive: true, focusDistance: 7.2, aperture: 0.00372 });
  });

  await check('设置写入本地存储并在刷新后恢复', async () => {
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('piano.cameraFocus')));
    expect(stored).toEqual({ mode: 'manual', focusDistance: 7.2, blur: 0.62 });
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await page.locator('#start-button').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    await page.locator('#mode-free').click();
    await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
    await openSettings();
    await expect(page.locator('#camera-focus-mode')).toHaveValue('manual');
    await expect(page.locator('#camera-focus-manual')).toBeVisible();
    await expect(page.locator('#camera-focus-distance')).toHaveValue('7.2');
    await expect(page.locator('#camera-focus-blur')).toHaveValue('0.62');
  });

  await check('移动端设置不溢出且控件保留 44px 触控高度', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await frames();
    const layout = await page.locator('#settings-dialog').evaluate(dialog => ({
      scrollWidth: dialog.scrollWidth,
      clientWidth: dialog.clientWidth,
      selectHeight: document.querySelector('#camera-focus-mode').getBoundingClientRect().height,
      distanceHeight: document.querySelector('#camera-focus-distance').getBoundingClientRect().height,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
    expect(layout.selectHeight).toBeGreaterThanOrEqual(44);
    expect(layout.distanceHeight).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: fileURLToPath(new URL('focus-04-mobile.png', out)), fullPage: true });
  });

  await page.locator('#camera-focus-mode').selectOption('dynamic');
  await page.locator('#settings-close').click();
  expect(errors).toEqual([]);
  console.log(JSON.stringify({ checks, screenshots: ['focus-01-dynamic.png', 'focus-02-cinematic.png', 'focus-03-manual.png', 'focus-04-mobile.png'], errors }, null, 2));
} finally {
  await browser.close();
}
