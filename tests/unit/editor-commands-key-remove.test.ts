import { describe, expect, it, vi } from 'vitest';
import { buildEditorCommands } from '../../app/frontend/editor/editorCommands';

describe('key change removal command', () => {
  it('removes the selected measure key change', () => {
    const changeKey = vi.fn();
    const anything: any = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : anything, apply: () => anything });
    const context = new Proxy(anything, { get: (_, key) => key === 'selection' ? { measure: 2 } : key === 'selectedKey' ? { here: 2, effective: 2 } : key === 'changeKey' ? changeKey : anything });
    const command = buildEditorCommands(context)['key-remove'];
    expect(command.hidden).toBeFalsy();
    command.run({} as HTMLElement);
    expect(changeKey).toHaveBeenCalledWith(null);
  });

  it('removes a selected hairpin through the command table', () => {
    const changeHairpin = vi.fn();
    const anything: any = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : anything, apply: () => anything });
    const context = new Proxy(anything, { get: (_, key) => key === 'selection' ? { measure: 2 } : key === 'selectedDynamics' ? { hairpin: 'crescendo' } : key === 'changeHairpin' ? changeHairpin : anything });
    const command = buildEditorCommands(context)['remove-hairpin'];
    expect(command.hidden).toBe(false);
    command.run({} as HTMLElement);
    expect(changeHairpin).toHaveBeenCalledWith('crescendo', false);
  });
});

describe('fret and tie commands run their actions', () => {
  // A context where the listed keys hold the given values and every other key is a harmless stand-in.
  const commandsWith = (values: Record<string, unknown>) => {
    const anything: any = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : anything, apply: () => anything });
    return buildEditorCommands(new Proxy(anything, { get: (_, key) => (key as string) in values ? values[key as string] : anything }));
  };
  const selection = { measure: 2, beat: 1, voice: 1, string: 3, fret: 5 };
  const onSelection = (run: (current: unknown) => void) => () => run(selection);

  it('applies the typed fret to the selection, or adds it at a new string', () => {
    const updateSelectionFret = vi.fn();
    commandsWith({ selection, fretDraft: '7', onSelection, updateSelectionFret })['apply-fret'].run({} as HTMLElement);
    expect(updateSelectionFret).toHaveBeenLastCalledWith(selection, 7);
  });

  it('lowers and raises the fret one step, and treats a note without a fret as fret -1 when raising', () => {
    const updateSelectionFret = vi.fn();
    const commands = commandsWith({ selection, onSelection, updateSelectionFret });
    commands['fret-lower'].run({} as HTMLElement);
    expect(updateSelectionFret).toHaveBeenLastCalledWith(selection, 4);
    commands['fret-higher'].run({} as HTMLElement);
    expect(updateSelectionFret).toHaveBeenLastCalledWith(selection, 6);
    const empty = { ...selection, fret: null };
    const emptyCommands = commandsWith({ selection: empty, onSelection: (run: (current: unknown) => void) => () => run(empty), updateSelectionFret });
    updateSelectionFret.mockClear();
    emptyCommands['fret-lower'].run({} as HTMLElement);
    expect(updateSelectionFret).not.toHaveBeenCalled();
    emptyCommands['fret-higher'].run({} as HTMLElement);
    expect(updateSelectionFret).toHaveBeenLastCalledWith(empty, 0);
  });

  it('removes the selected tie through the command table', () => {
    const removeSelectedTie = vi.fn();
    commandsWith({ selectedTie: true, removeSelectedTie })['remove-tie'].run({} as HTMLElement);
    expect(removeSelectedTie).toHaveBeenCalledTimes(1);
  });
});
