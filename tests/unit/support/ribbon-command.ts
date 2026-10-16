import { act, fireEvent, screen, within } from '@testing-library/react';
import { ribbonMenuFor } from '../../support/ribbon-menus';
import type { ScoreSelection } from '../../../app/frontend/Player';

let mockedSelectionHandler: ((selection: ScoreSelection | null) => void) | null = null;

/** Capture the selection callback exposed by App's mocked Player. */
export function captureMockPlayerSelection(handler: (selection: ScoreSelection | null) => void) {
  mockedSelectionHandler = handler;
  return null;
}

/** Set a Player selection directly in App tests that previously used Properties navigation. */
export function selectMockPlayerPosition(selection: ScoreSelection | null) {
  if (!mockedSelectionHandler) throw new Error('The mocked Player has not rendered a selection handler.');
  act(() => mockedSelectionHandler?.(selection));
}

/** Build the ordinary tablature note used by the mocked Player. */
export function mockTabNote(changes: Partial<ScoreSelection> = {}): ScoreSelection {
  return {
    track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0,
    kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null, ...changes,
  };
}

/** Open the contextual score menu at the mocked current selection. */
export function openContextMenu() {
  // A previous command may have left the score menu open after inspection.
  // Escape closes nested levels first; repeat until the score menu is gone.
  while (screen.queryByRole('menu', { name: 'Score actions' })) {
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  }
  fireEvent.click(screen.getByTestId('context-beat'));
  return screen.getByRole('menu', { name: 'Score actions' });
}

/** Open a nested context-menu path and return its final menu. */
export function openContextSubmenu(...path: string[]) {
  let menu = openContextMenu();
  for (const label of path) {
    fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}$`) }));
    menu = screen.getByRole('menu', { name: label });
  }
  return menu;
}

/** Run an item in a nested context-menu path. */
export function runContextCommand(...path: string[]) {
  if (!path.length) throw new Error('A context command path is required.');
  const menu = openContextSubmenu(...path.slice(0, -1));
  const label = path.at(-1)!;
  fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}$`) }));
}

/** Return the voice marked current in the context menu, then dismiss it. */
export function selectedContextVoice() {
  const menu = openContextSubmenu('Voice');
  const voice = [1, 2, 3, 4].find(number => within(menu)
    .getByRole('menuitem', { name: `Voice ${number}` }).getAttribute('aria-disabled') === 'true');
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  if (voice === undefined) throw new Error('The context menu did not mark a current voice.');
  return voice;
}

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
      const menu = screen.getByRole('menu', { name: menuName });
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
 * The Apply button for the context-menu fret dialog.
 */
export function fretApply(name: string | RegExp = /^(Apply|Add note)$/): HTMLElement {
  const dialog = screen.getByRole('dialog', { name: 'Edit fret' });
  return within(dialog).getByRole('button', { name });
}

/** Open the context-menu fret editor and return its input. */
export function fretInput(): HTMLElement {
  let dialog = screen.queryByRole('dialog', { name: 'Edit fret' });
  if (!dialog) {
    const menu = openContextMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: /^(Edit fret|Add a note)…$/ }));
    dialog = screen.getByRole('dialog', { name: 'Edit fret' });
  }
  return within(dialog).getByLabelText('Fret');
}
