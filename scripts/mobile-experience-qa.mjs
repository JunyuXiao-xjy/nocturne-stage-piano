import { chromium, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const errors = [], checks = [];
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const state = page => page.evaluate(() => window.__pianoQA.snapshot());

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeAttached({ timeout: 60000 });
  await expect(page.locator('#orientation-gate')).toBeVisible();

  await check('窄屏触控竖屏显示磨砂横屏引导与旋转动画', async () => {
    const s = await state(page);
    expect(s.mobile).toEqual(expect.objectContaining({ blocked: true, mobile: true, fullscreenSupported: true }));
    await expect(page.locator('#orientation-title')).toContainText('为了获得最佳体验，请横屏使用');
    await expect(page.locator('#orientation-title')).toContainText('Please rotate your device');
    const visual = await page.locator('#orientation-gate').evaluate(element => {
      const style = getComputedStyle(element);
      const phone = getComputedStyle(document.querySelector('.orientation-device'));
      return { backdrop: style.backdropFilter || style.webkitBackdropFilter, animation: phone.animationName };
    });
    expect(visual.backdrop).toContain('blur');
    expect(visual.animation).toBe('orientation-rotate');
    await page.screenshot({ path: fileURLToPath(new URL('mobile-portrait-gate.png', out)) });
  });

  await check('遮罩期间主体验 inert、无障碍隐藏且入口操作无效', async () => {
    const blocked = await page.locator('#experience').evaluate(element => ({ inert: element.inert, aria: element.getAttribute('aria-hidden') }));
    expect(blocked).toEqual({ inert: true, aria: 'true' });
    await page.locator('#start-button').dispatchEvent('click');
    expect((await state(page)).flow.phase).toBe('intro');
    expect((await state(page)).input.enabled).toBe(false);
    expect((await state(page)).input.active).toEqual([]);
  });

  await check('转为横屏后遮罩消失并恢复主体验交互', async () => {
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('#orientation-gate')).toBeHidden();
    const restored = await page.locator('#experience').evaluate(element => ({ inert: element.inert, aria: element.getAttribute('aria-hidden') }));
    expect(restored).toEqual({ inert: false, aria: null });
    expect((await state(page)).mobile.blocked).toBe(false);
  });

  await check('点击进入在用户手势内请求全屏并更新全屏状态', async () => {
    await page.locator('#start-button').click();
    await expect.poll(async () => (await state(page)).mobile.fullscreen, { timeout: 5000 }).toBe(true);
    await expect.poll(async () => page.locator('html').getAttribute('data-fullscreen')).toBe('true');
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  });

  await check('横屏全屏下舞台与渲染 Canvas 精确铺满视口且无页面滚动', async () => {
    const layout = await page.evaluate(() => {
      const stage = document.querySelector('#experience').getBoundingClientRect();
      const canvas = document.querySelector('#scene-host canvas')?.getBoundingClientRect();
      return {
        stage: { width: stage.width, height: stage.height, left: stage.left, top: stage.top },
        canvas: canvas && { width: canvas.width, height: canvas.height, left: canvas.left, top: canvas.top },
        width: innerWidth, height: innerHeight,
        scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
        background: getComputedStyle(document.documentElement).backgroundColor,
      };
    });
    expect(layout.stage).toEqual({ width: layout.width, height: layout.height, left: 0, top: 0 });
    if (layout.canvas) {
      expect(layout.canvas.width).toBeCloseTo(layout.width, 0);
      expect(layout.canvas.height).toBeCloseTo(layout.height, 0);
      expect(layout.canvas.left).toBeCloseTo(0, 0);
      expect(layout.canvas.top).toBeCloseTo(0, 0);
    }
    expect(layout.scrollWidth).toBe(layout.width);
    expect(layout.scrollHeight).toBe(layout.height);
    expect(layout.background).toBe('rgb(6, 5, 5)');
    await page.screenshot({ path: fileURLToPath(new URL('mobile-landscape-fullscreen.png', out)) });
  });

  await check('1024px 横屏断点下主题栏底部居中并保留安全区间距', async () => {
    await page.setViewportSize({ width: 1024, height: 600 });
    expect(await page.evaluate(() => matchMedia('(max-width: 1024px) and (orientation: landscape)').matches)).toBe(true);
    const layout = await page.locator('#theme-switcher').evaluate(element => {
      const rect = element.getBoundingClientRect();
      return { center: rect.left + rect.width / 2, bottom: innerHeight - rect.bottom, viewport: innerWidth };
    });
    expect(layout.center).toBeCloseTo(layout.viewport / 2, 0);
    expect(layout.bottom).toBeGreaterThanOrEqual(10);
    await expect(page.locator('#guide-open')).toBeHidden();
    await expect(page.locator('.quick-tips')).toBeHidden();
    await page.screenshot({ path: fileURLToPath(new URL('mobile-landscape-1024-room.png', out)) });
  });

  await check('延迟注入的平台水印在横屏隐藏并在离开横屏后恢复', async () => {
    await page.evaluate(() => {
      const badge = document.createElement('qoder-sites-badge');
      badge.id = 'qa-platform-badge';
      document.documentElement.append(badge);
    });
    await expect(page.locator('#qa-platform-badge')).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 700 });
    await expect(page.locator('#qa-platform-badge')).toHaveCount(1);
    await page.setViewportSize({ width: 768, height: 375 });
    await expect(page.locator('#qa-platform-badge')).toHaveCount(0);
  });

  await check('375px 短横屏下首页两项模式均完整可见且不遮挡主题栏', async () => {
    await page.setViewportSize({ width: 768, height: 375 });
    const modes = await page.locator('.mode-option').evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, fontSize: parseFloat(getComputedStyle(element.querySelector('.mode-title')).fontSize) };
    }));
    const theme = await page.locator('#theme-switcher').evaluate(element => element.getBoundingClientRect().top);
    expect(modes).toHaveLength(2);
    for (const mode of modes) {
      expect(mode.top).toBeGreaterThanOrEqual(0);
      expect(mode.bottom).toBeLessThan(theme);
      expect(mode.fontSize).toBe(24);
    }
    await page.screenshot({ path: fileURLToPath(new URL('mobile-landscape-768-room.png', out)) });
  });

  await check('Guide 收入右上角更多菜单且菜单可滚动', async () => {
    await page.locator('#more-toggle').click();
    await expect(page.locator('#more-menu')).toBeVisible();
    await expect(page.locator('#guide-menu-open')).toBeVisible();
    const menu = await page.locator('#more-menu').evaluate(element => ({
      overflow: getComputedStyle(element).overflowY,
      touchAction: getComputedStyle(element).touchAction,
      scrollable: element.scrollHeight > element.clientHeight,
    }));
    expect(menu).toEqual({ overflow: 'auto', touchAction: 'pan-y', scrollable: true });
    await page.screenshot({ path: fileURLToPath(new URL('mobile-landscape-768-more-menu.png', out)) });
    await page.locator('#guide-menu-open').click();
    await expect(page.locator('#guide-dialog')).toBeVisible();
    await page.locator('#guide-close').click();
    await expect(page.locator('#guide-dialog')).toBeHidden();
  });

  await check('横屏曲库独立纵向滚动且最后曲目可到达', async () => {
    await page.locator('#mode-score').click();
    await expect(page.locator('#score-library')).toBeVisible();
    await expect(page.locator('.song-entry')).toHaveCount(3);
    await expect.poll(async () => page.locator('.song-meta').evaluateAll(elements => elements.every(element => !element.textContent?.includes('载入中')))).toBe(true);
    const list = page.locator('#song-list');
    const metrics = await list.evaluate(element => ({
      overflow: getComputedStyle(element).overflowY,
      touchAction: getComputedStyle(element).touchAction,
      scrollbar: getComputedStyle(element).scrollbarWidth,
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      paddingBottom: parseFloat(getComputedStyle(element).paddingBottom),
      top: element.getBoundingClientRect().top,
    }));
    expect(metrics.overflow).toBe('auto');
    expect(metrics.touchAction).toBe('pan-y');
    expect(metrics.scrollbar).toBe('none');
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    expect(metrics.paddingBottom).toBeGreaterThanOrEqual(24);
    const backBottom = await page.locator('#return-menu').evaluate(element => element.getBoundingClientRect().bottom);
    expect(metrics.top).toBeGreaterThanOrEqual(backBottom);
    await list.evaluate(element => { element.scrollTop = element.scrollHeight; });
    const lastVisible = await page.locator('.song-entry').last().evaluate(element => {
      const entry = element.getBoundingClientRect();
      const list = document.querySelector('#song-list').getBoundingClientRect();
      return entry.top >= list.top && entry.bottom <= list.bottom + 1;
    });
    expect(lastVisible).toBe(true);
    const importBottom = await page.locator('#import-midi').evaluate(element => element.getBoundingClientRect().bottom);
    expect(importBottom).toBeLessThanOrEqual(375);
    await page.screenshot({ path: fileURLToPath(new URL('mobile-landscape-768-library-scrolled.png', out)) });
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
  });

  await check('演奏中回到竖屏会暂停跟弹并释放所有输入', async () => {
    await page.locator('#mode-score').click();
    await expect(page.locator('#score-library')).toBeVisible();
    await page.locator('.song-entry').first().click();
    await expect(page.locator('#score-study')).toBeVisible();
    await page.locator('#follow-toggle').click();
    await expect.poll(async () => (await state(page)).player.state).toBe('following');
    await page.evaluate(() => window.__pianoQA.pressNote(60));
    expect((await state(page)).input.active).toContain(60);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('#orientation-gate')).toBeVisible();
    const paused = await state(page);
    expect(paused.player.state).toBe('paused');
    expect(paused.input.enabled).toBe(false);
    expect(paused.input.active).toEqual([]);
    await page.waitForTimeout(250);
    expect((await state(page)).player.time).toBeCloseTo(paused.player.time, 3);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('#orientation-gate')).toBeHidden();
    expect((await state(page)).player.state).toBe('paused');
  });

  await check('不支持全屏的移动浏览器仍可正常进入且无错误', async () => {
    const fallback = await browser.newContext({
      viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true,
    });
    await fallback.addInitScript(() => {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => false });
    });
    const fallbackPage = await fallback.newPage();
    fallbackPage.on('pageerror', error => errors.push(error.message));
    fallbackPage.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await fallbackPage.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
    await expect(fallbackPage.locator('#orientation-gate')).toBeHidden();
    await fallbackPage.locator('#start-button').click();
    await expect(fallbackPage.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    expect((await state(fallbackPage)).mobile.fullscreenSupported).toBe(false);
    expect((await state(fallbackPage)).mobile.fullscreen).toBe(false);
    await fallback.close();
  });

  await check('桌面竖屏不触发触控锁，宽横屏保持桌面布局', async () => {
    const desktop = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const desktopPage = await desktop.newPage();
    await desktopPage.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
    await expect(desktopPage.locator('#orientation-gate')).toBeHidden();
    expect((await state(desktopPage)).mobile.mobile).toBe(false);
    expect((await state(desktopPage)).mobile.blocked).toBe(false);
    await desktopPage.setViewportSize({ width: 1280, height: 700 });
    await desktopPage.locator('#start-button').click();
    await expect(desktopPage.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    await expect(desktopPage.locator('#guide-open')).toBeVisible();
    await expect(desktopPage.locator('#guide-menu-open')).toBeHidden();
    expect(await desktopPage.locator('#song-list').evaluate(element => getComputedStyle(element).overflowY)).not.toBe('auto');
    await desktop.close();
  });

  await check('移动端流程无 JavaScript 或控制台错误', async () => expect(errors).toEqual([]));
  await writeFile(fileURLToPath(new URL('mobile-experience-qa.json', out)), JSON.stringify({ checks, errors }, null, 2));
  console.log(`\n${checks.length} mobile checks passed.`);
} finally {
  await browser.close();
}
