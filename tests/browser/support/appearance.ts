import type { Page } from '@playwright/test';

/**
 * The account's stored settings win over localStorage (AP-06) and the suite
 * shares one account, so a test that cares about appearance writes the state it
 * wants through the account, clears the local copy, and restores the defaults
 * when it finishes.
 */
export async function storeAppearance(page: Page, preferences: Record<string, string | number>) {
  await page.goto('/');
  await page.evaluate(async (settings) => {
    localStorage.removeItem('playtab:appearance');
    await fetch('/api/account', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '' },
      body: JSON.stringify({ preferences: settings }),
    });
  }, preferences);
  await page.reload();
}

export function resetAppearance(page: Page) {
  return storeAppearance(page, {});
}
