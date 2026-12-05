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
const settleTheme = async theme => {
  await expect.poll(async () => (await state()).scene.theme, { timeout: 10000 }).toMatchObject({ theme, transitioning: false, progress: 1 });
};
const settleCamera = async () => {
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await page.waitForTimeout(500);
};

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.evaluate(() => window.__pianoQA.setQuality('low'));
  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
  await settleCamera();

  await check('古典与 Hall 保留三角钢琴，赛博切换使用 1.5 秒乐器交叉淡化', async () => {
    expect((await state()).scene.instrument).toMatchObject({ active: 'piano', keyCount: 88, pianoVisible: true, synthVisible: false });
    await page.evaluate(() => window.__pianoQA.setSceneTheme('cyberpunk'));
    await expect.poll(async () => (await state()).scene.instrument.blend, { intervals: [30, 50, 80] }).toBeGreaterThan(0);
    const midway = (await state()).scene.instrument;
    expect(midway.blend).toBeLessThan(1);
    expect(midway.pianoVisible).toBe(true);
    expect(midway.synthVisible).toBe(true);
    expect(midway.synth.opacity).toBeGreaterThan(0);
    expect(midway.synth.opacity).toBeLessThan(1);
    await page.screenshot({ path: fileURLToPath(new URL('cyber-synth-01-crossfade.png', out)), fullPage: true });
    await settleTheme('cyberpunk');
    const settled = (await state()).scene.instrument;
    expect(settled).toMatchObject({ active: 'synth', keyCount: 88, pianoVisible: false, synthVisible: true });
    expect(settled.synth).toMatchObject({ whiteKeys: 52, blackKeys: 36, independentKeys: 88, opacity: 1,
      decorations: ['dj-turntable', 'dj-cdj'] });
    evidence.crossfade = { midway, settled };
  });

  await check('电脑键盘驱动赛博合成器独立按压与暖金高亮', async () => {
    const before = await state();
    await page.keyboard.down('z');
    await expect.poll(async () => (await state()).scene.animation.keys.find(key => key.midi === 48)?.angleDeg).toBeGreaterThan(1.9);
    const s = await state();
    expect(s.input.active).toContain(48);
    expect(s.audio.attacks).toBeGreaterThan(before.audio.attacks);
    expect(s.scene.animation.keys.find(key => key.midi === 48)?.pressed).toBe(true);
    await page.keyboard.up('z');
    await expect.poll(async () => (await state()).scene.animation.keys.find(key => key.midi === 48)?.angleDeg).toBeLessThan(0.1);
  });

  await check('赛博白键与黑键均可被 Raycaster 点击并发声', async () => {
    for (const midi of [60, 61]) {
      const before = await state();
      const point = await page.evaluate(value => window.__pianoQA.keyScreen(value), midi);
      expect(point).not.toBeNull();
      await page.mouse.move(point.x, point.y);
      await page.mouse.down();
      await expect.poll(async () => (await state()).input.active).toContain(midi);
      const s = await state();
      expect(s.audio.attacks).toBeGreaterThan(before.audio.attacks);
      expect(s.scene.animation.keys.find(key => key.midi === midi)?.pressed).toBe(true);
      await page.mouse.up();
      await expect.poll(async () => (await state()).input.active).not.toContain(midi);
    }
    evidence.keyPoints = await page.evaluate(() => [60, 61].map(midi => ({ midi, ...window.__pianoQA.keyScreen(midi) })));
  });

  await check('85 个可演奏键位标签跟随合成器且踏板标签可投影', async () => {
    const labels = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.scene-key-labels [data-midi]')];
      return { count: nodes.length, sample: [60, 61].map(midi => window.__pianoQA.keyLabelScreen(midi)),
        pedal: window.__pianoQA.sustainPedalLabelScreen() };
    });
    expect(labels.count).toBe(85);
    for (const label of labels.sample) expect(label.visible).toBe(true);
    expect(labels.pedal).not.toBeNull();
    await page.screenshot({ path: fileURLToPath(new URL('cyber-synth-02-play.png', out)), fullPage: true });
    evidence.labels = labels;
  });

  await check('合成器延音控制可点击，Space 与踏板状态保持一致', async () => {
    const pedal = await page.evaluate(() => window.__pianoQA.sustainPedalScreen());
    expect(pedal).not.toBeNull();
    await page.mouse.move(pedal.x, pedal.y);
    await page.mouse.down();
    await expect.poll(async () => (await state()).input.sustain).toBe(true);
    expect((await state()).scene.sustainPedal.pressed).toBe(true);
    await page.mouse.up();
    await expect.poll(async () => (await state()).input.sustain).toBe(false);
    await page.keyboard.down('Space');
    await expect.poll(async () => (await state()).input.sustain).toBe(true);
    expect((await state()).scene.sustainPedal.pressed).toBe(true);
    await page.keyboard.up('Space');
    await expect.poll(async () => (await state()).input.sustain).toBe(false);
    evidence.pedal = pedal;
  });

  await check('跟弹掉落方块绑定合成器全部 88 键锚点', async () => {
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible();
    await page.locator('#mode-score').click();
    await expect(page.locator('#score-library')).toBeVisible();
    await page.locator('.song-entry').filter({ hasText: '海阔天空' }).click();
    await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
    await page.locator('#follow-toggle').click();
    await expect.poll(async () => (await state()).scene.fallingNotes.visibleNotes, { timeout: 10000 }).toBeGreaterThan(0);
    const s = await state();
    expect(s.scene.instrument.active).toBe('synth');
    expect(s.scene.fallingNotes.anchors).toBe(88);
    expect(s.scene.followFraming).toBe(true);
    await page.screenshot({ path: fileURLToPath(new URL('cyber-synth-03-follow.png', out)), fullPage: true });
    evidence.follow = { anchors: s.scene.fallingNotes.anchors, visibleNotes: s.scene.fallingNotes.visibleNotes };
  });

  await check('切回 Hall 恢复三角钢琴与踏板，夕阳仍保持古典乐器', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('classical'));
    await settleTheme('classical');
    expect((await state()).scene.instrument).toMatchObject({ active: 'piano', keyCount: 88, pianoVisible: true, synthVisible: false });
    expect((await state()).scene.fallingNotes.anchors).toBe(88);
    await page.evaluate(() => window.__pianoQA.setSceneTheme('sunset'));
    await settleTheme('sunset');
    expect((await state()).scene.instrument).toMatchObject({ active: 'piano', pianoVisible: true, synthVisible: false });
  });

  await check('快速反向切换从中点继续，最终仅启用当前乐器', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('cyberpunk'));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__pianoQA.setSceneTheme('classical'));
    await settleTheme('classical');
    expect((await state()).scene.instrument).toMatchObject({ active: 'piano', blend: 0, pianoVisible: true, synthVisible: false });
    expect(errors).toEqual([]);
  });

  await writeFile(new URL('cyber-synth-results.json', out), JSON.stringify({ passed: checks.length, checks, evidence, errors,
    browsers: 'Chromium headless; Firefox/Edge not tested' }, null, 2));
} finally {
  await browser.close();
}
