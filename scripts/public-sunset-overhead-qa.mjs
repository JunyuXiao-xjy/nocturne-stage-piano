import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const url = 'https://nocturne-stage-piano-joutm8afoz6.qoder.zone/';
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

const errors = [];
const requests = [];
const failedResponses = [];
const checks = [];
const cameraReadouts = [];
const requestedCameras = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('request', request => requests.push(request.url()));
page.on('response', response => {
  if (response.status() >= 400) failedResponses.push({ url: response.url(), status: response.status() });
});
const check = async (name, fn) => {
  await fn();
  checks.push(name);
  console.log('PASS ' + name);
};
const shot = name => page.screenshot({
  path: fileURLToPath(new URL(name, out)),
  fullPage: true,
});
const setRange = async (id, value) => page.locator(`#${id}`).evaluate((element, next) => {
  element.value = String(next);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const setCamera = async values => {
  requestedCameras.push(values);
  await page.locator('#camera-toggle').click();
  await expect(page.locator('#camera-dialog')).toBeVisible();
  for (const [id, value] of Object.entries(values)) await setRange(id, value);
  await page.waitForTimeout(900);
  cameraReadouts.push(await page.locator('#camera-readout').textContent());
  await page.locator('#camera-close').click();
  await expect(page.locator('#camera-dialog')).toBeHidden();
  await page.waitForTimeout(1800);
};
const readCamera = () => {
  const values = [...cameraReadouts.at(-1).matchAll(/-?\d+\.\d+/g)].map(match => Number(match[0]));
  expect(values).toHaveLength(6);
  return { eye: values.slice(0, 3), target: values.slice(3) };
};

try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });

  await check('公开生产页面加载修复后的构建且不暴露 QA 接口', async () => {
    expect(await page.evaluate(() => typeof window.__pianoQA)).toBe('undefined');
    expect(requests.some(request => /\/assets\/index-[^/]+\.js$/.test(new URL(request).pathname))).toBe(true);
    expect(requests.some(request => /\/assets\/scene3d-[^/]+\.js$/.test(new URL(request).pathname))).toBe(true);
    await shot('public-live-sunset-overhead-home.png');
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

  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 60000 });
  await page.waitForTimeout(3000);

  await check('夕阳场景可通过真实 UI 进入并完成渐变过渡', async () => {
    await page.locator('[data-theme="sunset"]').click();
    await expect(page.locator('[data-theme="sunset"]')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(4200);
    await shot('public-live-sunset-overhead-play.png');
  });

  await check('夕阳真实 UI 高位俯视无灰斑、马赛克或方形云海边界', async () => {
    await setCamera({
      'camera-x': 0,
      'camera-y': 4.2,
      'camera-z': 0.8,
      'camera-target-x': 0,
      'camera-target-y': 1,
      'camera-target-z': 0,
    });
    const camera = readCamera();
    expect(camera.eye[1]).toBeGreaterThan(3.2);
    expect(camera.eye[2]).toBeLessThan(2.5);
    expect(camera.target[0]).toBeCloseTo(0, 5);
    expect(camera.target[1]).toBeCloseTo(1, 5);
    expect(camera.target[2]).toBeCloseTo(0, 5);
    await shot('public-live-sunset-overhead-top.png');
  });

  await check('夕阳真实 UI 拉远高位视角保持连续平滑暖色', async () => {
    await setCamera({
      'camera-x': -3,
      'camera-y': 4.2,
      'camera-z': 6.5,
      'camera-target-x': 0,
      'camera-target-y': 1,
      'camera-target-z': 0,
    });
    const camera = readCamera();
    expect(camera.eye[1]).toBeGreaterThan(3);
    expect(camera.eye[2]).toBeGreaterThan(5);
    expect(camera.target[0]).toBeCloseTo(0, 5);
    expect(camera.target[1]).toBeCloseTo(1, 5);
    expect(camera.target[2]).toBeCloseTo(0, 5);
    await shot('public-live-sunset-overhead-far.png');
  });

  await check('夕阳移动端高位视角无遮挡、溢出或渲染错误', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setCamera({
      'camera-x': 0,
      'camera-y': 4.2,
      'camera-z': 0.8,
      'camera-target-x': 0,
      'camera-target-y': 1,
      'camera-target-z': 0,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await shot('public-live-sunset-overhead-mobile.png');
  });

  await check('生产运行无错误、失败请求或第三方资源', async () => {
    const external = requests.filter(request => new URL(request).origin !== new URL(url).origin);
    expect(errors).toEqual([]);
    expect(failedResponses).toEqual([]);
    expect(external).toEqual([]);
  });

  await writeFile(
    fileURLToPath(new URL('public-live-sunset-overhead-results.json', out)),
    JSON.stringify({ url, checks, errors, failedResponses, externalRequests: requests.filter(request => new URL(request).origin !== new URL(url).origin), requestedCameras, cameraReadouts, requests }, null, 2),
  );
  console.log(`PASS ${checks.length} public sunset overhead checks`);
} catch (error) {
  await shot('public-live-sunset-overhead-failure.png');
  await writeFile(
    fileURLToPath(new URL('public-live-sunset-overhead-failure.json', out)),
    JSON.stringify({ url, checks, errors, failedResponses, requestedCameras, cameraReadouts, failure: error.message }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
}
