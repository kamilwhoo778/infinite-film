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
  await page.goto('/');

  const callToAction = page.locator('[data-scroll-to-upload]');
  await expect(callToAction).toBeVisible();
  const ctaType = await callToAction.evaluate(element => ({
    size: parseFloat(getComputedStyle(element).fontSize),
    height: element.getBoundingClientRect().height
  }));
  expect(ctaType.size).toBeGreaterThanOrEqual(14);
  expect(ctaType.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('[data-film-strip] .home-film-frame[data-marquee-copy="original"]')).toHaveCount(5);
  await expect(callToAction).toHaveCSS('background-color', 'rgb(255, 91, 56)');

  const filmStrip = page.locator('[data-film-strip]');
  const filmTrack = page.locator('[data-film-track]');
  await filmStrip.focus();
  const trackBefore = await filmTrack.evaluate(element => getComputedStyle(element).transform);
  await filmStrip.press('ArrowRight');
  await page.waitForTimeout(500);
  expect(await filmTrack.evaluate(element => getComputedStyle(element).transform)).not.toBe(trackBefore);

  const heroLine = page.locator('.home-title__line--first');
  const before = await heroLine.evaluate(element => getComputedStyle(element).transform);
  await page.evaluate(() => scrollTo(0, 420));
  await page.waitForTimeout(450);
  const after = await heroLine.evaluate(element => getComputedStyle(element).transform);
  expect(after).not.toBe(before);
});

test('mobile landing keeps the primary copy and action legible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.home-title')).toBeVisible();
  await expect(page.locator('[data-scroll-to-upload]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await page.locator('.home-intro').evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(15);
  await expect(page.locator('.home-film-frame.is-active[data-marquee-copy="original"]')).toBeVisible();
});

test('Velvia showcase remains vivid without crushing the source tonality', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto('/');

  await page.locator('[data-film-strip]').focus();
  await page.waitForTimeout(1400);
  const frame = page.locator('.home-film-frame[data-marquee-copy="original"]').filter({ hasText: 'Velvia' }).locator('.home-film-frame__image');
  const developed = await frameMetrics(page, await frame.screenshot({ animations: 'disabled' }));

  await frame.locator('img').evaluate(element => { element.style.filter = 'none'; });
  await frame.locator('.home-film-frame__grain').evaluate(element => { element.style.opacity = '0'; });
  const original = await frameMetrics(page, await frame.screenshot({ animations: 'disabled' }));

  expect(developed.tonalSpread / original.tonalSpread).toBeLessThanOrEqual(1.16);
  expect(developed.meanChroma / original.meanChroma).toBeLessThanOrEqual(1.45);
});

test('process and film library are real standalone pages', async ({ page }) => {
  await page.goto('/process.html');
  await expect(page).toHaveURL(/process\.html$/);
  await expect(page.getByRole('heading', { name: /One frame/i })).toBeVisible();
  await expect(page.locator('.process-sequence article')).toHaveCount(3);

  await page.goto('/film-library.html');
  await expect(page).toHaveURL(/film-library\.html$/);
  await expect(page.locator('.library-look')).toHaveCount(8);
  await expect(page.locator('body')).not.toContainText(/ISO\s?\d/i);
});
