import { describe, expect, it, vi } from 'vitest';
import { buildEditorCommands } from '../../app/frontend/editor/editorCommands';
import { NOTATION_GROUPS } from '../../app/frontend/editor/notationEntries';

// A command context where every value is inert unless the test sets it.
function contextWith(values: Record<string, unknown>) {
  const anything: any = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : anything, apply: () => anything });
  return new Proxy(anything, { get: (_, key) => (key in values ? values[key as string] : anything) });
}

const drumHit = { ghost: false, rest: false, cue: false, color: 'auto', notehead: 'normal', stem: 'auto', beam: 'auto', stemShift: 0 };

describe('drum palette commands', () => {
  it('offers the drum strokes in their own group, not in the general Tremolo group', () => {
    const drum = NOTATION_GROUPS.find(group => group.label === 'Drum')!;
    expect(drum.commands.map(command => command.id)).toEqual(['mark-accent', 'mark-marcato', 'mark-open', 'mark-stopped', 'mark-buzz-roll',
      'mark-tremolo-1', 'mark-tremolo-2', 'mark-tremolo-3', 'drum-ghost']);
    const tremolo = NOTATION_GROUPS.find(group => group.label === 'Tremolo')!;
    expect(tremolo.commands.map(command => command.id)).not.toContain('mark-buzz-roll');
  });

  it('toggles a buzz roll through the mark command, which a pitched part can use too', () => {
    const commands = buildEditorCommands(contextWith({ selection: { measure: 1 }, drumPart: false, selectedMarks: { marks: [], rest: false } }));
    expect(commands['mark-buzz-roll'].label).toBe('Buzz roll');
    expect(commands['mark-buzz-roll'].disabled).toBe(false);
  });

  it('disables the ghost note for a pitched part, with the reason', () => {
    const commands = buildEditorCommands(contextWith({ selection: { measure: 1 }, drumPart: false, selectedNoteStyle: drumHit }));
    expect(commands['drum-ghost'].disabled).toBe(true);
    expect(commands['drum-ghost'].reason).toBe('Ghost notes are for drum parts');
  });

  it('needs a drum hit (not a rest, not nothing) before the ghost note can be set', () => {
    const none = buildEditorCommands(contextWith({ selection: null, drumPart: true, selectedNoteStyle: null }));
    expect(none['drum-ghost'].reason).toBe('Select a note first');
    const rest = buildEditorCommands(contextWith({ selection: { measure: 1 }, drumPart: true, selectedNoteStyle: { ...drumHit, rest: true } }));
    expect(rest['drum-ghost'].reason).toBe('Select a note, not a rest');
  });

  it('sets the ghost note on a drum hit, and takes it off again', () => {
    const changeGhost = vi.fn();
    const plain = buildEditorCommands(contextWith({ selection: { measure: 1 }, drumPart: true, selectedNoteStyle: drumHit, changeGhost }));
    expect(plain['drum-ghost'].disabled).toBe(false);
    expect(plain['drum-ghost'].pressed).toBe(false);
    plain['drum-ghost'].run({} as HTMLElement);
    expect(changeGhost).toHaveBeenLastCalledWith(true);
    const ghost = buildEditorCommands(contextWith({ selection: { measure: 1 }, drumPart: true, selectedNoteStyle: { ...drumHit, ghost: true }, changeGhost }));
    expect(ghost['drum-ghost'].pressed).toBe(true);
    ghost['drum-ghost'].run({} as HTMLElement);
    expect(changeGhost).toHaveBeenLastCalledWith(false);
  });
});
