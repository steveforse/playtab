import { expect, type Page } from '@playwright/test';
import { shownScore } from './shown';

// The contextual palette and the Properties panel of the score on screen.
// Every open score stays mounted, so role queries start from the visible one.
export const toolbox = (page: Page) => shownScore(page).getByRole('complementary', { name: 'Editing tools' });
export const properties = (page: Page) => shownScore(page).getByRole('complementary', { name: 'Properties' });

/** The palette shows one editing surface at a time; a tool on the other staff needs the switch first. */
export async function editingSurfaceGroup(page: Page) {
  const score = shownScore(page);
  const view = score.getByRole('button', { name: /^View/ });
  if (await view.getAttribute('aria-expanded') !== 'true') await view.click();
  return score.getByRole('group', { name: 'Editing surface' });
}

export async function showSurface(page: Page, surface: 'Notation' | 'Tablature') {
  const button = (await editingSurfaceGroup(page)).getByRole('button', { name: surface, exact: true });
  if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
}

/** Palette groups fold away; open the group a tool lives in. */
export async function openGroup(page: Page, label: string) {
  const group = toolbox(page).getByRole('group', { name: label });
  if (await group.isVisible()) return group;
  // A closed <details> hides its group from the accessibility tree, so find
  // the always-visible summary instead of filtering by the hidden group.
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await toolbox(page).locator('summary').filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) }).click();
  await expect(group).toBeVisible();
  return group;
}

/** Run a palette tool by its accessible name, opening its group first. */
export async function clickTool(page: Page, name: string, group: string) {
  await (await openGroup(page, group)).getByRole('button', { name, exact: true }).click();
}

/** The state a palette tool reports: its pressed flag. */
export async function toolPressed(page: Page, name: string, group: string) {
  await openGroup(page, group);
  return await toolbox(page).getByRole('group', { name: group }).getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
}

/**
 * The Properties panel's fret Apply (or Add note). The palette carries the
 * same command on the tablature surface, so a bare `Apply` query is ambiguous.
 */
export async function applyFret(page: Page) {
  await properties(page).getByRole('button', { name: /^(Apply|Add note)$/ }).click();
}
