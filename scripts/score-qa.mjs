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
const player = async () => (await state()).player;
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const setRange = async (id, value) => page.locator(`#${id}`).evaluate((element, next) => {
  element.value = String(next);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const foldLayout = () => page.evaluate(() => {
  const panel = document.querySelector('#score-panel').getBoundingClientRect();
  const shell = document.querySelector('#score-panel-shell').getBoundingClientRect();
  const toggle = document.querySelector('#score-fold-toggle');
  const rect = toggle.getBoundingClientRect();
  const style = getComputedStyle(toggle);
  return {
    attached: toggle.parentElement.id === 'score-panel-shell',
    panel: { left: panel.left, right: panel.right, top: panel.top, width: panel.width },
    shellWidth: shell.width,
    toggle: { left: rect.left, right: rect.right, top: rect.top, width: rect.width, height: rect.height },
    cursor: style.cursor,
    radius: style.borderRadius,
    background: style.backgroundColor,
  };
});
const expectFoldAttached = layout => {
  expect(layout.attached).toBe(true);
  expect(layout.shellWidth).toBeCloseTo(layout.panel.width, 1);
  expect(layout.toggle.width).toBe(44);
  expect(layout.toggle.height).toBe(44);
  expect(Math.abs(layout.panel.right - layout.toggle.right)).toBeLessThanOrEqual(12);
  expect(layout.toggle.top).toBeGreaterThanOrEqual(layout.panel.top - 24);
  expect(layout.toggle.top).toBeLessThanOrEqual(layout.panel.top + 4);
  expect(layout.cursor).toBe('pointer');
  expect(layout.radius).not.toBe('0px');
  expect(layout.background).not.toBe('rgba(0, 0, 0, 0)');
};
const lower = ['KeyZ','KeyS','KeyX','KeyD','KeyC','KeyV','KeyG','KeyB','KeyH','KeyN','KeyJ','KeyM','Comma','KeyL','Period','Semicolon','Slash'];
const upper = ['KeyQ','Digit2','KeyW','Digit3','KeyE','KeyR','Digit5','KeyT','Digit6','KeyY','Digit7','KeyU','KeyI','Digit9','KeyO','Digit0','KeyP'];

async function enterScore() {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator('#mode-score').click();
  await expect(page.locator('#score-library')).toBeVisible({ timeout: 10000 });
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  const scene = (await state()).scene;
  expect(scene.preset).toBe('play');
  expect(scene.cameraPosition[0]).toBeCloseTo(0.27);
  expect(scene.cameraPosition[1]).toBeCloseTo(3.3);
  expect(scene.cameraPosition[2]).toBeCloseTo(4.4);
  expect(scene.cameraTarget).toEqual([0.27, 1.25, 0.28]);
}

async function codeFor(midi, base) {
  const offset = midi - base;
  if (offset >= 12 && offset <= 28) return upper[offset - 12];
  if (offset >= 0 && offset <= 16) return lower[offset];
  return null;
}

async function pressMidi(midi) {
  let s = await state();
  let code = await codeFor(midi, s.input.baseMidi);
  if (!code) {
    if (midi < s.input.baseMidi) {
      const steps = Math.ceil((s.input.baseMidi - midi) / 12);
      for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowLeft');
    } else {
      const steps = Math.ceil((midi - s.input.baseMidi) / 12);
      for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowRight');
    }
    s = await state();
    code = await codeFor(midi, s.input.baseMidi);
  }
  if (!code) throw new Error(`cannot map MIDI ${midi} from base ${s.input.baseMidi}`);
  await page.keyboard.press(code);
}

try {
  await enterScore();
  await page.waitForTimeout(800);
  await expect.poll(async () => page.locator('.song-entry').filter({ hasText: '发如雪' }).textContent(), { timeout: 10000 }).not.toContain('载入中');
  await check('内置曲库无需导入即显示三首指定歌曲，并按海阔天空、发如雪、One Last Kiss 排序', async () => {
    await expect(page.locator('.song-entry')).toHaveCount(3);
    for (const file of ['hai-kuo-tian-kong.mid', 'fa-ru-xue.mid', 'one-last-kiss.mid']) {
      expect(requests).toContain(`http://127.0.0.1:5173/songs/${file}`);
    }
    expect(await page.locator('.song-title').allTextContents()).toEqual([
      '海阔天空（钢琴版）', '发如雪（钢琴版）', 'One Last Kiss（钢琴版）',
    ]);
    await expect(page.locator('.song-entry').filter({ hasText: '发如雪' })).toContainText('周杰伦');
    await expect(page.locator('.song-entry').filter({ hasText: 'One Last Kiss' })).toContainText('Animenz');
    await expect(page.locator('.song-entry').filter({ hasText: '海阔天空' })).toContainText('Beyond');
    await expect(page.locator('.song-entry').filter({ hasText: '发如雪' })).not.toContainText('载入中');
    await expect(page.locator('.song-entry').filter({ hasText: '海阔天空' })).not.toContainText('载入中');
    await expect(page.locator('.song-entry').filter({ hasText: 'One Last Kiss' })).not.toContainText('载入中');
    await expect(page.locator('.song-entry').filter({ hasText: '海阔天空' })).toContainText('4:32');
    await expect(page.locator('.song-entry').filter({ hasText: '欢乐颂' })).toHaveCount(0);
    await expect(page.locator('.song-entry').filter({ hasText: '小星星' })).toHaveCount(0);
  });
  await page.screenshot({ path: fileURLToPath(new URL('milestone-5-library.png', out)), fullPage: true });

  await page.locator('.song-entry').filter({ hasText: '海阔天空' }).click();
  await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(700);
  await check('选择海阔天空后原样 MIDI 被解析并驱动示范播放', async () => {
    const s = await state();
    expect(s.player.songId).toBe('hai-kuo-tian-kong');
    expect(s.player.noteCount).toBeGreaterThan(1500);
    expect(s.player.duration).toBeCloseTo(272.446, 2);
    expect(s.player.state).toBe('playing');
    await expect(page.locator('#score-title')).toContainText('海阔天空');
    await expect(page.locator('#score-title')).toHaveAttribute('data-en', 'Boundless Oceans, Vast Skies (Piano Version)');
    await expect(page.locator('#score-bpm')).toHaveText('87');
    await expect(page.locator('#score-bpm-slider')).toHaveValue('87');
    expect((await player()).bpm).toBe(87);
    expect((await player()).speed).toBe(1);
  });
  await page.screenshot({ path: fileURLToPath(new URL('hai-kuo-tian-kong-87-bpm.png', out)), fullPage: true });
  await page.locator('#back-library').click();
  await expect(page.locator('#score-library')).toBeVisible();

  await page.locator('.song-entry').filter({ hasText: '发如雪' }).click();
  await expect(page.locator('#score-study')).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(700);
  await check('选择发如雪后加载用户 MIDI，示范播放驱动键盘并绘制音符条', async () => {
    const s = await state();
    expect(s.player.songId).toBe('fa-ru-xue');
    expect(s.player.noteCount).toBeGreaterThan(900);
    expect(s.player.duration).toBeCloseTo(247.649, 2);
    expect(s.player.state).toBe('playing');
    await expect(page.locator('#score-title')).toContainText('发如雪');
    await expect(page.locator('#score-title')).toHaveAttribute('data-en', 'White Snow (Piano Version)');
    expect(await page.locator('#score-title').evaluate(element => getComputedStyle(element, '::after').content)).toContain('White Snow');
    await expect(page.locator('#score-bpm')).toHaveText('100');
    expect((await player()).bpm).toBe(100);
    expect((await player()).speed).toBe(1);
    expect(await page.locator('#note-bar').evaluate(el => el.width)).toBeGreaterThan(0);
    expect((await player()).time).toBeGreaterThan(0.3);
  });
  await page.screenshot({ path: fileURLToPath(new URL('milestone-5-study.png', out)), fullPage: true });

  await check('收起按钮相对面板贴靠右上角，桌面与窄屏均保持可见和可点击', async () => {
    expectFoldAttached(await foldLayout());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    expectFoldAttached(await foldLayout());
    await page.locator('#score-fold-toggle').hover();
    expect(await page.locator('#score-fold-toggle').evaluate(element => getComputedStyle(element).cursor)).toBe('pointer');
    await expect(page.locator('#score-fold-toggle')).toHaveCSS('text-decoration-line', 'none');
    await expect(page.locator('#score-fold-toggle')).toHaveCSS('color', 'rgb(244, 237, 225)');
    expect(await page.locator('#score-fold-toggle').evaluate(element => getComputedStyle(element, '::after').content)).toBe('none');
    await page.screenshot({ path: fileURLToPath(new URL('milestone-5-study-mobile.png', out)), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(100);
  });

  await check('乐谱面板平滑收起与展开，收起不中断示范和琴键输入', async () => {
    const before = (await player()).time;
    const toggleBefore = (await foldLayout()).toggle;
    await expect(page.locator('#score-fold-toggle')).toHaveAttribute('aria-expanded', 'true');
    await page.locator('#score-fold-toggle').click();
    await expect(page.locator('#score-fold-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#score-fold-toggle')).toHaveAttribute('aria-label', /展开音符条面板/);
    await expect(page.locator('#score-fold-toggle')).toHaveClass(/is-collapsed/);
    expect(await page.locator('#score-fold-toggle').evaluate(element => getComputedStyle(element, '::before').transform)).not.toBe('none');
    await expect(page.locator('#score-panel')).toBeHidden();
    const toggleAfter = (await foldLayout()).toggle;
    expect(toggleAfter.left).toBeCloseTo(toggleBefore.left, 1);
    expect(toggleAfter.top).toBeCloseTo(toggleBefore.top, 1);
    await page.waitForTimeout(350);
    expect((await player()).state).toBe('playing');
    expect((await player()).time).toBeGreaterThan(before);
    const keyPoint = await page.evaluate(() => window.__pianoQA.keyScreen(60));
    await page.mouse.move(keyPoint.x, keyPoint.y);
    await page.mouse.down();
    expect((await state()).input.active).toContain(60);
    await page.mouse.up();
    expect((await state()).input.active).not.toContain(60);
    await page.screenshot({ path: fileURLToPath(new URL('milestone-5-study-collapsed.png', out)), fullPage: true });
    await page.locator('#score-fold-toggle').click();
    await expect(page.locator('#score-fold-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#score-panel')).toBeVisible();
    expect((await player()).state).toBe('playing');
  });

  await check('BPM 滑块实时显示并连续调速，±1 微调、边界与播放暂停可用', async () => {
    const slider = page.locator('#score-bpm-slider');
    await expect(slider).toHaveAttribute('type', 'range');
    await expect(slider).toHaveAttribute('min', '50');
    await expect(slider).toHaveAttribute('max', '150');
    await expect(slider).toHaveAttribute('step', '1');
    await expect(slider).toHaveValue('100');
    await expect(page.locator('#score-speed')).toHaveCount(0);

    await setRange('score-bpm-slider', 117);
    await expect(page.locator('#score-bpm')).toHaveText('117');
    await expect(slider).toHaveAttribute('aria-valuetext', '117 BPM');
    expect((await player()).bpm).toBeCloseTo(117, 6);
    expect((await player()).speed).toBeCloseTo(117 / 100, 6);
    await page.locator('#score-bpm-up').click();
    await expect(page.locator('#score-bpm')).toHaveText('118');
    await page.locator('#score-bpm-down').click();
    await expect(page.locator('#score-bpm')).toHaveText('117');

    await setRange('score-bpm-slider', 150);
    await expect(page.locator('#score-bpm-up')).toBeDisabled();
    expect((await player()).speed).toBeCloseTo(1.5, 6);
    const fastStart = (await player()).time;
    await page.waitForTimeout(350);
    const fastElapsed = (await player()).time - fastStart;
    expect(fastElapsed).toBeGreaterThan(0.3);
    expect(fastElapsed).toBeLessThan(0.85);

    await setRange('score-bpm-slider', 50);
    await expect(page.locator('#score-bpm-down')).toBeDisabled();
    expect((await player()).speed).toBeCloseTo(0.5, 6);
    const slowStart = (await player()).time;
    await page.waitForTimeout(350);
    const slowElapsed = (await player()).time - slowStart;
    expect(slowElapsed).toBeGreaterThan(0.08);
    expect(slowElapsed).toBeLessThan(0.4);
    expect(slowElapsed).toBeLessThan(fastElapsed);

    await setRange('score-bpm-slider', 100);
    await page.screenshot({ path: fileURLToPath(new URL('milestone-5-bpm-slider.png', out)), fullPage: true });
    await page.locator('#play-toggle').click();
    expect((await player()).state).toBe('paused');
    await expect(page.locator('#play-toggle')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#play-toggle').click();
    expect((await player()).state).toBe('playing');
    await expect(page.locator('#play-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#play-toggle')).toHaveCSS('color', 'rgb(230, 181, 102)');
    await page.locator('#next-measure').click();
    expect((await player()).time).toBeGreaterThan(0);
  });

  await page.locator('#back-library').click();
  await expect(page.locator('#score-library')).toBeVisible();
  await expect(page.locator('#score-study')).toBeHidden();
  const attacksBeforeOneLastKiss = (await state()).audio.attacks;
  await page.locator('.song-entry').filter({ hasText: 'One Last Kiss' }).click();
  await expect(page.locator('#score-study')).toBeVisible();
  await page.waitForTimeout(500);
  await check('One Last Kiss 可加载大型用户 MIDI 并进入学习画面', async () => {
    const s = await state();
    expect(s.player.songId).toBe('one-last-kiss');
    expect(s.player.noteCount).toBeGreaterThan(2000);
    expect(s.player.duration).toBeCloseTo(284.009, 2);
    await expect(page.locator('#score-title')).toContainText('One Last Kiss');
    await expect(page.locator('#score-bpm')).toHaveText('100');
    await expect(page.locator('#score-bpm-slider')).toHaveValue('100');
    await expect(page.locator('#score-bpm-slider')).toHaveAttribute('min', '50');
    await expect(page.locator('#score-bpm-slider')).toHaveAttribute('max', '150');
    expect(s.player.bpm).toBe(100);
    expect(s.player.speed).toBe(1);
  });

  await page.waitForTimeout(2500);
  await check('One Last Kiss 每个已调度音符均实际发声，同音高衔接不漏弹', async () => {
    const s = await state();
    const scheduled = s.player.next;
    const attacked = s.audio.attacks - attacksBeforeOneLastKiss;
    expect(scheduled).toBeGreaterThan(20);
    expect(attacked).toBe(scheduled);
    expect(s.audio.held).toHaveLength(s.player.active);
    evidence.oneLastKiss = { scheduled, attacked, held: s.audio.held.length, active: s.player.active };
    const pressedMidis = s.scene.animation.keys.filter(key => key.pressed).map(key => key.midi).sort((a, b) => a - b);
    expect(pressedMidis).toEqual([...s.audio.held].sort((a, b) => a - b));
  });
  await page.screenshot({ path: fileURLToPath(new URL('one-last-kiss-no-drop.png', out)), fullPage: true });

  await page.locator('#play-toggle').click();
  expect((await player()).state).toBe('paused');
  for (let measure = 0; measure < 80; measure++) {
    await page.locator('#next-measure').click();
    if ((await player()).time >= 187) break;
  }
  const zeroDurationStart = await state();
  expect(zeroDurationStart.player.time).toBeGreaterThan(187);
  expect(zeroDurationStart.player.time).toBeLessThan(188);
  await page.locator('#play-toggle').click();
  let peak = 0;
  for (let sample = 0; sample < 30; sample++) {
    await page.waitForTimeout(100);
    peak = Math.max(peak, (await state()).audio.peak);
  }
  await check('One Last Kiss 零时值密集段每个音符均发声且有实际音频波形', async () => {
    const s = await state();
    const scheduled = s.player.next - zeroDurationStart.player.next;
    const attacked = s.audio.attacks - zeroDurationStart.audio.attacks;
    expect(scheduled).toBeGreaterThan(20);
    expect(attacked).toBe(scheduled);
    expect(peak).toBeGreaterThan(0.001);
    evidence.zeroDuration = { from: zeroDurationStart.player.time, to: s.player.time, scheduled, attacked, peak };
    const pressedMidis = s.scene.animation.keys.filter(key => key.pressed).map(key => key.midi).sort((a, b) => a - b);
    expect(pressedMidis).toEqual([...s.audio.held].sort((a, b) => a - b));
  });
  await page.screenshot({ path: fileURLToPath(new URL('one-last-kiss-zero-duration.png', out)), fullPage: true });

  await page.locator('#back-library').click();
  await expect(page.locator('#score-library')).toBeVisible();
  await page.locator('.song-entry').filter({ hasText: '发如雪' }).click();
  await expect(page.locator('#score-study')).toBeVisible();
  await expect(page.locator('#score-bpm-slider')).toHaveValue('100');
  await page.locator('#follow-toggle').click();
  await expect.poll(async () => (await player()).state, { timeout: 5000 }).toBe('following');
  await check('跟弹进入音频时钟驱动的定时模式，青绿色目标音出现', async () => {
    const s = await state();
    expect(s.player.following).toBe(true);
    expect(s.player.expected.length).toBeGreaterThan(0);
    expect(s.scene.fallingNotes.active).toBe(true);
    await expect(page.locator('#score-status')).toHaveText('跟弹');
    await expect(page.locator('#follow-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#follow-toggle')).toHaveCSS('color', 'rgb(230, 181, 102)');
    await expect.poll(async () => {
      const current = await state();
      return current.scene.animation.keys.find(k => k.midi === current.player.expected[0])?.expected ?? 0;
    }, { timeout: 3000 }).toBeGreaterThan(0.5);
    expect((await player()).time).toBeGreaterThan(0);
  });
  await page.screenshot({ path: fileURLToPath(new URL('milestone-5-follow.png', out)), fullPage: true });
  const followStart = (await player()).time;
  const firstExpected = (await player()).expected.join(',');
  for (const midi of (await player()).expected) await pressMidi(midi);
  await page.waitForTimeout(350);
  await check('跟弹接受目标音输入且时间轴继续推进，不因按钮焦点丢失键盘输入', async () => {
    const s = await player();
    expect(s.following).toBe(true);
    expect(s.time).toBeGreaterThan(followStart);
    expect(s.expected.join(',')).not.toBe(firstExpected);
  });
  await page.locator('#back-library').click();
  await expect(page.locator('#score-library')).toBeVisible();

  const initialLibraryCount = await page.locator('.song-entry').count();
  const beforeImport = initialLibraryCount;
  await page.locator('#midi-input').setInputFiles('C:/Users/xjy/Desktop/midi库/one last kiss/One Last Kiss.mid');
  await expect.poll(async () => page.locator('.song-entry').count(), { timeout: 10000 }).toBe(beforeImport + 1);
  await expect(page.locator('#score-study')).toBeVisible();
  await check('导入我的 MIDI 在浏览器本地解析并加入曲库/立即播放', async () => {
    const s = await state();
    expect(s.player.songId?.startsWith('local-')).toBe(true);
    expect(s.player.noteCount).toBeGreaterThan(2000);
    expect(s.player.bpm).toBe(120);
    expect(s.player.speed).toBe(1);
    await expect(page.locator('#score-bpm')).toHaveText('120');
    await expect(page.locator('#score-title')).toContainText('One Last Kiss');
  });
  await page.screenshot({ path: fileURLToPath(new URL('milestone-5-import.png', out)), fullPage: true });

  await check('运行期资源仍为本地，没有 console error', async () => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
  });

  const missingContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await missingContext.route('**/songs/fa-ru-xue.mid', route => route.fulfill({ status: 404, body: 'missing' }));
  const missing = await missingContext.newPage();
  try {
    await missing.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
    await expect(missing.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await missing.locator('#start-button').click();
    await expect(missing.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    await missing.locator('#mode-score').click();
    const entry = missing.locator('.song-entry').filter({ hasText: '发如雪' });
    await expect(entry).toContainText('这首乐曲暂不可用', { timeout: 10000 });
    const chooser = missing.waitForEvent('filechooser');
    await entry.click();
    await chooser;
    checks.push('缺少用户 MIDI 时对应条目灰显，点击打开文件选择器');
    console.log('PASS 缺少用户 MIDI 时对应条目灰显，点击打开文件选择器');
  } finally {
    await missingContext.close();
  }

  await writeFile(new URL('score-results.json', out), JSON.stringify({ passed: checks.length, checks, evidence, errors, warnings, library: initialLibraryCount, libraryAfterImport: await page.locator('.song-entry').count(), browsers: 'Chromium headless; Firefox/Edge not tested' }, null, 2));
  console.log(`${checks.length} score checks passed.`);
} catch (error) {
  console.error(errors, warnings);
  console.error(JSON.stringify(await state(), null, 2).slice(0, 3000));
  await page.screenshot({ path: fileURLToPath(new URL('score-failure.png', out)), fullPage: true });
  throw error;
} finally {
  await browser.close();
}
