import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [], warnings = [], requests = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); if (message.type() === 'warning') warnings.push(message.text()); });
page.on('request', request => requests.push(request.url()));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const settled = () => expect.poll(async () => (await state()).transition.busy, { timeout: 15000 }).toBe(false);
try {
  // Hold the model response until the loading screenshot and pre-gesture assertions are complete.
  let releaseModel;
  const held = new Promise(resolve => { releaseModel = resolve; });
  await page.route('**/models/piano_keys.glb', async route => { await held; await route.continue(); });
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#loading-panel')).toBeVisible();
  await page.screenshot({ path: fileURLToPath(new URL('milestone-3-loading.png', out)), fullPage: true });
  await check('real model loading screen appears; audio remains untouched before Enter', async () => {
    expect((await state()).flow.phase).toBe('loading');
    expect((await state()).audio.context).toBe('none');
    expect(requests.filter(url => /\.mp3/.test(url))).toEqual([]);
    expect((await state()).input.enabled).toBe(false);
  });
  releaseModel();
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => (await state()).scene.lightLevel).toBeGreaterThan(0.5);
  await page.screenshot({ path: fileURLToPath(new URL('milestone-3-intro.png', out)), fullPage: true });
  await check('spotlight fades up, actual GLB is ready and menu waits behind closed curtains', async () => {
    expect((await state()).scene.animation.keys).toHaveLength(88);
    expect((await state()).scene.preset).toBe('menu');
    expect((await state()).scene.curtain.progress).toBe(0);
    await page.keyboard.press('Tab'); expect((await state()).audio.attacks).toBe(0);
    expect((await state()).flow.phase).toBe('intro');
  });
  let releaseSamples;
  const samplesHeld = new Promise(resolve => { releaseSamples = resolve; });
  await page.route('**/samples/*.mp3', async route => { await samplesHeld; await route.continue(); });
  await page.keyboard.press('KeyQ');
  await check('any-key gesture opens red curtains and orbit while async audio completes', async () => {
    await expect(page.locator('#intro-audio-message')).toBeFocused();
    await expect.poll(async () => (await state()).scene.cameraPosition[0]).not.toBe(6.4);
    expect((await state()).scene.preset).toBe('orbit');
    await expect.poll(async () => (await state()).scene.curtain.progress).toBeGreaterThan(0);
    releaseSamples();
    await expect.poll(async () => (await state()).flow.phase, { timeout: 60000 }).toBe('menu');
  });
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  await check('menu attribution dialog exposes model and sample credits', async () => {
    await page.locator('#more-toggle').click();
    await page.locator('#credits-open').click();
    await expect(page.locator('#credits-dialog')).toBeVisible();
    await expect(page.locator('#credits-dialog')).toContainText('Alexander Holm');
    await expect(page.locator('#credits-dialog')).toContainText('Amatsukast');
    await page.screenshot({ path: fileURLToPath(new URL('bilingual-credits.png', out)), fullPage: true });
    await page.locator('#credits-close').click();
    await expect(page.locator('#mode-free')).toBeFocused();
  });
  await check('user any-key gesture decodes exactly 30 local samples and reaches menu without autoplay', async () => {
    const s = await state();
    expect(s.audio.loaded).toBe(30); expect(s.audio.ready).toBe(true);
    expect(s.audio.attacks).toBe(0); expect(s.input.enabled).toBe(false);
    expect(requests.filter(url => /\.mp3/.test(url))).toHaveLength(30);
    expect(s.scene.preset).toBe('orbit');
  });
  await page.screenshot({ path: fileURLToPath(new URL('milestone-3-menu.png', out)), fullPage: true });
  await check('bottom-right guide opens a bilingual dialog with glass styling and smooth close', async () => {
    const buttonLayout = await page.locator('#guide-open').evaluate(element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { rightGap: innerWidth - rect.right, bottomGap: innerHeight - rect.bottom, width: rect.width,
        height: rect.height, position: style.position, blur: style.backdropFilter, background: style.backgroundColor };
    });
    expect(buttonLayout.rightGap).toBeCloseTo(40, 0);
    expect(buttonLayout.bottomGap).toBeCloseTo(40, 0);
    expect(buttonLayout.width).toBeLessThan(200);
    expect(buttonLayout.height).toBeLessThan(80);
    expect(buttonLayout.position).toBe('fixed');
    expect(buttonLayout.blur).toContain('blur');
    await page.locator('#guide-open').click();
    await expect(page.locator('#guide-dialog')).toBeVisible();
    await expect(page.locator('#guide-close')).toBeFocused();
    const dialogStyle = await page.locator('#guide-dialog').evaluate(element => {
      const style = getComputedStyle(element);
      return { animation: style.animationName, backdrop: getComputedStyle(element, '::backdrop').backdropFilter,
        overflow: getComputedStyle(element).overflowY };
    });
    expect(dialogStyle.animation).toBe('guide-dialog-in');
    expect(dialogStyle.backdrop).toContain('blur');
    expect(['auto', 'scroll']).toContain(dialogStyle.overflow);
    await expect(page.getByRole('tab')).toHaveCount(4);
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
    const tabContent = [
      ['keyboard', '电脑键盘'],
      ['camera', '左键拖空白处旋转'],
      ['modes', '选曲、听示范'],
      ['audio', '不支持导入本地音频'],
    ];
    for (const [name, text] of tabContent) {
      if (name !== 'keyboard') await page.locator(`#guide-tab-${name}`).click();
      await expect(page.locator(`#guide-tab-${name}`)).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator(`#guide-panel-${name}`)).toBeVisible();
      await expect(page.getByRole('tabpanel')).toHaveCount(1);
      await expect(page.locator(`#guide-panel-${name}`)).toContainText(text);
      if (name === 'keyboard') {
        const maps = await page.locator('#guide-panel-keyboard .piano-map').evaluateAll(elements => elements.map(element => ({
          white: [...element.querySelectorAll('.piano-white-key kbd')].map(key => key.dataset.code),
          black: [...element.querySelectorAll('.piano-black-key')].map(key => key.dataset.code),
        })));
        expect(maps).toEqual([
          { white: ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'], black: ['KeyS', 'KeyD', 'KeyG', 'KeyH', 'KeyJ', 'KeyL', 'Semicolon'] },
          { white: ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'], black: ['Digit2', 'Digit3', 'Digit5', 'Digit6', 'Digit7', 'Digit9', 'Digit0'] },
        ]);
      } else {
        const alignment = await page.locator(`#guide-panel-${name}`).evaluate(element => {
          const inner = element.querySelector('.guide-panel-inner');
          const title = element.querySelector('h3');
          const list = element.querySelector('.guide-action-list');
          const row = element.querySelector('.guide-action-row');
          const label = row.querySelector('.guide-gesture');
          const copy = row.querySelector('.guide-action-copy');
          const readBaseline = element => {
            const probe = document.createElement('span');
            probe.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;border:0';
            element.append(probe);
            const baseline = probe.getBoundingClientRect().top;
            probe.remove();
            return baseline;
          };
          const labelBaseline = readBaseline(label);
          const copyBaseline = readBaseline(copy);
          const rowStyle = getComputedStyle(row);
          const copyStyle = getComputedStyle(copy, '::after');
          const panelRect = element.getBoundingClientRect();
          const innerRect = inner.getBoundingClientRect();
          return {
            width: innerRect.width,
            centerDelta: Math.abs((panelRect.left + panelRect.right) / 2 - (innerRect.left + innerRect.right) / 2),
            titleLeftDelta: Math.abs(title.getBoundingClientRect().left - innerRect.left),
            listLeftDelta: Math.abs(list.getBoundingClientRect().left - innerRect.left),
            align: rowStyle.alignItems,
            columnGap: parseFloat(rowStyle.columnGap),
            baselineDelta: Math.abs(labelBaseline - copyBaseline),
            englishGap: parseFloat(copyStyle.marginTop),
            copyAlign: getComputedStyle(copy).textAlign,
          };
        });
        expect(alignment.width).toBeLessThanOrEqual(600.1);
        expect(alignment.centerDelta).toBeLessThanOrEqual(1);
        expect(alignment.titleLeftDelta).toBeLessThanOrEqual(1);
        expect(alignment.listLeftDelta).toBeLessThanOrEqual(1);
        expect(alignment.align).toBe('baseline');
        expect(alignment.columnGap).toBeLessThanOrEqual(16);
        expect(alignment.baselineDelta).toBeLessThanOrEqual(1);
        expect(alignment.englishGap).toBeLessThanOrEqual(2);
        expect(alignment.copyAlign).toBe('left');
      }
      await page.screenshot({ path: fileURLToPath(new URL(`guide-${name}.png`, out)), fullPage: true });
    }
    await page.locator('#guide-tab-audio').press('Home');
    await expect(page.locator('#guide-tab-keyboard')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#guide-tab-camera')).toBeFocused();
    await expect(page.locator('#guide-panel-camera')).toBeVisible();
    await page.keyboard.press('End');
    await expect(page.locator('#guide-tab-audio')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#guide-tab-keyboard')).toBeFocused();
    const englishMarkers = await page.locator('#guide-dialog [data-en]').evaluateAll(elements => elements.map(element => ({
      english: element.getAttribute('data-en'), content: getComputedStyle(element, '::after').content,
    })));
    expect(englishMarkers.length).toBeGreaterThanOrEqual(20);
    expect(englishMarkers.every(item => item.english && item.content.includes(item.english))).toBe(true);
    await page.screenshot({ path: fileURLToPath(new URL('guide-desktop.png', out)), fullPage: true });
    await check('Guide tabs indicate selection with gold weight and a faint background, never an underline', async () => {
      const selected = page.locator('#guide-tab-keyboard');
      await expect(selected).toHaveCSS('color', 'rgb(230, 181, 102)');
      await expect(selected).toHaveCSS('font-weight', '700');
      await expect(selected).toHaveCSS('background-color', 'rgba(230, 181, 102, 0.067)');
      const selectedStyle = await selected.evaluate(element => ({
        color: getComputedStyle(element).color,
        weight: getComputedStyle(element).fontWeight,
        background: getComputedStyle(element).backgroundColor,
        decoration: getComputedStyle(element).textDecorationLine,
        after: getComputedStyle(element, '::after').content,
        tablistBorder: getComputedStyle(document.querySelector('.guide-tabs')).borderBottomWidth,
      }));
      expect(selectedStyle.color).toBe('rgb(230, 181, 102)');
      expect(selectedStyle.weight).toBe('700');
      expect(selectedStyle.background).toBe('rgba(230, 181, 102, 0.067)');
      expect(selectedStyle.decoration).toBe('none');
      expect(selectedStyle.after).toBe('none');
      expect(selectedStyle.tablistBorder).toBe('0px');
      await page.screenshot({ path: fileURLToPath(new URL('interaction-guide-tab-selected.png', out)), fullPage: true });
      await page.locator('#guide-tab-camera').hover();
      await expect.poll(() => page.locator('#guide-tab-camera').evaluate(element => getComputedStyle(element).color)).toBe('rgb(244, 237, 225)');
      await page.screenshot({ path: fileURLToPath(new URL('interaction-guide-tab-hover.png', out)), fullPage: true });
      await page.locator('#guide-tab-camera').focus();
      await expect.poll(() => page.locator('#guide-tab-camera').evaluate(element => getComputedStyle(element).color)).toBe('rgb(230, 181, 102)');
      await selected.press('Home');
      await expect(selected).toBeFocused();
    });
    await page.locator('#guide-close').click();
    await expect(page.locator('#guide-dialog')).toHaveClass(/is-closing/);
    await expect(page.locator('#guide-dialog')).toBeHidden();
    await expect(page.locator('#guide-open')).toBeFocused();
    await page.locator('#guide-open').click();
    await page.mouse.click(12, 500);
    await expect(page.locator('#guide-dialog')).toBeHidden();
  });
  await check('global buttons and links use smooth color feedback without interaction underlines', async () => {
    const audit = await page.evaluate(() => {
      const violations = [];
      const visit = rules => {
        for (const rule of rules) {
          if (rule.cssRules) visit(rule.cssRules);
          if (!rule.selectorText || !rule.style) continue;
          const selectors = rule.selectorText.split(',');
          for (const selector of selectors) {
            if (!/:hover|:active|:focus|\.is-selected|\[aria-(?:selected|pressed)="true"\]/u.test(selector)) continue;
            if (rule.style.textDecorationLine && rule.style.textDecorationLine !== 'none') violations.push(`text-decoration: ${selector}`);
            if (rule.style.borderBottomStyle && rule.style.borderBottomStyle !== 'none') violations.push(`border-bottom: ${selector}`);
            if (selector.includes('::after') && rule.style.content && /^["']{2}$/u.test(rule.style.content)) violations.push(`decorative after: ${selector}`);
          }
        }
      };
      for (const sheet of document.styleSheets) visit(sheet.cssRules);
      const controls = [...document.querySelectorAll('button:not(.piano-key), a')].filter(element => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
      }).map(element => {
        const style = getComputedStyle(element);
        const after = getComputedStyle(element, '::after');
        return { name: element.id || element.className, decoration: style.textDecorationLine,
          transition: style.transitionProperty, duration: style.transitionDuration, after: after.content };
      });
      return { violations, controls };
    });
    expect(audit.violations).toEqual([]);
    expect(audit.controls.length).toBeGreaterThan(4);
    expect(audit.controls.filter(item => item.decoration !== 'none' || !item.transition.includes('color') ||
      !item.duration.includes('0.3s') || ['""', "''"].includes(item.after))).toEqual([]);
    const mode = page.locator('#mode-free');
    await page.mouse.move(0, 0);
    await mode.evaluate(element => element.blur());
    await expect.poll(() => mode.evaluate(element => getComputedStyle(element).color)).toBe('rgba(244, 237, 225, 0.68)');
    await mode.hover();
    await expect.poll(() => mode.evaluate(element => getComputedStyle(element).color)).toBe('rgb(244, 237, 225)');
    await page.screenshot({ path: fileURLToPath(new URL('interaction-menu-hover.png', out)), fullPage: true });
    const box = await mode.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect.poll(() => mode.evaluate(element => getComputedStyle(element).color)).toBe('rgb(230, 181, 102)');
    await page.screenshot({ path: fileURLToPath(new URL('interaction-menu-active.png', out)), fullPage: true });
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await mode.focus();
    await expect.poll(() => mode.evaluate(element => getComputedStyle(element).color)).toBe('rgb(230, 181, 102)');
    expect(await mode.evaluate(element => getComputedStyle(element, '::after').content)).toBe('none');
    await page.screenshot({ path: fileURLToPath(new URL('interaction-menu-focus.png', out)), fullPage: true });
  });
  await check('menu title is transparent, icon-led, serif and left-aligned with the mode column', async () => {
    const layout = await page.evaluate(() => {
      const title = document.querySelector('#brand-panel');
      const heading = document.querySelector('#brand-panel h1');
      const menu = document.querySelector('.menu-column');
      const icon = document.querySelector('.brand-icon');
      const titleRect = title.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const headingRect = heading.getBoundingClientRect();
      const iconRect = icon.getBoundingClientRect();
      const headingStyle = getComputedStyle(heading);
      const englishStyle = getComputedStyle(heading, '::after');
      const modeTitle = document.querySelector('.mode-title');
      const modeStyle = getComputedStyle(modeTitle);
      const modeEnglishStyle = getComputedStyle(modeTitle, '::after');
      return {
        background: getComputedStyle(title).backgroundColor,
        border: getComputedStyle(title).borderTopWidth,
        iconVisible: iconRect.width > 0,
        iconColor: getComputedStyle(icon).color,
        iconCenterDelta: Math.abs((iconRect.top + iconRect.height / 2) - (headingRect.top + parseFloat(headingStyle.lineHeight) / 2)),
        leftGap: titleRect.left,
        expectedGap: innerWidth * 0.04,
        titleGap: menuRect.top - titleRect.bottom,
        leftDelta: Math.abs(titleRect.left - menuRect.left),
        rightDelta: Math.abs(titleRect.right - menuRect.right),
        chineseFamily: headingStyle.fontFamily,
        englishFamily: englishStyle.fontFamily,
        chineseSize: parseFloat(headingStyle.fontSize),
        chineseWeight: headingStyle.fontWeight,
        englishSize: parseFloat(englishStyle.fontSize),
        englishWeight: englishStyle.fontWeight,
        englishSpacing: parseFloat(englishStyle.letterSpacing),
        englishColor: englishStyle.color,
        englishDisplay: englishStyle.display,
        englishContent: englishStyle.content,
        modeChineseSize: parseFloat(modeStyle.fontSize),
        modeChineseWeight: modeStyle.fontWeight,
        modeChineseFamily: modeStyle.fontFamily,
        modeEnglishSize: parseFloat(modeEnglishStyle.fontSize),
        modeEnglishFamily: modeEnglishStyle.fontFamily,
        modeEnglishColor: modeEnglishStyle.color,
        modeEnglishStyle: modeEnglishStyle.fontStyle,
        modeDisplay: modeStyle.display,
        modeAlignItems: modeStyle.alignItems,
        modeTextAlign: modeStyle.textAlign,
        modeEnglishTextAlign: modeEnglishStyle.textAlign,
      };
    });
    expect(layout.background).toBe('rgba(0, 0, 0, 0)');
    expect(layout.border).toBe('0px');
    expect(layout.iconVisible).toBe(true);
    expect(layout.iconColor).toBe('rgb(230, 181, 102)');
    expect(layout.iconCenterDelta).toBeLessThanOrEqual(1);
    expect(layout.leftGap).toBeCloseTo(layout.expectedGap, 0);
    expect(layout.leftDelta).toBeLessThanOrEqual(1);
    expect(layout.rightDelta).toBeLessThanOrEqual(1);
    expect(layout.titleGap).toBeCloseTo(40, 0);
    expect(layout.chineseFamily).toMatch(/Serif|Songti|SimSun/);
    expect(layout.englishFamily).toMatch(/Playfair|Georgia|Times/);
    expect(layout.chineseSize).toBe(36);
    expect(layout.chineseWeight).toBe('600');
    expect(layout.englishSize).toBe(14);
    expect(layout.englishWeight).toBe('400');
    expect(layout.englishSpacing).toBeCloseTo(2.8, 1);
    expect(layout.modeChineseSize).toBe(28);
    expect(layout.modeChineseWeight).toBe('500');
    expect(layout.modeChineseFamily).toMatch(/Serif|Songti|SimSun/);
    expect(layout.modeEnglishSize).toBe(12);
    expect(layout.modeEnglishFamily).toMatch(/Playfair|Georgia|Times/);
    expect(layout.modeEnglishColor).toBe('rgba(255, 255, 255, 0.6)');
    expect(layout.modeEnglishStyle).toBe('italic');
    expect(layout.modeDisplay).toBe('flex');
    expect(layout.modeAlignItems).toBe('center');
    expect(layout.modeTextAlign).toBe('center');
    expect(layout.modeEnglishTextAlign).toBe('center');
    expect(layout.englishColor).toBe('rgba(255, 255, 255, 0.7)');
    expect(layout.englishDisplay).toBe('block');
    expect(layout.englishContent).toContain('Piano Stage');
    await page.locator('#mode-free').focus();
    const focusStyle = await page.locator('#mode-free').evaluate(element => ({
      button: getComputedStyle(element).textDecorationLine,
      chinese: getComputedStyle(element.querySelector('.mode-title-zh')).textDecorationLine,
      after: getComputedStyle(element, '::after').content,
    }));
    expect(focusStyle.button).toBe('none');
    expect(focusStyle.chinese).toBe('none');
    expect(focusStyle.after).toBe('none');
    await expect.poll(async () => page.locator('#mode-free').evaluate(element =>
      getComputedStyle(element).color,
    )).toBe('rgb(230, 181, 102)');
    await page.screenshot({ path: fileURLToPath(new URL('bilingual-alignment-menu.png', out)), fullPage: true });
  });
  await check('shared bilingual class centers standard UI while Guide content stays left-aligned', async () => {
    const alignment = await page.locator('[data-en]').evaluateAll(elements => elements.map(element => {
      const style = getComputedStyle(element);
      const english = getComputedStyle(element, '::after');
      return { name: element.id || element.className, shared: element.classList.contains('bilingual-text'), inGuide: !!element.closest('.guide-panel-inner'),
        textAlign: style.textAlign, textAlignLast: style.textAlignLast,
        englishAlign: english.textAlign, englishAlignLast: english.textAlignLast, englishDisplay: english.display };
    }));
    const expectedAlign = item => item.inGuide ? 'left' : 'center';
    expect(alignment.length).toBeGreaterThan(80);
    expect(alignment.filter(item => !item.shared || item.textAlign !== expectedAlign(item) || item.textAlignLast !== expectedAlign(item) ||
      item.englishAlign !== expectedAlign(item) || item.englishAlignLast !== expectedAlign(item) || item.englishDisplay !== 'block')).toEqual([]);
    await page.locator('#more-toggle').click();
    const menuAlignment = await page.locator('#more-menu .text-button').evaluateAll(elements => elements.map(element => {
      const style = getComputedStyle(element);
      return { textAlign: style.textAlign, alignItems: style.alignItems, direction: style.flexDirection };
    }));
    expect(menuAlignment).toHaveLength(6);
    expect(menuAlignment.every(item => item.textAlign === 'center' && item.alignItems === 'center' && item.direction === 'column')).toBe(true);
    await page.screenshot({ path: fileURLToPath(new URL('bilingual-alignment-popover.png', out)), fullPage: true });
    await page.keyboard.press('Escape');
  });
  await check('every static Chinese text has an English translation marker', async () => {
    const missing = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const missing = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent.trim();
        const parent = node.parentElement;
        if (!text || !/[\u4e00-\u9fff]/u.test(text) || !parent || parent.closest('script, style, option')) continue;
        if (!parent.closest('[data-en]')) missing.push(text);
      }
      return missing;
    });
    expect(missing).toEqual([]);
  });
  await check('narrow menu keeps the serif title and mode choices in the upper-left without overlap', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const layout = await page.evaluate(() => {
      const title = document.querySelector('#brand-panel').getBoundingClientRect();
      const heading = document.querySelector('#brand-panel h1');
      const headingRect = heading.getBoundingClientRect();
      const headingStyle = getComputedStyle(heading);
      const iconRect = document.querySelector('.brand-icon').getBoundingClientRect();
      const menu = document.querySelector('.menu-column').getBoundingClientRect();
      const modeEnglish = getComputedStyle(document.querySelector('.mode-title'), '::after');
      return { titleLeft: title.left, titleRight: title.right, titleBottom: title.bottom,
        iconCenterDelta: Math.abs((iconRect.top + iconRect.height / 2) - (headingRect.top + parseFloat(headingStyle.lineHeight) / 2)),
        menuLeft: menu.left, menuRight: menu.right, menuTop: menu.top, menuEnglishSize: parseFloat(modeEnglish.fontSize), width: innerWidth };
    });
    expect(layout.titleLeft).toBeCloseTo(20, 0);
    expect(layout.titleRight).toBeLessThan(layout.width - 10);
    expect(layout.titleBottom).toBeLessThan(layout.menuTop);
    expect(layout.iconCenterDelta).toBeLessThanOrEqual(1);
    expect(layout.titleLeft).toBeCloseTo(layout.menuLeft, 0);
    expect(layout.titleRight).toBeCloseTo(layout.menuRight, 0);
    expect(layout.menuEnglishSize).toBeLessThanOrEqual(16);
    const guideButton = await page.locator('#guide-open').evaluate(element => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, bottom: innerHeight - rect.bottom };
    });
    expect(guideButton.left).toBeGreaterThan(0);
    expect(guideButton.right).toBeLessThan(layout.width);
    expect(guideButton.bottom).toBeCloseTo(20, 0);
    await page.locator('#guide-open').click();
    const guideLayout = await page.locator('#guide-dialog').evaluate(element => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, scrollable: element.scrollHeight > element.clientHeight };
    });
    expect(guideLayout.left).toBeGreaterThanOrEqual(0);
    expect(guideLayout.right).toBeLessThanOrEqual(layout.width);
    expect(guideLayout.top).toBeGreaterThanOrEqual(0);
    expect(guideLayout.bottom).toBeLessThanOrEqual(844);
    for (const name of ['keyboard', 'camera', 'modes', 'audio']) {
      await page.locator(`#guide-tab-${name}`).click();
      await expect(page.locator(`#guide-tab-${name}`)).toHaveCSS('color', 'rgb(230, 181, 102)');
      expect(await page.locator(`#guide-tab-${name}`).evaluate(element => getComputedStyle(element, '::after').content)).toBe('none');
      const tabBox = await page.locator(`#guide-tab-${name}`).boundingBox();
      expect(tabBox.x).toBeGreaterThanOrEqual(guideLayout.left);
      expect(tabBox.x + tabBox.width).toBeLessThanOrEqual(guideLayout.right);
      const panelLayout = await page.locator(`#guide-panel-${name}`).evaluate(element => {
        const rect = element.getBoundingClientRect();
        const inner = element.querySelector('.guide-panel-inner');
        const innerRect = inner.getBoundingClientRect();
        const row = element.querySelector('.guide-action-row');
        const rowStyle = row && getComputedStyle(row);
        const label = row?.querySelector('.guide-gesture');
        const copy = row?.querySelector('.guide-action-copy');
        let baselineDelta = null;
        if (label && copy) {
          const readBaseline = element => {
            const probe = document.createElement('span');
            probe.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;border:0';
            element.append(probe);
            const baseline = probe.getBoundingClientRect().top;
            probe.remove();
            return baseline;
          };
          baselineDelta = Math.abs(readBaseline(label) - readBaseline(copy));
        }
        return { left: rect.left, right: rect.right, width: rect.width, overflow: element.scrollWidth - element.clientWidth,
          innerWidth: innerRect.width, innerOverflow: inner.scrollWidth - inner.clientWidth,
          align: rowStyle?.alignItems, columnGap: rowStyle ? parseFloat(rowStyle.columnGap) : null, baselineDelta };
      });
      expect(panelLayout.left).toBeGreaterThanOrEqual(guideLayout.left);
      expect(panelLayout.right).toBeLessThanOrEqual(guideLayout.right);
      expect(panelLayout.overflow).toBeLessThanOrEqual(1);
      expect(panelLayout.innerWidth).toBeLessThanOrEqual(600.1);
      expect(panelLayout.innerOverflow).toBeLessThanOrEqual(1);
      if (name === 'keyboard') {
        const keyboardLayout = await page.locator('#guide-panel-keyboard .piano-map').evaluateAll(elements => elements.map(element => {
          const rect = element.getBoundingClientRect();
          const whites = [...element.querySelectorAll('.piano-white-key')];
          const blacks = [...element.querySelectorAll('.piano-black-key')];
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width,
            whiteWidths: whites.map(key => key.getBoundingClientRect().width),
            blackInside: blacks.every(key => { const box = key.getBoundingClientRect(); return box.left >= rect.left && box.right <= rect.right; }) };
        }));
        expect(keyboardLayout).toHaveLength(2);
        expect(keyboardLayout[0].bottom).toBeLessThanOrEqual(keyboardLayout[1].top);
        expect(Math.abs(keyboardLayout[0].left - keyboardLayout[1].left)).toBeLessThanOrEqual(1);
        expect(keyboardLayout.every(map => map.width > 250 && map.whiteWidths.every(width => width > 25) && map.blackInside)).toBe(true);
      } else {
        expect(panelLayout.align).toBe('baseline');
        expect(panelLayout.columnGap).toBeLessThanOrEqual(12);
        expect(panelLayout.baselineDelta).toBeLessThanOrEqual(1);
      }
    }
    await page.screenshot({ path: fileURLToPath(new URL('guide-modes-mobile.png', out)), fullPage: true });
    await page.locator('#guide-tab-keyboard').click();
    await page.screenshot({ path: fileURLToPath(new URL('interaction-guide-tab-mobile.png', out)), fullPage: true });
    await page.screenshot({ path: fileURLToPath(new URL('guide-mobile.png', out)), fullPage: true });
    await page.keyboard.press('Escape');
    await expect(page.locator('#guide-dialog')).toBeHidden();
    await page.screenshot({ path: fileURLToPath(new URL('bilingual-menu-mobile.png', out)), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
  });
  await check('two v2 mode choices are visible', async () => {
    for (const id of ['mode-free','mode-score']) await expect(page.locator('#' + id)).toBeVisible();
    await expect(page.locator('#mode-practice, #mode-entertainment')).toHaveCount(0);
    expect((await state()).flow.phase).toBe('menu');
  });
  await page.locator('#mode-free').click();
  await expect(page.locator('#experience')).toBeVisible();
  await expect(page.locator('#scene-host')).toBeVisible();
  await page.locator('#play-hud.is-visible').waitFor({ state: 'visible', timeout: 6000 });
  await check('menu to 3D free play reuses the existing renderer and enables keyboard', async () => {
    expect((await state()).flow.phase).toBe('room'); expect((await state()).input.enabled).toBe(true);
    expect((await state()).scene.preset).toBe('play');
    await expect(page.locator('#scene-host canvas')).toHaveCount(1);
    await expect(page.locator('#mode-title')).toHaveText('自由弹奏');
    await expect(page.locator('#view-switch')).toBeVisible();
    await page.keyboard.down('KeyQ');
    expect((await state()).audio.held).toEqual([60]);
    await page.keyboard.up('KeyQ');
  });
  await check('free play quick tips open smoothly without disabling piano input and close three ways', async () => {
    const toggle = page.locator('#quick-tips-toggle');
    const panel = page.locator('#quick-tips-panel');
    const buttonBox = await toggle.boundingBox();
    expect(buttonBox.width).toBeGreaterThanOrEqual(44);
    expect(buttonBox.height).toBeGreaterThanOrEqual(44);
    await expect(panel).toHaveAttribute('aria-hidden', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toHaveAttribute('aria-hidden', 'false');
    await expect(panel).toHaveCSS('opacity', '1');
    await expect(panel).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    expect((await state()).input.enabled).toBe(true);
    expect(await panel.evaluate(element => getComputedStyle(element).backdropFilter)).toContain('blur');
    await page.screenshot({ path: fileURLToPath(new URL('quick-tips-free-desktop.png', out)), fullPage: true });
    await page.mouse.click(120, 500);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#scene-host canvas')).toBeFocused();
    await toggle.click();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await page.setViewportSize({ width: 390, height: 844 });
    await toggle.click();
    await expect(panel).toHaveAttribute('aria-hidden', 'false');
    await expect(panel).toHaveCSS('opacity', '1');
    await expect(panel).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    const mobileLayout = await page.evaluate(() => {
      const panel = document.querySelector('#quick-tips-panel').getBoundingClientRect();
      const button = document.querySelector('#quick-tips-toggle').getBoundingClientRect();
      const guide = document.querySelector('#guide-open').getBoundingClientRect();
      return { panel: { left: panel.left, right: panel.right, top: panel.top, bottom: panel.bottom },
        button: { top: button.top, bottom: button.bottom }, guide: { top: guide.top, bottom: guide.bottom } };
    });
    expect(mobileLayout.panel.left).toBeGreaterThanOrEqual(0);
    expect(mobileLayout.panel.right).toBeLessThanOrEqual(390);
    expect(mobileLayout.panel.top).toBeGreaterThanOrEqual(0);
    expect(mobileLayout.panel.bottom).toBeLessThanOrEqual(mobileLayout.button.top);
    expect(mobileLayout.button.bottom).toBeLessThan(mobileLayout.guide.top);
    await page.screenshot({ path: fileURLToPath(new URL('quick-tips-free-mobile.png', out)), fullPage: true });
    await toggle.click();
    await page.setViewportSize({ width: 1440, height: 1000 });
  });
  await check('guide pauses held notes and keyboard input, then restores play after Escape', async () => {
    await page.keyboard.down('KeyQ');
    expect((await state()).audio.held).toEqual([60]);
    await page.locator('#guide-open').click();
    const opened = await state();
    expect(opened.audio.held).toEqual([]);
    expect(opened.input.enabled).toBe(false);
    const attacks = opened.audio.attacks;
    await page.keyboard.press('KeyW');
    expect((await state()).audio.attacks).toBe(attacks);
    await page.keyboard.press('Escape');
    await expect(page.locator('#guide-dialog')).toBeHidden();
    expect((await state()).input.enabled).toBe(true);
    await expect(page.locator('#guide-open')).toBeFocused();
    await page.keyboard.up('KeyQ');
  });
  await check('settings apply immediately in 3D presentation', async () => {
    await page.locator('#more-toggle').click();
    await page.locator('#settings-toggle').click();
    await expect(page.locator('#settings-dialog')).toBeVisible();
    await page.locator('#reverb-mode').selectOption('studio');
    expect((await state()).audio.reverb).toBe('studio');
    await page.locator('#volume').evaluate(el => { el.value='0.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    expect((await state()).audio.volume).toBeCloseTo(0.5, 2);
    await page.locator('#reverb-mode').selectOption('hall');
    expect((await state()).audio.reverb).toBe('hall');
    await page.screenshot({ path: fileURLToPath(new URL('bilingual-settings.png', out)), fullPage: true });
    const invalidTranslations = await page.evaluate(() => [...document.querySelectorAll('[data-en]')].filter(element => {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height || getComputedStyle(element).visibility === 'hidden') return false;
      const english = getComputedStyle(element, '::after');
      const chinese = getComputedStyle(element);
      return english.content === 'none' || english.content === 'normal' || english.display === 'none' ||
        english.color !== 'rgba(255, 255, 255, 0.7)' || parseFloat(english.fontSize) > parseFloat(chinese.fontSize);
    }).map(element => element.id || element.className));
    expect(invalidTranslations).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: fileURLToPath(new URL('bilingual-settings-mobile.png', out)), fullPage: true });
    const dialogBox = await page.locator('#settings-dialog').boundingBox();
    expect(dialogBox.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(390);
    const dialogOverflow = await page.locator('#settings-dialog').evaluate(element => element.scrollWidth - element.clientWidth);
    expect(dialogOverflow).toBeLessThanOrEqual(1);
    for (const selector of ['#reverb-mode', '#scene-quality']) {
      const selectBox = await page.locator(selector).boundingBox();
      expect(selectBox.x).toBeGreaterThanOrEqual(dialogBox.x);
      expect(selectBox.x + selectBox.width).toBeLessThanOrEqual(dialogBox.x + dialogBox.width);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
  });
  await check('3D to flat goes top camera then crossfade; held notes/pedal/octave survive', async () => {
    await page.keyboard.press('ArrowRight');
    await page.keyboard.down('Space'); await page.keyboard.down('KeyQ');
    const input = (await state()).input;
    await page.locator('#view-flat').click();
    expect((await state()).transition.busy).toBe(true);
    expect((await state()).scene.preset).toBe('top');
    expect((await state()).presentation).toBe('3d');
    await expect(page.locator('#transition-label')).toBeVisible();
    await page.waitForFunction(() => window.__pianoQA.snapshot().transition.step === 'fade', null, { polling: 'raf', timeout: 5000 });
    await page.screenshot({ path: fileURLToPath(new URL('milestone-3-transition.png', out)), fullPage: true });
    await settled();
    expect((await state()).input).toEqual(input);
    expect((await state()).presentation).toBe('flat'); expect((await state()).scene.running).toBe(false);
    await expect(page.locator('.piano-key[data-midi="72"]')).toHaveClass(/is-player/);
    await page.keyboard.up('KeyQ');
    expect((await state()).audio.deferred).toEqual([72]);
  });
  await check('inverse transition reveals at top then eases back to playable camera without pedal loss', async () => {
    await page.locator('#view-3d').click();
    await settled();
    expect((await state()).presentation).toBe('3d');
    expect((await state()).scene.preset).toBe('play');
    expect((await state()).audio.sustain).toBe(true); expect((await state()).audio.deferred).toEqual([72]);
    await page.keyboard.up('Space'); expect((await state()).audio.deferred).toEqual([]);
    await page.keyboard.press('ArrowLeft');
  });
  await check('real touch holder survives both presentation directions until actual touchEnd', async () => {
    const cdp = await context.newCDPSession(page);
    const point = await page.evaluate(() => window.__pianoQA.keyScreen(60));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y, id: 1 }] });
    expect((await state()).input.active).toEqual([60]);
    await page.locator('#view-flat').evaluate(button => button.click()); await settled();
    expect((await state()).input.active).toEqual([60]);
    expect((await state()).scene.pointers).toBe(1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect((await state()).input.active).toEqual([]); expect((await state()).scene.pointers).toBe(0);
    const box = await page.locator('.piano-key[data-midi="60"]').boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height - 30, id: 2 }] });
    expect((await state()).input.active).toEqual([60]);
    await page.locator('#view-3d').evaluate(button => button.click()); await settled();
    expect((await state()).input.active).toEqual([60]);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect((await state()).input.active).toEqual([]);
    await cdp.detach();
  });
  await check('hidden-tab lifecycle pauses camera and fade without stale completion on return', async () => {
    await page.locator('#view-flat').click();
    await page.waitForFunction(() => window.__pianoQA.snapshot().transition.step === 'camera', null, { polling: 'raf' });
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const paused = (await state()).scene.cameraPosition;
    await page.evaluate(() => new Promise(resolve => { let frames = 0; const tick = () => ++frames === 12 ? resolve() : requestAnimationFrame(tick); requestAnimationFrame(tick); }));
    expect((await state()).scene.cameraPosition).toEqual(paused);
    expect((await state()).transition.busy).toBe(true);
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => window.__pianoQA.snapshot().transition.step === 'fade', null, { polling: 'raf' });
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    const fade = await page.locator('#instrument-stage').evaluate(el => el.style.getPropertyValue('--fade'));
    await page.evaluate(() => new Promise(resolve => { let frames = 0; const tick = () => ++frames === 12 ? resolve() : requestAnimationFrame(tick); requestAnimationFrame(tick); }));
    expect(await page.locator('#instrument-stage').evaluate(el => el.style.getPropertyValue('--fade'))).toBe(fade);
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await settled(); expect((await state()).presentation).toBe('flat');
    await page.locator('#view-3d').click(); await settled();
  });
  await check('return menu mid-transition cancels the old camera and removes all crossfade styling', async () => {
    await page.locator('#view-flat').click(); await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible();
    expect((await state()).transition.busy).toBe(false);
    await expect.poll(async () => (await state()).scene.cameraMoving, { timeout: 5000 }).toBe(false);
    expect(await page.locator('#instrument-stage').getAttribute('data-transition')).toBeNull();
    await page.locator('#mode-free').click();
    await page.locator('#play-hud.is-visible').waitFor({ state: 'visible', timeout: 6000 });
    expect((await state()).presentation).toBe('3d');
  });
  await check('rapid opposite request cannot cancel or corrupt an in-flight transition', async () => {
    await page.locator('#view-flat').click();
    await page.locator('#view-3d').evaluate(button => button.click());
    await settled(); expect((await state()).presentation).toBe('flat');
    expect((await state()).transition.step).toBe('idle');
  });
  await page.screenshot({ path: fileURLToPath(new URL('milestone-3-flat-room.png', out)), fullPage: true });
  await check('return menu silences active and sustained notes; reentry reuses decoded samples', async () => {
    await page.keyboard.down('Space'); await page.keyboard.down('KeyQ'); await page.keyboard.up('KeyQ');
    await page.keyboard.down('KeyE'); await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible();
    const s = await state();
    expect(s.input.active).toEqual([]); expect(s.input.enabled).toBe(false);
    expect(s.audio.held).toEqual([]); expect(s.audio.deferred).toEqual([]); expect(s.audio.sustain).toBe(false);
    await page.keyboard.up('KeyE'); await page.keyboard.up('Space');
    await page.locator('#mode-free').click();
    await page.locator('#play-hud.is-visible').waitFor({ state: 'visible', timeout: 6000 });
    expect((await state()).presentation).toBe('3d');
    expect(requests.filter(url => /\.mp3/.test(url))).toHaveLength(30);
  });
  await check('reduced motion preserves functionality with zero-duration camera/fade', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#view-3d').click(); await settled();
    expect((await state()).presentation).toBe('3d');
    await page.locator('#view-flat').click(); await settled();
    expect((await state()).presentation).toBe('flat');
    expect((await state()).scene.motion).toBe(false);
    expect(await page.locator('#play-hud').evaluate(el => getComputedStyle(el).visibility)).toBe('visible');
  });
  await check('score study exposes the same quick tips and leaving the room closes them', async () => {
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible();
    await expect(page.locator('#quick-tips-toggle')).toBeHidden();
    await page.locator('#mode-score').click();
    await expect(page.locator('#score-library')).toBeVisible();
    await expect(page.locator('#quick-tips-toggle')).toBeVisible();
    await page.locator('#quick-tips-toggle').click();
    await expect(page.locator('#quick-tips-panel')).toHaveCSS('opacity', '1');
    expect((await state()).input.enabled).toBe(true);
    await page.screenshot({ path: fileURLToPath(new URL('quick-tips-score.png', out)), fullPage: true });
    await page.locator('#return-menu').click();
    await expect(page.locator('#menu-panel')).toBeVisible();
    await expect(page.locator('#quick-tips-toggle')).toBeHidden();
    await expect(page.locator('#quick-tips-panel')).toHaveAttribute('aria-hidden', 'true');
    await page.locator('#mode-free').click();
    await page.locator('#play-hud.is-visible').waitFor({ state: 'visible', timeout: 6000 });
  });
  await check('flat quick tips sit above the keybed without blocking its pointer input', async () => {
    await page.locator('#view-flat').click(); await settled();
    await page.locator('#quick-tips-toggle').click();
    await expect(page.locator('#quick-tips-panel')).toHaveCSS('opacity', '1');
    const layout = await page.evaluate(() => {
      const panel = document.querySelector('#quick-tips-panel').getBoundingClientRect();
      const piano = document.querySelector('#piano').getBoundingClientRect();
      return { panelBottom: panel.bottom, pianoTop: piano.top, pianoPointerEvents: getComputedStyle(document.querySelector('#piano')).pointerEvents };
    });
    expect(layout.panelBottom).toBeLessThan(layout.pianoTop);
    expect(layout.pianoPointerEvents).toBe('auto');
    expect((await state()).input.enabled).toBe(true);
    await page.screenshot({ path: fileURLToPath(new URL('quick-tips-flat.png', out)), fullPage: true });
    await page.locator('#quick-tips-toggle').click();
    await page.locator('#view-3d').click(); await settled();
  });
  await check('all runtime resources stay local and happy path has no console errors', async () => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
  });
  const badContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await badContext.route('**/models/piano_keys.glb', route => route.fulfill({ status: 404, body: 'missing model' }));
  const bad = await badContext.newPage();
  await bad.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(bad.locator('#start-button')).toBeVisible();
  await expect(bad.locator('#opening-fallback')).toContainText('404');
  await bad.locator('#start-button').click(); await expect(bad.locator('#menu-panel')).toBeVisible({ timeout: 60000 });
  expect(await bad.evaluate(() => window.__pianoQA.snapshot().scene.status)).toBe('error');
  await bad.locator('#mode-free').click(); await expect(bad.locator('#piano')).toBeVisible();
  await bad.keyboard.down('KeyQ'); expect(await bad.evaluate(() => window.__pianoQA.snapshot().audio.held)).toEqual([60]);
  await bad.keyboard.up('KeyQ'); await badContext.close();
  checks.push('model 404 still completes intro/menu/fully playable flat free play');
  const silentContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await silentContext.route('**/samples/C4.mp3', route => route.fulfill({ status: 404, body: 'missing sample' }));
  const silent = await silentContext.newPage();
  await silent.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'networkidle' });
  await expect(silent.locator('#start-button')).toBeVisible(); await silent.locator('#start-button').click();
  await expect.poll(async () => (await silent.evaluate(() => window.__pianoQA.snapshot())).flow.phase, { timeout: 30000 }).toBe('audio-error');
  await expect(silent.locator('#intro-audio-message')).toContainText('不替换为合成音色', { timeout: 30000 });
  expect(await silent.evaluate(() => window.__pianoQA.snapshot().flow.phase)).toBe('audio-error');
  expect(await silent.evaluate(() => window.__pianoQA.snapshot().input.enabled)).toBe(false);
  await expect(silent.locator('#menu-panel')).toBeHidden();
  await expect(silent.locator('#intro-audio-message')).toBeFocused();
  await silentContext.close();
  checks.push('sample 404 hard-stops before menu with no synthesizer fallback');
  await check('runtime WebGL loss during transition cancels animation and retains keyboard audio in flat view', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('#view-3d').click(); await settled();
    await page.locator('#scene-host canvas').focus();
    await page.keyboard.down('KeyQ');
    await page.locator('#view-flat').click();
    await page.locator('#scene-host canvas').evaluate(canvas => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
    await settled();
    expect((await state()).presentation).toBe('flat'); expect((await state()).input.active).toEqual([60]);
    expect((await state()).audio.held).toEqual([60]);
    await expect(page.locator('#scene-host canvas')).toHaveCount(0); await expect(page.locator('#view-3d')).toBeDisabled();
    expect(await page.locator('#instrument-stage').getAttribute('data-transition')).toBeNull();
    await page.keyboard.up('KeyQ'); expect((await state()).audio.held).toEqual([]);
  });
  await writeFile(new URL('experience-results.json', out), JSON.stringify({ passed: checks.length, checks, errors, warnings,
    sceneRenderer: 'real GLB in isolated Chromium browser', deviceListening: 'not tested', browsers: 'Chromium tested; Firefox/Edge not tested' }, null, 2));
  console.log(`${checks.length} full-flow checks passed.`);
} catch (error) {
  console.error(errors, warnings); console.error(JSON.stringify(await state(), null, 2).slice(0, 2000));
  await page.screenshot({ path: fileURLToPath(new URL('experience-failure.png', out)), fullPage: true });
  throw error;
} finally { await browser.close(); }
