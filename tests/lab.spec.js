import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('development controls give immediate, meaningful feedback', async ({ page }) => {
  await page.goto('/lab.html');
  await page.locator('[data-controls]').click();
  const sliders = page.locator('.control-row input[type="range"]');
  await expect(sliders).toHaveCount(10);

  const before = await page.locator('[data-photo]').evaluate(element => getComputedStyle(element).filter);
  await sliders.nth(2).fill('75');
  await expect(page.locator('.control-row').nth(2).locator('output')).toHaveText('+1.0 EV');
  const after = await page.locator('[data-photo]').evaluate(element => getComputedStyle(element).filter);
  expect(after).not.toBe(before);

  await sliders.nth(1).fill('100');
  await expect(page.locator('.grain')).toHaveCSS('opacity', '0.152');
});

test('mobile lab fits and exposes clear photo and preset exports', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/lab.html');
  const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, toolbarTop: document.querySelector('.lab-toolbar').getBoundingClientRect().top, readoutBottom: document.querySelector('.preset-readout').getBoundingClientRect().bottom }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width);
  expect(layout.readoutBottom).toBeLessThanOrEqual(layout.toolbarTop + 1);
  await expect(page.locator('[data-more]')).toBeVisible();
  await expect(page.locator('[data-six]')).toBeVisible();

  await page.locator('[data-export]').click();
  await expect(page.locator('[data-export-panel]')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('[data-export-photo]')).toContainText('Export photo');
  await expect(page.locator('[data-export-xmp]')).toContainText('Export preset');
});

test('modal panels own focus and return it to their opener', async ({ page }) => {
  await page.goto('/lab.html');
  const controlsTrigger = page.locator('[data-controls]');
  await controlsTrigger.click();
  await expect(page.locator('[data-controls-panel]')).toHaveAttribute('role', 'dialog');
  await expect(page.locator('[data-close-controls]')).toBeFocused();
  await expect(page.locator('.lab')).toHaveAttribute('inert', '');
  await page.keyboard.press('Escape');
  await expect(controlsTrigger).toBeFocused();

  const exportTrigger = page.locator('[data-export]');
  await exportTrigger.click();
  await expect(page.locator('[data-export-photo]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(exportTrigger).toBeFocused();
});

test('large valid photos bypass sessionStorage and remain the active frame', async ({ page }) => {
  const source = readFileSync('public/assets/editorial-film.png');
  const largePng = Buffer.concat([source, Buffer.alloc(4_500_000)]);
  await page.goto('/');
  await page.locator('[data-file-input]').setInputFiles({ name: 'large-frame.png', mimeType: 'image/png', buffer: largePng });
  await page.waitForURL('**/lab.html');
  await expect(page.locator('[data-photo]')).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => page.locator('[data-photo]').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => sessionStorage.getItem('if-photo'))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem('if-photo-mode'))).toBe('upload');
  await page.reload();
  await expect(page.locator('[data-photo]')).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => page.locator('[data-photo]').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
});

test('processed photo can be rendered and downloaded as JPG', async ({ page }) => {
  await page.goto('/lab.html');
  await page.locator('[data-export]').click();
  const download = page.waitForEvent('download');
  await page.locator('[data-export-photo]').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/Infinite Film.*\.jpg$/);
});

test('contact sheet selection keeps the controls in sync', async ({ page }) => {
  await page.goto('/lab.html');
  await page.locator('[data-six]').click();
  await page.locator('.contact-frame').nth(1).click();
  await expect(page.locator('[data-contact]')).toHaveAttribute('aria-hidden', 'true');
  await page.locator('[data-controls]').click();
  await expect(page.locator('.control-row').first().locator('output')).toHaveText('72%');
});
