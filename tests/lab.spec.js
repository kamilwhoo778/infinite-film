import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('development controls give immediate, meaningful feedback', async ({ page }) => {
  await page.goto('/lab.html');
  await page.locator('[data-controls]').click();
  const sliders = page.locator('.control-row input[type="range"]');
  await expect(sliders).toHaveCount(14);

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
  await expect(page.locator('[data-photo]')).toHaveCSS('object-fit', 'contain');
  const photoGeometry = await page.locator('[data-photo]').evaluate(image => {
    const frame = image.closest('.lab-photo-wrap').getBoundingClientRect();
    return { frameRatio: frame.width / frame.height, imageRatio: image.naturalWidth / image.naturalHeight };
  });
  expect(Math.abs(photoGeometry.frameRatio - photoGeometry.imageRatio)).toBeLessThan(.03);

  await page.locator('[data-export]').click();
  await expect(page.locator('[data-export-panel]')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('[data-export-photo]')).toContainText('Export photo');
  await expect(page.locator('[data-export-xmp]')).toContainText('Export Lightroom interpretation');
});

test('adjustments dock beside the photograph without blocking the workspace', async ({ page }) => {
  await page.goto('/lab.html');
  const controlsTrigger = page.locator('[data-controls]');
  await controlsTrigger.click();
  const panel = page.locator('[data-controls-panel]');
  const photo = page.locator('.lab-photo-wrap');
  await expect(panel).toHaveAttribute('aria-hidden', 'false');
  await expect(controlsTrigger).toHaveAttribute('aria-expanded', 'true');
  await expect(photo).toBeVisible();
  const desktopGeometry = await page.evaluate(() => {
    const photoBox = document.querySelector('.lab-photo-wrap').getBoundingClientRect();
    const panelBox = document.querySelector('[data-controls-panel]').getBoundingClientRect();
    return { photoRight: photoBox.right, panelLeft: panelBox.left };
  });
  expect(desktopGeometry.photoRight).toBeLessThanOrEqual(desktopGeometry.panelLeft + 1);
  await page.keyboard.press('Escape');
  await expect(controlsTrigger).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await controlsTrigger.click();
  const mobileGeometry = await page.evaluate(() => {
    const photoBox = document.querySelector('.lab-photo-wrap').getBoundingClientRect();
    const panelBox = document.querySelector('[data-controls-panel]').getBoundingClientRect();
    return { photoBottom: photoBox.bottom, panelTop: panelBox.top, panelBottom: panelBox.bottom, viewportHeight: innerHeight };
  });
  expect(mobileGeometry.panelTop).toBeGreaterThanOrEqual(mobileGeometry.photoBottom - 1);
  expect(mobileGeometry.panelBottom).toBeLessThanOrEqual(mobileGeometry.viewportHeight + 1);
});

test('modal panels own focus and return it to their opener', async ({ page }) => {
  await page.goto('/lab.html');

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

test('inspect mode gives a precise before and after review surface', async ({ page }) => {
  await page.goto('/lab.html');
  await page.locator('[data-inspect]').click();
  await expect(page.locator('[data-inspect-panel]')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('[data-inspect-original]')).toBeVisible();
  await expect(page.locator('[data-inspect-developed]')).toBeVisible();
  await expect(page.locator('[data-histogram]')).toBeVisible();
  await expect(page.locator('[data-output-profile]')).toContainText('sRGB');
  await page.locator('[data-zoom="100"]').click();
  await expect(page.locator('[data-inspect-viewport]')).toHaveAttribute('data-zoom', '100');
});

test('develop history can undo, save and restore a named look', async ({ page }) => {
  await page.goto('/lab.html');
  const firstName = await page.locator('[data-preset-name]').textContent();
  await page.locator('[data-reroll]').click();
  await expect(page.locator('[data-advance-state]')).toHaveText('ADV');
  await expect(page.locator('[data-advance-state]')).toHaveText('READY');
  await page.locator('[data-undo]').click();
  await expect(page.locator('[data-preset-name]')).toHaveText(firstName);

  await page.locator('[data-save-develop]').click();
  await page.locator('[data-controls]').click();
  await expect(page.locator('[data-develop-list] button')).toHaveCount(1);
  await expect(page.locator('[data-recipe-id]')).toContainText('IF-');
});

test('roll workspace applies one recipe across multiple frames', async ({ page }) => {
  const source = readFileSync('public/assets/editorial-film.png');
  await page.goto('/lab.html');
  await page.locator('[data-roll]').click();
  await page.locator('[data-roll-input]').setInputFiles([
    { name: 'frame-01.png', mimeType: 'image/png', buffer: source },
    { name: 'frame-02.png', mimeType: 'image/png', buffer: source }
  ]);
  await expect(page.locator('[data-roll-list] button')).toHaveCount(2);
  await page.locator('[data-roll-list] button').nth(1).click();
  await expect(page.locator('[data-roll-current]')).toContainText('FRAME 02');
  await page.locator('[data-set-reference]').click();
  await expect(page.locator('[data-roll-list] button').nth(1)).toHaveAttribute('data-reference', 'true');
});

test('export explains color space and Lightroom interpretation', async ({ page }) => {
  await page.goto('/lab.html');
  await page.locator('[data-export]').click();
  await expect(page.locator('[data-export-panel]')).toContainText('sRGB');
  await expect(page.locator('[data-export-panel]')).toContainText('Lightroom interpretation');
  await expect(page.locator('[data-export-size-option]')).toHaveValue('full');
});
