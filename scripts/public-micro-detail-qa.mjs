import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const url = 'https://nocturne-stage-piano-joutm8afoz6.qoder.zone/';
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

const errors = [];
const requests = [];
const checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('request', request => requests.push(request.url()));
const check = async (name, fn) => {
  await fn();
  checks.push(name);
  console.log('PASS ' + name);
};

try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });

  await check('公开生产页面加载新构建且不暴露 QA 接口', async () => {
    expect(await page.evaluate(() => typeof window.__pianoQA)).toBe('undefined');
    expect(requests.some(request => /\/assets\/index-[^/]+\.js$/.test(new URL(request).pathname))).toBe(true);
  });

  await check('公开曲库包含三首已授权 MIDI 且元数据正确', async () => {
    const library = await page.evaluate(async () => {
      const response = await fetch('/songs/library.json', { cache: 'no-store' });
      return response.json();
    });
    expect(library.map(song => [song.id, song.initialBpm])).toEqual([
      ['hai-kuo-tian-kong', 87],
      ['fa-ru-xue', 100],
      ['one-last-kiss', 100],
    ]);
    for (const song of library) {
      const response = await page.request.get(new URL(song.file, url).href);
      expect(response.status()).toBe(200);
    }
  });

  await page.screenshot({
    path: fileURLToPath(new URL('public-live-micro-home.png', out)),
    fullPage: true,
  });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 60000 });
  await page.waitForTimeout(3500);

  await check('Hall 实时倒影场景可进入并响应琴键与延音', async () => {
    await page.locator('[data-theme="classical"]').click();
    await page.waitForTimeout(2200);
    await expect(page.locator('[data-theme="classical"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.down('z');
    await page.keyboard.down('Space');
    await page.waitForTimeout(220);
    await page.screenshot({
      path: fileURLToPath(new URL('public-live-micro-hall.png', out)),
      fullPage: true,
    });
    await page.keyboard.up('Space');
    await page.keyboard.up('z');
  });

  await check('Sunset 场景切换与受光灰尘运行无错误', async () => {
    await page.locator('[data-theme="sunset"]').click();
    await page.waitForTimeout(2200);
    await expect(page.locator('[data-theme="sunset"]')).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({
      path: fileURLToPath(new URL('public-live-micro-sunset.png', out)),
      fullPage: true,
    });
  });

  await check('Cyber 场景切换与霓虹光柱运行无错误', async () => {
    await page.locator('[data-theme="cyberpunk"]').click();
    await page.waitForTimeout(2200);
    await expect(page.locator('[data-theme="cyberpunk"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.down('x');
    await page.waitForTimeout(180);
    await page.screenshot({
      path: fileURLToPath(new URL('public-live-micro-cyber.png', out)),
      fullPage: true,
    });
    await page.keyboard.up('x');
  });

  await check('生产运行请求仅来自站点自身', async () => {
    const external = requests.filter(request => {
      const target = new URL(request);
      return target.origin !== new URL(url).origin;
    });
    expect(external).toEqual([]);
  });

  expect(errors).toEqual([]);
  await writeFile(
    fileURLToPath(new URL('public-live-micro-results.json', out)),
    JSON.stringify({ url, checks, errors, requests }, null, 2),
  );
  console.log(`PASS ${checks.length} public micro-detail checks`);
} finally {
  await browser.close();
}
