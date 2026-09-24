import { test, expect } from '@playwright/test';

test('landing explains the product with a working film preview and upload path', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /MAKE IT FEEL LIKE FILM/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload a photo', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /One frame.*Three directions/i })).toBeVisible();

  const nightFlash = page.getByRole('button', { name: /Night Flash/ });
  await nightFlash.click();
  await expect(nightFlash).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Sample direction: Night Flash/)).toBeVisible();

  const compare = page.getByRole('slider', { name: 'Compare original and look' });
  await compare.focus();
  await page.keyboard.press('ArrowRight');
  await expect(compare).toHaveValue('53');

  await page.getByRole('button', { name: 'Upload a photo', exact: true }).click();
  await expect(page.locator('#upload')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Upload a photograph' })).toBeVisible();
  await page.getByRole('link', { name: 'Develop the demo frame' }).click();
  await expect(page).toHaveURL(/lab\.html$/);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 740 }]) {
  test(`mobile landing fits ${viewport.width}px without cutting the photo or controls`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /MAKE IT FEEL LIKE FILM/i })).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Compare original and look' })).toBeVisible();

    const measurements = await page.evaluate(() => {
      const selectors = ['.hero-line', '.film-preview__image', '.film-preview__profile-list', '.drop-zone', '.footer-word'];
      return {
        scrollWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
        items: selectors.flatMap(selector => [...document.querySelectorAll(selector)].map(element => {
          const box = element.getBoundingClientRect();
          return { selector, left: box.left, right: box.right, width: box.width };
        })),
        fit: getComputedStyle(document.querySelector('.film-preview__image > img')).objectFit
      };
    });

    expect(measurements.scrollWidth).toBeLessThanOrEqual(viewport.width);
    expect(measurements.fit).toBe('contain');
    measurements.items.forEach(item => {
      expect(item.left, item.selector).toBeGreaterThanOrEqual(0);
      expect(item.right, item.selector).toBeLessThanOrEqual(viewport.width + 1);
    });
    await expect(page.getByRole('button', { name: 'Upload a photograph' })).toBeVisible();
  });
}

test('process and film library remain standalone pages', async ({ page }) => {
  await page.goto('/process.html');
  await expect(page).toHaveURL(/process\.html$/);
  await expect(page.getByRole('heading', { name: /One frame/i })).toBeVisible();
  await expect(page.locator('.process-sequence article')).toHaveCount(3);

  await page.goto('/film-library.html');
  await expect(page.locator('.library-look')).toHaveCount(8);
  await expect(page.locator('body')).not.toContainText(/ISO\s?\d/i);
});
