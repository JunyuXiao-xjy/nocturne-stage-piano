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
const frames = async (count = 20) => page.evaluate(n => new Promise(resolve => {
  let i = 0;
  const frame = () => { if (++i >= n) resolve(); else requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}), count);
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const shot = name => page.screenshot({ path: fileURLToPath(new URL(name, out)), fullPage: true });
const setRange = async (id, value) => page.locator(`#${id}`).evaluate((element, next) => {
  element.value = String(next);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const openSettings = async () => {
  await page.locator('#more-toggle').click();
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
};
const enterFree = async () => {
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect.poll(async () => (await state()).scene.status, { timeout: 60000 }).toBe('ready');
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await frames(30);
};
const expectCustomCamera = async () => {
  const snapshot = (await state()).scene;
  expect(snapshot.customCamera).toBe(true);
  [0.62, 2.72, 4.15].forEach((value, index) => expect(snapshot.cameraPosition[index]).toBeCloseTo(value, 2));
  [0.38, 2.02, 0.34].forEach((value, index) => expect(snapshot.cameraTarget[index]).toBeCloseTo(value, 2));
};

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await check('按键提示默认开启，设置开关具备双语名称和 44px 可视宽度', async () => {
    await expect(page.locator('#key-bindings-toggle')).toBeChecked();
    await expect(page.locator('#labels-toggle')).toHaveAttribute('aria-pressed', 'true');
    const setting = await page.locator('label[for="key-bindings-toggle"]').evaluate(element => ({
      english: element.querySelector('[data-en]').getAttribute('data-en'),
      pseudo: getComputedStyle(element.querySelector('[data-en]'), '::after').content,
      width: Number.parseFloat(getComputedStyle(element.querySelector('.switch')).width),
    }));
    expect(setting.english).toBe('Show Key Bindings');
    expect(setting.pseudo).toContain('Show Key Bindings');
    expect(setting.width).toBeGreaterThanOrEqual(44);
  });
  await enterFree();
  await check('设置关闭按键提示后 3D 标签平滑隐藏且顶部开关同步', async () => {
    await openSettings();
    await page.locator('#key-bindings-toggle').uncheck();
    await expect(page.locator('#labels-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('piano.keyBindings'))).toBe('0');
    await shot('persistence-01-key-bindings-off.png');
    await page.locator('#settings-close').click();
    await expect(page.locator('.scene-key-labels')).toHaveClass(/labels-hidden/);
    await expect.poll(async () => page.locator('.scene-key-labels').evaluate(element => Number(getComputedStyle(element).opacity))).toBe(0);
    expect((await state()).keyLabels).toMatchObject({ active: false, running: false });
  });
  await check('同一设置关闭平面琴键字母，重新开启后恢复', async () => {
    await page.locator('#view-flat').click();
    await expect.poll(async () => (await state()).transition.busy, { timeout: 15000 }).toBe(false);
    await expect(page.locator('#piano')).toHaveClass(/labels-hidden/);
    await expect.poll(async () => page.locator('.key-binding').first().evaluate(element => getComputedStyle(element).visibility)).toBe('hidden');
    await openSettings();
    await page.locator('#key-bindings-toggle').check();
    await page.locator('#settings-close').click();
    await expect(page.locator('#piano')).not.toHaveClass(/labels-hidden/);
    await expect.poll(async () => page.locator('.key-binding').first().evaluate(element => Number(getComputedStyle(element).opacity))).toBe(1);
    await openSettings();
    await page.locator('#key-bindings-toggle').uncheck();
    await page.locator('#settings-close').click();
    await page.locator('#view-3d').click();
    await expect.poll(async () => (await state()).transition.busy, { timeout: 15000 }).toBe(false);
  });
  await check('相机滑块保存 Position 和 Target，跨平面与识谱模式保持', async () => {
    await page.locator('#camera-toggle').click();
    await setRange('camera-x', 0.62); await setRange('camera-y', 2.72); await setRange('camera-z', 4.15);
    await setRange('camera-target-x', 0.38); await setRange('camera-target-y', 2.02); await setRange('camera-target-z', 0.34);
    await expectCustomCamera();
    await shot('persistence-02-custom-camera.png');
    await page.locator('#camera-close').click();
    await page.locator('#view-flat').click();
    await expect.poll(async () => (await state()).transition.busy, { timeout: 15000 }).toBe(false);
    await page.locator('#view-3d').click();
    await expect.poll(async () => (await state()).transition.busy, { timeout: 15000 }).toBe(false);
    await expectCustomCamera();
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 15000 });
    await page.locator('#mode-score').click();
    await expect.poll(async () => (await state()).flow.mode).toBe('score');
    await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
    await expectCustomCamera();
  });
  await page.reload({ waitUntil: 'networkidle' });
  await check('刷新后按键提示偏好与自定义相机存储均保留', async () => {
    await expect(page.locator('#key-bindings-toggle')).not.toBeChecked();
    await expect(page.locator('#labels-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect((await state()).scene.customCamera).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem('piano.camera.play.v1'))).toBeTruthy();
  });
  await enterFree();
  await check('刷新后重新进入弹奏恢复自定义视角且标签仍隐藏', async () => {
    await expectCustomCamera();
    expect((await state()).keyLabels).toMatchObject({ active: false, running: false });
    await expect(page.locator('.scene-key-labels')).toHaveClass(/labels-hidden/);
  });
  await check('主动恢复默认才清除持久化相机并恢复默认 Position 和 Target', async () => {
    await page.locator('#camera-toggle').click();
    await page.locator('#camera-reset').click();
    await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 5000 }).toBe(false);
    const snapshot = (await state()).scene;
    expect(snapshot.customCamera).toBe(false);
    [0.27, 3.3, 4.4].forEach((value, index) => expect(snapshot.cameraPosition[index]).toBeCloseTo(value, 3));
    [0.27, 1.25, 0.28].forEach((value, index) => expect(snapshot.cameraTarget[index]).toBeCloseTo(value, 3));
    expect(await page.evaluate(() => localStorage.getItem('piano.camera.play.v1'))).toBeNull();
    await page.locator('#camera-close').click();
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 15000 });
    await page.locator('#mode-free').click();
    await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
    expect((await state()).scene.customCamera).toBe(false);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await check('390px 窄屏设置开关不溢出且英文副行可见', async () => {
    await openSettings();
    const layout = await page.locator('#settings-dialog').evaluate(element => {
      const toggle = element.querySelector('#key-bindings-toggle').getBoundingClientRect();
      const quality = element.querySelector('#scene-quality').getBoundingClientRect();
      const box = element.getBoundingClientRect();
      return { inside: toggle.left >= box.left && toggle.right <= box.right,
        toggleWidth: toggle.width, qualityInside: quality.left >= box.left && quality.right <= box.right,
        overflow: element.scrollWidth - element.clientWidth };
    });
    expect(layout.inside).toBe(true);
    expect(layout.toggleWidth).toBeGreaterThanOrEqual(44);
    expect(layout.qualityInside).toBe(true);
    expect(layout.overflow).toBeLessThanOrEqual(1);
    await shot('persistence-03-settings-mobile.png');
    await page.locator('#settings-close').click();
  });
  await check('偏好与相机流程无控制台错误且运行时资源全部本地', async () => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
  });
  await writeFile(new URL('persistence-results.json', out), JSON.stringify({ passed: checks.length, checks, errors, warnings,
    untested: ['真实扬声器听感', 'Firefox', 'Edge', '实体手机', '真实 GPU'] }, null, 2));
  console.log(`${checks.length} persistence checks passed; ${warnings.length} browser autoplay warnings.`);
} catch (error) {
  console.error(errors, warnings);
  console.error(JSON.stringify(await state(), null, 2).slice(0, 2000));
  await shot('persistence-failure.png');
  throw error;
} finally { await browser.close(); }
