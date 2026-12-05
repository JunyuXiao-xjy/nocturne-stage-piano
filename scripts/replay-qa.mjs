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

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => (await state()).audio.ready, { timeout: 60000 }).toBe(true);

  await check('录制按钮记录真实键盘音符并忽略自动播放', async () => {
    await page.locator('#record-toggle').click();
    await expect(page.locator('#record-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.down('z');
    await page.waitForTimeout(120);
    await page.keyboard.up('z');
    await page.keyboard.down('x');
    await page.waitForTimeout(160);
    await page.keyboard.down('c');
    await page.waitForTimeout(180);
    await page.keyboard.up('x');
    await page.keyboard.up('c');
    const recording = (await state()).recording;
    expect(recording.phase).toBe('recording');
    expect(recording.noteCount).toBe(3);
    expect(recording.eventCount).toBe(6);
    await page.screenshot({ path: fileURLToPath(new URL('replay-01-recording.png', out)), fullPage: true });
  });

  await check('停止录制自动进入十镜电影回放并锁定手动输入', async () => {
    await page.locator('#record-toggle').click();
    await expect.poll(async () => (await state()).recording.phase).toBe('replaying');
    await expect.poll(async () => (await state()).scene.cinematic.active, { timeout: 5000 }).toBe(true);
    const snapshot = await state();
    expect(snapshot.recording.noteCount).toBe(3);
    expect(snapshot.input.enabled).toBe(false);
    expect(snapshot.scene.cinematic.cameraCount).toBe(1);
    await expect(page.locator('#record-label')).toContainText('停止回放');
    await page.screenshot({ path: fileURLToPath(new URL('replay-02-cinematic.png', out)), fullPage: true });
  });

  await check('回放按时间结束、释放音符并恢复输入', async () => {
    await expect.poll(async () => (await state()).recording.phase, { timeout: 10000 }).toBe('idle');
    const snapshot = await state();
    expect(snapshot.recording.eventCount).toBe(6);
    expect(snapshot.input.enabled).toBe(true);
    expect(snapshot.scene.cinematic.active).toBe(false);
    await expect(page.locator('#replay-toggle')).toBeVisible();
    await expect(page.locator('#record-label')).toContainText('重新录制');
  });

  await check('可再次回放并随时停止', async () => {
    await page.locator('#replay-toggle').click();
    await expect.poll(async () => (await state()).recording.phase).toBe('replaying');
    await expect.poll(async () => (await state()).scene.cinematic.active, { timeout: 5000 }).toBe(true);
    await page.locator('#record-toggle').click();
    await expect.poll(async () => (await state()).recording.phase).toBe('idle');
    expect((await state()).input.enabled).toBe(true);
    expect((await state()).scene.cinematic.active).toBe(false);
  });

  await check('移动端录制控件无溢出并保持 44px 触控高度', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const layout = await page.locator('#play-hud').evaluate(hud => ({
      scrollWidth: hud.scrollWidth,
      clientWidth: hud.clientWidth,
      recordHeight: document.querySelector('#record-toggle').getBoundingClientRect().height,
      replayHeight: document.querySelector('#replay-toggle').getBoundingClientRect().height,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
    expect(layout.recordHeight).toBeGreaterThanOrEqual(44);
    expect(layout.replayHeight).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: fileURLToPath(new URL('replay-03-mobile.png', out)), fullPage: true });
  });

  expect(errors).toEqual([]);
  console.log(JSON.stringify({ checks, screenshots: ['replay-01-recording.png', 'replay-02-cinematic.png', 'replay-03-mobile.png'], errors }, null, 2));
} finally {
  await browser.close();
}
