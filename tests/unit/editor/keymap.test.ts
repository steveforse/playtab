import { describe, expect, it } from 'vitest';
import { KEY_BINDINGS, altCommandFor, keyConflicts, normalizeChord, shortcutOfCommand } from '../../../app/frontend/editor/keymap';

describe('keyboard registry', () => {
  it('has no two bindings on one chord', () => {
    expect(keyConflicts()).toEqual([]);
  });

  it('finds a clash, and lets a marked note-input chord shadow a score chord', () => {
    const base = { description: 'x', scope: 'score' as const };
    expect(keyConflicts([{ ...base, chords: ['Alt+S'] }, { ...base, chords: ['alt+s'] }])).toHaveLength(1);
    expect(keyConflicts([{ ...base, chords: ['Ctrl+Z'], scope: 'global' }, { ...base, chords: ['Cmd+Z'] }])).toHaveLength(1);
    expect(keyConflicts([{ ...base, chords: ['1'] }, { ...base, chords: ['1'], scope: 'note-input' }])).toHaveLength(1);
    expect(keyConflicts([{ ...base, chords: ['1'] }, { ...base, chords: ['1'], scope: 'note-input', shadows: true }])).toEqual([]);
  });

  it('treats modifier order and case as the same chord', () => {
    expect(normalizeChord('Shift+Ctrl+z')).toBe(normalizeChord('Ctrl+Shift+Z'));
    expect(normalizeChord('Cmd+A')).toBe('Ctrl+A');
    expect(normalizeChord('+')).toBe('+');
  });

  it('maps the Alt+letter keys to commands and back', () => {
    expect(altCommandFor('KeyS')).toBe('mark-staccato');
    expect(altCommandFor('KeyQ')).toBeUndefined();
    expect(shortcutOfCommand('slur')).toBe('Alt+L');
    expect(shortcutOfCommand('nothing')).toBeUndefined();
    // Every command a binding names is unique.
    const commands = KEY_BINDINGS.flatMap(binding => binding.command ? [binding.command] : []);
    expect(new Set(commands).size).toBe(commands.length);
  });
});
