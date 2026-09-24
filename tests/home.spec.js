import { test, expect } from '@playwright/test';

test('editorial landing restores the approved section hierarchy and React motion', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.hero-line')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: /MAKE IT FEEL LIKE FILM/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load a frame' })).toBeVisible();
  await expect(page.locator('.feature-frame')).toBeVisible();
  await expect(page.locator('.camera-story__detail')).toBeAttached();
  await expect(page.locator('.dna-list > div')).toHaveCount(3);
  await expect(page.locator('.brand-signature__loop')).toBeAttached();

  const heroLine = page.locator('.hero-line--a');
  const before = await heroLine.evaluate(element => getComputedStyle(element).transform);
  await page.evaluate(() => scrollTo(0, 500));
  await page.waitForTimeout(350);
  expect(await heroLine.evaluate(element => getComputedStyle(element).transform)).not.toBe(before);
});

test('mobile landing has no horizontal overflow or clipped hero type', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForTimeout(1100);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const viewportWidth = await page.evaluate(() => innerWidth);
  const lineBoxes = await page.locator('.hero-line').evaluateAll(lines => lines.map(line => line.getBoundingClientRect().toJSON()));
  lineBoxes.forEach(box => {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(viewportWidth + 1);
  });

  const cta = page.getByRole('button', { name: 'Load a frame' });
  await expect(cta).toBeVisible();
  expect(await cta.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.frame-image')).toBeAttached();
});

test('landing actions reach upload and preserve the demo lab route', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load a frame' }).click();
  await expect(page.locator('#upload')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Upload a photograph' })).toBeVisible();
  await page.getByRole('link', { name: 'Develop the demo frame' }).click();
  await expect(page).toHaveURL(/lab\.html$/);
});

test('process and film library remain standalone pages', async ({ page }) => {
  await page.goto('/process.html');
  await expect(page).toHaveURL(/process\.html$/);
  await expect(page.getByRole('heading', { name: /One frame/i })).toBeVisible();
  await expect(page.locator('.process-sequence article')).toHaveCount(3);

  await page.goto('/film-library.html');
  await expect(page).toHaveURL(/film-library\.html$/);
  await expect(page.locator('.library-look')).toHaveCount(8);
  await expect(page.locator('body')).not.toContainText(/ISO\s?\d/i);
});
