import type { Page } from '@playwright/test';

// Every open score stays mounted, and the ones not on screen are hidden. Role
// queries skip hidden elements; label, text and test-id queries do not, so
// they start from the visible score panel.
export function shownScore(page: Page) {
  return page.locator('.doc-panel:not([hidden])');
}
