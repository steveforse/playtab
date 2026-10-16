import { expect, test } from './fixtures';

test('ED-01 enters a focused edit workspace and returns to practice mode', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'An open-G kind of morning' })).toBeVisible();

  const editButton = page.getByRole('button', { name: 'Edit', exact: true });
  await expect(editButton).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('complementary', { name: 'Properties' })).toHaveCount(0);
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible({ timeout: 45000 });

  await editButton.click();
  await expect(page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Edit', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Practice', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('heading', { name: 'An open-G kind of morning', level: 1 })).toBeVisible();
  await expect(page.locator('.wb-bottombar').getByRole('group', { name: 'Playback controls' }).getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Editing toolbar' })).toBeVisible();
  const tools = page.getByRole('complementary', { name: 'Editing tools' });
  await expect(tools).toBeVisible();
  await expect(tools).toContainText('TOOLBOX — Tablature');
  await expect(page.getByRole('complementary', { name: 'Properties' })).toHaveCount(0);
  await expect(page.locator('.score-toolbar')).toHaveCount(0);
  // The score and its toolbox occupy the editing workspace.
  expect((await page.getByTestId('notation').boundingBox())!.width).toBeGreaterThan(0);
  await page.getByLabel('Profile menu').click();
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await page.getByLabel('Profile menu').click();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'View options' }).getByLabel('Score view', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'View options' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.wb-bottombar').getByRole('group', { name: 'Playback controls' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Properties' })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Editing tools' })).toHaveCount(0);
  await expect(page.getByTestId('notation').locator('svg').first()).toBeVisible();
});
