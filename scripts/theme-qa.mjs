import { chromium, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const switcher = page.locator('#theme-switcher');
const themeButton = theme => page.locator(`#theme-switcher [data-theme="${theme}"]`);
const expectActiveTheme = async theme => {
  await expect(switcher).toHaveAttribute('data-active-theme', theme);
  for (const id of ['classical', 'sunset', 'cyberpunk']) {
    await expect(themeButton(id)).toHaveAttribute('aria-pressed', String(id === theme));
  }
};
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const openSettings = async () => {
  await page.locator('#more-toggle').click();
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
};
const setRange = async (id, value) => page.locator(`#${id}`).evaluate((element, next) => {
  element.value = String(next);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const settleTheme = async theme => {
  await expect.poll(async () => (await state()).scene.theme, { timeout: 6000 }).toMatchObject({ theme, transitioning: false, progress: 1 });
};

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await expect(switcher).toBeHidden();
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.evaluate(() => window.__pianoQA.setQuality('low'));

  await check('三套本地 BGM URL 与场景同步交叉淡化，1.5 秒后旧曲暂停且快速切换保持单层', async () => {
    await expect.poll(async () => (await state()).audio.bgm.gain, { timeout: 30000 }).toBeGreaterThan(0.7);
    await expect.poll(async () => (await state()).audio.bgm.preloaded, { timeout: 30000 }).toEqual(expect.arrayContaining(['classical', 'sunset', 'cyberpunk']));
    const initial = await state();
    expect(initial.audio.bgm).toMatchObject({ theme: 'classical', active: true, loading: false, route: 'limiter-direct', url: 'audio/bgm/clair-de-lune.mp3' });
    await themeButton('sunset').click();
    await expect.poll(async () => (await state()).scene.theme.theme).toBe('sunset');
    await expect.poll(async () => (await state()).audio.bgm.theme).toBe('sunset');
    const started = await state();
    expect(started.scene.theme.transitioning).toBe(true);
    expect(started.audio.bgm).toMatchObject({ transitioning: true, url: 'audio/bgm/sunset-mozart-k331.mp3' });
    expect(started.audio.bgm.transitionEndsAt - started.audio.bgm.transitionStartedAt).toBeCloseTo(1.5, 6);
    await expect.poll(async () => {
      const layers = (await state()).audio.bgm.layers;
      const outgoing = layers.find(layer => layer.theme === 'classical');
      const incoming = layers.find(layer => layer.theme === 'sunset');
      return Boolean(outgoing && incoming && outgoing.gain > 0 && outgoing.gain < 1 && incoming.gain > 0 && incoming.gain < 1);
    }, { timeout: 1300, intervals: [50, 100, 150] }).toBe(true);
    expect((await state()).audio.bgm.layers).toEqual(expect.arrayContaining([
      expect.objectContaining({ theme: 'classical', active: false, playback: expect.stringMatching(/^paus(ed|ing)$/) }),
      expect.objectContaining({ theme: 'sunset', active: true, playback: 'playing' }),
    ]));
    await expect.poll(async () => (await state()).audio.bgm.transitioning, { timeout: 4000 }).toBe(false);
    await expect.poll(async () => (await state()).scene.theme.transitioning).toBe(false);
    const settled = (await state()).audio.bgm;
    expect(settled.layers).toEqual(expect.arrayContaining([
      expect.objectContaining({ theme: 'classical', active: false, playback: 'paused', gain: 0, stopsAt: settled.transitionEndsAt }),
      expect.objectContaining({ theme: 'sunset', active: true, playback: 'playing', gain: 1 }),
    ]));
    expect(settled.layers.filter(layer => layer.active).map(layer => layer.theme)).toEqual(['sunset']);
    expect((await state()).audio.pianoGain).toBe(initial.audio.pianoGain);
    await themeButton('cyberpunk').click();
    await page.waitForTimeout(250);
    await themeButton('classical').click();
    await expect.poll(async () => (await state()).audio.bgm.theme).toBe('classical');
    await expect.poll(async () => (await state()).audio.bgm.transitioning, { timeout: 4000 }).toBe(false);
    const rapid = (await state()).audio.bgm.layers;
    expect(rapid.filter(layer => layer.active).map(layer => layer.theme)).toEqual(['classical']);
    expect(rapid.length).toBeLessThanOrEqual(2);
    await settleTheme('classical');
  });

  await check('BGM 切换不影响钢琴独立发声，主音量仍同时调节钢琴与 BGM', async () => {
    const before = await state();
    await page.evaluate(() => window.__pianoQA.tapNote(60));
    await expect.poll(async () => (await state()).audio.attacks).toBeGreaterThan(before.audio.attacks);
    expect((await state()).audio.pianoGain).toBe(before.audio.pianoGain);
    await openSettings();
    await setRange('volume', 0.35);
    await expect.poll(async () => (await state()).audio.volume).toBeCloseTo(0.35, 2);
    await expect.poll(async () => (await state()).audio.pianoGain).toBeCloseTo(0.35, 2);
    await expect.poll(async () => (await state()).audio.bgm.gain).toBeCloseTo(0.35, 2);
    await page.evaluate(() => window.__pianoQA.setSceneTheme('cyberpunk'));
    await settleTheme('cyberpunk');
    expect((await state()).audio.bgm.url).toBe('audio/bgm/cyberpunk-electronic-synth.mp3');
    expect((await state()).audio.pianoGain).toBeCloseTo(0.35, 2);
    await setRange('volume', 0.72);
    await expect.poll(async () => (await state()).audio.pianoGain).toBeCloseTo(0.72, 2);
    await expect.poll(async () => (await state()).audio.bgm.gain).toBeCloseTo(0.72, 2);
    await page.evaluate(() => window.__pianoQA.setSceneTheme('classical'));
    await settleTheme('classical');
    await page.locator('#settings-close').click();
  });

  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => window.__pianoQA.setQuality('high'));
  await openSettings();

  await check('古典剧院默认同步幕布、木地板、暖光与微尘', async () => {
    await expect(page.locator('#scene-theme')).toHaveValue('classical');
    await settleTheme('classical');
    await expect.poll(async () => (await state()).scene.light.intensity, { timeout: 5000 }).toBeGreaterThan(325);
    await expect.poll(async () => (await state()).scene.light.cinematic, { timeout: 5000 }).toBeCloseTo(0, 2);
    const scene = (await state()).scene;
    expect(scene.theme).toMatchObject({ curtain: 1, floorTint: 'rgb(255,255,255)' });
    expect(scene.atmosphere).toMatchObject({ behavior: 'dust', rising: true });
    expect(scene.light).toMatchObject({ color: '#ffd9a8' });
    expect(scene.light.intensity / scene.light.baseIntensity).toBeGreaterThanOrEqual(0.95);
    expect(scene.light.intensity / scene.light.baseIntensity).toBeLessThanOrEqual(1.05);
    await expect.poll(async () => (await state()).scene.light.ambientIntensity).toBeCloseTo(0.045, 3);
    expect(scene.light.hemisphereIntensity).toBeCloseTo(0.16, 3);
    expect(scene.bench).toMatchObject({ visible: true, activeVariant: 'classical', classicalVisible: true,
      cyberpunkVisible: false, castShadow: true, receiveShadow: true, narrowerThanKeyboard: true });
    expect(scene.bench.heightCm).toBeCloseTo(46.1, 1);
    expect(scene.bench.keyboardGapCm).toBeCloseTo(13.3, 1);
    expect(scene.chairVisible).toBe(false);
    expect(scene.backdrops).toMatchObject({ sunset: 0, cyberpunk: 0 });
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
    await page.screenshot({ path: fileURLToPath(new URL('theme-01-classical.png', out)), fullPage: true });
  });

  await check('夕阳主题在 1.5 秒内联动低角度逆光、起伏花海、暖金云影与飘落花瓣', async () => {
    await openSettings();
    await page.locator('#scene-theme').selectOption('sunset');
    await expect.poll(async () => (await state()).scene.theme.transitioning).toBe(true);
    await page.waitForTimeout(500);
    const midway = (await state()).scene.theme;
    expect(midway.progress).toBeGreaterThan(0);
    expect(midway.progress).toBeLessThan(1);
    await settleTheme('sunset');
    const scene = (await state()).scene;
    expect(scene.bench).toMatchObject({ activeVariant: 'classical', cyberpunkBlend: 0 });
    expect(scene.theme.curtain).toBe(0);
    expect(scene.backdrops).toMatchObject({ sunset: 1, skybox: true, sunsetLayers: 1, sunsetWindows: 0, sunsetCloudProjection: 'analytic-gradient' });
    expect(scene.atmosphere).toMatchObject({ behavior: 'falling', rising: false });
    expect(scene.atmosphere.groundFog).toMatchObject({ visible: true, maxHeight: 1.15, layers: 0, puffs: 0, drifting: true, color: '#ffb24d', technique: 'raymarched' });
    expect(scene.atmosphere.cloudSea).toMatchObject({ visible: true, layers: 0, horizontalLayers: 0, verticalLayers: 0,
      height: 0.16, maxHeight: 5.8, drifting: true, color: '#ffb24d', shadowColor: '#241a29', technique: 'raymarched' });
    expect(scene.meadow).toMatchObject({ visible: true, technique: 'instanced-low-poly-meadow',
      grass: { count: 36000 }, flowers: { count: 1800 }, petals: { count: 180 } });
    expect(scene.post.volumeFog).toMatchObject({ active: true, technique: 'raymarched-3d', steps: 24, cloudSea: 0.18, groundFog: 0.32 });
    expect(scene.floorSurface).toMatchObject({ woodFloorVisible: false, edgeFeathered: true });
    expect(scene.floorSurface.sunsetStone).toBeUndefined();
    expect(scene.floorSurface.cloudGlow).toMatchObject({ visible: false, opacity: 0, color: '#ffb24d', shadowColor: '#241a29' });
    expect(scene.floorReflection).toBe(false);
    expect(scene.floorReflectionOpacity).toBe(0);
    expect(scene.fog.density).toBeCloseTo(0.008);
    expect(scene.light.keyPosition[0]).toBeCloseTo(-8.5);
    expect(scene.light.keyPosition[1]).toBeCloseTo(3.8);
    expect(scene.light.keyPosition[2]).toBeCloseTo(-10);
    expect(scene.light.ambientIntensity).toBeCloseTo(0.035);
    expect(scene.light.color).toBe('#ff8a5b');
    expect(scene.post.volumeFog.groundFog).toBe(0.32);
    expect(scene.post.godraysActive).toBe(true);
    expect(scene.post.volumetricStrength).toBeGreaterThan(1);
    expect(scene.post.bloomThreshold).toBeCloseTo(1.15);
    expect(scene.post.ao).toBe(true);
    await expect(page.locator('#lighting-preset')).toHaveValue('sunset');
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
    await page.screenshot({ path: fileURLToPath(new URL('theme-02-sunset.png', out)), fullPage: true });
  });

  await check('赛博主题切换霓虹灯、工业背景、湿地反射与数据粒子', async () => {
    await openSettings();
    await page.locator('#scene-theme').selectOption('cyberpunk');
    await page.waitForTimeout(500);
    const midwayBench = (await state()).scene.bench;
    expect(midwayBench.cyberpunkBlend).toBeGreaterThan(0);
    expect(midwayBench.cyberpunkBlend).toBeLessThan(1);
    expect(midwayBench.classicalVisible).toBe(true);
    expect(midwayBench.cyberpunkVisible).toBe(true);
    await settleTheme('cyberpunk');
    const scene = (await state()).scene;
    expect(scene.bench).toMatchObject({ activeVariant: 'cyberpunk', cyberpunkBlend: 1,
      classicalVisible: false, cyberpunkVisible: true, castShadow: true, receiveShadow: true });
    expect(scene.theme.curtain).toBe(0);
    expect(scene.backdrops).toMatchObject({ sunset: 0, cyberpunk: 1 });
    expect(scene.atmosphere).toMatchObject({ behavior: 'data', rising: true });
    expect(scene.atmosphere.groundFog).toMatchObject({ visible: true, layers: 0, puffs: 0, color: '#647cff', secondaryColor: '#42d9ff', technique: 'raymarched' });
    expect(scene.post.volumeFog).toMatchObject({ active: true, technique: 'raymarched-3d', groundFog: 0.82, cloudSea: 0 });
    expect(scene.floorSurface).toMatchObject({ woodFloorVisible: false, edgeFeathered: true });
    expect(scene.floorSurface.cyberpunkAsphalt).toMatchObject({ visible: true, roughness: 0.24, metalness: 0.12, normalMapped: true, roughnessMapped: true, clearcoat: 0.95, alphaMapped: true });
    expect(scene.floorReflectionOpacity).toBeCloseTo(0.34);
    expect(scene.fog.color).toBe('#11132f');
    expect(scene.post.volumetricColor).toBe('#647cff');
    await expect(page.locator('#lighting-preset')).toHaveValue('cyberpunk');
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
    await page.screenshot({ path: fileURLToPath(new URL('theme-03-cyberpunk.png', out)), fullPage: true });
  });

  await check('低画质保留主题但关闭反射与体积光', async () => {
    await page.evaluate(() => window.__pianoQA.setQuality('low'));
    await expect.poll(async () => (await state()).scene.quality).toBe('low');
    const scene = (await state()).scene;
    expect(scene.theme.theme).toBe('cyberpunk');
    expect(scene.floorReflection).toBe(false);
    expect(scene.post.godrays).toBe(false);
    expect(scene.post.volumeFog).toMatchObject({ active: false, steps: 0 });
    await page.evaluate(() => window.__pianoQA.setQuality('high'));
  });

  await check('快速反向切换从当前状态继续且无重建', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('sunset'));
    await page.waitForTimeout(350);
    await page.evaluate(() => window.__pianoQA.setSceneTheme('classical'));
    await settleTheme('classical');
    const scene = (await state()).scene;
    expect(scene.backdrops.meshes).toBeGreaterThan(5);
    expect(scene.theme.curtain).toBe(1);
    expect(scene.atmosphere.behavior).toBe('dust');
  });

  await check('主题选择持久化并在刷新后恢复', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('cyberpunk'));
    await settleTheme('cyberpunk');
    expect(await page.evaluate(() => localStorage.getItem('piano.sceneTheme'))).toBe('cyberpunk');
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await page.locator('#start-button').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    await expect.poll(async () => (await state()).audio.bgm.gain, { timeout: 30000 }).toBeGreaterThan(0.7);
    expect((await state()).audio.bgm).toMatchObject({ theme: 'cyberpunk', active: true, route: 'limiter-direct' });
    expect((await state()).audio.bgm.layers.filter(layer => layer.active).map(layer => layer.theme)).toEqual(['cyberpunk']);
    await openSettings();
    await expect(page.locator('#scene-theme')).toHaveValue('cyberpunk');
    await expect(page.locator('#lighting-preset')).toHaveValue('cyberpunk');
    await page.locator('#settings-close').click();
    await page.screenshot({ path: fileURLToPath(new URL('theme-04-persisted.png', out)), fullPage: true });
  });

  await check('独立切换器挂在页面根层并使用 10px 磨砂玻璃', async () => {
    await expect(switcher).toBeVisible();
    expect(await switcher.evaluate(element => element.parentElement?.tagName)).toBe('BODY');
    await expect(switcher.locator('button')).toHaveCount(3);
    await expectActiveTheme('cyberpunk');
    const style = await switcher.evaluate(element => {
      const computed = getComputedStyle(element);
      return { backdrop: computed.backdropFilter, background: computed.backgroundColor };
    });
    expect(style.backdrop).toContain('blur(10px)');
    expect(style.background).toMatch(/rgba/);
    const activeStyle = await themeButton('cyberpunk').evaluate(element => {
      const computed = getComputedStyle(element);
      return { border: computed.borderTopColor, background: computed.backgroundImage };
    });
    const inactiveStyle = await themeButton('sunset').evaluate(element => getComputedStyle(element).borderTopColor);
    expect(activeStyle.border).not.toBe(inactiveStyle);
    expect(activeStyle.background).toContain('linear-gradient');
    await themeButton('sunset').hover();
    await expect.poll(async () => themeButton('sunset').locator('.theme-choice-icon').evaluate(element => getComputedStyle(element).transform)).not.toBe('none');
    await page.mouse.move(10, 10);
    const menuBox = await switcher.boundingBox();
    expect(menuBox.x).toBeGreaterThan(500);
    expect(menuBox.x + menuBox.width).toBeLessThan(940);
    await page.screenshot({ path: fileURLToPath(new URL('theme-07-quick-switcher-menu.png', out)), fullPage: true });
  });

  await check('快速切换器直接触发夕阳联动并同步设置与持久化', async () => {
    await themeButton('sunset').click();
    await settleTheme('sunset');
    await expectActiveTheme('sunset');
    await expect(page.locator('#scene-theme')).toHaveValue('sunset');
    await expect(page.locator('#lighting-preset')).toHaveValue('sunset');
    expect(await page.evaluate(() => localStorage.getItem('piano.sceneTheme'))).toBe('sunset');
  });

  await check('设置面板修改主题后反向同步快速切换器', async () => {
    await openSettings();
    await page.locator('#scene-theme').selectOption('classical');
    await settleTheme('classical');
    await expectActiveTheme('classical');
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
  });

  await check('快速切换器支持键盘聚焦与 Enter 激活', async () => {
    await themeButton('cyberpunk').focus();
    await expect(themeButton('cyberpunk')).toBeFocused();
    await page.keyboard.press('Enter');
    await settleTheme('cyberpunk');
    await expectActiveTheme('cyberpunk');
    const targets = await switcher.locator('button').evaluateAll(buttons => buttons.map(button => {
      const rect = button.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    }));
    expect(targets.every(target => target.width >= 44 && target.height >= 44)).toBe(true);
  });

  await check('演奏视图切换器避让钢琴且平面视图自动隐藏', async () => {
    await page.locator('#mode-free').click();
    await expect(page.locator('#play-hud.is-visible')).toBeVisible({ timeout: 15000 });
    await expect(switcher).toBeVisible();
    await page.waitForTimeout(2000);
    const roomBox = await switcher.boundingBox();
    expect(roomBox.x).toBeGreaterThan(1000);
    expect(roomBox.y + roomBox.height).toBeLessThan(860);
    await page.screenshot({ path: fileURLToPath(new URL('theme-08-quick-switcher-room.png', out)), fullPage: true });
    await page.locator('#view-flat').click();
    await expect.poll(async () => (await state()).presentation).toBe('flat');
    await expect(switcher).toBeHidden();
    await page.locator('#view-3d').click();
    await expect.poll(async () => (await state()).presentation).toBe('3d');
    await expect(switcher).toBeVisible();
  });

  await check('移动端设置面板可完整选择主题', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSettings();
    await page.locator('#scene-theme').selectOption('sunset');
    await settleTheme('sunset');
    await expect(page.locator('#scene-theme')).toBeVisible();
    await page.screenshot({ path: fileURLToPath(new URL('theme-05-mobile-settings.png', out)), fullPage: true });
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
    await page.screenshot({ path: fileURLToPath(new URL('theme-06-mobile-sunset.png', out)), fullPage: true });
  });

  await check('移动端快速切换器可直接操作且不遮挡向导入口', async () => {
    await expect(switcher).toBeVisible();
    await themeButton('cyberpunk').click();
    await settleTheme('cyberpunk');
    await expectActiveTheme('cyberpunk');
    const box = await switcher.boundingBox();
    const guideBox = await page.locator('#guide-open').boundingBox();
    const tipsBox = await page.locator('#quick-tips-toggle').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeLessThanOrEqual(tipsBox.y);
    expect(box.y + box.height).toBeLessThan(guideBox.y);
    const targets = await switcher.locator('button').evaluateAll(buttons => buttons.map(button => {
      const rect = button.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    }));
    expect(targets.every(target => target.width >= 44 && target.height >= 44)).toBe(true);
    await page.screenshot({ path: fileURLToPath(new URL('theme-09-mobile-quick-switcher.png', out)), fullPage: true });
  });

  expect(errors).toEqual([]);
  console.log(`THEME QA: ${checks.length} checks passed`);
} finally {
  await browser.close();
}
