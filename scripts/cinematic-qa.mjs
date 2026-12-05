import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [], warnings = [], requests = [], checks = [], shots = [], benchAudits = [];
let directorMessages = 0;
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.type() === 'warning') warnings.push(message.text());
  if (message.text().includes('[Cinematic Director]')) directorMessages++;
});
page.on('request', request => requests.push(request.url()));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const cinematic = async () => (await state()).scene.cinematic;
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const shot = name => page.screenshot({ path: fileURLToPath(new URL(name, out)), fullPage: true });
const frames = (count = 30) => page.evaluate(n => new Promise(resolve => {
  let i = 0;
  const frame = () => { if (++i >= n) resolve(); else requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}), count);
const setRange = async (id, value) => page.locator(`#${id}`).evaluate((element, next) => {
  element.value = String(next);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const expectVector = (actual, expected) => expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, 5));
const seek = async seconds => {
  await page.evaluate(value => window.__pianoQA.seekCinematic(value), seconds);
  await frames(3);
};
const openSettings = async () => {
  await page.locator('#more-toggle').click();
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
};
const enterRoom = async mode => {
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await page.locator(`#mode-${mode}`).click();
};
const enterDemo = async () => {
  await page.locator('.song-entry').filter({ hasText: '发如雪' }).click();
  await expect(page.locator('#score-study')).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => (await state()).player.state, { timeout: 15000 }).toBe('playing');
};
const presets = [
  { id: 'stage-high-establish', group: 1, cut: 0, sample: 4.5, duration: 9, framing: '远景', eye: [6.4, 5.8, 8.6], target: [0, 1.35, -1] },
  { id: 'stage-side-pan', group: 1, cut: 9, sample: 10.75, duration: 3.5, framing: '中景', eye: [5.9, 2.75, 2.8], target: [0, 1.65, -0.25] },
  { id: 'keys-macro-push', group: 2, cut: 12.6, sample: 13.95, duration: 3, framing: '特写', eye: [0.92, 2.18, 1.6], target: [0.72, 1.78, 0.3] },
  { id: 'strings-mechanical-pan', group: 2, cut: 15.6, sample: 18.6, duration: 6, framing: '特写', eye: [1.9, 3.15, -0.65], target: [0, 2.05, -1.45] },
  { id: 'player-three-quarter-pull', group: 2, cut: 21.6, sample: 23.6, duration: 4, framing: '中景', eye: [3.7, 2.65, 3.15], target: [0, 1.8, 0.1] },
  { id: 'stage-low-flight', group: 3, cut: 25.7, sample: 30.7, duration: 10, framing: '贴地全景', eye: [0.15, 0.58, 10.8], target: [0, 1.35, -0.9] },
  { id: 'stage-left-orbit', group: 3, cut: 35.7, sample: 39.2, duration: 7, framing: '中景', eye: [-3.5355339059327378, 2.7, 3.5355339059327378], target: [0, 1.72, 0] },
  { id: 'keys-rear-push', group: 3, cut: 42.7, sample: 44.7, duration: 4, framing: '中景', eye: [0.1, 3.55, -4.8], target: [0.1, 1.72, 0.3] },
  { id: 'stage-right-drift', group: 4, cut: 46.8, sample: 50.8, duration: 8, framing: '全景', eye: [5.4, 3.1, 4.9], target: [0, 1.55, -0.55] },
  { id: 'stage-high-breath', group: 4, cut: 54.8, sample: 56.18888888888889, duration: 10, framing: '远景', eye: [0.18, 9.5, 5], target: [0.1, 1.35, -0.8] },
];

const dofSettings = [
  { focusDistance: 12.366, aperture: 0.00002, maxBlur: 0.001 },
  { focusDistance: 6.136, aperture: 0.0016, maxBlur: 0.006 },
  { focusDistance: 1.429, aperture: 0.008, maxBlur: 0.012 },
  { focusDistance: 2.326, aperture: 0.0025, maxBlur: 0.006 },
  { focusDistance: 5.153, aperture: 0.002, maxBlur: 0.007 },
  { focusDistance: 11.727, aperture: 0.00004, maxBlur: 0.001 },
  { focusDistance: 4.415, aperture: 0.0016, maxBlur: 0.005 },
  { focusDistance: 5.418, aperture: 0.0055, maxBlur: 0.01 },
  { focusDistance: 7.827, aperture: 0.0014, maxBlur: 0.005 },
  { focusDistance: 9.708, aperture: 0.0006, maxBlur: 0.0035 },
];
presets.forEach((preset, index) => { preset.dof = dofSettings[index]; });

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await enterRoom('free');
  await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
  await check('电影运镜默认开启，设置无辅助说明且保留 44px 触控宽度', async () => {
    await openSettings();
    await expect(page.locator('#cinematic-camera-toggle')).toBeChecked();
    await expect(page.locator('#cinematic-camera-toggle')).toHaveAttribute('aria-label', /电影运镜 \/ Cinematic camera/);
    await expect(page.locator('label[for="cinematic-camera-toggle"] [data-en]')).toHaveAttribute('data-en', 'Cinematic Camera');
    await expect(page.locator('#settings-dialog .settings-note')).toHaveCount(0);
    const width = await page.locator('#cinematic-camera-toggle').evaluate(element => element.getBoundingClientRect().width);
    expect(width).toBeGreaterThanOrEqual(44);
    await shot('director-01-setting.png');
    await page.locator('#settings-close').click();
  });
  await check('自由弹奏保持手动，自定义相机可保存且不被导播覆盖', async () => {
    expect((await cinematic()).active).toBe(false);
    await page.locator('#camera-toggle').click();
    await setRange('camera-x', 0.62); await setRange('camera-y', 2.72); await setRange('camera-z', 4.15);
    await setRange('camera-target-x', 0.38); await setRange('camera-target-y', 2.02); await setRange('camera-target-z', 0.34);
    const before = (await state()).scene;
    expect(before.customCamera).toBe(true);
    expect(before.cinematic.active).toBe(false);
    expectVector(before.cameraPosition, [0.62, 2.72, 4.15]);
    expectVector(before.cameraTarget, [0.38, 2.02, 0.34]);
    await page.locator('#camera-close').click();
  });
  const storedCamera = await page.evaluate(() => localStorage.getItem('piano.camera.play.v1'));

  await page.locator('#return-menu').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 15000 });
  await page.locator('#mode-score').click();
  await expect(page.locator('#score-library')).toBeVisible({ timeout: 15000 });
  await enterDemo();
  await expect.poll(async () => (await cinematic()).active, { timeout: 15000 }).toBe(true);
  await page.evaluate(() => window.__pianoQA.setQuality('high'));
  await frames(3);
  await page.locator('#play-toggle').click();
  await expect.poll(async () => (await cinematic()).paused).toBe(true);
  await page.locator('#score-fold-toggle').click();
  await expect(page.locator('#score-panel')).toBeHidden();

  await check('示范播放启用单相机十镜导播并打印全部坐标', async () => {
    expect((await state()).scene.cameraType).toBe('perspective');
    expect((await cinematic()).cameraCount).toBe(1);
    expect((await state()).cinematic.enabled).toBe(true);
    await expect(page.locator('.scene-key-labels')).toBeHidden();
    await expect(page.locator('#cinematic-debug')).toBeVisible();
    await expect(page.locator('#cinematic-debug')).toHaveText(/^G[1-4] \/ S(?:10|[1-9])$/);
    expect(directorMessages).toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => localStorage.getItem('piano.camera.play.v1'))).toBe(storedCamera);
  });

  for (const [index, preset] of presets.entries()) {
    await check(`G${preset.group} / S${index + 1} ${preset.id} 坐标、朝向与构图`, async () => {
      await seek(preset.cut);
      const value = await cinematic();
      expect(value).toMatchObject({ active: true, paused: true, phase: 'hold', shot: index, group: preset.group, shotId: preset.id, blackout: false, cameraCount: 1 });
      expectVector(value.eye, preset.eye);
      expectVector(value.target, preset.target);
      const cutPost = (await state()).scene.post;
      expect(cutPost).toMatchObject({ quality: 'high', dofActive: true });
      expect(cutPost.focusDistance).toBeCloseTo(preset.dof.focusDistance, 6);
      expect(cutPost.aperture).toBeCloseTo(preset.dof.aperture, 6);
      expect(cutPost.maxBlur).toBeCloseTo(preset.dof.maxBlur, 6);
      expect(cutPost.motionBlur).toBe(index === 8 ? 2.2 : 0);
      expect(cutPost.motionBlurActive).toBe(index === 8);
      await expect(page.locator('#cinematic-debug')).toHaveText(`G${preset.group} / S${index + 1}`);
      const composition = await page.evaluate(() => window.__pianoQA.modelComposition());
      expect(composition.ready).toBe(true);
      expect(composition.width).toBeGreaterThan(0);
      expect(composition.height).toBeGreaterThan(0);
      expect(composition.vertices).toBeGreaterThan(100);
      await seek(preset.sample);
      const sampled = await cinematic();
      const sampledPost = (await state()).scene.post;
      expect(sampledPost.focusDistance).toBeCloseTo(sampled.dof.focusDistance, 6);
      expect(sampledPost.aperture).toBeCloseTo(sampled.dof.aperture, 6);
      expect(sampledPost.maxBlur).toBeCloseTo(sampled.dof.maxBlur, 6);
      expect(sampledPost.motionBlur).toBe(sampled.motionBlur);
      expect(sampledPost.motionBlurActive).toBe(index === 8);
      const sampledComposition = await page.evaluate(() => window.__pianoQA.modelComposition());
      expect(sampledComposition.width).toBeGreaterThan(0);
      expect(sampledComposition.height).toBeGreaterThan(0);
      const file = `director-${String(index + 2).padStart(2, '0')}-${preset.id}.png`;
      await shot(file);
      shots.push({ shot: index + 1, group: preset.group, id: preset.id, cut: preset.cut, sample: preset.sample,
        duration: preset.duration, framing: preset.framing, file,
        eye: preset.eye, target: preset.target, sampledEye: sampled.eye, sampledTarget: sampled.target,
        sampledFov: sampled.fov, cutDof: preset.dof, sampledDof: sampled.dof,
        post: { quality: sampledPost.quality, dofActive: sampledPost.dofActive, focusDistance: sampledPost.focusDistance, aperture: sampledPost.aperture, maxBlur: sampledPost.maxBlur, motionBlur: sampledPost.motionBlur, motionBlurActive: sampledPost.motionBlurActive },
        composition: sampledComposition });
    });
  }

  await check('琴凳不进入十镜相机路径且不遮挡可见琴键，古典与赛博变体分别验证', async () => {
    for (const theme of ['classical', 'cyberpunk']) {
      await page.evaluate(value => window.__pianoQA.setSceneTheme(value), theme);
      await expect.poll(async () => (await state()).scene.theme.transitioning, { timeout: 6000 }).toBe(false);
      for (const [index, preset] of presets.entries()) {
        for (const time of [preset.cut, preset.sample]) {
          await seek(time);
          const scene = (await state()).scene;
          expect(scene.chairVisible).toBe(false);
          expect(scene.bench).toMatchObject({ activeVariant: theme, cyberpunkBlend: theme === 'cyberpunk' ? 1 : 0,
            castShadow: true, receiveShadow: true, narrowerThanKeyboard: true });
          expect(scene.bench.heightCm).toBeCloseTo(46.1, 1);
          expect(scene.bench.keyboardGapCm).toBeCloseTo(13.3, 1);
          const clearance = await page.evaluate(() => window.__pianoQA.benchClearance());
          expect(clearance.ready).toBe(true);
          expect(clearance.blockedKeys, `${theme} shot ${index + 1} @ ${time}`).toEqual([]);
          const insideBench = clearance.eye.every((value, axis) => value >= scene.bench.bounds.min[axis] && value <= scene.bench.bounds.max[axis]);
          expect(insideBench, `${theme} shot ${index + 1} camera inside bench`).toBe(false);
          benchAudits.push({ theme, shot: index + 1, id: preset.id, time, eye: clearance.eye,
            sampledKeys: clearance.sampledKeys, blockedKeys: clearance.blockedKeys.length,
            screenHits: clearance.screenHits.filter(hit => hit.object).length });
        }
        if (theme === 'cyberpunk' && [0, 2, 5, 9].includes(index)) {
          await seek(preset.sample);
          const file = `bench-cyberpunk-shot-${index + 1}.png`;
          await shot(file);
          shots.push({ shot: index + 1, group: preset.group, id: `${preset.id}-cyberpunk-bench`, file });
        }
      }
    }
    expect(benchAudits).toHaveLength(40);
    await page.evaluate(() => window.__pianoQA.setSceneTheme('classical'));
    await expect.poll(async () => (await state()).scene.theme.transitioning, { timeout: 6000 }).toBe(false);
  });

  await check('夕阳花海第六镜贴地飞行，键盘与钢琴轮廓保持可见', async () => {
    await page.evaluate(() => window.__pianoQA.setSceneTheme('sunset'));
    await expect.poll(async () => (await state()).scene.theme.transitioning, { timeout: 6000 }).toBe(false);
    await seek(30.7);
    const scene = await state();
    expect(scene.scene.meadow.visible).toBe(true);
    expect(scene.scene.meadow.quality).toBe('high');
    expect(scene.scene.chairVisible).toBe(false);
    const composition = await page.evaluate(() => window.__pianoQA.modelComposition());
    expect(composition.width).toBeGreaterThan(0);
    expect(composition.height).toBeGreaterThan(0);
    await shot('meadow-05-sunset-low-flight.png');
    shots.push({ shot: 6, group: 3, id: 'stage-low-flight-sunset-meadow', time: 30.7, file: 'meadow-05-sunset-low-flight.png', composition });
    await page.evaluate(() => window.__pianoQA.setSceneTheme('classical'));
    await expect.poll(async () => (await state()).scene.theme.transitioning, { timeout: 6000 }).toBe(false);
  });

  await check('第四镜从开放侧上方进入琴弦区，全程不穿木体且近裁剪面保留细节', async () => {
    const samples = [];
    for (const time of [15.6, 16.2, 16.8, 17.4, 18, 18.6, 19.2, 19.8, 20.4, 21]) {
      await seek(time);
      const clearance = await page.evaluate(() => window.__pianoQA.cinematicClearance());
      expect(clearance.cameraNear).toBeLessThanOrEqual(0.02);
      const distances = clearance.hits.map(hit => hit.distance).filter(distance => distance !== null);
      expect(Math.min(...distances)).toBeGreaterThan(0.2);
      expect(clearance.hits.find(hit => hit.x === 0 && hit.y === 0).distance).toBeGreaterThan(0.8);
      samples.push({ time, eye: clearance.eye, center: clearance.hits.find(hit => hit.x === 0 && hit.y === 0), minimumDistance: Math.min(...distances) });
      if ([15.6, 18, 20.4].includes(time)) {
        const file = `director-path-shot4-${time.toFixed(1)}.png`;
        await shot(file);
        shots.push({ shot: 4, id: 'strings-mechanical-pan', time, file, clearance });
      }
    }
    expect(samples.at(-1).eye[0]).toBeCloseTo(0.55, 5);
    expect(samples.at(-1).eye[1]).toBeCloseTo(2.8, 5);
    expect(samples.at(-1).eye[2]).toBeCloseTo(-0.25, 5);
    await seek(21.6);
    for (const time of [21.6, 23.4, 25.2]) {
      await seek(time);
      const clearance = await page.evaluate(() => window.__pianoQA.cinematicClearance());
      expect(clearance.hits.find(hit => hit.x === 0 && hit.y === 0).distance).toBeGreaterThan(4);
    }
  });

  await check('景深强弱有明确层次，第二镜与第五镜完成真实焦点转移', async () => {
    await seek(4.5);
    const establish = (await state()).scene.post;
    await seek(30.7);
    const wide = (await state()).scene.post;
    await seek(13.95);
    const macro = (await state()).scene.post;
    expect(establish.aperture).toBeLessThan(0.0001);
    expect(wide.aperture).toBeLessThan(0.0001);
    expect(macro.aperture).toBeCloseTo(0.008, 6);
    expect(macro.maxBlur).toBeCloseTo(0.012, 6);
    expect(macro.aperture).toBeGreaterThan(establish.aperture * 100);
    await seek(10.5);
    expect((await cinematic()).dof.focusDistance).toBeCloseTo((6.136 + 5.774) / 2, 5);
    await seek(12);
    expect((await cinematic()).dof.focusDistance).toBeCloseTo(5.774, 5);
    await seek(23.4);
    expect((await cinematic()).dof.focusDistance).toBeCloseTo((5.153 + 5.853) / 2, 5);
    await seek(25.2);
    expect((await cinematic()).dof.focusDistance).toBeCloseTo(5.853, 5);
  });

  await check('景深与运动模糊仅在高档启用，切回高档后恢复当前镜参数', async () => {
    await seek(50.8);
    await page.evaluate(() => window.__pianoQA.setQuality('medium'));
    await frames(3);
    expect((await state()).scene.post).toMatchObject({ quality: 'medium', dofActive: false, aperture: 0, motionBlurActive: false });
    await page.evaluate(() => window.__pianoQA.setQuality('low'));
    await frames(3);
    expect((await state()).scene.post).toMatchObject({ quality: 'low', dofActive: false, aperture: 0, motionBlurActive: false });
    await page.evaluate(() => window.__pianoQA.setQuality('high'));
    await frames(3);
    const post = (await state()).scene.post;
    expect(post).toMatchObject({ quality: 'high', dofActive: true, motionBlurActive: true });
    expect(post.aperture).toBeCloseTo((await cinematic()).dof.aperture, 6);
    expect(post.focusDistance).toBeCloseTo((await cinematic()).dof.focusDistance, 6);
    expect(post.motionBlur).toBeCloseTo((await cinematic()).motionBlur, 6);
  });

  await check('第九镜播放时启用速度相关运动模糊，暂停后时间线仍冻结', async () => {
    await page.locator('#score-fold-toggle').click();
    await expect(page.locator('#score-panel')).toBeVisible();
    await seek(48.8);
    await page.locator('#play-toggle').click();
    await expect.poll(async () => (await cinematic()).paused).toBe(false);
    await page.locator('#score-fold-toggle').click();
    await expect(page.locator('#score-panel')).toBeHidden();
    await page.waitForTimeout(280);
    const moving = await cinematic();
    const movingPost = (await state()).scene.post;
    expect(movingPost).toMatchObject({ motionBlur: 2.2, motionBlurActive: true });
    await shot('director-15-shot9-motion.png');
    shots.push({ shot: 9, group: 4, id: 'stage-right-drift-motion-sample', file: 'director-15-shot9-motion.png',
      sampledEye: moving.eye, sampledDof: moving.dof, motionBlur: moving.motionBlur,
      post: { quality: movingPost.quality, dofActive: movingPost.dofActive, focusDistance: movingPost.focusDistance, aperture: movingPost.aperture, maxBlur: movingPost.maxBlur, motionBlur: movingPost.motionBlur, motionBlurActive: movingPost.motionBlurActive } });
    await page.locator('#score-fold-toggle').click();
    await expect(page.locator('#score-panel')).toBeVisible();
    await page.locator('#play-toggle').click();
    await expect.poll(async () => (await cinematic()).paused).toBe(true);
    const paused = await cinematic();
    await page.waitForTimeout(200);
    expect(await cinematic()).toEqual(paused);
    await page.locator('#score-fold-toggle').click();
    await expect(page.locator('#score-panel')).toBeHidden();
  });

  await check('同组切换为直接硬切，不存在飞行阶段或坐标混合', async () => {
    await seek(8.999);
    const before = await cinematic();
    await seek(9);
    const after = await cinematic();
    expect(after.phase).toBe('hold');
    expect(after.shot).toBe(1);
    expect(after.eye).toEqual(presets[1].eye);
    expect(Math.hypot(...after.eye.map((value, index) => value - before.eye[index]))).toBeGreaterThan(1);
  });

  await check('组尾 0.1 秒黑场，下一组立即硬切回正常曝光', async () => {
    await seek(12.4);
    expect((await cinematic()).blackout).toBe(true);
    await expect(page.locator('#cinematic-blackout')).toHaveClass(/is-active/);
    await expect(page.locator('#cinematic-blackout')).toHaveCSS('opacity', '1');
    await shot('director-12-blackout.png');
    await seek(12.6);
    expect((await cinematic())).toMatchObject({ group: 2, shot: 2, phase: 'hold', blackout: false });
    await expect(page.locator('#cinematic-blackout')).not.toHaveClass(/is-active/);
    await expect(page.locator('#cinematic-blackout')).toHaveCSS('opacity', '0');
  });

  await check('镜内使用 GSAP 非线性缓动，暂停冻结且续播不跳镜', async () => {
    await page.locator('#score-fold-toggle').click();
    await expect(page.locator('#score-panel')).toBeVisible();
    await seek(0.7);
    const value = await cinematic();
    const ratio = 0.7 / 8.2;
    const eased = -(Math.cos(Math.PI * ratio) - 1) / 2;
    expect(value.eye[0]).toBeCloseTo(6.4 + (5.7 - 6.4) * eased, 4);
    const paused = await cinematic();
    await page.waitForTimeout(500);
    expect(await cinematic()).toEqual(paused);
    await page.locator('#play-toggle').click();
    await expect.poll(async () => (await cinematic()).paused).toBe(false);
    expect((await cinematic()).elapsedMs).toBeGreaterThan(paused.elapsedMs);
    await page.locator('#play-toggle').click();
    await expect.poll(async () => (await cinematic()).paused).toBe(true);
  });

  await check('第七镜保持 5 米半径并完成真实 45° 圆弧环绕', async () => {
    await seek(35.7);
    const start = await cinematic();
    await seek(39);
    const middle = await cinematic();
    await seek(42.3);
    const end = await cinematic();
    for (const value of [start, middle, end]) expect(Math.hypot(value.eye[0], value.eye[2])).toBeCloseTo(5, 5);
    const angle = value => Math.atan2(value.eye[0], value.eye[2]);
    expect(angle(start) - angle(middle)).toBeCloseTo(Math.PI / 8, 5);
    expect(angle(start) - angle(end)).toBeCloseTo(Math.PI / 4, 5);
    expectVector(end.eye, [-5, 3, 0]);
  });

  await check('第十镜只有 ±1.5cm Y 轴正弦呼吸且保持远景构图', async () => {
    await seek(54.8);
    const base = await cinematic();
    await seek(54.8 + 1 / (4 * 0.18));
    expect((await cinematic()).eye[1]).toBeCloseTo(base.eye[1] + 0.015, 6);
    await seek(54.8 + 3 / (4 * 0.18));
    expect((await cinematic()).eye[1]).toBeCloseTo(base.eye[1] - 0.015, 6);
    await seek(59);
    const later = await cinematic();
    expect(later.eye[0]).toBe(base.eye[0]);
    expect(later.eye[2]).toBe(base.eye[2]);
    expect(later.target).toEqual(base.target);
    expect(later.fov).toBe(base.fov);
  });

  await check('跟弹退出导播并平滑恢复下落音符专用演奏视角', async () => {
    await page.locator('#follow-toggle').click();
    await expect.poll(async () => (await state()).player.following).toBe(true);
    await expect.poll(async () => (await cinematic()).running, { timeout: 10000 }).toBe(false);
    const scene = (await state()).scene;
    expect(scene.cinematic.active).toBe(false);
    await expect.poll(async () => (await state()).scene.cameraPosition[0], { timeout: 10000 }).toBeCloseTo(0.27, 2);
    await expect.poll(async () => (await state()).scene.cameraPosition[1], { timeout: 10000 }).toBeCloseTo(2.72, 2);
    await expect.poll(async () => (await state()).scene.cameraPosition[2], { timeout: 10000 }).toBeCloseTo(3.9, 2);
    const followScene = (await state()).scene;
    expect(followScene.followFraming).toBe(true);
    expect(followScene.cameraTarget[0]).toBeCloseTo(0.27, 3);
    expect(followScene.cameraTarget[1]).toBeCloseTo(2.12, 3);
    expect(followScene.cameraTarget[2]).toBeCloseTo(0.28, 3);
    expect(await page.evaluate(() => localStorage.getItem('piano.camera.play.v1'))).toBe(storedCamera);
    await expect(page.locator('.scene-key-labels')).toBeVisible();
    await expect(page.locator('#cinematic-debug')).toBeHidden();
  });

  await page.locator('#follow-toggle').click();
  await expect.poll(async () => (await cinematic()).active, { timeout: 15000 }).toBe(true);
  if ((await state()).player.state === 'paused') await page.locator('#play-toggle').click();
  await expect.poll(async () => (await state()).player.state).toBe('playing');
  await expect.poll(async () => (await cinematic()).paused).toBe(false);
  await check('滚轮立即交还控制，暂停续播不会擅自恢复导播', async () => {
    const point = await page.evaluate(() => {
      const canvas = document.querySelector('#scene-host canvas');
      const rect = canvas.getBoundingClientRect();
      for (const [x, y] of [[0.5, 0.8], [0.2, 0.7], [0.8, 0.7], [0.5, 0.6]]) {
        const clientX = rect.left + rect.width * x, clientY = rect.top + rect.height * y;
        if (document.elementFromPoint(clientX, clientY) === canvas) return { x: clientX, y: clientY };
      }
      return null;
    });
    expect(point).not.toBeNull();
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, 120);
    await expect.poll(async () => (await state()).cinematic.interrupted).toBe(true);
    await expect.poll(async () => (await cinematic()).running, { timeout: 10000 }).toBe(false);
    expect((await state()).scene.controls.enabled).toBe(true);
    expectVector((await state()).scene.cameraPosition, [0.62, 2.72, 4.15]);
    await page.locator('#play-toggle').click();
    await expect.poll(async () => (await state()).player.state).toBe('paused');
    await page.locator('#play-toggle').click();
    await expect.poll(async () => (await state()).player.state).toBe('playing');
    expect((await cinematic()).active).toBe(false);
    expect((await state()).cinematic.interrupted).toBe(true);
  });

  await page.locator('#follow-toggle').click();
  await page.locator('#follow-toggle').click();
  await expect.poll(async () => (await cinematic()).active, { timeout: 15000 }).toBe(true);
  await seek(2.5);
  await check('菜单与设置交互不暂停导播，镜头持续推进且关闭后续播不跳镜', async () => {
    expect((await state()).cinematic.interrupted).toBe(false);
    const before = await cinematic();
    await page.locator('#more-toggle').click();
    await expect(page.locator('#more-menu')).toBeVisible();
    await frames(12);
    const withMenu = await cinematic();
    expect(withMenu.active).toBe(true);
    expect(withMenu.elapsedMs).toBeGreaterThan(before.elapsedMs);
    expect(Math.hypot(...withMenu.eye.map((value, index) => value - before.eye[index]))).toBeGreaterThan(0.00001);

    await page.locator('#settings-toggle').click();
    await expect(page.locator('#settings-dialog')).toBeVisible();
    const opened = await cinematic();
    expect(opened).toMatchObject({ active: true, paused: false });
    expect((await state()).cinematic.interrupted).toBe(false);
    await setRange('volume', 0.33);
    await frames(12);
    const adjusted = await cinematic();
    expect(adjusted.active).toBe(true);
    expect(adjusted.paused).toBe(false);
    expect(adjusted.elapsedMs).toBeGreaterThan(opened.elapsedMs);
    expect(Math.hypot(...adjusted.eye.map((value, index) => value - opened.eye[index]))).toBeGreaterThan(0.00001);

    await page.locator('#settings-close').click();
    await frames(2);
    const closed = await cinematic();
    expect(closed.active).toBe(true);
    expect(closed.elapsedMs).toBeGreaterThanOrEqual(adjusted.elapsedMs);
    expect(closed.elapsedMs - adjusted.elapsedMs).toBeLessThan(1000);
    expect(closed.shot).toBe(0);
    await frames(12);
    expect((await cinematic()).elapsedMs).toBeGreaterThan(closed.elapsedMs);
    expect((await state()).cinematic.interrupted).toBe(false);
  });

  await check('关闭开关退出并持久化，刷新后示范保持手动', async () => {
    await openSettings();
    await page.locator('#cinematic-camera-toggle').uncheck();
    await expect.poll(async () => (await cinematic()).active).toBe(false);
    expect(await page.evaluate(() => localStorage.getItem('piano.cinematicCamera'))).toBe('0');
    await expect(page.locator('#cinematic-camera-toggle')).not.toBeChecked();
    await expect(page.locator('#settings-dialog .settings-note')).toHaveCount(0);
    await page.locator('#settings-close').click();
    await page.reload({ waitUntil: 'networkidle' });
    await enterRoom('free');
    await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 15000 }).toBe(false);
    expect((await cinematic()).active).toBe(false);
    expect((await state()).cinematic.enabled).toBe(false);
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 15000 });
    await page.locator('#mode-score').click();
    await expect(page.locator('#score-library')).toBeVisible({ timeout: 15000 });
    await enterDemo();
    await page.waitForTimeout(500);
    expect((await cinematic()).active).toBe(false);
    await openSettings();
    await expect(page.locator('#cinematic-camera-toggle')).not.toBeChecked();
    await page.locator('#cinematic-camera-toggle').check();
    await page.locator('#settings-close').click();
    await expect.poll(async () => (await cinematic()).active, { timeout: 15000 }).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem('piano.cinematicCamera'))).toBe('1');
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await check('390px 窄屏保留运镜画布、调试标识和设置布局，无横向溢出', async () => {
    await frames(10);
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      canvasWidth: document.querySelector('#scene-host canvas').getBoundingClientRect().width,
      debug: document.querySelector('#cinematic-debug').getBoundingClientRect().toJSON(),
    }));
    expect(layout.overflow).toBeLessThanOrEqual(1);
    expect(layout.canvasWidth).toBe(390);
    expect(layout.debug.x).toBeGreaterThanOrEqual(0);
    expect(layout.debug.right).toBeLessThanOrEqual(390);
    await shot('director-13-mobile.png');
    await openSettings();
    const settings = await page.locator('#settings-dialog').evaluate(element => ({
      overflow: element.scrollWidth - element.clientWidth,
      toggleWidth: element.querySelector('#cinematic-camera-toggle').getBoundingClientRect().width,
    }));
    expect(settings.overflow).toBeLessThanOrEqual(1);
    expect(settings.toggleWidth).toBeGreaterThanOrEqual(44);
    await shot('director-14-settings-mobile.png');
    await page.locator('#settings-close').click();
  });

  const reducedContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const reducedPage = await reducedContext.newPage();
  await reducedPage.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await reducedPage.locator('#start-button').click();
  await reducedPage.locator('#menu-panel').waitFor({ timeout: 60000 });
  await reducedPage.locator('#mode-score').click();
  await reducedPage.locator('.song-entry').filter({ hasText: '发如雪' }).click();
  await reducedPage.locator('#score-study').waitFor({ timeout: 15000 });
  await reducedPage.waitForTimeout(800);
  await check('减少动态效果偏好下不启动自动导播', async () => {
    const value = await reducedPage.evaluate(() => window.__pianoQA.snapshot().scene.cinematic);
    expect(value).toMatchObject({ active: false, reducedMotion: true });
  });
  await reducedContext.close();

  await check('十机位流程无控制台错误且运行时资源全部本地', async () => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
  });
  await writeFile(new URL('cinematic-results.json', out), JSON.stringify({ passed: checks.length, duration: 64.8, checks, shots, benchAudits, directorMessages, errors, warnings,
    untested: ['真实扬声器听感', 'Firefox', 'Edge', 'Safari', '实体手机', '真实 GPU', '十镜真实舞台幕布全线碰撞'] }, null, 2));
  console.log(`${checks.length} director checks passed; ${shots.length} shot screenshots; ${warnings.length} browser autoplay warnings.`);
} catch (error) {
  console.error(errors, warnings);
  console.error(JSON.stringify(await state(), null, 2).slice(0, 2500));
  await shot('director-failure.png');
  throw error;
} finally { await browser.close(); }
