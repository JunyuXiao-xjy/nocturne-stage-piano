import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../verification/', import.meta.url);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [], warnings = [], requests = [], checks = [], screenshots = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.type() === 'warning') warnings.push(message.text());
});
page.on('request', request => requests.push(request.url()));
const state = () => page.evaluate(() => window.__pianoQA.snapshot());
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS ' + name); };
const shot = async name => {
  await page.screenshot({ path: fileURLToPath(new URL(name, out)), fullPage: true });
  screenshots.push(name);
};
const settled = () => expect.poll(async () => (await state()).transition.busy, { timeout: 15000 }).toBe(false);

async function backStyle(selector) {
  await expect(page.locator(selector)).toBeVisible();
  await page.mouse.move(0, 0);
  return page.locator(selector).evaluate(element => {
    const button = element.getBoundingClientRect();
    const icon = element.querySelector('.back-button-icon').getBoundingClientRect();
    const label = element.querySelector('.back-button-label');
    const style = getComputedStyle(element);
    const labelStyle = getComputedStyle(label);
    const labelRect = label.getBoundingClientRect();
    return {
      left: button.left, top: button.top, right: button.right, bottom: button.bottom, width: button.width, height: button.height,
      iconWidth: icon.width, iconHeight: icon.height, iconTop: icon.top, labelTop: labelRect.top,
      iconColor: getComputedStyle(element.querySelector('.back-button-icon')).color,
      labelSize: labelStyle.fontSize, color: style.color,
      background: style.backgroundColor, backgroundImage: style.backgroundImage,
      borderColor: style.borderTopColor, borderWidth: style.borderTopWidth, borderStyle: style.borderTopStyle,
      radius: style.borderRadius, shadow: style.boxShadow, blur: style.backdropFilter,
      paddingLeft: style.paddingLeft, textShadow: style.textShadow, transform: style.transform, minHeight: style.minHeight,
      label: label.textContent.trim(), english: label.dataset.en, aria: element.getAttribute('aria-label'),
    };
  });
}

async function expectBackStyle(selector, english = 'Back') {
  const style = await backStyle(selector);
  expect(style.iconWidth).toBe(24);
  expect(style.iconHeight).toBe(24);
  expect(style.labelSize).toBe('12px');
  expect(style.background).toBe('rgba(0, 0, 0, 0)');
  expect(style.backgroundImage).toBe('none');
  expect(style.borderStyle).toBe('none');
  expect(style.borderWidth).toBe('0px');
  expect(style.radius).toBe('0px');
  expect(style.shadow).toBe('none');
  expect(style.blur).toBe('none');
  expect(style.paddingLeft).toBe('0px');
  expect(style.textShadow).toContain('rgba(0, 0, 0, 0.65)');
  expect(style.iconTop - style.labelTop).toBeCloseTo(-5, 0);
  expect(style.iconColor).toBe(style.color);
  expect(style.transform).toBe('none');
  expect(style.height).toBeGreaterThanOrEqual(44);
  expect(style.label.length).toBeGreaterThan(0);
  expect(style.english.length).toBeGreaterThan(0);
  expect(style.aria).toContain(english);
  return style;
}

async function expectGlassPanel(selector) {
  await expect(page.locator(selector)).toBeVisible();
  const style = await page.locator(selector).evaluate(async element => {
    const computed = getComputedStyle(element);
    const backdrop = getComputedStyle(element, '::backdrop');
    const rect = element.getBoundingClientRect();
    const css = await (await fetch('/src/style.css')).text();
    const declarations = css.match(/\.glass-panel\s*\{([^}]+)\}/)?.[1] ?? '';
    return {
      webkitBlur: declarations.match(/-webkit-backdrop-filter\s*:\s*([^;]+)/)?.[1]?.trim(),
      background: computed.backgroundColor, blur: computed.backdropFilter,
      borderWidth: computed.borderTopWidth, borderColor: computed.borderTopColor,
      radius: computed.borderRadius, shadow: computed.boxShadow, zIndex: computed.zIndex,
      backdropBackground: backdrop.backgroundColor, backdropBlur: backdrop.backdropFilter,
      left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
      viewportWidth: innerWidth, viewportHeight: innerHeight,
      overflow: element.scrollWidth - element.clientWidth,
    };
  });
  expect(await page.locator(selector).evaluate(element => element.classList.contains('glass-panel'))).toBe(true);
  expect(style.webkitBlur).toBe('blur(16px)');
  expect(style.background).toBe('rgba(60, 25, 25, 0.45)');
  expect(style.blur).toBe('blur(16px)');
  expect(style.borderWidth).toBe('1px');
  expect(style.borderColor).toBe('rgba(255, 255, 255, 0.15)');
  expect(style.radius).toBe('16px');
  expect(style.shadow).toContain('rgba(255, 255, 255, 0.2) 0px 1px 0px 0px inset');
  expect(style.shadow).toContain('rgba(0, 0, 0, 0.5) 0px 10px 40px 0px');
  expect(style.zIndex).toBe('40');
  expect(style.backdropBackground).toBe('rgba(3, 5, 10, 0.38)');
  expect(style.backdropBlur).toContain('blur(3px)');
  expect(style.left).toBeGreaterThanOrEqual(0);
  expect(style.right).toBeLessThanOrEqual(style.viewportWidth);
  expect(style.top).toBeGreaterThanOrEqual(0);
  expect(style.bottom).toBeLessThanOrEqual(style.viewportHeight);
  expect(style.overflow).toBeLessThanOrEqual(1);
}

async function openSettings() {
  await page.locator('#more-toggle').click();
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
}

async function expectMinimalSettings(inspectDropdown = false) {
  await expect(page.locator('#settings-dialog')).toBeVisible();
  const audit = await page.locator('#settings-dialog').evaluate(dialog => {
    const rows = [...dialog.querySelectorAll('.setting-row')].filter(row => row.getClientRects().length > 0);
    const selects = [...dialog.querySelectorAll('select')];
    return {
      baseSelect: CSS.supports('appearance', 'base-select'),
      paragraphs: dialog.querySelectorAll('p, .settings-note, .setting-copy, .setting-help').length,
      rows: rows.map(row => ({
        bilingual: row.querySelector(':scope > span[data-en]')?.textContent.trim().length > 0,
        control: Boolean(row.querySelector(':scope > input, :scope > select, :scope > .focus-control')),
        height: row.getBoundingClientRect().height,
      })),
      selects: selects.map(select => {
        const style = getComputedStyle(select);
        return {
          id: select.id,
          scheme: style.colorScheme,
          background: style.backgroundColor,
          blur: style.backdropFilter,
          options: [...select.options].map(option => getComputedStyle(option).backgroundColor),
          describedBy: select.getAttribute('aria-describedby'),
        };
      }),
      overflow: dialog.scrollWidth - dialog.clientWidth,
    };
  });
  expect(audit.paragraphs).toBe(0);
  expect(audit.rows.length).toBeGreaterThanOrEqual(11);
  expect(audit.rows.every(row => row.bilingual && row.control)).toBe(true);
  expect(audit.rows.every(row => row.height >= 62)).toBe(true);
  expect(audit.selects).toHaveLength(5);
  expect(audit.selects.every(select => select.scheme === 'dark')).toBe(true);
  expect(audit.selects.every(select => select.background.startsWith('rgba(') && !select.background.endsWith(', 1)'))).toBe(true);
  expect(audit.selects.every(select => select.blur.includes('blur(12px)'))).toBe(true);
  expect(audit.selects.every(select => select.options.every(color => audit.baseSelect
    ? color === 'rgba(0, 0, 0, 0)' || color === 'rgba(230, 181, 102, 0.16)'
    : color === 'rgb(23, 21, 26)'))).toBe(true);
  expect(audit.selects.every(select => !select.describedBy)).toBe(true);
  expect(audit.overflow).toBeLessThanOrEqual(1);
  if (inspectDropdown) {
    expect(audit.baseSelect).toBe(true);
    const select = page.locator('#scene-theme');
    await select.click();
    await expect(select).toHaveCSS('appearance', 'base-select');
    const popup = await select.evaluate(element => {
      const style = getComputedStyle(element, '::picker(select)');
      return { open: element.matches(':open'), background: style.backgroundColor, blur: style.backdropFilter, opacity: style.opacity };
    });
    expect(popup.open).toBe(true);
    expect(popup.background).toBe('rgba(20, 17, 22, 0.78)');
    expect(popup.blur).toContain('blur(18px)');
    await expect.poll(() => select.evaluate(element => {
      const style = getComputedStyle(element, '::picker(select)');
      return `${style.opacity}/${style.transform}`;
    })).toBe('1/none');
    await shot('settings-dropdown-dark-desktop.png');
    await page.keyboard.press('Escape');
    await expect.poll(() => select.evaluate(element => element.matches(':open'))).toBe(false);
  }
}

async function expectDialogDismissal(selector, open) {
  const dialog = page.locator(selector);
  await open();
  await expect(dialog).toBeVisible();
  await dialog.locator('h2').click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(4, 4);
  await expect(dialog).toBeHidden();
  await open();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

try {
  await page.goto('http://127.0.0.1:5173/?qa', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#start-button')).toBeVisible({ timeout: 60000 });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 60000 });

  await check('nine navigation entries share borderless text BackButton markup and styling', async () => {
    const buttons = await page.locator('.back-button').evaluateAll(elements => elements.map(element => {
      const style = getComputedStyle(element);
      return {
        id: element.id, icon: element.querySelectorAll('.back-button-icon').length,
        label: element.querySelectorAll('.back-button-label[data-en]').length,
        background: style.backgroundColor, border: style.borderTopWidth, radius: style.borderRadius,
        shadow: style.boxShadow, blur: style.backdropFilter, paddingLeft: style.paddingLeft,
      };
    }));
    expect(buttons).toHaveLength(9);
    expect(buttons.every(button => button.icon === 1 && button.label === 1)).toBe(true);
    expect(buttons.every(button => button.background === 'rgba(0, 0, 0, 0)' && button.border === '0px' &&
      button.radius === '0px' && button.shadow === 'none' && button.blur === 'none' && button.paddingLeft === '0px')).toBe(true);
  });

  await check('glass-panel is isolated to the four dialogs and authorized results panel', async () => {
    const targets = await page.locator('.glass-panel').evaluateAll(elements => elements.map(element => element.id).sort());
    expect(targets).toEqual(['camera-dialog', 'credits-dialog', 'guide-dialog', 'score-complete', 'settings-dialog']);
  });

  await check('more menu Back is borderless text with gold hover and press feedback', async () => {
    await page.locator('#more-toggle').click();
    const style = await expectBackStyle('#more-close');
    expect(style.left).toBeGreaterThan(0);
    expect(style.color).toBe('rgba(244, 237, 225, 0.68)');
    await shot('back-button-text-default.png');
    await page.locator('#more-close').hover();
    await expect(page.locator('#more-close')).toHaveCSS('color', 'rgb(230, 181, 102)');
    await expect(page.locator('#more-close')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('#more-close')).toHaveCSS('border-top-width', '0px');
    await expect(page.locator('#more-close')).toHaveCSS('box-shadow', 'none');
    await expect(page.locator('#more-close')).toHaveCSS('transform', 'none');
    expect(await page.locator('#more-close').evaluate(element => getComputedStyle(element).textDecorationLine)).toBe('none');
    expect(await page.locator('#more-close').evaluate(element => getComputedStyle(element).transitionProperty)).toContain('color');
    await shot('back-button-text-hover.png');
    const box = await page.locator('#more-close').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(page.locator('#more-close')).toHaveCSS('color', 'rgb(230, 181, 102)');
    await expect(page.locator('#more-close')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('#more-close')).toHaveCSS('box-shadow', 'none');
    expect(await page.locator('#more-close').evaluate(element => getComputedStyle(element).transform)).toBe('none');
    await shot('back-button-02-more-desktop.png');
    await page.mouse.up();
    await expect(page.locator('#more-menu')).toBeHidden();
    await expect(page.locator('#mode-free')).toBeFocused();
  });

  await check('Guide Close sits in the upper-left dialog container and closes smoothly', async () => {
    const blurSamples = page.evaluate(() => new Promise(resolve => {
      const samples = [];
      const started = performance.now();
      const sample = now => {
        samples.push(getComputedStyle(document.querySelector('#guide-dialog')).backdropFilter);
        if (now - started >= 320) resolve(samples);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));
    await page.locator('#guide-open').click();
    expect(new Set(await blurSamples).size).toBe(1);
    await expect(page.locator('#guide-dialog')).toBeVisible();
    await expect(page.locator('#guide-dialog')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    await expectGlassPanel('#guide-dialog');
    await expect(page.locator('#guide-close')).toHaveCSS('color', 'rgb(230, 181, 102)');
    const style = await expectBackStyle('#guide-close', 'Close');
    const dialog = await page.locator('#guide-dialog').boundingBox();
    expect(style.left - dialog.x).toBeCloseTo(35, 0);
    expect(style.top - dialog.y).toBeCloseTo(29, 0);
    await shot('glass-guide-desktop.png');
    await shot('back-button-03-guide-desktop.png');
    await page.locator('#guide-close').click();
    await expect(page.locator('#guide-dialog')).toBeHidden();
    await expect(page.locator('#guide-open')).toBeFocused();
  });

  await check('credits Close uses the same treatment and returns to the menu', async () => {
    await page.locator('#more-toggle').click();
    await page.locator('#credits-open').click();
    await expectGlassPanel('#credits-dialog');
    await expectBackStyle('#credits-close', 'Close');
    await shot('glass-credits-desktop.png');
    await page.locator('#credits-close').click();
    await expect(page.locator('#credits-dialog')).toBeHidden();
    await expect(page.locator('#mode-free')).toBeFocused();
  });

  await page.locator('#mode-free').click();
  await expect(page.locator('#play-hud')).toHaveClass(/is-visible/);
  await settled();

  await check('Free Play Back is anchored upper-left without covering top actions', async () => {
    const style = await expectBackStyle('#return-menu');
    expect(style.left).toBeCloseTo(42, 0);
    expect(style.top).toBeCloseTo(18, 0);
    const actions = await page.locator('.top-actions').boundingBox();
    expect(style.right).toBeLessThan(actions.x);
    await shot('back-button-01-free-desktop.png');
  });

  await check('Settings keeps only bilingual rows and controls with spacious dark frosted dropdowns', async () => {
    await openSettings();
    await expectMinimalSettings(true);
    await shot('settings-panel-minimal-desktop.png');
    await page.locator('#settings-close').click();
  });

  await check('settings and camera Close buttons close their dialogs and restore input', async () => {
    await openSettings();
    await expectGlassPanel('#settings-dialog');
    await expectBackStyle('#settings-close', 'Close');
    await shot('glass-settings-desktop.png');
    await shot('back-button-04-settings-desktop.png');
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
    await expect.poll(async () => (await state()).input.enabled).toBe(true);
    await page.locator('#camera-toggle').click();
    await expectGlassPanel('#camera-dialog');
    await expectBackStyle('#camera-close', 'Close');
    await shot('glass-camera-desktop.png');
    await page.locator('#camera-close').click();
    await expect(page.locator('#camera-dialog')).toBeHidden();
    expect((await state()).input.enabled).toBe(true);
  });

  await check('Quick Tips Close is inside the drawer upper-left and closes it', async () => {
    await page.locator('#quick-tips-toggle').click();
    await expect(page.locator('#quick-tips-panel')).toHaveCSS('opacity', '1');
    const style = await expectBackStyle('#quick-tips-close');
    const panel = await page.locator('#quick-tips-panel').boundingBox();
    expect(style.left - panel.x).toBeCloseTo(21, 0);
    expect(style.top - panel.y).toBeCloseTo(19, 0);
    await shot('back-button-05-quick-tips-desktop.png');
    await page.locator('#quick-tips-close').click();
    await expect(page.locator('#quick-tips-panel')).toHaveAttribute('aria-hidden', 'true');
  });

  await page.locator('#return-menu').click();
  await expect(page.locator('#menu-panel')).toBeVisible({ timeout: 15000 });
  await page.locator('#mode-score').click();
  await expect(page.locator('#score-library')).toBeVisible();
  await settled();

  await check('Music Study library and song Back buttons are upper-left and non-overlapping', async () => {
    await expectBackStyle('#return-menu');
    await page.locator('.song-entry').first().click();
    await expect(page.locator('#score-study')).toBeVisible();
    const style = await expectBackStyle('#back-library');
    expect(style.left).toBeCloseTo(42, 0);
    expect(style.top).toBeCloseTo(82, 0);
    const panel = await page.locator('#score-panel-shell').boundingBox();
    expect(style.bottom).toBeLessThanOrEqual(panel.y);
    await shot('back-button-06-score-desktop.png');
    await page.locator('#back-library').click();
    await expect(page.locator('#score-library')).toBeVisible();
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await check('390px menu and Guide Close remain fully visible without horizontal overflow', async () => {
    await expectBackStyle('#return-menu');
    await page.locator('#more-toggle').click();
    await page.locator('#guide-menu-open').click();
    await expect(page.locator('#guide-dialog')).toBeVisible();
    await expect(page.locator('#guide-dialog')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    await expectGlassPanel('#guide-dialog');
    const style = await expectBackStyle('#guide-close', 'Close');
    expect(style.left).toBeGreaterThanOrEqual(0);
    expect(style.right).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await shot('glass-guide-mobile.png');
    await shot('back-button-07-guide-mobile.png');
    await page.locator('#guide-close').click();
    await expect(page.locator('#guide-dialog')).toBeHidden();
  });

  await check('390px settings Close remains inside the dialog and closes it', async () => {
    await openSettings();
    await expectMinimalSettings();
    await expectGlassPanel('#settings-dialog');
    const style = await expectBackStyle('#settings-close', 'Close');
    expect(style.left).toBeGreaterThanOrEqual(0);
    expect(style.right).toBeLessThanOrEqual(390);
    await shot('glass-settings-mobile.png');
    await shot('back-button-08-settings-mobile.png');
    await page.locator('#settings-close').click();
    await expect(page.locator('#settings-dialog')).toBeHidden();
  });

  await check('390px Music Study Back stays above the score panel and returns to library', async () => {
    await page.locator('.song-entry').first().click();
    await expect(page.locator('#score-study')).toBeVisible();
    const style = await expectBackStyle('#back-library');
    const panel = await page.locator('#score-panel-shell').boundingBox();
    expect(style.left).toBeGreaterThanOrEqual(0);
    expect(style.right).toBeLessThanOrEqual(390);
    expect(style.bottom).toBeLessThanOrEqual(panel.y);
    await shot('back-button-09-score-mobile.png');
    await page.locator('#back-library').click();
    await expect(page.locator('#score-library')).toBeVisible();
  });

  await check('all four dialogs ignore inside clicks and close from backdrop or Escape', async () => {
    await expectDialogDismissal('#settings-dialog', openSettings);
    await expectDialogDismissal('#camera-dialog', async () => {
      await page.locator('#camera-toggle').click();
      await expect(page.locator('#camera-dialog')).toBeVisible();
    });
    await expectDialogDismissal('#credits-dialog', async () => {
      await page.locator('#more-toggle').click();
      await page.locator('#credits-open').click();
      await expect(page.locator('#credits-dialog')).toBeVisible();
    });
    await expectDialogDismissal('#guide-dialog', async () => {
      await page.locator('#guide-open').click();
      await expect(page.locator('#guide-dialog')).toBeVisible();
    });
    await shot('dialog-dismissal-mobile.png');
  });

  await check('global Back flow has no console errors or remote runtime requests', async () => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('blob:http://127.0.0.1:5173/'))).toEqual([]);
  });

  await writeFile(new URL('back-button-results.json', out), JSON.stringify({ passed: true, checks, errors, warnings, screenshots,
    viewports: ['1440x1000', '390x844'], browser: 'Chromium', physicalDevices: 'not tested' }, null, 2));
  console.log(`${checks.length} global BackButton checks passed.`);
} catch (error) {
  console.error(errors, warnings);
  await page.screenshot({ path: fileURLToPath(new URL('back-button-failure.png', out)), fullPage: true });
  throw error;
} finally {
  await browser.close();
}
