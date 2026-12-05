import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [], checks = [], evidence = {};
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const openSettings = async () => {
  await page.locator('#more-toggle').click();
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
};

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => window.__pianoQA.setSceneTheme('sunset'));
  await expect.poll(async () => (await state()).scene.theme, { timeout: 10000 }).toMatchObject({ theme: 'sunset', transitioning: false });
  await openSettings();
  const quality = {};
  for (const tier of ['high', 'medium', 'low']) {
    await page.locator('#scene-quality').selectOption(tier);
    await page.waitForTimeout(350);
    quality[tier] = (await state()).scene;
    await page.locator('#settings-close').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: fileURLToPath(new URL(`lifecycle-quality-${tier}.png`, out)), fullPage: true });
    await openSettings();
  }
  evidence.quality = Object.fromEntries(Object.entries(quality).map(([tier, scene]) => [tier, {
    shadows: scene.shadowEnabled, shadowCasters: scene.light.shadowCasters,
    pixelRatio: scene.pixelRatio, post: scene.post, meadow: scene.meadow,
    floorReflection: scene.floorReflection,
  }]));

  await check('高画质启用阴影、泛光与体积雾', async () => {
    expect(quality.high.shadowEnabled).toBe(true);
    expect(quality.high.light.shadowCasters).toBe(1);
    expect(quality.high.post.bloomActive).toBe(true);
    expect(quality.high.post.volumeFog).toMatchObject({ active: true, steps: 24 });
    expect(quality.high.post.godraysActive).toBe(true);
  });
  await check('中画质降低分辨率与体积采样但保留主要效果', async () => {
    expect(quality.medium.shadowEnabled).toBe(true);
    expect(quality.medium.post.bloomActive).toBe(true);
    expect(quality.medium.post.volumeFog).toMatchObject({ active: true, steps: 12 });
    expect(quality.medium.pixelRatio).toBeLessThanOrEqual(quality.high.pixelRatio);
  });
  await check('低画质关闭阴影、泛光、体积雾与反射但保留花海地形与实例化花草', async () => {
    expect(quality.low.shadowEnabled).toBe(false);
    expect(quality.low.light.shadowCasters).toBe(0);
    expect(quality.low.post.bloomActive).toBe(false);
    expect(quality.low.post.volumeFog).toMatchObject({ active: false, steps: 0 });
    expect(quality.low.post.godraysActive).toBe(false);
    expect(quality.low.floorReflection).toBe(false);
    expect(quality.low.meadow).toMatchObject({ visible: true, grass: { count: 6000 }, flowers: { count: 320 }, petals: { count: 40 } });
    await page.evaluate(() => { window.__pianoQA.setPostEffect('bloom', true); window.__pianoQA.setPostEffect('ao', true); });
    await page.waitForTimeout(150);
    expect((await state()).scene.post).toMatchObject({ bloomActive: false, aoActive: false });
  });
  await check('画质选择在刷新后保持', async () => {
    expect(await page.evaluate(() => localStorage.getItem('piano.sceneQuality'))).toBe('low');
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
    expect(await page.locator('#scene-quality').inputValue()).toBe('low');
    await page.locator('#start-button').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    expect((await state()).scene.shadowEnabled).toBe(false);
  });

  await page.locator('#mode-score').click();
  await expect(page.locator('#score-library')).toBeVisible({ timeout: 15000 });
  const importSong = async i => {
    await page.locator('#midi-input').setInputFiles({
      name: `lifecycle-${i}.mid`, mimeType: 'audio/midi',
      buffer: Buffer.from([
        77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 1, 224,
        77, 84, 114, 107, 0, 0, 0, 30,
        0, 255, 81, 3, 7, 161, 32,
        0, 144, 60, 100, 158, 0, 128, 60, 0,
        0, 144, 64, 100, 158, 0, 128, 64, 0,
        0, 255, 47, 0,
      ]),
    });
    await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
    await page.locator('#play-toggle').click();
    await page.locator('#back-library').click();
    await expect(page.locator('#score-library')).toBeVisible();
  };
  await check('反复导入本地 MIDI 时缓存与曲库最多保留八首', async () => {
    for (let i = 0; i < 10; i++) await importSong(i);
    const titles = await page.locator('#song-list .song-title').allTextContents();
    expect(titles.filter(title => title.startsWith('lifecycle-'))).toHaveLength(8);
    expect(titles.some(title => title.includes('lifecycle-0'))).toBe(false);
    expect(titles.some(title => title.includes('lifecycle-1'))).toBe(false);
    expect(titles.some(title => title.includes('lifecycle-9'))).toBe(true);
    evidence.localSongCount = titles.filter(title => title.startsWith('lifecycle-')).length;
  });
  await check('重新打开本地曲目会刷新淘汰顺序', async () => {
    await page.locator('#song-list .song-entry').filter({ hasText: 'lifecycle-2' }).click();
    await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
    await page.locator('#play-toggle').click();
    await page.locator('#back-library').click();
    await importSong(10);
    await importSong(11);
    const titles = await page.locator('#song-list .song-title').allTextContents();
    expect(titles.filter(title => title.startsWith('lifecycle-'))).toHaveLength(8);
    expect(titles.some(title => title.includes('lifecycle-2'))).toBe(true);
    expect(titles.some(title => title.includes('lifecycle-3'))).toBe(false);
    expect(titles.some(title => title.includes('lifecycle-4'))).toBe(false);
    evidence.localSongCountAfterRefresh = titles.filter(title => title.startsWith('lifecycle-')).length;
  });

  expect(errors).toEqual([]);
  await writeFile(fileURLToPath(new URL('lifecycle-quality-results.json', out)), JSON.stringify({ checks, errors, evidence }, null, 2));
  console.log(`PASS ${checks.length} lifecycle/quality checks`);
} finally {
  await browser.close();
}
