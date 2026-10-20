import type { Locator, Page } from '@playwright/test';
import { RIBBON_MENUS, ribbonMenuFor } from '../../support/ribbon-menus';

// Editor commands live in the ribbon (the Properties panel offers none):
// as a button of their own, or in one of its menus.
// The ribbon ignores a press on a menu's button just after that menu
// closed (it is taken for the press that closed it), so it waits.
const closedAt = new WeakMap<Page, Map<string, number>>();

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Opens a ribbon menu, or returns false when the toolbar does not show it:
// the compact edit-mode title bar leaves Techniques and Notation to the toolbox.
async function openMenu(page: Page, menu: string) {
  if (await page.getByRole('menu', { name: menu, exact: true }).count()) return true;
  const button = page.getByRole('toolbar', { name: 'Editing toolbar' }).getByRole('button', { name: menu, exact: true });
  if (!await button.count()) return false;
  const closed = closedAt.get(page)?.get(menu) ?? 0;
  const wait = 350 - (Date.now() - closed);
  if (wait > 0) await page.waitForTimeout(wait);
  await button.click();
  return true;
}

async function closeMenu(page: Page, menu: string) {
  await page.keyboard.press('Escape');
  if (!closedAt.has(page)) closedAt.set(page, new Map());
  closedAt.get(page)!.set(menu, Date.now());
}

// Runs use on the command's button or menu item; a menu is closed after
// use unless running the command already closed it. On a phone the command
// may live in the Tools sheet, which is opened for the lookup and closed
// again, so it never covers the score for the actions that follow.
export async function withRibbonCommand<T>(page: Page, name: string, use: (item: Locator) => Promise<T>): Promise<T> {
  const toolbar = page.getByRole('toolbar', { name: 'Editing toolbar' });
  const toolboxToggle = page.getByRole('button', { name: 'Tools', exact: true });
  const openedSheet = await toolboxToggle.count() > 0 && await toolboxToggle.getAttribute('aria-expanded') !== 'true';
  if (openedSheet) await toolboxToggle.click();
  const toolbox = page.getByRole('complementary', { name: 'Editing tools' });
  const knownMenu = ribbonMenuFor(name);
  const leaveSheet = async <V>(value: V) => {
    // A dialog owns the screen once it is open; its own flow closes the sheet.
    if (openedSheet && !await page.getByRole('dialog').count()) await toolboxToggle.click();
    return value;
  };
  // Notation and technique commands live in the contextual palette; structural
  // commands remain in the ribbon and its menus.
  const contextualButton = toolbox.getByRole('button', { name, exact: true });
  if (await contextualButton.count()) return leaveSheet(await use(contextualButton.first()));
  const ribbonButton = toolbar.getByRole('button', { name, exact: true });
  if (await ribbonButton.count()) return leaveSheet(await use(ribbonButton.first()));
  // A command's usual menu first, then the others, since the compact title bar hides some menus.
  for (const menu of knownMenu ? [knownMenu, ...RIBBON_MENUS.filter(other => other !== knownMenu)] : RIBBON_MENUS) {
    if (!await openMenu(page, menu)) continue;
    const item = page.getByRole('menu').getByRole('menuitem', { name: new RegExp(`^${escape(name)}`) });
    if (await item.count()) {
      const result = await use(item.first());
      if (await page.getByRole('menu').count()) await closeMenu(page, menu);
      else closedAt.get(page)?.delete(menu);
      return leaveSheet(result);
    }
    await closeMenu(page, menu);
  }
  throw new Error(`No ribbon command named ${name}`);
}

export async function runCommand(page: Page, name: string) {
  await withRibbonCommand(page, name, item => item.click());
}

// Whether a ribbon command is unavailable.
export async function commandDisabled(page: Page, name: string) {
  return withRibbonCommand(page, name, async item => await item.isDisabled() || await item.getAttribute('aria-disabled') === 'true');
}

// Whether the ribbon offers a command at all (hidden ones are left out).
export async function hasCommand(page: Page, name: string) {
  try {
    await withRibbonCommand(page, name, async () => true);
    return true;
  } catch (error) {
    if ((error as Error).message.startsWith('No ribbon command')) return false;
    throw error;
  }
}
