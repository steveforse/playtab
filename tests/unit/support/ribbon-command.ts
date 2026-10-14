import { fireEvent, screen, within } from '@testing-library/react';
import { ribbonMenuFor } from '../../support/ribbon-menus';

// Open the expected menu directly. The independent navigation inventory makes
// a misplaced command fail instead of finding it by opening every menu.
export function withRibbonCommand<T>(name: string, use: (element: HTMLElement, close: () => void) => T): T {
  const toolbar = screen.getByRole('toolbar', { name: 'Editing toolbar' });
  const button = within(toolbar).queryByRole('button', { name });
  if (button) return use(button, () => {});
  const menuName = ribbonMenuFor(name);
  if (!menuName) throw new Error(`No expected ribbon menu for ${name}`);
  const trigger = within(toolbar).getByRole('button', { name: menuName });
  // A disabled item leaves its menu open. Reuse that menu for the next action.
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
  const menu = screen.getByRole('menu');
  const start = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const item = within(menu).getByRole('menuitem', { name: start });
  return use(item, () => { if (menu.isConnected) fireEvent.click(trigger); });
}
