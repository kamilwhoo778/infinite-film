import { test, expect } from '@playwright/test';

const tinyPng = {
  name: 'my-frame.png', mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a4sAAAAASUVORK5CYII=', 'base64')
};

test('the first screen is a working film booth, not an editor', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Give your photo a past.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a photo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Or try the sample' })).toBeVisible();
  await expect(page.locator('.booth-roll__choice')).toHaveCount(4);
  await expect(page.locator('#look-strength-control')).toHaveCount(0);
  await expect(page.locator('.booth-empty img')).toHaveAttribute('src', '/assets/film-canister-doodle.webp');
});

test('upload develops a real photo, changes looks, and preserves an optional lab', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Choose your photo' }).setInputFiles(tinyPng);
  await expect(page.locator('.booth-developed')).toHaveCount(1, { timeout: 30000 });
  await expect(page.getByRole('img', { name: 'Your original photograph' })).toBeVisible();
  const firstLook = await page.locator('.booth-look h2').textContent();
  await page.getByRole('button', { name: /Not feeling it\? Try another/ }).click();
  await expect.poll(() => page.locator('.booth-look h2').textContent()).not.toBe(firstLook);
  await page.getByRole('button', { name: '35 mm' }).click();
  await expect(page.getByRole('button', { name: '35 mm' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Fine-tune in lab' }).click();
  await expect(page).toHaveURL(/lab\.html$/);
  await expect(page.locator('[data-photo]')).toHaveJSProperty('naturalWidth', 1);
});

test('a film frame is included in the downloaded photo', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Or try the sample' }).click();
  await expect(page.locator('.booth-developed')).toHaveCount(1, { timeout: 30000 });
  await page.getByRole('button', { name: '35 mm' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save photo' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/-film\.jpg$/);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 740 }]) {
  test(`mobile booth keeps the upload and actions accessible at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Choose a photo' })).toBeVisible();
    const firstScreen = await page.evaluate(() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      uploadBottom: document.querySelector('.booth-empty .booth-button').getBoundingClientRect().bottom
    }));
    expect(firstScreen.scrollWidth).toBeLessThanOrEqual(firstScreen.width);
    expect(firstScreen.uploadBottom).toBeLessThanOrEqual(viewport.height);

    await page.getByRole('button', { name: 'Or try the sample' }).click();
    await expect(page.locator('.booth-developed')).toHaveCount(1, { timeout: 30000 });
    await expect(page.getByRole('button', { name: 'Save photo' })).toBeVisible();
    const photo = await page.evaluate(() => {
      const image = document.querySelector('.booth-original');
      const box = image.getBoundingClientRect();
      return { width: box.width, height: box.height, ratio: image.naturalWidth / image.naturalHeight };
    });
    expect(Math.abs(photo.width / photo.height - photo.ratio)).toBeLessThan(.02);
  });
}

test('the film library and process remain separate pages', async ({ page }) => {
  await page.goto('/process.html');
  await expect(page.getByRole('heading', { name: /Drop it\. Develop it\. Love it\./i })).toBeVisible();
  await page.goto('/film-library.html');
  await expect(page.locator('.library-look')).toHaveCount(9);
});
