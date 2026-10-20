import { describe, expect, it } from 'vitest';
import { buildEditorCommands } from '../../app/frontend/editor/editorCommands';

// The clef commands on a pitched part and on a drum part. Only the context
// keys a command reads are real; anything else is a harmless stand-in.
const commandsFor = (drumPart: boolean, selectedClef: { here: string | null; effective: string | null } | null = { here: null, effective: null }) => {
  const anything: any = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : anything, apply: () => anything });
  const context = new Proxy(anything, { get: (_, key) => key === 'selection' ? { measure: 2, beat: 1, voice: 1 } : key === 'selectedClef' ? selectedClef : key === 'drumPart' ? drumPart : anything });
  return buildEditorCommands(context);
};

describe('clef commands by part kind', () => {
  it('disables the percussion clef on a pitched part, with the reason, and leaves the other clefs on', () => {
    const commands = commandsFor(false);
    expect(commands['clef-percussion'].disabled).toBe(true);
    expect(commands['clef-percussion'].reason).toBe('The percussion clef is for drum parts');
    for (const clef of ['clef-treble', 'clef-treble-8vb', 'clef-treble-8va', 'clef-bass', 'clef-alto', 'clef-tenor', 'clef-auto']) {
      expect(commands[clef].disabled).toBe(false);
      expect(commands[clef].reason).toBeUndefined();
    }
  });

  it('offers the percussion clef on a drum part', () => {
    const commands = commandsFor(true);
    expect(commands['clef-percussion'].disabled).toBe(false);
    expect(commands['clef-percussion'].reason).toBeUndefined();
    expect(commands['clef-bass'].disabled).toBe(false);
  });

  it('keeps the measure reason ahead of the part reason, and clef removal always available', () => {
    expect(commandsFor(false, null)['clef-percussion'].reason).toBe('This measure cannot take a clef here');
    expect(commandsFor(false)['clef-auto'].disabled).toBe(false);
  });

  it('runs the chosen clef through changeClef', () => {
    const calls: string[] = [];
    const anything: any = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : anything, apply: () => anything });
    const context = new Proxy(anything, { get: (_, key) => key === 'selection' ? { measure: 2, beat: 1, voice: 1 } : key === 'selectedClef' ? { here: null, effective: null } : key === 'drumPart' ? true : key === 'changeClef' ? (clef: string) => calls.push(clef) : anything });
    buildEditorCommands(context)['clef-percussion'].run({} as HTMLElement);
    expect(calls).toEqual(['percussion']);
  });
});
