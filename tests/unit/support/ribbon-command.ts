import { fireEvent, screen, within } from '@testing-library/react';
import { ribbonMenuFor } from '../../support/ribbon-menus';

// Open the expected menu directly. The independent navigation inventory makes
// a misplaced command fail instead of finding it by opening every menu.
// Where a command is offered in the contextual workspace: the structural
// ribbon and its menus, or the contextual toolbox on the surface that owns
// the command. The Properties panel offers none of them.
type Surface = 'notation' | 'tab';

const surfaceOf = (): Surface =>
  screen.queryByRole('button', { name: 'Notation' })?.getAttribute('aria-pressed') === 'true' ? 'notation' : 'tab';

// The toolbox shows one surface at a time and keeps its less common groups
// folded; a search opens the folds it needs.
function findToolboxCommand(start: RegExp): HTMLElement | null {
  const box = screen.getByRole('complementary', { name: 'Editing tools' });
  const inGroups = () => {
    for (const group of within(box).queryAllByRole('group')) {
      const item = within(group).queryByRole('button', { name: start });
      if (item) return item;
    }
    return null;
  };
  let item = inGroups();
  if (item) return item;
  for (const details of Array.from(box.querySelectorAll<HTMLDetailsElement>('details:not([open])'))) {
    const summary = details.querySelector('summary');
    if (summary) fireEvent.click(summary);
    item = inGroups();
    if (item) return item;
  }
  return null;
}

/**
 * Find a command on the compact ribbon, then in the toolbox, switching the
 * editing surface when the command belongs to the other staff. The surface the
 * test was on is restored, so one command never changes where the next is
 * looked for. A command with no home (a technique on a part with no
 * tablature staff) fails the test rather than falling back to some other
 * control.
 */
export function withRibbonCommand<T>(name: string, use: (element: HTMLElement, close: () => void) => T): T {
  const toolbar = screen.getByRole('toolbar', { name: 'Editing toolbar' });
  const button = within(toolbar).queryByRole('button', { name });
  if (button) return use(button, () => {});
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = new RegExp(`^${escapedName}`);
  const menuName = ribbonMenuFor(name);
  if (menuName) {
    const trigger = within(toolbar).queryByRole('button', { name: menuName });
    if (trigger) {
      // A disabled item leaves its menu open. Reuse that menu for the next action.
      if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
      const menu = screen.getByRole('menu');
      const item = within(menu).queryByRole('menuitem', { name: start });
      if (item) return use(item, () => { if (menu.isConnected) fireEvent.click(trigger); });
      fireEvent.click(trigger);
    }
  }

  const from = surfaceOf();
  let item = findToolboxCommand(start);
  if (!item) {
    const other = screen.queryByRole('button', { name: from === 'notation' ? 'Tablature' : 'Notation' });
    if (other && !other.hasAttribute('disabled')) {
      fireEvent.click(other);
      item = findToolboxCommand(start);
    }
  }
  if (!item) throw new Error(`No expected ribbon or toolbox command for ${name}`);
  const result = use(item, () => {});
  if (surfaceOf() !== from) {
    const back = screen.getByRole('button', { name: from === 'notation' ? 'Notation' : 'Tablature' });
    if (!back.hasAttribute('disabled')) fireEvent.click(back);
  }
  return result;
}

/**
 * The Apply (or Add note) button of the Properties panel's fret row. The
 * toolbox carries the same command on the tablature surface, so a bare
 * `Apply` query matches both.
 */
export function fretApply(name: string | RegExp = /^(Apply|Add note)$/): HTMLElement {
  const stepper = screen.getByLabelText('Fret').parentElement!;
  return within(stepper as HTMLElement).getByRole('button', { name });
}
