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
