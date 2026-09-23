import { test, expect } from '@playwright/test';

async function frameMetrics(page, screenshot) {
  return page.evaluate(async source => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const luminances = [];
    let chroma = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i]; const g = pixels[i + 1]; const b = pixels[i + 2];
      luminances.push(.2126 * r + .7152 * g + .0722 * b);
      chroma += Math.max(r, g, b) - Math.min(r, g, b);
    }
    luminances.sort((a, b) => a - b);
    const percentile = fraction => luminances[Math.floor((luminances.length - 1) * fraction)];
    return {
      tonalSpread: percentile(.95) - percentile(.05),
      meanChroma: chroma / (pixels.length / 4)
    };
  }, `data:image/png;base64,${screenshot.toString('base64')}`);
}

test('landing hierarchy is readable and scroll produces visible GSAP motion', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('if-intro', '1'));
  await page.goto('/');

  const callToAction = page.locator('[data-scroll-to-upload]');
  await expect(callToAction).toBeVisible();
  const ctaType = await callToAction.evaluate(element => ({
    size: parseFloat(getComputedStyle(element).fontSize),
    height: element.getBoundingClientRect().height
  }));
  expect(ctaType.size).toBeGreaterThanOrEqual(14);
  expect(ctaType.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.hero-kicker')).not.toContainText('●');

  const heroLine = page.locator('.hero-line--a');
  const before = await heroLine.evaluate(element => getComputedStyle(element).transform);
  await page.evaluate(() => scrollTo(0, 420));
  await page.waitForTimeout(450);
  const after = await heroLine.evaluate(element => getComputedStyle(element).transform);
  expect(after).not.toBe(before);
});

test('mobile landing keeps the primary copy and action legible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => sessionStorage.setItem('if-intro', '1'));
  await page.goto('/');
  await expect(page.locator('.hero-title')).toBeVisible();
  await expect(page.locator('[data-scroll-to-upload]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await page.locator('.hero-kicker').evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(11);
});

test('Velvia showcase remains vivid without crushing the source tonality', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.addInitScript(() => sessionStorage.setItem('if-intro', '1'));
  await page.goto('/');

  const frame = page.locator('.dna-tile').filter({ hasText: 'Velvia' }).locator('.dna-tile__frame');
  await frame.scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);
  const developed = await frameMetrics(page, await frame.screenshot({ animations: 'disabled' }));

  await frame.locator('img').evaluate(element => { element.style.filter = 'none'; });
  await frame.locator('.dna-tile__grain').evaluate(element => { element.style.opacity = '0'; });
  const original = await frameMetrics(page, await frame.screenshot({ animations: 'disabled' }));

  expect(developed.tonalSpread / original.tonalSpread).toBeLessThanOrEqual(1.16);
  expect(developed.meanChroma / original.meanChroma).toBeLessThanOrEqual(1.45);
});
