import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [], warnings = [], requests = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.type() === 'warning') warnings.push(message.text());
});
page.on('request', request => requests.push(request.url()));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-score').click();
  await expect(page.locator('#score-library')).toBeVisible();
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await page.locator('.song-entry').filter({ hasText: '海阔天空' }).click();
  await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
  await page.locator('#view-flat').click();
  await expect.poll(async () => (await state()).presentation, { timeout: 10000 }).toBe('flat');
  await expect.poll(async () => (await state()).transition.busy, { timeout: 10000 }).toBe(false);
  await page.locator('#follow-toggle').click();
  await expect.poll(async () => (await state()).player.state).toBe('following');

  await check('平面跟弹启用独立 Canvas 光柱层并复用音频时钟', async () => {
    await expect(page.locator('#flat-note-layer')).toBeVisible();
    const s = await state();
    expect(s.flatNotes.active).toBe(true);
    expect(s.flatNotes.engaged).toBe(true);
    expect(s.flatNotes.renderer).toBe('canvas-2d');
    expect(Math.abs(s.flatNotes.audioTime - s.audio.currentTime)).toBeLessThan(0.05);
    expect(s.flatNotes.leadTime).toBeCloseTo(1.8, 5);
  });

  await check('MIDI 音符同时生成白键与黑键对应列', async () => {
    await expect.poll(async () => (await state()).flatNotes.visibleNotes, { timeout: 6000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await state()).flatNotes.whiteNotes, { timeout: 6000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await state()).flatNotes.blackNotes, { timeout: 6000 }).toBeGreaterThan(0);
  });

  await check('每个光柱中心与对应白/黑键中心一致', async () => {
    const samples = (await state()).flatNotes.samples;
    expect(samples.length).toBeGreaterThan(0);
    for (const sample of samples) {
      const key = await page.evaluate(midi => window.__pianoQA.flatKeyRect(midi), sample.midi);
      expect(key).not.toBeNull();
      expect(sample.black).toBe(key.black);
      expect(sample.x + sample.width / 2).toBeCloseTo(key.left + key.width / 2, 1);
    }
  });

  await check('光柱只向下匀速运动，无倾斜、拖尾或反向倒影', async () => {
    await page.evaluate(() => window.__pianoQA.seekFollow(10));
    await page.waitForTimeout(120);
    const first = (await state()).flatNotes;
    const sample = first.samples.find(item => !item.hold && item.noteTime - first.songTime > 0.25);
    expect(sample).toBeDefined();
    await page.waitForTimeout(180);
    const second = (await state()).flatNotes;
    const moved = second.samples.find(item => item.midi === sample.midi && item.noteTime === sample.noteTime);
    expect(moved).toBeDefined();
    expect(moved.x).toBeCloseTo(sample.x, 3);
    expect(moved.y).toBeGreaterThan(sample.y);
    expect(Math.abs((moved.y - sample.y) - (second.songTime - first.songTime) * first.fallSpeed)).toBeLessThan(3);
    expect(second.direction).toBe('vertical-down');
    expect(second.reflection).toBe(false);
    expect(second.trail).toBe(false);
  });

  await check('判定线位于琴键上方，Canvas 在琴键下方、乐谱面板上方', async () => {
    const layout = await page.evaluate(() => {
      const canvas = document.querySelector('#flat-note-layer');
      const piano = document.querySelector('#piano');
      const panel = document.querySelector('#score-study');
      const key = document.querySelector('.piano-key.white');
      return {
        canvasZ: Number(getComputedStyle(canvas).zIndex),
        pianoZ: Number(getComputedStyle(piano).zIndex),
        panelZ: Number(getComputedStyle(panel).zIndex),
        canvasPointer: getComputedStyle(canvas).pointerEvents,
        canvasRect: canvas.getBoundingClientRect().toJSON(),
        pianoRect: piano.getBoundingClientRect().toJSON(),
        panelRect: panel.getBoundingClientRect().toJSON(),
        keyRect: key.getBoundingClientRect().toJSON(),
      };
    });
    const s = (await state()).flatNotes;
    expect(s.hitY).toBeLessThan(layout.keyRect.top);
    expect(s.hitY).toBeGreaterThan(s.laneTop);
    expect(layout.canvasZ).toBeLessThan(layout.pianoZ);
    expect(layout.pianoZ).toBeLessThan(layout.panelZ);
    expect(layout.canvasPointer).toBe('none');
    expect(layout.canvasRect.width).toBeCloseTo(layout.pianoRect.width, 0);
    await page.screenshot({ path: fileURLToPath(new URL('flat-falling-notes-desktop.png', out)), fullPage: true });
  });

  await check('光柱触底与音频时钟同步并产生粒子碎裂', async () => {
    await expect.poll(async () => (await state()).flatNotes.impacts, { timeout: 8000 }).toBeGreaterThanOrEqual(3);
    await expect.poll(async () => (await state()).flatNotes.particlesAlive, { timeout: 3000 }).toBeGreaterThan(0);
    const impacts = (await state()).flatNotes.recentImpacts;
    expect(impacts.length).toBeGreaterThanOrEqual(3);
    for (const impact of impacts) expect(Math.abs(impact.errorMs)).toBeLessThan(40);
  });

  await check('长条音符保持竖直尾段并在终点收短', async () => {
    const hold = await page.evaluate(() => window.__pianoQA.nextHold());
    expect(hold).not.toBeNull();
    await page.evaluate(time => window.__pianoQA.seekFollow(time), hold.time - 0.7);
    await expect.poll(async () => (await state()).flatNotes.holdColumns, { timeout: 5000 }).toBeGreaterThan(0);
    const sample = (await state()).flatNotes.samples.find(item => item.hold);
    expect(sample).toBeDefined();
    expect(sample.width).toBeLessThan(44);
    await page.waitForTimeout(200);
    await page.screenshot({ path: fileURLToPath(new URL('flat-falling-notes-hold.png', out)), fullPage: true });
  });

  await check('暂停冻结平面时间轴与光柱，继续后恢复跟弹', async () => {
    await page.locator('#play-toggle').click();
    expect((await state()).player.state).toBe('paused');
    expect((await state()).flatNotes.active).toBe(false);
    const paused = await state();
    await page.waitForTimeout(300);
    const still = await state();
    expect(still.flatNotes.songTime).toBeCloseTo(paused.flatNotes.songTime, 3);
    expect(still.flatNotes.samples).toEqual(paused.flatNotes.samples);
    await page.locator('#play-toggle').click();
    expect((await state()).player.state).toBe('following');
  });

  await check('BPM 调速同步提高光柱下落速度', async () => {
    const before = (await state()).flatNotes.fallSpeed;
    await page.locator('#score-bpm-slider').evaluate(element => {
      element.value = '150';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const s = await state();
    expect(s.player.speed).toBeCloseTo(1.5, 5);
    expect(s.flatNotes.fallSpeed).toBeCloseTo(before * 1.5, 3);
  });

  await check('窄屏低画质保留核心光柱且不遮挡琴键标签', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.__pianoQA.setQuality('low'));
    await expect(page.locator('#score-study')).toHaveClass(/is-collapsed/);
    await page.waitForTimeout(450);
    await expect.poll(async () => (await state()).flatNotes.visibleNotes, { timeout: 5000 }).toBeGreaterThan(0);
    const s = await state();
    expect(s.flatNotes.quality).toBe('low');
    expect(s.flatNotes.hitY).toBeLessThan(844);
    expect(s.flatNotes.fallSpeed).toBeGreaterThan(0);
    expect(s.flatNotes.hitY - s.flatNotes.laneTop).toBeGreaterThanOrEqual(70);
    expect(s.flatNotes.samples.every(sample => sample.y + sample.height <= s.flatNotes.hitY + 0.5)).toBe(true);
    await page.evaluate(() => window.__pianoQA.seekFollow(40));
    await page.waitForTimeout(120);
    await page.screenshot({ path: fileURLToPath(new URL('flat-falling-notes-mobile.png', out)), fullPage: true });
  });

  await check('切回 3D 自动隐藏平面层，返回曲库清理光柱且无脚本错误', async () => {
    await page.locator('#view-3d').click();
    await expect.poll(async () => (await state()).presentation, { timeout: 10000 }).toBe('3d');
    await expect(page.locator('#flat-note-layer')).toBeHidden();
    expect((await state()).flatNotes.visible).toBe(false);
    await page.locator('#back-library').click();
    await expect(page.locator('#score-library')).toBeVisible();
    expect((await state()).flatNotes.engaged).toBe(false);
    expect((await state()).flatNotes.visibleNotes).toBe(0);
    expect(errors).toEqual([]);
    expect(requests.filter(request => {
      const url = String(request);
      return !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/');
    })).toEqual([]);
  });

  await writeFile(new URL('flat-falling-notes-results.json', out), JSON.stringify({
    passed: checks.length, checks, errors, warnings,
    browsers: 'Chromium headless; Firefox/Edge and physical audio output not tested',
  }, null, 2));
  console.log(`${checks.length} flat falling-note checks passed.`);
} catch (error) {
  console.error(errors, warnings);
  console.error(JSON.stringify(await state(), null, 2).slice(0, 6000));
  await page.screenshot({ path: fileURLToPath(new URL('flat-falling-notes-failure.png', out)), fullPage: true });
  throw error;
} finally {
  await browser.close();
}
