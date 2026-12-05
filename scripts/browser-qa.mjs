import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [], requests = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
page.on('request', request => requests.push(request.url()));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await check('85 playable C1–C8 keys prepared; A0–B0 omitted and no samples decoded before Enter', async () => {
    await expect(page.locator('.piano-key')).toHaveCount(85);
    await expect(page.locator('.piano-key[data-midi="21"], .piano-key[data-midi="22"], .piano-key[data-midi="23"]')).toHaveCount(0);
    expect(requests.filter(url => /\.mp3/.test(url))).toHaveLength(0);
    expect((await state()).audio.context).toBe('none');
  });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await check('menu attribution dialog exposes model and sample credits', async () => {
    await page.locator('#more-toggle').click();
    await page.locator('#credits-open').click();
    await expect(page.locator('#credits-dialog')).toBeVisible();
    await expect(page.locator('#credits-dialog')).toContainText('Alexander Holm');
    await expect(page.locator('#credits-dialog')).toContainText('Amatsukast');
    await page.locator('#credits-close').click();
  });
  await page.locator('#mode-free').click();
  await page.waitForFunction(() => window.__pianoQA.snapshot().flow.phase === 'room');
  await page.locator('#play-hud.is-visible').waitFor({ state: 'visible', timeout: 6000 });
  await page.locator('#view-flat').click();
  await expect.poll(async () => (await state()).transition.busy).toBe(false);
  await page.waitForTimeout(300);
  await check('30 decoded local piano MP3 samples and running interactive audio', async () => {
    const s = await state();
    expect(s.audio.loaded).toBe(30); expect(s.audio.ready).toBe(true);
    expect(s.audio.context).toBe('running'); expect(s.audio.lookAhead).toBe(0.005);
    expect(requests.filter(url => /\/samples\/.*\.mp3/.test(url))).toHaveLength(30);
  });
  await check('C1–C8 boundary: C1 sounds, A0–B0 remain unavailable, C8 sounds and notes above are ignored', async () => {
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
    expect((await state()).input.baseMidi).toBe(24);
    await expect(page.locator('#octave-display')).toHaveText('C1–E3');
    await page.keyboard.down('KeyZ');
    expect((await state()).audio.held).toEqual([24]);
    await expect(page.locator('.piano-key[data-midi="24"]')).toHaveClass(/is-player/);
    await page.screenshot({ path: fileURLToPath(new URL('milestone-1-c1-boundary.png', out)), fullPage: true });
    await page.keyboard.up('KeyZ'); expect((await state()).audio.held).toEqual([]);
    let before = (await state()).audio.attacks;
    await page.keyboard.press('ArrowLeft'); expect((await state()).input.baseMidi).toBe(24);
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    expect((await state()).input.baseMidi).toBe(96);
    await expect(page.locator('#octave-display')).toHaveText('C7–C8');
    before = (await state()).audio.attacks;
    await page.keyboard.down('KeyQ'); await page.keyboard.down('KeyP');
    expect((await state()).audio.held).toEqual([108]);
    expect((await state()).audio.attacks - before).toBe(1);
    await page.keyboard.up('KeyQ'); await page.keyboard.up('KeyP');
    expect((await state()).audio.held).toEqual([]);
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
    expect((await state()).input.baseMidi).toBe(48);
    await expect(page.locator('#octave-display')).toHaveText('C3–E5');
    expect((await state()).audio.attacks).toBe(before + 1);
  });
  await check('six-note chord: six distinct attacks and six visual keys', async () => {
    const before = (await state()).audio.attacks;
    for (const code of ['KeyZ','KeyC','KeyB','KeyQ','KeyE','KeyT']) await page.keyboard.down(code);
    expect((await state()).input.active).toEqual([48,52,55,60,64,67]);
    expect((await state()).audio.attacks - before).toBe(6);
    await expect(page.locator('.piano-key.is-player')).toHaveCount(6);
    await expect.poll(async () => (await state()).audio.peak, { timeout: 3000 }).toBeGreaterThan(0.001);
    await page.screenshot({ path: fileURLToPath(new URL('milestone-3-flat-chord.png', out)), fullPage: true });
    for (const code of ['KeyZ','KeyC','KeyB','KeyQ','KeyE','KeyT']) await page.keyboard.up(code);
    expect((await state()).input.active).toEqual([]);
  });
  await check('repeat and overlapping Q/comma do not duplicate attacks', async () => {
    const before = (await state()).audio.attacks;
    await page.keyboard.down('KeyQ'); await page.keyboard.down('KeyQ'); await page.keyboard.down('Comma');
    expect((await state()).audio.attacks - before).toBe(1);
    await page.keyboard.up('KeyQ'); expect((await state()).input.active).toEqual([60]);
    await page.keyboard.up('Comma'); expect((await state()).input.active).toEqual([]);
  });
  await check('pedal defers sound release, but physical key highlight releases immediately', async () => {
    await page.keyboard.down('Space'); await page.keyboard.down('KeyQ'); await page.keyboard.up('KeyQ');
    expect((await state()).audio.deferred).toEqual([60]);
    await expect(page.locator('.piano-key.is-player')).toHaveCount(0);
    await page.keyboard.up('Space'); expect((await state()).audio.deferred).toEqual([]);
  });
  await check('octave changed while held still releases original MIDI', async () => {
    await page.keyboard.down('KeyZ'); await page.keyboard.press('ArrowRight');
    expect((await state()).input.baseMidi).toBe(60);
    expect((await state()).input.active).toEqual([48]);
    await page.keyboard.up('KeyZ'); expect((await state()).audio.held).toEqual([]);
    await page.keyboard.press('ArrowLeft');
  });
  await check('browser Ctrl shortcuts are not intercepted', async () => {
    const before = (await state()).audio.attacks;
    await page.keyboard.down('Control'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Control');
    expect((await state()).audio.attacks).toBe(before);
  });
  await check('mouse press, drag out, and mouse release do not stick', async () => {
    const key = page.locator('.piano-key[data-midi="60"]');
    const box = await key.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 30);
    await page.mouse.down(); expect((await state()).input.active).toEqual([60]);
    await page.mouse.move(box.x + box.width + 4, box.y + box.height - 30);
    expect((await state()).input.active).toEqual([]); await page.mouse.up();
  });
  await check('blur clears held/deferred voices, pedal and waveform', async () => {
    await page.locator('#piano').focus();
    await page.keyboard.down('Space'); await page.keyboard.down('KeyQ'); await page.keyboard.up('KeyQ');
    await page.keyboard.down('KeyE');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const s = await state();
    expect(s.input.active).toEqual([]); expect(s.audio.held).toEqual([]);
    expect(s.audio.deferred).toEqual([]); expect(s.audio.sustain).toBe(false);
    await expect.poll(async () => (await state()).audio.peak, { timeout: 6000 }).toBeLessThan(0.0001);
    await page.keyboard.up('KeyE'); await page.keyboard.up('Space');
  });
  await check('hidden-page event also clears notes', async () => {
    await page.keyboard.down('KeyQ');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    });
    expect((await state()).input.active).toEqual([]); await page.keyboard.up('KeyQ');
  });
  await check('labels toggle, volume and reverb settings apply immediately', async () => {
    await page.locator('#more-toggle').click();
    await page.locator('#labels-toggle').click(); await expect(page.locator('#piano')).toHaveClass(/labels-hidden/);
    await page.locator('#more-toggle').click();
    await page.locator('#labels-toggle').click(); await expect(page.locator('#piano')).not.toHaveClass(/labels-hidden/);
    await page.locator('#more-toggle').click();
    await page.locator('#settings-toggle').click(); await expect(page.locator('#settings-dialog')).toBeVisible();
    expect((await state()).audio.reverb).toBe('hall');
    await page.locator('#reverb-mode').selectOption('studio');
    expect((await state()).audio.reverb).toBe('studio');
    await page.locator('#volume').evaluate(el => { el.value='0.4'; el.dispatchEvent(new Event('input', {bubbles:true})); });
    expect((await state()).audio.volume).toBeCloseTo(0.4, 2);
    await page.locator('#reverb-mode').selectOption('hall');
    expect((await state()).audio.reverb).toBe('hall');
    await page.locator('#settings-close').click();
  });
  await check('all runtime dependencies local and no console errors', async () => {
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
    expect((await state()).scene.running).toBe(false);
    expect(errors).toEqual([]);
  });
  // Verify a missing sample is a visible hard failure, never replaced by a synthesizer.
  const bad = await context.newPage();
  await bad.route('**/samples/C4.mp3', route => route.fulfill({ status: 404, body: 'missing sample' }));
  await bad.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(bad.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await bad.locator('#start-button').click();
  await expect(bad.locator('#start-button')).toHaveText('采样加载失败', { timeout: 15000 });
  await expect(bad.locator('#intro-audio-message')).toContainText('播放已停止');
  const failedAudio = await bad.evaluate(() => window.__pianoQA.snapshot());
  expect(failedAudio.input.enabled).toBe(false);
  expect(failedAudio.audio.ready).toBe(false);
  expect(failedAudio.audio.held).toEqual([]);
  expect(failedAudio.audio.deferred).toEqual([]);
  checks.push('missing-sample 404 stops audio and input without a synthesizer fallback');
  await bad.close();
  await writeFile(new URL('browser-results.json', out), JSON.stringify({ passed: checks.length, checks, errors, sampleRequests: requests.filter(url => /\.mp3/.test(url)).length, actualDeviceListening: 'not tested', browsers: ['Chromium headless; physical keyboard ghosting and Firefox/Edge untested'] }, null, 2));
  console.log(`${checks.length} browser checks passed. No console errors.`);
} catch (error) {
  await page.screenshot({ path: fileURLToPath(new URL('qa-failure.png', out)), fullPage: true });
  console.error(errors);
  throw error;
} finally { await browser.close(); }
