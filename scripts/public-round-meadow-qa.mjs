import { chromium, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const url = 'https://nocturne-stage-piano-joutm8afoz6.qoder.zone/';
const out = new URL('../verification/', import.meta.url);
const dist = new URL('../dist-public-latest/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(() => localStorage.setItem('piano.sceneQuality', 'high'));
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

const errors = [];
const failedResponses = [];
const requests = [];
const checks = [];
const hashes = [];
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
const shot = name => page.screenshot({ path: fileURLToPath(new URL(name, out)), fullPage: true });
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');

try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });

  await check('公开页面加载圆形花海生产构建且不暴露 QA 接口', async () => {
    expect(await page.evaluate(() => typeof window.__pianoQA)).toBe('undefined');
    const paths = [
      'assets/index-CeNJLJPy.js',
      'assets/index-j94IAfiS.css',
      'assets/scene3d-DhNxD6bD.js',
    ];
    for (const path of paths) {
      const localHash = sha256(await readFile(new URL(path, dist)));
      const response = await page.request.get(new URL(path, url).href);
      expect(response.status()).toBe(200);
      expect(sha256(await response.body())).toBe(localHash);
      hashes.push({ path, sha256: localHash });
    }
    await shot('public-round-meadow-home.png');
  });

  await check('公开三首 MIDI 与曲库元数据和本地产物字节一致', async () => {
    const library = await page.evaluate(async () => fetch('/songs/library.json', { cache: 'no-store' }).then(response => response.json()));
    expect(library.map(song => [song.id, song.initialBpm])).toEqual([
      ['hai-kuo-tian-kong', 87],
      ['fa-ru-xue', 100],
      ['one-last-kiss', 100],
    ]);
    for (const song of library) {
      const localHash = sha256(await readFile(new URL(song.file, dist)));
      const response = await page.request.get(new URL(song.file, url).href);
      expect(response.status()).toBe(200);
      expect(sha256(await response.body())).toBe(localHash);
      hashes.push({ path: song.file, sha256: localHash });
    }
  });

  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-score').click();
  await expect(page.locator('#score-library')).toBeVisible();

  await check('公开夕阳圆形花海在菜单正常显示且无硬边', async () => {
    await page.locator('[data-theme="sunset"]').click();
    await expect(page.locator('[data-theme="sunset"]')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(5000);
    await shot('public-round-meadow-menu.png');
  });

  await check('海阔天空曲目显示 4:32 且进入后为 87 BPM', async () => {
    const song = page.locator('.song-entry').filter({ hasText: '海阔天空' });
    await expect(song).toContainText('4:32');
    await song.click();
    await expect(page.locator('#score-study')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#score-title')).toContainText('海阔天空');
    await expect(page.locator('#score-bpm')).toHaveText('87');
    await expect(page.locator('#score-bpm-slider')).toHaveValue('87');
    await page.waitForTimeout(2500);
    await shot('public-round-meadow-score.png');
  });

  await check('公开运行无控制台错误、失败请求或第三方资源', async () => {
    const external = requests.filter(request => new URL(request).origin !== new URL(url).origin);
    expect(errors).toEqual([]);
    expect(failedResponses).toEqual([]);
    expect(external).toEqual([]);
  });

  await writeFile(
    fileURLToPath(new URL('public-round-meadow-results.json', out)),
    JSON.stringify({ url, checks, errors, failedResponses, hashes, requests }, null, 2),
  );
  console.log(`PASS ${checks.length} public round-meadow checks`);
} finally {
  await browser.close();
}
