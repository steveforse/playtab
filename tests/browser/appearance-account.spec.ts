import { expect, test, type Page } from '@playwright/test';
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

async function chooseAppearance(page: Page) {
  const dialog = await openAppearance(page);
  await dialog.getByLabel('Score typeface').selectOption('edwin');
  await dialog.getByLabel('Dark').check();
  await dialog.getByLabel('Score text size').fill('120');
  await page.keyboard.press('Escape');
  await expect.poll(async () => {
    const stored = await page.evaluate(() => fetch('/api/account', { headers: { Accept: 'application/json' } }).then(r => r.json()));
    return stored.preferences;
  }, { timeout: 15000 }).toEqual({ scoreFace: 'edwin', scoreScale: 1.2, colorMode: 'dark' });
}

test('the choice survives a reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  await chooseAppearance(page);

  await page.reload();
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  expect(await page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  const dialog = await openAppearance(page);
  await expect(dialog.getByLabel('Score typeface')).toHaveValue('edwin');
  await expect(dialog.getByLabel('Dark')).toBeChecked();
  await expect(dialog.getByLabel('Score text size')).toHaveValue('120');
});

// Its own account: signing out destroys the session record, and the suite's
// shared account must stay signed in for every other spec.
test('the choice survives signing out and signing back in', async ({ browser }) => {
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
  await chooseAppearance(page);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Email address')).toBeVisible({ timeout: 20000 });
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');

  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  expect(await page.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  const dialog = await openAppearance(page);
  await expect(dialog.getByLabel('Score typeface')).toHaveValue('edwin');
  await expect(dialog.getByLabel('Dark')).toBeChecked();
  await expect(dialog.getByLabel('Score text size')).toHaveValue('120');
  await context.close();
});

test('the choice follows the account into a second browser', async ({ browser }) => {
  const first = await browser.newPage();
  await first.goto('/');
  await expect(first.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  await chooseAppearance(first);
  await first.close();

  const second = await browser.newPage();
  await second.goto('/');
  await expect(second.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  expect(await second.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  expect(await second.evaluate(() => localStorage.getItem('playtab:appearance'))).toBe(null);
  const dialog = await openAppearance(second);
  await expect(dialog.getByLabel('Score typeface')).toHaveValue('edwin');
  await expect(dialog.getByLabel('Score text size')).toHaveValue('120');
  await second.close();
});

test('the score is drawn with the stored face, size and ink before the page settles', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  await chooseAppearance(page);
  await page.reload();
  await expect(page.getByTestId('notation')).toBeVisible({ timeout: 45000 });
  const score = await page.evaluate(() => {
    const text = [...document.querySelectorAll('.at-surface text')];
    return {
      fills: [...new Set(text.map(t => getComputedStyle(t).fill))],
      families: [...new Set(text.map(t => getComputedStyle(t).fontFamily))],
      sizes: [...new Set(text.map(t => Math.round(parseFloat(getComputedStyle(t).fontSize))))],
    };
  });
  expect(score.fills).toEqual(expect.arrayContaining(['rgb(232, 239, 236)', 'rgb(255, 156, 134)']));
  expect(score.families.join(' ')).toContain('Edwin');
  expect(Math.max(...score.sizes)).toBeGreaterThanOrEqual(16);
});
