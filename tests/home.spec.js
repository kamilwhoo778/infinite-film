import { test, expect } from '@playwright/test';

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
