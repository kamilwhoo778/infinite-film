import { test, expect } from '@playwright/test';

test('landing explains the product with a working film preview and upload path', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /MAKE IT FEEL LIKE FILM/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a photo', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a photo', exact: true })).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.film-preview__profile').first()).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.film-preview__continue')).toHaveCSS('border-radius', '0px');
  await expect(page.getByRole('heading', { name: /One frame.*Three directions/i })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(1);

  const nightScan = page.getByRole('button', { name: /Vision3 500T/ });
  await nightScan.click();
  await expect(nightScan).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.film-preview__selected')).toContainText(/Tungsten balance/);
  await expect(page.locator('#look-strength-control')).toHaveCount(0);

  const compare = page.getByRole('slider', { name: 'Compare original and developed' });
  await compare.focus();
  await page.keyboard.press('ArrowRight');
  await expect(compare).toHaveValue('53');

  await page.getByRole('button', { name: 'Choose a photo', exact: true }).click();
  await expect(page.locator('#film-preview')).toBeInViewport();
  await expect(page.getByLabel('Add your photo')).toBeVisible();
  await page.getByRole('button', { name: 'Open this look in the lab' }).click();
  await expect(page).toHaveURL(/lab\.html$/);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 740 }]) {
  test(`mobile landing fits ${viewport.width}px without cutting the photo or controls`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /MAKE IT FEEL LIKE FILM/i })).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Compare original and developed' })).toBeVisible();
    await expect.poll(() => page.locator('.film-preview__media > img').evaluateAll(images => images[0]?.naturalWidth || 0)).toBeGreaterThan(0);

    const measurements = await page.evaluate(() => {
      const selectors = ['.hero-line', '.film-preview__image', '.film-preview__profile-list', '.footer-word'];
      return {
        scrollWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
        items: selectors.flatMap(selector => [...document.querySelectorAll(selector)].map(element => {
          const box = element.getBoundingClientRect();
          return { selector, left: box.left, right: box.right, width: box.width };
        })),
        fit: getComputedStyle(document.querySelector('.film-preview__media > img')).objectFit,
        mediaRatio: (() => { const media = document.querySelector('.film-preview__media').getBoundingClientRect(); return media.width / media.height; })(),
        imageRatio: (() => { const image = document.querySelector('.film-preview__media > img'); return image.naturalWidth / image.naturalHeight; })()
      };
    });

    expect(measurements.scrollWidth).toBeLessThanOrEqual(viewport.width);
    expect(measurements.fit).toBe('fill');
    expect(Math.abs(measurements.mediaRatio - measurements.imageRatio)).toBeLessThan(.02);
    measurements.items.forEach(item => {
      expect(item.left, item.selector).toBeGreaterThanOrEqual(0);
      expect(item.right, item.selector).toBeLessThanOrEqual(viewport.width + 1);
    });
    await expect(page.getByLabel('Add your photo')).toBeVisible();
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

test('lab uses relevant photo controls without fictional camera metadata or rounded controls', async ({ page }) => {
  await page.goto('/lab.html');
  await expect(page.locator('.stage-meta')).not.toContainText(/ISO|35\s?MM|f\s?\/\s?2\.8|TTL/i);
  await expect(page.locator('.exposure-meter')).toHaveCount(0);
  await expect(page.locator('.lab-toolbar .tool').first()).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.controls-panel')).toHaveCSS('border-radius', '0px');
});

test('landing photo preview uses the chosen film response in the lab', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Add your photo').setInputFiles({
    name: 'portrait.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a4sAAAAASUVORK5CYII=', 'base64')
  });
  await expect(page.getByText('portrait.png')).toBeVisible();
  await expect.poll(() => page.locator('.film-preview__developed img').getAttribute('src')).toMatch(/^blob:/);
  await page.getByRole('button', { name: /Vision3 500T/ }).click();
  await page.getByRole('button', { name: 'Edit this photo' }).click();
  await expect(page).toHaveURL(/lab\.html$/);
  await expect(page.locator('[data-preset-name]')).toContainText('Vision3 500T');
  await expect(page.locator('[data-photo]')).toHaveJSProperty('naturalWidth', 1);
});

test('look strength stays available as an optional refinement', async ({ page }) => {
  await page.goto('/');
  const adjustment = page.locator('.film-preview__strength');
  const toggle = page.getByRole('button', { name: /Look strength/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#look-strength-control')).toHaveCount(0);
  await toggle.click();
  const range = page.getByRole('slider', { name: 'Look strength' });
  await expect(range).toBeVisible();
  await range.fill('65');
  await expect(adjustment.locator('output')).toHaveText('65%');
});

test('before/after can be changed from both the range and the photo divider', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.film-preview__developed img')).toHaveAttribute('src', /^blob:/);
  const range = page.getByRole('slider', { name: 'Compare original and developed' });
  const developed = page.locator('.film-preview__developed');
  const divider = page.locator('.film-preview__divider');

  await range.fill('70');
  await expect.poll(() => divider.evaluate(element => element.style.left)).toBe('70%');
  await expect.poll(() => developed.evaluate(element => element.style.clipPath)).toContain('70%');

  const box = await divider.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 100, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => range.inputValue()).not.toBe('70');
  await expect.poll(() => divider.evaluate(element => element.style.left)).not.toBe('70%');
});
