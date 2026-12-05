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
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const openSettings = async () => {
  await page.locator('#more-toggle').click();
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
};
const waitForBranch = async (mode, wet) => page.waitForFunction(({ mode, wet }) => {
  const audio = window.__pianoQA.snapshot().audio;
  return Math.abs((audio.reverbBranches[mode] ?? -1) - wet) < 0.00005;
}, { mode, wet }, { timeout: 5000 });

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => (await state()).audio.ready, { timeout: 60000 }).toBe(true);
  await openSettings();

  await check('默认音乐厅分支已激活', async () => {
    await expect(page.locator('#reverb-mode')).toHaveValue('hall');
    await waitForBranch('hall', 0.22);
    const audio = (await state()).audio;
    expect(audio.reverb).toBe('hall');
    expect(audio.reverbWet).toBeCloseTo(0.22, 2);
    expect(audio.reverbBranches.studio).toBe(0);
    expect(audio.reverbBranches.church).toBe(0);
    expect(audio.reverbBranches.valley).toBe(0);
    await expect(page.locator('#settings-dialog .settings-note')).toHaveCount(0);
    await page.screenshot({ path: fileURLToPath(new URL('reverb-01-hall.png', out)), fullPage: true });
  });

  await check('切换录音棚仅交叉淡化对应湿声分支', async () => {
    await page.locator('#reverb-mode').selectOption('studio');
    await waitForBranch('studio', 0.08);
    await waitForBranch('hall', 0);
    const audio = (await state()).audio;
    expect(audio.reverb).toBe('studio');
    expect(audio.reverbBranches.studio).toBeCloseTo(0.08, 3);
    expect(audio.reverbBranches.church).toBeCloseTo(0, 3);
    expect(audio.reverbBranches.valley).toBeCloseTo(0, 3);
    expect(audio.reverbBranches.hall).toBeCloseTo(0, 3);
    await expect(page.locator('#reverb-mode')).toHaveValue('studio');
  });

  await check('大教堂与空旷山谷具有独立空间响应', async () => {
    await page.locator('#reverb-mode').selectOption('church');
    await waitForBranch('church', 0.34);
    await waitForBranch('studio', 0);
    expect((await state()).audio.reverb).toBe('church');
    await expect(page.locator('#reverb-mode')).toHaveValue('church');
    await page.locator('#reverb-mode').selectOption('valley');
    await waitForBranch('valley', 0.28);
    await waitForBranch('church', 0);
    expect((await state()).audio.reverb).toBe('valley');
    await expect(page.locator('#reverb-mode')).toHaveValue('valley');
    await page.screenshot({ path: fileURLToPath(new URL('reverb-02-valley.png', out)), fullPage: true });
  });

  await check('空间选择持久化并在刷新后恢复', async () => {
    expect(await page.evaluate(() => localStorage.getItem('piano.reverb'))).toBe('valley');
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await page.locator('#start-button').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    await page.locator('#mode-free').click();
    await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await state()).audio.ready, { timeout: 60000 }).toBe(true);
    await openSettings();
    await expect(page.locator('#reverb-mode')).toHaveValue('valley');
    await waitForBranch('valley', 0.28);
  });

  await check('移动端四个空间选项完整且无溢出', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const layout = await page.locator('#settings-dialog').evaluate(dialog => ({
      scrollWidth: dialog.scrollWidth,
      clientWidth: dialog.clientWidth,
      options: [...document.querySelectorAll('#reverb-mode option')].map(option => option.value),
      height: document.querySelector('#reverb-mode').getBoundingClientRect().height,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
    expect(layout.options).toEqual(['studio', 'church', 'valley', 'hall']);
    expect(layout.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: fileURLToPath(new URL('reverb-03-mobile.png', out)), fullPage: true });
  });

  expect(errors).toEqual([]);
  console.log(JSON.stringify({ checks, screenshots: ['reverb-01-hall.png', 'reverb-02-valley.png', 'reverb-03-mobile.png'], errors }, null, 2));
} finally {
  await browser.close();
}
