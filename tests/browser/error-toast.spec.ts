import { expect, test } from './fixtures';

const importError = 'Choose a .tef, .txt, Playtab .json, .musicxml, .pdf, or Guitar Pro (.gp3, .gp4, .gp5, .gpx, .gp, .gtp) file.';

async function triggerImportError(page: import('@playwright/test').Page) {
  await page.getByLabel('Choose tablature file').setInputFiles({
    name: 'unsupported.mid', mimeType: 'application/octet-stream', buffer: Buffer.from('invalid'),
  });
}

test('UI-05 displays application errors in a manually dismissible top-right toast', async ({ page }) => {
  await page.goto('/');
  await triggerImportError(page);
  const toast = page.getByRole('alert').filter({ hasText: importError });
  await expect(toast).toBeVisible();
  await expect(page.locator('.score-error-toast-stack')).toHaveCSS('position', 'fixed');
  await toast.getByRole('button', { name: 'Dismiss error' }).click();
  await expect(toast).toHaveCount(0);
});

test('UI-05 automatically dismisses application error toasts after five seconds', async ({ page }) => {
  await page.goto('/');
  await triggerImportError(page);
  const toast = page.getByRole('alert').filter({ hasText: importError });
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCount(0, { timeout: 6500 });
});
