import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [], warnings = [], requests = [], checks = [], evidence = {};
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.type() === 'warning') warnings.push(message.text());
});
page.on('request', request => requests.push(request.url()));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const waitForSongTime = (time, timeout = 10000) => page.waitForFunction(
  target => window.__pianoQA.snapshot().player.time >= target,
  time,
  { timeout },
);

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-score').click();
  await expect(page.locator('#score-library')).toBeVisible();
  await expect.poll(async () => page.locator('.song-entry').filter({ hasText: '海阔天空' }).textContent(), { timeout: 15000 }).not.toContain('载入中');
  await page.evaluate(() => window.__pianoQA.setQuality('high'));
  await page.locator('.song-entry').filter({ hasText: '海阔天空' }).click();
  await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
  await page.locator('#follow-toggle').click();
  await expect.poll(async () => (await state()).player.state).toBe('following');

  await check('MIDI 长音渲染为独立光柱与头部，阈值 0.45 秒', async () => {
    await expect.poll(async () => (await state()).scene.fallingNotes.holdColumns, { timeout: 8000 }).toBeGreaterThan(0);
    const falling = (await state()).scene.fallingNotes;
    expect(falling.holdThreshold).toBe(0.45);
    expect(falling.objects).toEqual(['falling-notes', 'falling-hold-columns', 'falling-hold-heads', 'falling-note-impact-dust']);
    evidence.holdColumns = falling.holdColumns;
  });

  let hold = await page.evaluate(() => window.__pianoQA.nextHold());
  expect(hold).not.toBeNull();
  const beforeHead = await state();
  await waitForSongTime(hold.time - 0.02);
  await page.evaluate(midi => window.__pianoQA.pressNote(midi), hold.midi);
  await check('长条头部命中显示 Perfect，但整个音符尚未计分', async () => {
    await expect(page.locator('#rhythm-judge')).toHaveText('Perfect');
    await expect.poll(async () => (await state()).scene.fallingNotes.holding).toBeGreaterThan(0);
    const current = await state();
    expect(current.rhythm.perfect).toBe(beforeHead.rhythm.perfect);
    expect(current.rhythm.combo).toBe(beforeHead.rhythm.combo);
  });

  await waitForSongTime(hold.time + hold.duration - 0.02, Math.ceil(hold.duration * 1000) + 5000);
  await check('持续按住至尾端后，单个长条只增加一次 Perfect 与 Combo', async () => {
    await expect.poll(async () => (await state()).rhythm.perfect).toBe(beforeHead.rhythm.perfect + 1);
    const current = await state();
    expect(current.rhythm.perfect).toBe(beforeHead.rhythm.perfect + 1);
    expect(current.rhythm.maxCombo).toBeGreaterThanOrEqual(1);
    evidence.completedHold = { midi: hold.midi, duration: hold.duration, rhythm: current.rhythm };
    await page.evaluate(midi => window.__pianoQA.releaseNote(midi), hold.midi);
  });

  hold = await page.evaluate(() => window.__pianoQA.nextHold());
  expect(hold).not.toBeNull();
  const beforeCut = await state();
  await waitForSongTime(hold.time - 0.02);
  await page.evaluate(midi => window.__pianoQA.pressNote(midi), hold.midi);
  await page.evaluate(() => window.__pianoQA.setSustain(true));
  await page.waitForTimeout(140);
  await page.evaluate(midi => window.__pianoQA.releaseNote(midi), hold.midi);
  await check('长条提前松键立即断音、判 Miss 并清零 Combo，即使延音踏板按下', async () => {
    await expect(page.locator('#rhythm-judge')).toHaveText('Miss');
    const current = await state();
    expect(current.rhythm.miss).toBeGreaterThan(beforeCut.rhythm.miss);
    expect(current.rhythm.combo).toBe(0);
    expect(current.audio.held).not.toContain(hold.midi);
    expect(current.audio.deferred).not.toContain(hold.midi);
    expect(current.audio.releases).toBeGreaterThan(beforeCut.audio.releases);
    await expect(page.locator('#rhythm-judge')).toHaveText('Miss');
    evidence.earlyRelease = { midi: hold.midi, releases: current.audio.releases - beforeCut.audio.releases, rhythm: current.rhythm };
    await page.evaluate(() => window.__pianoQA.setSustain(false));
  });

  const comboRun = await page.evaluate(async () => {
    const qa = window.__pianoQA;
    const heldUntil = new Map();
    const processed = new Set();
    const attempts = [];
    let peakCombo = 0;
    let peakLightEnergy = 0;
    let peakDustEnergy = 0;
    const started = performance.now();
    while (performance.now() - started < 25000) {
      const snapshot = qa.snapshot();
      peakCombo = Math.max(peakCombo, snapshot.rhythm.combo);
      peakLightEnergy = Math.max(peakLightEnergy, snapshot.scene.light.comboEnergy);
      peakDustEnergy = Math.max(peakDustEnergy, snapshot.scene.beamDust.comboEnergy);
      if (snapshot.player.state !== 'following' || snapshot.rhythm.maxCombo >= 5) break;
      const notes = qa.upcomingNotes(64);
      for (const note of notes) {
        const id = `${note.midi}:${note.time}`;
        const delta = note.time - snapshot.player.time;
        if (processed.has(id) || delta > 0.12 || delta < -0.12) continue;
        processed.add(id);
        if (attempts.length < 24) attempts.push({ time: snapshot.player.time, midi: note.midi, note, delta });
        qa.pressNote(note.midi);
        if (note.duration >= 0.45) heldUntil.set(note.midi, note.time + note.duration);
        else qa.releaseNote(note.midi);
      }
      for (const [midi, end] of heldUntil) {
        if (snapshot.player.time >= end - 0.02) {
          qa.releaseNote(midi);
          heldUntil.delete(midi);
        }
      }
      if (snapshot.rhythm.maxCombo >= 5) break;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    return { snapshot: qa.snapshot(), attempts, held: [...heldUntil.keys()], peaks: { combo: peakCombo, lightEnergy: peakLightEnergy, dustEnergy: peakDustEnergy } };
  });
  const comboState = comboRun.snapshot;
  await check('连续命中累积 Combo，金色衬线 HUD 与舞台能量同步增强', async () => {
    expect(comboState.rhythm.maxCombo, JSON.stringify({ rhythm: comboState.rhythm, peaks: comboRun.peaks, attempts: comboRun.attempts })).toBeGreaterThanOrEqual(5);
    expect(comboRun.peaks.combo).toBeGreaterThanOrEqual(5);
    expect(comboRun.peaks.lightEnergy).toBeGreaterThan(0);
    expect(comboRun.peaks.dustEnergy).toBeGreaterThan(0);
    const style = await page.locator('#rhythm-combo').evaluate(element => {
      const computed = getComputedStyle(element);
      return { fontFamily: computed.fontFamily, textShadow: computed.textShadow, color: computed.color };
    });
    expect(style.fontFamily.toLowerCase()).toContain('serif');
    expect(style.textShadow).not.toBe('none');
    expect(style.color).toBe('rgb(230, 181, 102)');
    evidence.combo = { rhythm: comboState.rhythm, peaks: comboRun.peaks, style };
    await page.screenshot({ path: fileURLToPath(new URL('rhythm-game-combo.png', out)), fullPage: true });
  });
  await page.evaluate(held => {
    for (const midi of held) window.__pianoQA.releaseNote(midi);
  }, comboRun.held);

  await page.evaluate(() => {
    const qa = window.__pianoQA;
    const expected = qa.snapshot().player.expected;
    const wrong = [24, 25, 26, 27, 28, 29, 30, 31].find(midi => !expected.includes(midi)) ?? 32;
    qa.pressNote(wrong);
    qa.releaseNote(wrong);
  });
  await check('按错或漏按会立即中断 Combo，并让主光与粒子能量瞬间恢复平静', async () => {
    await expect.poll(async () => (await state()).rhythm.combo).toBe(0);
    await expect.poll(async () => (await state()).scene.light.comboEnergy).toBe(0);
    const current = await state();
    expect(current.scene.beamDust.comboEnergy).toBe(0);
    await expect(page.locator('#rhythm-combo')).toHaveText('');
  });

  const beforeResults = await state();
  await page.evaluate(() => {
    const player = window.__pianoQA.snapshot().player;
    window.__pianoQA.seekFollow(player.duration - 0.25);
  });
  await expect(page.locator('#score-complete')).toBeVisible({ timeout: 8000 });
  await check('磨砂玻璃结算面板显示准确率、最大连击、评级并聚焦再来一次', async () => {
    const result = (await state()).rhythm;
    await expect(page.locator('#result-accuracy')).toHaveText(`${result.accuracy.toFixed(1)}%`);
    await expect(page.locator('#result-max-combo')).toHaveText(String(result.maxCombo));
    await expect(page.locator('#result-grade')).toHaveText(result.grade);
    await expect(page.locator('#score-replay')).toBeFocused();
    const panel = await page.locator('#score-complete').evaluate(element => {
      const style = getComputedStyle(element);
      return { backdropFilter: style.backdropFilter, background: style.backgroundColor, radius: style.borderRadius };
    });
    expect(panel.backdropFilter).toContain('blur');
    expect(panel.background).not.toBe('rgba(0, 0, 0, 0)');
    expect(panel.radius).not.toBe('0px');
    evidence.results = { result, maxComboBeforeSeek: beforeResults.rhythm.maxCombo, panel };
    await page.screenshot({ path: fileURLToPath(new URL('rhythm-game-results.png', out)), fullPage: true });
  });

  await page.locator('#score-replay').click();
  await check('再来一次重置判定、Combo、结算面板并重新开始跟弹', async () => {
    await expect(page.locator('#score-complete')).toBeHidden();
    await expect.poll(async () => (await state()).player.state).toBe('following');
    const current = await state();
    expect(current.rhythm).toMatchObject({ active: true, combo: 0, maxCombo: 0, judged: 0, accuracy: 100 });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const player = window.__pianoQA.snapshot().player;
    window.__pianoQA.seekFollow(player.duration - 0.25);
  });
  await expect(page.locator('#score-complete')).toBeVisible({ timeout: 8000 });
  await check('窄屏结算面板不溢出，主要操作保持至少 44px 触控高度', async () => {
    const layout = await page.locator('#score-complete').evaluate(element => {
      const rect = element.getBoundingClientRect();
      const replay = document.querySelector('#score-replay').getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, replayHeight: replay.height, width: innerWidth, height: innerHeight };
    });
    expect(layout.left).toBeGreaterThanOrEqual(0);
    expect(layout.right).toBeLessThanOrEqual(layout.width);
    expect(layout.top).toBeGreaterThanOrEqual(0);
    expect(layout.bottom).toBeLessThanOrEqual(layout.height);
    expect(layout.replayHeight).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: fileURLToPath(new URL('rhythm-game-results-mobile.png', out)), fullPage: true });
  });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await check('减少动态效果模式下结算与判定字效不播放动画', async () => {
    await expect.poll(async () => page.locator('#score-complete').evaluate(element => getComputedStyle(element).animationName)).toBe('none');
    expect((await state()).scene.cinematic.reducedMotion).toBe(true);
  });

  await check('运行期无控制台错误、无第三方资源请求', async () => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
  });

  await writeFile(new URL('rhythm-game-results.json', out), JSON.stringify({
    passed: checks.length, checks, errors, warnings, evidence,
    browsers: 'Chromium headless; Firefox/Edge and physical audio output not tested',
    timing: 'Real AudioContext timeline; completion panel exercised by seeking to the final 250ms',
  }, null, 2));
  console.log(`${checks.length} rhythm-game checks passed.`);
} catch (error) {
  console.error(errors, warnings);
  console.error(JSON.stringify(await state(), null, 2).slice(0, 6000));
  await page.screenshot({ path: fileURLToPath(new URL('rhythm-game-failure.png', out)), fullPage: true });
  throw error;
} finally {
  await browser.close();
}
