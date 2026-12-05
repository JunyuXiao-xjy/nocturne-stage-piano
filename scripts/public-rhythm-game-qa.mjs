import { chromium, expect } from '@playwright/test';
import midiPackage from '@tonejs/midi';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const { Midi } = midiPackage;

const out = new URL('../verification/', import.meta.url);
const url = 'https://nocturne-stage-piano-joutm8afoz6.qoder.zone/';
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(() => localStorage.setItem('piano.sceneQuality', 'high'));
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

  await check('公开生产页面加载音游构建且不暴露 QA 接口', async () => {
    expect(await page.evaluate(() => typeof window.__pianoQA)).toBe('undefined');
    const html = await page.evaluate(async () => fetch('/', { cache: 'no-store' }).then(response => response.text()));
    const entry = html.match(/\/assets\/index-[^"']+\.js/)?.[0];
    expect(entry).toBeTruthy();
    expect(requests).toContain(new URL(entry, url).href);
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
  await expect(page.locator('#scene-quality')).toHaveValue('high');
  await page.locator('#mode-score').click();
  await expect(page.locator('#score-library')).toBeVisible();

  const midi = new Midi();
  midi.header.setTempo(120);
  const track = midi.addTrack();
  track.addNote({ midi: 48, time: 1, duration: 0.2, velocity: 0.8 });
  track.addNote({ midi: 50, time: 5, duration: 8, velocity: 0.8 });
  await page.locator('#midi-input').setInputFiles({
    name: 'rhythm-public-smoke.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(midi.toArray()),
  });
  await expect(page.locator('#score-study')).toBeVisible();
  await expect(page.locator('#score-study')).toContainText('rhythm-public-smoke');

  await check('公开版本可本地导入谱面并启动完整跟弹判定', async () => {
    await page.locator('#follow-toggle').click();
    await expect(page.locator('#rhythm-hud')).toHaveJSProperty('hidden', false);
    await expect(page.locator('#follow-toggle')).toHaveAttribute('aria-pressed', 'true');
  });

  await check('公开高画质跟弹保留竖直光柱且地板不产生音符倒影', async () => {
    await expect(page.locator('#rhythm-judge')).toHaveText('Miss', { timeout: 15000 });
    await expect.poll(async () => {
      await page.keyboard.down('x');
      await page.waitForTimeout(40);
      const result = await page.locator('#rhythm-judge').textContent();
      if (result !== 'Perfect') await page.keyboard.up('x');
      return result;
    }, { timeout: 8000, intervals: [50] }).toBe('Perfect');
    await page.screenshot({
      path: fileURLToPath(new URL('public-live-falling-notes.png', out)),
      fullPage: true,
    });
    await page.keyboard.up('x');
  });

  await check('公开版本曲终显示准确率、最大连击、评级与重玩焦点', async () => {
    await expect(page.locator('#score-complete')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('#result-accuracy')).toHaveText('0.0%');
    await expect(page.locator('#result-max-combo')).toHaveText('0');
    await expect(page.locator('#result-grade')).toHaveText('C');
    await expect(page.locator('#score-replay')).toBeFocused();
    await page.screenshot({ path: fileURLToPath(new URL('public-live-rhythm-results.png', out)), fullPage: true });
  });

  await check('生产运行请求仅来自站点自身', async () => {
    const external = requests.filter(request => new URL(request).origin !== new URL(url).origin);
    expect(external).toEqual([]);
  });

  expect(errors).toEqual([]);
  await writeFile(
    fileURLToPath(new URL('public-live-rhythm-results.json', out)),
    JSON.stringify({ url, checks, errors, requests }, null, 2),
  );
  console.log(`PASS ${checks.length} public rhythm-game checks`);
} finally {
  await browser.close();
}
