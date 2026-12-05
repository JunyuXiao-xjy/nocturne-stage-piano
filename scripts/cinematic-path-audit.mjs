import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL(`../verification/cinematic-path-${process.argv[2] ?? 'after'}/`, import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const frames = (count = 3) => page.evaluate(n => new Promise(resolve => {
  let i = 0;
  const frame = () => { if (++i >= n) resolve(); else requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}), count);

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await page.locator('#start-button').click({ timeout: 60000 });
  await page.locator('#menu-panel').waitFor({ timeout: 60000 });
  await page.locator('#mode-score').click();
  await page.locator('#score-library').waitFor();
  await page.locator('.song-entry').filter({ hasText: '发如雪' }).click();
  await page.locator('#score-study').waitFor({ timeout: 15000 });
  await page.waitForFunction(() => window.__pianoQA.snapshot().scene?.cinematic.active);
  await page.evaluate(() => window.__pianoQA.setQuality('high'));
  await page.locator('#play-toggle').click();
  await page.locator('#score-fold-toggle').click();
  const results = { geometry: await page.evaluate(() => window.__pianoQA.modelGeometry()), shots: [], errors };
  for (const [index, start, end] of [[4, 15.6, 21], [5, 21.6, 25.2], [8, 42.7, 46.2]]) {
    for (let time = start; time <= end + 0.001; time += 0.4) {
      await page.evaluate(value => window.__pianoQA.seekCinematic(value), time);
      await frames();
      const clearance = await page.evaluate(() => window.__pianoQA.cinematicClearance());
      const file = `shot-${index}-${time.toFixed(1)}.png`;
      await page.locator('#scene-host canvas').screenshot({ path: fileURLToPath(new URL(file, out)) });
      results.shots.push({ shot: index, time, file, eye: clearance.eye, center: clearance.hits.find(hit => hit.x === 0 && hit.y === 0), hits: clearance.hits });
    }
  }
  await writeFile(new URL('path-audit.json', out), JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ shots: results.shots.length, errors }, null, 2));
} finally {
  await browser.close();
}
