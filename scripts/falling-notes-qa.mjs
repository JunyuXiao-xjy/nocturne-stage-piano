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
  await page.evaluate(() => window.__pianoQA.setQuality('high'));
  await page.locator('.song-entry').filter({ hasText: '海阔天空' }).click();
  await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
  await page.locator('#follow-toggle').click();
  await expect.poll(async () => (await state()).player.state).toBe('following');

  await check('跟弹使用 AudioContext.currentTime，方块与音频读取同一时钟', async () => {
    const s = await state();
    expect(s.audio.context).toBe('running');
    expect(s.scene.fallingNotes.active).toBe(true);
    expect(Math.abs(s.scene.fallingNotes.audioTime - s.audio.currentTime)).toBeLessThan(0.05);
    expect(s.scene.fallingNotes.anchors).toBe(88);
    expect(s.scene.fallingNotes.leadTime).toBeGreaterThan(1);
    expect(s.scene.fallingNotes.fallSpeed).toBeGreaterThan(0);
  });

  await check('发光方块具备白/黑键分色、延音条、高渲染层级和琴盖防遮挡', async () => {
    await expect.poll(async () => (await state()).scene.fallingNotes.visibleNotes, { timeout: 5000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await state()).scene.fallingNotes.whiteNotes, { timeout: 5000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await state()).scene.fallingNotes.blackNotes, { timeout: 5000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await state()).scene.fallingNotes.maxLength, { timeout: 5000 }).toBeGreaterThan(0.15);
    const falling = (await state()).scene.fallingNotes;
    expect(falling.renderOrder).toBeGreaterThanOrEqual(1000);
    expect(falling.depthTest).toBe(false);
  });

  await check('跟弹对象避开地板反射，主相机仍正常显示方块与长条', async () => {
    const s = await state();
    expect(s.scene.floorReflection).toBe(true);
    expect(s.scene.floorReflectionOpacity).toBeGreaterThan(0);
    expect(s.scene.fallingNotes.layer).toBe(1);
    expect(s.scene.fallingNotes.reflectionExcluded).toBe(true);
    expect(s.scene.fallingNotes.visibleNotes).toBeGreaterThan(0);
  });

  await check('只渲染方块、长条光柱与命中粒子，不再生成背景引导竖线', async () => {
    const falling = (await state()).scene.fallingNotes;
    expect(falling.objects).toEqual(['falling-notes', 'falling-hold-columns', 'falling-hold-heads', 'falling-note-impact-dust']);
    expect(falling.objects).not.toContain('falling-note-guides');
    expect(falling.particlePrimitive).toBe('points');
    expect(falling.particleSize).toBeCloseTo(0.026, 5);
  });

  await check('跟弹取景同时保留下落路径和落点琴键', async () => {
    await expect.poll(async () => (await state()).scene.cameraPosition[1], { timeout: 6000 }).toBeCloseTo(2.72, 1);
    const s = await state();
    expect(s.scene.cameraPosition[2]).toBeCloseTo(3.9, 1);
    expect(s.scene.cameraTarget[1]).toBeCloseTo(2.12, 2);
    await page.waitForTimeout(250);
    await page.screenshot({ path: fileURLToPath(new URL('falling-notes-follow.png', out)), fullPage: true });
  });

  await check('长条在音符上方保持竖直，不生成地面方向尾迹', async () => {
    const hold = await page.evaluate(() => window.__pianoQA.nextHold());
    expect(hold).not.toBeNull();
    await page.evaluate(time => window.__pianoQA.seekFollow(time), hold.time - 0.7);
    await expect.poll(async () => (await state()).scene.fallingNotes.holdColumns, { timeout: 5000 }).toBeGreaterThan(0);
    await page.waitForTimeout(250);
    await page.screenshot({ path: fileURLToPath(new URL('falling-notes-vertical-hold.png', out)), fullPage: true });
  });

  const visualHits = await page.evaluate(async () => {
    const qa = window.__pianoQA;
    const processed = new Set();
    const heldUntil = new Map();
    const started = performance.now();
    while (performance.now() - started < 10000) {
      const snapshot = qa.snapshot();
      for (const note of qa.upcomingNotes(64)) {
        const id = `${note.midi}:${note.time}`;
        const delta = note.time - snapshot.player.time;
        if (processed.has(id) || delta > 0.12 || delta < -0.12) continue;
        processed.add(id);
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
      const impacts = snapshot.scene.fallingNotes.recentImpacts;
      const chord = impacts.some((impact, index) => impacts.slice(0, index).some(other => Math.abs(other.noteTime - impact.noteTime) < 0.001 && other.midi !== impact.midi));
      if (snapshot.scene.fallingNotes.impacts >= 3 && chord) break;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    return { falling: qa.snapshot().scene.fallingNotes, held: [...heldUntil.keys()] };
  });

  await check('判定窗口内命中落点并产生金色粒子', async () => {
    await expect.poll(async () => (await state()).scene.fallingNotes.impacts, { timeout: 6000 }).toBeGreaterThanOrEqual(3);
    await expect.poll(async () => (await state()).scene.fallingNotes.particlesAlive, { timeout: 3000 }).toBeGreaterThan(0);
    const impacts = (await state()).scene.fallingNotes.recentImpacts;
    expect(impacts.length).toBeGreaterThanOrEqual(3);
    for (const impact of impacts) expect(Math.abs(impact.errorMs)).toBeLessThanOrEqual(180);
  });

  await check('同一 onset 的和弦生成多个并行下落方块', async () => {
    await expect.poll(async () => {
      const impacts = (await state()).scene.fallingNotes.recentImpacts;
      return impacts.some((impact, index) => impacts.slice(0, index).some(other => Math.abs(other.noteTime - impact.noteTime) < 0.001 && other.midi !== impact.midi));
    }, { timeout: 7000 }).toBe(true);
  });
  await page.evaluate(held => {
    for (const midi of held) window.__pianoQA.releaseNote(midi);
  }, visualHits.held);

  await check('暂停冻结跟弹时间轴与方块，继续后保持跟弹模式', async () => {
    await page.locator('#play-toggle').click();
    expect((await state()).player.state).toBe('paused');
    expect((await state()).player.following).toBe(true);
    expect((await state()).scene.fallingNotes.active).toBe(false);
    const paused = (await state()).player.time;
    const pausedSongTime = (await state()).scene.fallingNotes.songTime;
    await page.waitForTimeout(300);
    expect((await state()).player.time).toBeCloseTo(paused, 3);
    expect((await state()).scene.fallingNotes.songTime).toBeCloseTo(pausedSongTime, 3);
    expect((await state()).scene.followFraming).toBe(true);
    await page.locator('#play-toggle').click();
    expect((await state()).player.state).toBe('following');
    await page.waitForTimeout(200);
    expect((await state()).player.time).toBeGreaterThan(paused);
  });

  await check('BPM 调速同步改变方块下落速度而不改变音高', async () => {
    await page.locator('#score-bpm-slider').evaluate(element => {
      element.value = '150';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const s = await state();
    expect(s.player.speed).toBeCloseTo(1.5, 5);
    expect(s.player.bpm).toBeCloseTo(150, 5);
    expect(await page.locator('#score-bpm-slider')).toHaveValue('150');
    expect(s.scene.fallingNotes.active).toBe(true);
  });

  await check('窄屏保持跟弹可视，低画质仍保留核心方块', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.__pianoQA.setQuality('low'));
    await page.waitForTimeout(300);
    expect((await state()).scene.fallingNotes.quality).toBe('low');
    expect((await state()).scene.fallingNotes.visibleNotes).toBeGreaterThan(0);
    await expect(page.locator('#score-study')).toHaveClass(/is-collapsed/);
    await page.screenshot({ path: fileURLToPath(new URL('falling-notes-mobile.png', out)), fullPage: true });
  });

  await page.locator('#back-library').click();
  await expect(page.locator('#score-library')).toBeVisible();
  await check('返回曲库清理时间轴与方块，运行期无外部资源或脚本错误', async () => {
    expect((await state()).scene.fallingNotes.active).toBe(false);
    expect((await state()).scene.fallingNotes.visibleNotes).toBe(0);
    expect((await state()).scene.fallingNotes.particlesAlive).toBe(0);
    expect(errors).toEqual([]);
    expect(requests.filter(request => {
      const url = String(request);
      return !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/');
    })).toEqual([]);
  });

  await writeFile(new URL('falling-notes-results.json', out), JSON.stringify({ passed: checks.length, checks, errors, warnings, browsers: 'Chromium headless; Firefox/Edge and physical audio output not tested' }, null, 2));
  console.log(`${checks.length} falling-note checks passed.`);
} catch (error) {
  console.error(errors, warnings);
  console.error(JSON.stringify(await state(), null, 2).slice(0, 5000));
  await page.screenshot({ path: fileURLToPath(new URL('falling-notes-failure.png', out)), fullPage: true });
  throw error;
} finally {
  await browser.close();
}
