import { openFile } from './support/file';
import { expect, test, type Page } from './fixtures';
import { enterEditMode } from './support/edit';
import { openLibrary } from './support/library';
import { runCommand } from './support/ribbon';
import { resetAppearance } from './support/appearance';

// The suite shares one account, and these tests change its stored appearance;
// the reset keeps every other spec on the defaults.
test.afterEach(async ({ page }) => { await resetAppearance(page); });

async function openAppearance(page: Page) {
  await page.getByRole('button', { name: 'Appearance' }).click();
  const dialog = page.getByRole('dialog', { name: 'Appearance' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function storedPreferences(page: Page) {
  return page.evaluate(() => fetch('/api/account', { headers: { Accept: 'application/json' } }).then(r => r.json()).then(j => j.preferences));
}

async function chooseColourMode(page: Page) {
  const dialog = await openAppearance(page);
  await dialog.getByLabel('Dark').check();
  await page.keyboard.press('Escape');
  await expect.poll(() => storedPreferences(page), { timeout: 15000 }).toEqual({ colorMode: 'dark' });
}

test('the colour mode survives a reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  await chooseColourMode(page);

  await page.reload();
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  expect(await page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  const dialog = await openAppearance(page);
  await expect(dialog.getByLabel('Dark')).toBeChecked();
});

// Its own account: signing out destroys the session record, and the suite's
// shared account must stay signed in for every other spec.
test('the colour mode survives signing out and signing back in', async ({ browser }) => {
  const context = await browser.newContext({ storageState: undefined });
  const page = await context.newPage();
  const email = `appearance-${Date.now()}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('password');
  await page.getByLabel('Repeat password').fill('password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('/');

  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  await chooseColourMode(page);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Email address')).toBeVisible({ timeout: 20000 });
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  expect(await page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  await context.close();
});

test('a score keeps its own typeface and text size, saved with it', async ({ page }) => {
  const title = `Display ${Date.now()}`;
  await page.goto('/');
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await runCommand(page, 'Score settings…');
  const settings = page.getByRole('dialog', { name: 'Score settings' });
  await settings.getByLabel('Title', { exact: true }).fill(title);
  const typeface = settings.getByLabel('Score typeface');
  await typeface.selectOption('edwin');
  expect(await typeface.evaluate(element => getComputedStyle(element).fontFamily)).toContain('Edwin');
  expect(await settings.locator('option[value="edwin"]').evaluate(element => getComputedStyle(element).fontFamily)).toContain('Edwin');
  const typefaceBox = await typeface.boundingBox();
  const sampleBox = await settings.locator('.settings-face-sample').boundingBox();
  expect(Math.abs((typefaceBox!.y + typefaceBox!.height) - (sampleBox!.y + sampleBox!.height))).toBeLessThanOrEqual(1);
  await settings.getByLabel('Score text size').fill('120');
  await settings.getByRole('button', { name: 'Apply settings' }).click();
  await openFile(page, '＋ Save to library');
  await expect(page.getByRole('status').filter({ hasText: 'Saved' }).first()).toBeVisible({ timeout: 15000 });

  // The account stores the colour mode only; the typeface and size travel with the score.
  expect(await storedPreferences(page)).not.toHaveProperty('scoreFace');

  await page.reload();
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  await openLibrary(page, title);
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible({ timeout: 45000 });
  await enterEditMode(page);
  await runCommand(page, 'Score settings…');
  const reopened = page.getByRole('dialog', { name: 'Score settings' });
  await expect(reopened.getByLabel('Score typeface')).toHaveValue('edwin');
  await expect(reopened.getByLabel('Score text size')).toHaveValue('120');
});
