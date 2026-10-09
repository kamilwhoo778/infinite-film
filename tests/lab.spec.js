import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function openMoreActions(page) {
  const menu = page.locator('.lab-toolbar__more');
  if (!(await menu.evaluate(element => element.open))) await menu.locator('summary').click();
}

async function openFineTune(page) {
  await openMoreActions(page);
  const trigger = page.locator('[data-controls]');
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
}

test('development controls give immediate, meaningful feedback', async ({ page }) => {
  await page.goto('/lab.html');
  await openFineTune(page);
  const sliders = page.locator('.control-row input[type="range"]');
  await expect(sliders).toHaveCount(14);

  const before = await page.locator('[data-photo]').evaluate(element => getComputedStyle(element).filter);
  await sliders.nth(2).fill('75');
  await expect(page.locator('.control-row').nth(2).locator('output')).toHaveText('+1.0 EV');
  const after = await page.locator('[data-photo]').evaluate(element => getComputedStyle(element).filter);
  expect(after).not.toBe(before);

  await page.locator('[data-panel-tab="film"]').click();
  await sliders.nth(1).fill('100');
  await expect(page.locator('.grain')).toHaveCSS('opacity', '0.152');
});

test('another look keeps rolling through different film results without opening an editor', async ({ page }) => {
  await page.goto('/lab.html');
  const name = page.locator('[data-preset-name]');
  const reroll = page.locator('[data-reroll]');
  await expect(page.locator('[data-controls-panel]')).toHaveAttribute('aria-hidden', 'true');
  let previous = await name.textContent();
  for (let roll = 0; roll < 4; roll += 1) {
    await reroll.click();
    await expect.poll(() => name.textContent()).not.toBe(previous);
    previous = await name.textContent();
  }
  await expect(page.locator('[data-controls-panel]')).toHaveAttribute('aria-hidden', 'true');
});

test('scroll zooms the canvas toward the cursor and double-click resets it', async ({ page }) => {
  await page.goto('/lab.html');
  const wrap = page.locator('.lab-photo-wrap');
  const zoomLayer = page.locator('[data-photo-zoom]');
  const readout = page.locator('[data-zoom-readout]');

  const identityTransform = await zoomLayer.evaluate(el => getComputedStyle(el).transform);
  await expect(readout).not.toHaveClass(/is-visible/);

  const box = await wrap.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => zoomLayer.evaluate(el => getComputedStyle(el).transform)).not.toBe(identityTransform);
  await expect(wrap).toHaveAttribute('data-zoomed', 'true');
  await expect(readout).toHaveClass(/is-visible/);
  const zoomedInText = await readout.textContent();
  expect(parseInt(zoomedInText, 10)).toBeGreaterThan(100);

  // Dragging while zoomed pans the transformed layer (translate values change).
  const beforePan = await zoomLayer.evaluate(el => getComputedStyle(el).transform);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, { steps: 5 });
  await page.mouse.up();
  const afterPan = await zoomLayer.evaluate(el => getComputedStyle(el).transform);
  expect(afterPan).not.toBe(beforePan);

  // Double-click resets back to 100%.
  await wrap.dblclick({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(wrap).toHaveAttribute('data-zoomed', 'false');
  await expect(readout).not.toHaveClass(/is-visible/);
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
  await page.setViewportSize({ width: 1833, height: 880 });
  await page.goto('/lab.html');
  const controlsTrigger = page.locator('[data-controls]');
  const panel = page.locator('[data-controls-panel]');
  const photo = page.locator('.lab-photo-wrap');
  // The random-look playground opens on the photograph; fine-tuning is opt-in.
  await expect(panel).toHaveAttribute('aria-hidden', 'true');
  await expect(controlsTrigger).toHaveAttribute('aria-expanded', 'false');
  await openMoreActions(page);
  await controlsTrigger.click();
  await expect(panel).toHaveAttribute('aria-hidden', 'false');
  await expect(controlsTrigger).toHaveAttribute('aria-expanded', 'true');
  await expect(photo).toBeVisible();
  const desktopGeometry = await page.evaluate(() => {
    const photoBox = document.querySelector('.lab-photo-wrap').getBoundingClientRect();
    const panelBox = document.querySelector('[data-controls-panel]').getBoundingClientRect();
    return { photoRight: photoBox.right, panelLeft: panelBox.left, photoWidth: photoBox.width, objectFit: getComputedStyle(document.querySelector('.lab-photo')).objectFit };
  });
  expect(desktopGeometry.photoRight).toBeLessThanOrEqual(desktopGeometry.panelLeft + 1);
  expect(desktopGeometry.photoWidth).toBeLessThanOrEqual(1088);
  expect(desktopGeometry.objectFit).toBe('contain');
  await page.keyboard.press('Escape');
  await expect(controlsTrigger).toBeFocused();
  await expect(panel).toHaveAttribute('aria-hidden', 'true');

  await page.setViewportSize({ width: 390, height: 844 });
  await controlsTrigger.click();
  const mobileGeometry = await page.evaluate(() => {
    const photoBox = document.querySelector('.lab-photo-wrap').getBoundingClientRect();
    const panelBox = document.querySelector('[data-controls-panel]').getBoundingClientRect();
    return { photoBottom: photoBox.bottom, panelTop: panelBox.top, panelBottom: panelBox.bottom, viewportHeight: innerHeight, objectFit: getComputedStyle(document.querySelector('.lab-photo')).objectFit };
  });
  expect(mobileGeometry.panelTop).toBeGreaterThanOrEqual(mobileGeometry.photoBottom - 1);
  expect(mobileGeometry.panelBottom).toBeLessThanOrEqual(mobileGeometry.viewportHeight + 1);
  expect(mobileGeometry.objectFit).toBe('contain');
});

test('Basic and Film tabs expose the intended controls without changing values', async ({ page }) => {
  await page.goto('/lab.html');
  await openFineTune(page);

  const basicTab = page.locator('[data-panel-tab="basic"]');
  const filmTab = page.locator('[data-panel-tab="film"]');
  await expect(basicTab).toHaveAttribute('aria-selected', 'true');
  await expect(filmTab).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('.control-row:visible')).toHaveCount(7);
  await expect(page.locator('.control-row:visible label')).toHaveText([
    'Color density', 'Exposure', 'Contrast', 'Temperature', 'Tint', 'Skin texture', 'Look amount'
  ]);

  const exposureValueBefore = await page.locator('[data-control="2"] output').textContent();
  await filmTab.click();
  await expect(filmTab).toHaveAttribute('aria-selected', 'true');
  await expect(basicTab).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('.control-row:visible')).toHaveCount(7);
  await expect(page.locator('.control-row:visible label')).toHaveText([
    'Grain amount', 'Black fade', 'Vignette', 'Push / pull', 'Negative format', 'Highlight bloom', 'Red halation'
  ]);

  await basicTab.click();
  await expect(page.locator('[data-control="2"] output')).toHaveText(exposureValueBefore);

  await filmTab.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(basicTab).toBeFocused();
  await expect(basicTab).toHaveAttribute('aria-selected', 'true');
});

test('Reroll and Controls use a quiet translucent tint, not a solid fill', async ({ page }) => {
  await page.goto('/lab.html');
  const reroll = page.locator('[data-reroll]');
  const controlsTrigger = page.locator('[data-controls]');

  const otherTool = page.locator('[data-inspect]');
  await expect(otherTool).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  // Reroll and an open Controls are the two "primary" commands: a soft accent-tinted
  // material (translucent, low alpha), never an opaque/solid filled button.
  const rerollAlpha = await reroll.evaluate(el => parseFloat(getComputedStyle(el).backgroundColor.split(',')[3]));
  expect(rerollAlpha).toBeGreaterThan(0);
  expect(rerollAlpha).toBeLessThan(.3);
  await expect(reroll).toHaveCSS('color', 'rgb(255, 99, 56)');

  await openMoreActions(page);
  await controlsTrigger.click();
  await expect(controlsTrigger).toHaveAttribute('aria-expanded', 'true');
  await expect(controlsTrigger).toHaveCSS('color', 'rgb(255, 99, 56)');
  const controlsAlpha = await controlsTrigger.evaluate(el => parseFloat(getComputedStyle(el).backgroundColor.split(',')[3]));
  expect(controlsAlpha).toBeGreaterThan(0);
  expect(controlsAlpha).toBeLessThan(.3);

  await controlsTrigger.click();
  await expect(controlsTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect(controlsTrigger).not.toHaveCSS('color', 'rgb(255, 99, 56)');
  await expect(controlsTrigger).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

test('lab toolbar commands share square corners, including the primary Reroll action', async ({ page }) => {
  await page.goto('/lab.html');
  const buttons = page.locator('.lab-toolbar button');
  await expect(buttons).toHaveCount(9);
  const cornerRadii = await buttons.evaluateAll(elements => elements.map(element => getComputedStyle(element).borderTopLeftRadius));
  expect(new Set(cornerRadii)).toEqual(new Set(['0px']));
});

test('no horizontal overflow at 768, 1280 and 1440 px with adjustments open', async ({ page }) => {
  for (const width of [768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/lab.html');
    const trigger = page.locator('[data-controls]');
    await openFineTune(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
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
  await page.getByRole('button', { name: 'Choose your photo' }).setInputFiles({ name: 'large-frame.png', mimeType: 'image/png', buffer: largePng });
  await expect(page.getByRole('button', { name: 'Fine-tune in lab' })).toBeEnabled();
  await page.getByRole('button', { name: 'Fine-tune in lab' }).click();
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
  await openFineTune(page);
  await expect(page.locator('.control-row').first().locator('output')).toHaveText('72%');
});

test('inspect mode gives a precise before and after review surface', async ({ page }) => {
  await page.goto('/lab.html');
  await openMoreActions(page);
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
  await expect(page.locator('[data-family]')).toHaveText('KODAK PORTRA 400 — INSPIRED');
  const firstName = await page.locator('[data-preset-name]').textContent();
  await page.locator('[data-reroll]').click();
  await expect(page.locator('[data-advance-state]')).toHaveText('ADV');
  await expect(page.locator('[data-advance-state]')).toHaveText('READY');
  await openMoreActions(page);
  await page.locator('[data-undo]').click();
  await expect(page.locator('[data-preset-name]')).toHaveText(firstName);

  const controlsTrigger = page.locator('[data-controls]');
  if ((await controlsTrigger.getAttribute('aria-expanded')) !== 'true') await controlsTrigger.click();
  await page.locator('[data-save-develop]').click();
  await expect(page.locator('[data-develop-list] button')).toHaveCount(1);
  await expect(page.locator('[data-recipe-id]')).toContainText('IF-');
});

test('roll workspace applies one recipe across multiple frames', async ({ page }) => {
  const source = readFileSync('public/assets/editorial-film.png');
  await page.goto('/lab.html');
  await openMoreActions(page);
  await page.locator('[data-roll]').click();
  await page.locator('[data-roll-input]').setInputFiles([
    { name: 'frame-01.png', mimeType: 'image/png', buffer: source },
    { name: 'frame-02.png', mimeType: 'image/png', buffer: source }
  ]);
  await expect(page.locator('[data-roll-list] button')).toHaveCount(2);
  await expect(page.locator('[data-roll-panel]')).toHaveAttribute('aria-hidden', 'false');
  await expect.poll(() => page.locator('[data-roll-panel]').evaluate(panel => getComputedStyle(panel).opacity)).toBe('1');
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
