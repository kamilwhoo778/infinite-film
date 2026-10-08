import { test, expect } from '@playwright/test';

test('landing promises a playful film roll and the upload instantly develops a photo', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /MAKE IT FEEL LIKE FILM/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload a photo', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload a photo', exact: true })).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.film-preview__roll')).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.film-preview__continue')).toHaveCSS('border-radius', '0px');
  await expect(page.getByRole('heading', { name: /One frame.*Keep rolling/i })).toBeVisible();
  await expect(page.locator('.hero-foot')).toContainText('Keep rolling until it feels right.');
  await expect(page.locator('input[type="file"]')).toHaveCount(1);

  const previousMood = await page.locator('.film-preview__selected strong').textContent();
  await page.getByRole('button', { name: 'Roll another mood' }).click();
  await expect.poll(() => page.locator('.film-preview__selected strong').textContent()).not.toBe(previousMood);
  await expect(page.locator('#look-strength-control')).toHaveCount(0);

  const compare = page.getByRole('slider', { name: 'Compare original and developed' });
  await compare.focus();
  await page.keyboard.press('ArrowRight');
  await expect(compare).toHaveValue('53');

  const fileChooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload a photo', exact: true }).click();
  await (await fileChooser).setFiles({
    name: 'instant-frame.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a4sAAAAASUVORK5CYII=', 'base64')
  });
  await expect(page).toHaveURL(/lab\.html$/);
  await expect.poll(() => page.locator('[data-photo]').evaluate(image => image.naturalWidth)).toBe(1);
  await expect(page.locator('[data-preset-name]')).not.toBeEmpty();
  await expect(page.locator('[data-controls-panel]')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('[data-reroll]')).toBeVisible();
  await expect(page.locator('[data-export]')).toContainText('Save photo');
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

test('landing photo gets a film result before entering the rolling experience', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Add your photo').setInputFiles({
    name: 'portrait.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a4sAAAAASUVORK5CYII=', 'base64')
  });
  await expect(page.getByText('portrait.png')).toBeVisible();
  await expect.poll(() => page.locator('.film-preview__developed img').getAttribute('src')).toMatch(/^blob:/);
  const selectedMood = await page.locator('.film-preview__selected strong').textContent();
  await page.getByRole('button', { name: 'Roll another mood' }).click();
  await expect.poll(() => page.locator('.film-preview__selected strong').textContent()).not.toBe(selectedMood);
  const mood = await page.locator('.film-preview__selected strong').textContent();
  await page.getByRole('button', { name: 'Keep this photo' }).click();
  await expect(page).toHaveURL(/lab\.html$/);
  await expect(page.locator('[data-preset-name]')).toContainText(mood);
  await expect(page.locator('[data-photo]')).toHaveJSProperty('naturalWidth', 1);
});

test('landing preview stays playful and keeps editor controls out of the way', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#look-strength-control')).toHaveCount(0);
  await expect(page.locator('.film-preview__profile-list')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Roll another mood' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'See this look' })).toBeVisible();
});

test('film animations stay active even when the system requests reduced motion', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Roll another mood' }).click();
  await expect(page.locator('.film-preview__developing')).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.getByRole('button', { name: 'Roll another mood' }).click();
  await expect(page.locator('.film-preview__developing')).toBeVisible();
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
