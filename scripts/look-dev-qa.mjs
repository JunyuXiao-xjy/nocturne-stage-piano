import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [], warnings = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.type() === 'warning') warnings.push(message.text());
});
await page.addInitScript(() => localStorage.removeItem('piano.onboardingSeen'));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const shot = name => page.screenshot({ path: fileURLToPath(new URL(name, out)), fullPage: true });
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function textUnits() {
  return page.evaluate(() => {
    const units = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent.trim();
      if (!text || !/[\p{L}\p{N}]/u.test(text)) continue;
      const element = node.parentElement;
      if (!element || element.closest('script, style, [hidden], [aria-hidden="true"], dialog:not([open])')) continue;
      let current = element;
      let visible = true;
      let clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      while (current && current !== document.body) {
        const style = getComputedStyle(current);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) visible = false;
        if (style.overflowX === 'hidden' || style.overflowX === 'clip' || style.overflowY === 'hidden' || style.overflowY === 'clip') {
          const box = current.getBoundingClientRect();
          clip = {
            left: Math.max(clip.left, box.left), top: Math.max(clip.top, box.top),
            right: Math.min(clip.right, box.right), bottom: Math.min(clip.bottom, box.bottom),
          };
        }
        current = current.parentElement;
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      const width = Math.min(rect.width, Math.max(0, clip.right - clip.left));
      const height = Math.min(rect.height, Math.max(0, clip.bottom - clip.top));
      const onScreen = width > 2 && height > 2 &&
        rect.right > clip.left && rect.bottom > clip.top &&
        rect.left < clip.right && rect.top < clip.bottom;
      if (visible && onScreen) units.push(text);
    }
    return units;
  });
}

async function latencyTrials() {
  return page.evaluate(async () => {
    const results = [];
    for (let i = 0; i < 8; i++) {
      const before = window.__pianoQA.snapshot().audio.attacks;
      const start = performance.now();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', bubbles: true }));
      await new Promise(resolve => {
        const poll = () => {
          if (window.__pianoQA.snapshot().audio.attacks > before || performance.now() - start > 2000) resolve();
          else requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      });
      results.push(performance.now() - start);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ', key: 'q', bubbles: true }));
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    return results;
  });
}

try {
  const network = await context.newCDPSession(page);
  await network.send('Network.enable');
  await network.send('Network.emulateNetworkConditions', {
    offline: false, latency: 0, downloadThroughput: 1024 * 1024, uploadThroughput: -1,
  });
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#loading-panel')).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__pianoQA?.snapshot().scene), null, { timeout: 10000 });
  await expect.poll(async () => (await state()).scene.lightLevel, { timeout: 20000 }).toBeGreaterThan(0.18);
  await shot('v2-v5-01-loading.png');
  await check('加载画面仅保留双语载入提示且 3D 尚未揭幕', async () => {
    const units = await textUnits();
    expect(units.every(text => ['舞台载入中', 'Loading stage'].includes(text))).toBe(true);
    expect(units.length).toBeGreaterThan(0);
    await expect(page.locator('#scene-host')).toHaveAttribute('aria-hidden', 'true');
    expect(await page.locator('#scene-host').evaluate(element => getComputedStyle(element).opacity)).toBe('0');
  });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await network.send('Network.emulateNetworkConditions', {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await network.detach();

  let releaseSamples;
  const heldSamples = new Promise(resolve => { releaseSamples = resolve; });
  await page.route('**/samples/*.mp3', async route => { await heldSamples; await route.continue(); });
  await page.evaluate(() => {
    window.__menuRevealAudit = [];
    window.__openingMotionAudit = { started: false, complete: false, early: false, premature: false, visibleFrames: 0, frames: [] };
    const sample = () => {
      const audit = window.__openingMotionAudit;
      const snapshot = window.__pianoQA.snapshot();
      if (snapshot.flow.phase === 'audio-loading') audit.started = true;
      if (audit.started) {
        audit.frames.push({ time: performance.now(), camera: snapshot.scene.cameraPosition,
          progress: snapshot.scene.curtain.progress, left: snapshot.scene.curtain.cloth.u,
          right: snapshot.scene.curtain.clothRight.u, leftLeader: snapshot.scene.curtain.cloth.leaderX,
          rightLeader: snapshot.scene.curtain.clothRight.leaderX,
          leftTail: snapshot.scene.curtain.cloth.tailX, rightTail: snapshot.scene.curtain.clothRight.tailX,
          seamGap: snapshot.scene.curtain.seamGap,
          leftDepth: snapshot.scene.curtain.cloth.leaderZ, rightDepth: snapshot.scene.curtain.clothRight.leaderZ,
          ringSpeed: Math.max(snapshot.scene.curtain.cloth.ringSpeed, snapshot.scene.curtain.clothRight.ringSpeed),
          foldDepth: Math.min(snapshot.scene.curtain.cloth.foldDepth, snapshot.scene.curtain.clothRight.foldDepth),
          bottomSway: Math.min(snapshot.scene.curtain.cloth.bottomSway, snapshot.scene.curtain.clothRight.bottomSway), quality: snapshot.scene.quality,
          dofActive: snapshot.scene.post.dofActive,
          sceneOpacity: Number(getComputedStyle(document.querySelector('#scene-host')).opacity),
          firstFrameReady: snapshot.scene.firstFrameReady, lightIntensity: snapshot.scene.light.intensity,
          exposure: snapshot.scene.exposure, hdriReady: snapshot.scene.hdri });
        if (audit.frames.some(frame => frame.sceneOpacity > 0.001 && !frame.firstFrameReady)) audit.premature = true;
        if (snapshot.scene.firstFrameReady && audit.frames.at(-1).sceneOpacity >= 0.999) audit.visibleFrames++;
        if (audit.frames.length >= 2) audit.early = true;
        if (snapshot.scene.curtain.progress > 0.999999 && snapshot.scene.curtain.cloth.u >= 0.999999 && snapshot.scene.curtain.clothRight.u >= 0.999999) {
          audit.complete = true;
          return;
        }
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    const menu = document.getElementById('menu-panel');
    new MutationObserver(() => {
      if (menu.classList.contains('is-visible') && window.__menuRevealAudit.length === 0) {
        window.__menuRevealAudit.push(window.__pianoQA.snapshot().scene.curtain);
      }
    }).observe(menu, { attributes: true, attributeFilter: ['class'] });
  });
  await page.evaluate(() => window.__pianoQA.setQuality('high'));
  await page.locator('#start-button').click();
  await expect.poll(async () => page.evaluate(() => window.__openingMotionAudit.early), { timeout: 10000 }).toBe(true);
  await expect.poll(async () => page.evaluate(() => window.__openingMotionAudit.visibleFrames), { timeout: 10000 }).toBeGreaterThan(0);
  await shot('v2-v5-01a-opening-seam.png');
  await expect.poll(async () => (await state()).scene.curtain.progress).toBeGreaterThan(0.28);
  await shot('v2-v5-01b-opening.png');
  await check('幕布未完成前菜单不出现', async () => {
    expect((await state()).scene.curtain.progress).toBeLessThan(0.8);
    await expect(page.locator('#menu-panel')).not.toBeVisible();
  });
  releaseSamples();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await check('两侧前幕完全收拢后菜单才出现', async () => {
    const audit = await page.evaluate(() => window.__menuRevealAudit[0]);
    expect(audit.progress).toBe(1);
    expect(audit.cloth.u).toBe(1);
    expect(audit.clothRight.u).toBe(1);
    expect(audit.clothRight.tailX).toBeCloseTo(12);
  });
  await check('首帧仅在材质与环境就绪后揭幕且直接使用最终灯光', async () => {
    const audit = await page.evaluate(() => window.__openingMotionAudit);
    expect(audit.premature).toBe(false);
    expect(audit.visibleFrames).toBeGreaterThan(0);
    expect(audit.frames.filter(frame => frame.sceneOpacity > 0.001).every(frame => frame.firstFrameReady && frame.hdriReady)).toBe(true);
    const openingLight = audit.frames.filter(frame => frame.sceneOpacity > 0.001).map(frame => frame.lightIntensity);
    const lightLow = Math.min(...openingLight), lightHigh = Math.max(...openingLight);
    expect(openingLight.every(intensity => intensity > 225 && intensity < 232), JSON.stringify(openingLight)).toBe(true);
    expect((lightHigh - lightLow) / lightLow, JSON.stringify(openingLight)).toBeLessThan(0.025);
  });
  await check('开幕首帧无中心穿模且左右保持错层后撤', async () => {
    const audit = await page.evaluate(() => window.__openingMotionAudit);
    expect(audit.frames[0].seamGap).toBeGreaterThanOrEqual(0.06);
    expect(audit.frames[0].rightDepth - audit.frames[0].leftDepth).toBeCloseTo(0.08);
    expect(audit.frames.every(frame => frame.seamGap >= 0.06)).toBe(true);
    expect(audit.frames.every(frame => frame.leftTail <= -0.03 && frame.rightTail >= 0.03)).toBe(true);
    expect(audit.frames.every(frame => frame.leftLeader <= frame.leftTail && frame.rightLeader >= frame.rightTail)).toBe(true);
    expect(audit.frames.at(-1).leftDepth).toBeCloseTo(2.04);
    expect(audit.frames.at(-1).rightDepth).toBeCloseTo(2.12);
  });
  await check('红幕出现时相机连续且开幕中不切换画质或景深', async () => {
    await expect.poll(async () => page.evaluate(() => window.__openingMotionAudit.complete), { timeout: 5000 }).toBe(true);
    const audit = await page.evaluate(() => window.__openingMotionAudit);
    expect(audit.complete).toBe(true);
    expect(audit.frames.length).toBeGreaterThan(30);
    const quality = audit.frames[0].quality;
    expect(audit.frames.every(frame => frame.quality === quality)).toBe(true);
    expect(audit.frames.every(frame => !frame.dofActive)).toBe(true);
    const steps = audit.frames.slice(1).map((frame, index) => Math.hypot(...frame.camera.map((value, axis) => value - audit.frames[index].camera[axis])));
    expect(Math.max(...steps)).toBeLessThan(0.25);
    expect(steps[0]).toBeLessThan(0.02);
    expect(audit.frames.every((frame, index) => index === 0 || frame.progress >= audit.frames[index - 1].progress)).toBe(true);
    expect(Math.max(...audit.frames.map(frame => frame.ringSpeed))).toBeGreaterThan(0.1);
    const folds = audit.frames.map(frame => frame.foldDepth);
    const sway = audit.frames.map(frame => frame.bottomSway);
    expect(Math.max(...folds) - Math.min(...folds)).toBeGreaterThan(0.005);
    expect(Math.max(...sway) - Math.min(...sway)).toBeGreaterThan(0.002);
    expect(audit.frames.some(frame => Math.abs(frame.leftLeader + frame.rightLeader) > 0.02)).toBe(true);
  });
  await expect.poll(async () => (await state()).scene.curtain.progress, { timeout: 10000 }).toBe(1);
  await expect.poll(async () => (await state()).scene.light.cinematic, { timeout: 5000 }).toBeGreaterThan(0.95);
  await expect.poll(async () => (await state()).scene.post.dofActive, { timeout: 5000 }).toBe(true);
  await expect.poll(async () => (await state()).scene.post.aperture, { timeout: 5000 }).toBeCloseTo(0.0001, 6);
  const homeComposition = await page.evaluate(() => window.__pianoQA.modelComposition());
  const homeStyle = await page.evaluate(() => {
    const layout = document.querySelector('.home-layout');
    const menu = document.querySelector('.menu-column');
    const primary = document.querySelector('.mode-option');
    const secondary = document.querySelector('.mode-option-secondary');
    const title = document.querySelector('#brand-panel');
    const heading = document.querySelector('#brand-panel h1');
    const signature = document.querySelector('.home-signature');
    const menuStyle = getComputedStyle(menu);
    const headingStyle = getComputedStyle(heading);
    const headingEnglish = getComputedStyle(heading, '::after');
    const modeStyle = getComputedStyle(primary.querySelector('.mode-title'));
    const modeEnglish = getComputedStyle(primary.querySelector('.mode-title'), '::after');
    const modeDecoration = getComputedStyle(primary, '::after');
    const signatureRect = signature.getBoundingClientRect();
    return {
      backdrop: menuStyle.backdropFilter,
      background: menuStyle.backgroundColor,
      border: menuStyle.border,
      padding: menuStyle.padding,
      display: getComputedStyle(layout).display,
      direction: getComputedStyle(layout).flexDirection,
      align: getComputedStyle(layout).alignItems,
      layoutGap: getComputedStyle(layout).gap,
      titleGap: menu.getBoundingClientRect().top - title.getBoundingClientRect().bottom,
      line: getComputedStyle(menu, '::before').width,
      gap: getComputedStyle(document.querySelector('.mode-list')).gap,
      primary: parseFloat(modeStyle.fontSize),
      primaryWeight: modeStyle.fontWeight,
      primaryFamily: modeStyle.fontFamily,
      secondary: parseFloat(getComputedStyle(secondary.querySelector('.mode-title')).fontSize),
      modeEnglish: parseFloat(modeEnglish.fontSize),
      modeEnglishColor: modeEnglish.color,
      modeEnglishStyle: modeEnglish.fontStyle,
      title: parseFloat(headingStyle.fontSize),
      titleWeight: headingStyle.fontWeight,
      titleEnglish: parseFloat(headingEnglish.fontSize),
      titleEnglishWeight: headingEnglish.fontWeight,
      titleEnglishSpacing: parseFloat(headingEnglish.letterSpacing),
      modeDecorationContent: modeDecoration.content,
      signatureRight: innerWidth - signatureRect.right,
      signatureTop: signatureRect.top,
      signatureText: signature.textContent.trim(),
      footer: document.querySelector('.menu-footer').textContent.trim(),
    };
  });
  await check('Home 使用给定排版、右侧偏下三分法构图与精确电影参数', async () => {
    expect(homeComposition.ready).toBe(true);
    expect(homeComposition.vertices).toBeGreaterThan(90000);
    expect(homeComposition.centerX).toBeGreaterThan(0.58);
    expect(homeComposition.centerX).toBeLessThan(0.72);
    expect(homeComposition.centerY).toBeGreaterThan(0.52);
    expect(homeComposition.centerY).toBeLessThan(0.65);
    expect(homeComposition.left).toBeGreaterThan(0.3);
    expect(homeComposition.width).toBeGreaterThan(0.45);
    expect(homeComposition.right).toBeLessThan(0.96);
    expect(homeComposition.bottom).toBeLessThan(1.02);
    expect(homeComposition.lensShift).toBeCloseTo(0.18);
    expect(homeComposition.lensShiftY).toBeCloseTo(0.055);
    expect(homeStyle.display).toBe('flex');
    expect(homeStyle.direction).toBe('column');
    expect(homeStyle.align).toBe('flex-start');
    expect(homeStyle.layoutGap).toBe('40px');
    expect(homeStyle.titleGap).toBeCloseTo(40, 0);
    expect(homeStyle.background).toBe('rgba(20, 20, 20, 0.3)');
    expect(homeStyle.backdrop).toContain('blur(10px)');
    expect(homeStyle.border).toContain('rgba(255, 215, 0, 0.15)');
    expect(homeStyle.padding).toBe('40px');
    expect(homeStyle.line).toBe('1px');
    expect(homeStyle.gap).toBe('30px');
    expect(homeStyle.primary).toBe(28);
    expect(homeStyle.primaryWeight).toBe('500');
    expect(homeStyle.primaryFamily).toMatch(/Serif|Songti|SimSun/);
    expect(homeStyle.secondary).toBe(28);
    expect(homeStyle.modeEnglish).toBe(12);
    expect(homeStyle.modeEnglishColor).toBe('rgba(255, 255, 255, 0.6)');
    expect(homeStyle.modeEnglishStyle).toBe('italic');
    expect(homeStyle.title).toBe(36);
    expect(homeStyle.titleWeight).toBe('600');
    expect(homeStyle.titleEnglish).toBe(14);
    expect(homeStyle.titleEnglishWeight).toBe('400');
    expect(homeStyle.titleEnglishSpacing).toBeCloseTo(2.8, 1);
    expect(homeStyle.modeDecorationContent).toBe('none');
    expect(homeStyle.signatureRight).toBeCloseTo(72, 0);
    expect(homeStyle.signatureTop).toBeCloseTo(100, 0);
    expect(homeStyle.signatureText).toContain('V0.1.0');
    expect(homeStyle.footer).toContain('V0.1.0');
    const snapshot = (await state()).scene;
    expect(snapshot.light.angle).toBeCloseTo(Math.PI / 6);
    expect(snapshot.firstFrameReady).toBe(true);
    expect(snapshot.light.intensity).toBeGreaterThan(200);
    expect(snapshot.light.intensity).toBeLessThan(232);
    expect(snapshot.light.penumbra).toBe(1);
    expect(snapshot.light.rimLeftPosition[0]).toBeLessThan(0);
    expect(snapshot.light.rimRightPosition[0]).toBeGreaterThan(0);
    expect(snapshot.light.rimLeftPosition[1]).toBe(8);
    expect(snapshot.light.rimRightPosition[1]).toBe(8);
    expect(snapshot.light.rimRightColor).toBe('#9db9dc');
    expect(snapshot.light.fillLeftPosition[1]).toBeLessThan(2);
    expect(snapshot.light.fillRightPosition[1]).toBeLessThan(2);
    expect(snapshot.light.bouncePosition[1]).toBeLessThan(0.3);
    expect(snapshot.light.bounceColor).toBe('#ffd39a');
    expect(snapshot.light.shadowCasters).toBe(1);
    expect(snapshot.light.auxiliaryShadowCasters).toBe(0);
    expect(snapshot.light.ambientIntensity).toBeLessThan(0.03);
    expect(snapshot.post.aoBlendIntensity).toBeGreaterThan(0.65);
    expect(snapshot.post.volumetricStrength).toBeLessThan(1);
    expect(snapshot.post.volumetricDensity).toBe(0.5);
    expect(snapshot.post.bloomThreshold).toBe(1.35);
    expect(snapshot.post.bloomStrength).toBeLessThan(0.018);
    expect(snapshot.post.contrast).toBe(1.12);
    expect(snapshot.exposure).toBeCloseTo(0.65, 2);
    expect(snapshot.fog).toEqual({ color: '#080506', density: 0.006 });
    expect(snapshot.post.focusDistance).toBeGreaterThan(10);
    expect(snapshot.post.aperture).toBeCloseTo(0.0001, 6);
    expect(snapshot.post.maxBlur).toBeCloseTo(0.0024);
  });
  await page.waitForTimeout(500);
  await shot('home-cinematic-desktop.png');
  await check('影棚灯组与本地 HDRI 形成柔和高光和分层暗部', async () => {
    await expect.poll(async () => (await state()).scene.hdri, { timeout: 15000 }).toBe(true);
    const snapshot = (await state()).scene;
    expect(snapshot.light.rimLeftIntensity).toBeGreaterThan(snapshot.light.fillLeftIntensity);
    expect(snapshot.light.rimRightIntensity).toBeGreaterThan(snapshot.light.fillRightIntensity);
    expect(snapshot.light.fillLeftIntensity).toBeGreaterThan(0);
    expect(snapshot.light.fillRightIntensity).toBeGreaterThan(0);
    expect(snapshot.light.bounceIntensity).toBeGreaterThan(0);
    expect(snapshot.light.bounceIntensity).toBeLessThan(snapshot.light.fillLeftIntensity);
    expect(snapshot.light.auxiliaryShadowCasters).toBe(0);
    expect(snapshot.environmentIntensity).toBeGreaterThan(0.16);
    expect(snapshot.environmentIntensity).toBeLessThan(0.2);
    await shot('studio-lighting-home.png');
  });
  const menuUnits = await textUnits();
  await check('菜单辅助信息与独立切换器标签完整且文字单元数量受控', async () => {
    expect(menuUnits.slice(0, 6)).toEqual(['钢琴舞台', '自由弹奏', '识谱听曲', 'A QUIET MOMENT · V0.1.0', 'V0.1.0 · LOCAL EDITION', '使用说明']);
    expect(menuUnits.slice(-3)).toEqual(['Sunset', 'Cyber', 'Hall']);
    expect(menuUnits.length).toBeLessThanOrEqual(10);
  });
  const particleStart = (await state()).scene.atmosphere.time;
  await page.waitForTimeout(650);
  await check('剧院背景位于环绕之外且微光粒子持续缓慢上浮', async () => {
    expect((await state()).scene.curtain.environment).toEqual({ walls: 5, backZ: -14.5, sideX: 12.8 });
    expect((await state()).scene.atmosphere.time - particleStart).toBeGreaterThan(0.5);
    expect((await state()).scene.atmosphere).toMatchObject({ count: 64, visible: true, rising: true, blending: 'additive' });
    await expect(page.locator('#mode-free')).toBeVisible();
    await expect(page.locator('#mode-score')).toBeVisible();
  });

  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud')).toHaveClass(/is-visible/);
  await expect.poll(async () => (await state()).transition.busy, { timeout: 15000 }).toBe(false);
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await page.waitForTimeout(650);
  await check('演奏画面移除菜单左右不对称遮罩', async () => {
    await expect(page.locator('body')).toHaveAttribute('data-flow', 'room');
    await expect.poll(async () => page.locator('.stage-shade').evaluate(element => getComputedStyle(element).backgroundImage))
      .not.toContain('linear-gradient(90deg');
  });
  await check('演奏 3D 机位抬高拉远，看向琴键中后部', async () => {
    const camera = (await state()).scene.cameraPosition;
    expect(camera[0]).toBeCloseTo(0.27);
    expect(camera[1]).toBeCloseTo(3.3);
    expect(camera[2]).toBeCloseTo(4.4);
    expect((await state()).scene.cameraTarget).toEqual([0.27, 1.25, 0.28]);
    expect((await state()).scene.lensShift).toBeLessThan(0.001);
    expect((await state()).scene.light.cinematic).toBeLessThan(0.01);
    expect((await state()).scene.post.dofActive).toBe(false);
  });
  await expect(page.locator('#onboarding-play')).toBeVisible();
  await page.keyboard.down('KeyQ');
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyE');
  await page.waitForTimeout(220);
  await shot('v2-v5-03-play.png');
  await page.keyboard.up('KeyQ');
  await page.keyboard.up('KeyW');
  await page.keyboard.up('KeyE');
  await check('首次引导在首次按键后隐藏并写入本地记录', async () => {
    await expect(page.locator('#onboarding-play')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('piano.onboardingSeen'))).toBe('1');
  });

  await page.waitForTimeout(3800);
  await check('HUD 三秒后淡出到 0.15，琴键不唤醒', async () => {
    expect(await page.locator('#play-hud').evaluate(element => getComputedStyle(element).opacity)).toBe('0.15');
    await page.keyboard.press('KeyQ');
    await expect(page.locator('#play-hud')).not.toHaveClass(/is-visible/);
  });
  await page.mouse.move(700, 500);
  await check('鼠标移动恢复 HUD', async () => expect(page.locator('#play-hud')).toHaveClass(/is-visible/));
  await page.keyboard.press('Escape');
  await check('Esc 恢复 HUD 并清理音符', async () => {
    await expect(page.locator('#play-hud')).toHaveClass(/is-visible/);
    expect((await state()).input.active).toEqual([]);
  });
  await page.keyboard.press('ArrowRight');
  await check('八度范围仅短暂显示', async () => {
    await expect(page.locator('#play-hud')).toHaveClass(/octave-changing/);
    await page.waitForTimeout(2200);
    await expect(page.locator('#play-hud')).not.toHaveClass(/octave-changing/);
  });
  await page.waitForTimeout(1500);
  const playUnits = await textUnits();
  await check('演奏空闲画面文字不超过八个主界面单元并保留独立切换器标签', async () => {
    expect(playUnits.slice(-3)).toEqual(['Sunset', 'Cyber', 'Hall']);
    expect(playUnits.length).toBeLessThanOrEqual(11);
  });

  const quality = {};
  for (const tier of ['high', 'medium', 'low']) {
    await page.evaluate(value => window.__pianoQA.setQuality(value), tier);
    await page.waitForTimeout(350);
    const snapshot = (await state()).scene;
    quality[tier] = {
      quality: snapshot.quality, floorReflection: snapshot.floorReflection, floorReflectionOpacity: snapshot.floorReflectionOpacity,
      motes: snapshot.atmosphere.count, beamVisible: snapshot.light.beamVisible,
      lightRimLeft: snapshot.light.rimLeftIntensity, lightRimRight: snapshot.light.rimRightIntensity,
      lightFillLeft: snapshot.light.fillLeftIntensity, lightFillRight: snapshot.light.fillRightIntensity,
      lightBounce: snapshot.light.bounceIntensity, shadowCasters: snapshot.light.shadowCasters,
      auxiliaryShadowCasters: snapshot.light.auxiliaryShadowCasters,
      motesVisible: snapshot.atmosphere.visible, motesRising: snapshot.atmosphere.rising,
      motesBlending: snapshot.atmosphere.blending,
      shadows: snapshot.shadowEnabled, post: snapshot.post,
    };
  }
  await check('三档画质特性符合分档', async () => {
    expect(quality.high.floorReflection).toBe(true);
    expect(quality.high.floorReflectionOpacity).toBe(0.085);
    expect(quality.medium.floorReflection).toBe(true);
    expect(quality.medium.floorReflectionOpacity).toBeCloseTo(0.085 * 0.75);
    expect(quality.low.floorReflection).toBe(false);
    expect(quality.high.motes).toBe(64);
    expect(quality.medium.motes).toBe(32);
    expect(quality.low.motes).toBe(16);
    expect(quality.high.motesVisible && quality.medium.motesVisible && quality.low.motesVisible).toBe(true);
    expect(quality.high.motesRising && quality.medium.motesRising && quality.low.motesRising).toBe(true);
    expect(quality.high.motesBlending && quality.medium.motesBlending && quality.low.motesBlending).toBe('additive');
    expect(quality.low.beamVisible).toBe(true);
    expect(quality.low.shadows).toBe(false);
    expect(quality.high.post.dof).toBe(true);
    expect(quality.medium.post.dof).toBe(false);
    expect(quality.low.post.dof).toBe(false);
    expect(quality.high.post.godraysActive).toBe(true);
    expect(quality.medium.post.godraysActive).toBe(true);
    expect(quality.low.post.godraysActive).toBe(false);
    expect(quality.high.lightRimLeft).toBeGreaterThan(0);
    expect(quality.high.lightRimRight).toBeGreaterThan(quality.high.lightRimLeft);
    expect(quality.high.lightFillLeft).toBeGreaterThan(0);
    expect(quality.high.lightFillRight).toBeGreaterThan(0);
    expect(quality.high.lightBounce).toBeGreaterThan(0);
    expect(quality.high.lightBounce).toBeLessThan(quality.high.lightFillLeft);
    expect(quality.low.lightFillLeft).toBeLessThan(quality.high.lightFillLeft);
    expect(quality.low.lightFillRight).toBeLessThan(quality.high.lightFillRight);
    expect(quality.low.lightBounce).toBeLessThan(quality.high.lightBounce);
    expect(quality.high.shadowCasters).toBe(1);
    expect(quality.medium.shadowCasters).toBe(1);
    expect(quality.low.shadowCasters).toBe(0);
    expect(quality.high.auxiliaryShadowCasters).toBe(0);
    expect(quality.medium.auxiliaryShadowCasters).toBe(0);
    expect(quality.low.auxiliaryShadowCasters).toBe(0);
  });

  const latency = {};
  for (const tier of ['high', 'low']) {
    await page.evaluate(value => window.__pianoQA.setQuality(value), tier);
    await page.waitForTimeout(400);
    const samples = await latencyTrials();
    latency[tier] = { samples, medianMs: median(samples) };
  }
  await check('高低画质均可完成键盘到音频攻击测量', async () => {
    expect(latency.high.samples).toHaveLength(8);
    expect(latency.low.samples).toHaveLength(8);
    expect(latency.high.medianMs).toBeLessThan(2000);
    expect(latency.low.medianMs).toBeLessThan(2000);
  });

  await page.evaluate(() => { window.__pianoQA.setQuality('high'); window.__pianoQA.setCamera('play'); });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: fileURLToPath(new URL('v2-v5-04-floor.png', out)), clip: { x: 0, y: 540, width: 1440, height: 460 } });
  await page.screenshot({ path: fileURLToPath(new URL('v2-v5-05-lacquer.png', out)), clip: { x: 210, y: 70, width: 1020, height: 520 } });
  await check('正常视觉流程无控制台错误', async () => expect(errors).toEqual([]));

  const lowContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const lowPage = await lowContext.newPage();
  const lowErrors = [];
  lowPage.on('pageerror', error => lowErrors.push(error.message));
  lowPage.on('console', message => { if (message.type() === 'error') lowErrors.push(message.text()); });
  try {
    await lowPage.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
    await expect(lowPage.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await lowPage.evaluate(() => window.__pianoQA.setQuality('low'));
    await lowPage.locator('#start-button').click();
    await expect.poll(async () => lowPage.evaluate(() => window.__pianoQA.snapshot().scene.curtain.progress), { timeout: 15000 }).toBeGreaterThan(0.005);
    const lowEarly = await lowPage.evaluate(() => window.__pianoQA.snapshot().scene.curtain);
    await lowPage.screenshot({ path: fileURLToPath(new URL('v2-v5-01c-opening-low-early.png', out)), fullPage: true });
    await expect.poll(async () => lowPage.evaluate(() => window.__pianoQA.snapshot().scene.curtain.progress), { timeout: 15000 }).toBeGreaterThan(0.3);
    const lowFirst = await lowPage.evaluate(() => window.__pianoQA.snapshot().scene.curtain);
    await lowPage.screenshot({ path: fileURLToPath(new URL('v2-v5-01c-opening-low-a.png', out)), fullPage: true });
    await expect.poll(async () => lowPage.evaluate(() => window.__pianoQA.snapshot().scene.curtain.progress), { timeout: 15000 }).toBeGreaterThan(0.55);
    const lowSecond = await lowPage.evaluate(() => window.__pianoQA.snapshot().scene.curtain);
    await lowPage.screenshot({ path: fileURLToPath(new URL('v2-v5-01c-opening-low-b.png', out)), fullPage: true });
    await expect(lowPage.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    const lowFinal = await lowPage.evaluate(() => window.__pianoQA.snapshot().scene.curtain);
    await check('低档着色器开幕保持弹性中间态并完全收拢，无控制台错误', async () => {
      expect(lowEarly.cloth.simulate).toBe(false);
      expect(lowEarly.seamGap).toBeGreaterThanOrEqual(0.06);
      expect(lowEarly.clothRight.leaderZ - lowEarly.cloth.leaderZ).toBeGreaterThanOrEqual(0.08);
      expect(lowFirst.cloth.simulate).toBe(false);
      expect(lowSecond.cloth.simulate).toBe(false);
      expect(lowSecond.progress).toBeGreaterThan(lowFirst.progress);
      expect(lowFinal.cloth.tailX).toBeCloseTo(-12);
      expect(lowFinal.clothRight.tailX).toBeCloseTo(12);
      expect(lowErrors).toEqual([]);
    });
  } finally { await lowContext.close(); }

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobileContext.newPage();
  const mobileErrors = [];
  mobilePage.on('pageerror', error => mobileErrors.push(error.message));
  mobilePage.on('console', message => { if (message.type() === 'error') mobileErrors.push(message.text()); });
  try {
    await mobilePage.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
    await expect(mobilePage.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await mobilePage.locator('#start-button').click();
    await expect(mobilePage.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    await mobilePage.waitForTimeout(1200);
    await mobilePage.screenshot({ path: fileURLToPath(new URL('home-cinematic-mobile.png', out)), fullPage: true });
    await check('窄屏剧院背景不遮挡菜单文字与模式按钮', async () => {
      await expect(mobilePage.locator('#mode-free')).toBeVisible();
      await expect(mobilePage.locator('#mode-score')).toBeVisible();
      expect(await mobilePage.evaluate(() => window.__pianoQA.modelComposition().lensShift)).toBeCloseTo(0.04);
      expect(await mobilePage.evaluate(() => window.__pianoQA.modelComposition().lensShiftY)).toBeCloseTo(0);
      expect(await mobilePage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(mobileErrors).toEqual([]);
    });
    await mobilePage.locator('#mode-free').click();
    await expect(mobilePage.locator('#play-hud')).toHaveClass(/is-visible/);
  } finally { await mobileContext.close(); }

  let tabletLayout;
  const tabletContext = await browser.newContext({ viewport: { width: 860, height: 800 }, reducedMotion: 'reduce' });
  const tabletPage = await tabletContext.newPage();
  const tabletErrors = [];
  tabletPage.on('pageerror', error => tabletErrors.push(error.message));
  tabletPage.on('console', message => { if (message.type() === 'error') tabletErrors.push(message.text()); });
  try {
    await tabletPage.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'domcontentloaded' });
    await expect(tabletPage.locator('#start-button')).toBeVisible({ timeout: 60000 });
    await tabletPage.locator('#start-button').click();
    await expect(tabletPage.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
    tabletLayout = await tabletPage.evaluate(() => {
      const title = document.querySelector('#brand-panel').getBoundingClientRect();
      const menu = document.querySelector('.menu-column').getBoundingClientRect();
      return { gap: menu.top - title.bottom, overflow: document.documentElement.scrollWidth - innerWidth,
        lensShift: window.__pianoQA.modelComposition().lensShift, lensShiftY: window.__pianoQA.modelComposition().lensShiftY };
    });
    await check('860px 窄屏标题与菜单不重叠且镜头偏移连续降档', async () => {
      expect(tabletLayout.gap).toBeCloseTo(40, 0);
      expect(tabletLayout.overflow).toBe(0);
      expect(tabletLayout.lensShift).toBeCloseTo(0.1);
      expect(tabletLayout.lensShiftY).toBeCloseTo(0.03);
      expect(tabletErrors).toEqual([]);
    });
  } finally { await tabletContext.close(); }

  const result = {
    date: '2026-11-26', passed: true, checks, errors, warnings,
    screenshots: ['v2-v5-01-loading.png', 'v2-v5-01a-opening-seam.png', 'v2-v5-01b-opening.png', 'v2-v5-01c-opening-low-early.png', 'v2-v5-01c-opening-low-a.png', 'v2-v5-01c-opening-low-b.png', 'home-cinematic-desktop.png', 'v2-v5-03-play.png', 'v2-v5-04-floor.png', 'v2-v5-05-lacquer.png', 'home-cinematic-mobile.png'],
    textUnits: { menu: menuUnits, playIdle: playUnits }, quality, latency, homeComposition, homeStyle, tabletLayout,
    environment: { browser: 'Headless Chromium', viewport: '1440x1000', renderer: 'headless WebGL' },
    untested: ['真实扬声器听感', '实体键盘端到端延迟', 'Safari', 'Firefox', 'Edge', '实体 iOS/Android 多点触控', '独立显卡 1080p 60fps', '集成显卡或 M1 45fps', '低端真实设备 30fps'],
  };
  await writeFile(fileURLToPath(new URL('visual-qa-results.json', out)), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ passed: true, checks: checks.length, errors, warnings, quality, latency }, null, 2));
} finally {
  await browser.close();
}
