import { expect, type Page } from '@playwright/test';
import { shownScore } from './shown';

// Enters edit mode and waits for the score to settle: edit mode drops the
// score's title block and tuning legend, so the notation moves up once.
export async function enterEditMode(page: Page) {
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(shownScore(page).locator('.paper-topline')).toHaveCount(0);
  const first = shownScore(page).getByTestId('notation').locator('svg text').first();
  let settled = Number.NaN;
  await expect.poll(async () => {
    const box = await first.boundingBox().catch(() => null);
    const y = box ? Math.round(box.y) : Number.NaN;
    const same = y === settled;
    settled = y;
    return same;
  }, { intervals: [200], timeout: 20000 }).toBe(true);
}
