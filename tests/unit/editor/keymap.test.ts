import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEY_BINDINGS, altCommandFor, bindingOf, chordOf, displayShortcut, keyConflicts, normalizeChord, shortcutOfCommand } from '../../../app/frontend/editor/keymap';

describe('keyboard registry', () => {
  it('has no two bindings on one chord', () => {
    expect(keyConflicts()).toEqual([]);
  });

  it('finds clashes but allows different meanings on the two editing surfaces', () => {
    const base = { description: 'x', scope: 'score' as const };
    expect(keyConflicts([{ ...base, chords: ['Alt+S'] }, { ...base, chords: ['alt+s'] }])).toHaveLength(1);
    expect(keyConflicts([{ ...base, chords: ['Ctrl+Z'], scope: 'global' }, { ...base, chords: ['Cmd+Z'] }])).toHaveLength(1);
    expect(keyConflicts([{ ...base, chords: ['1'], scope: 'tablature' }, { ...base, chords: ['1'], scope: 'notation' }])).toEqual([]);
    expect(keyConflicts([{ ...base, chords: ['1'], scope: 'score' }, { ...base, chords: ['1'], scope: 'notation' }])).toHaveLength(1);
    expect(keyConflicts([{ ...base, chords: ['1'], scope: 'notation' }, { ...base, chords: ['1'], scope: 'notation' }])).toHaveLength(1);
  });

  it('treats modifier order and case as the same chord', () => {
    expect(normalizeChord('Shift+Ctrl+z')).toBe(normalizeChord('Ctrl+Shift+Z'));
    expect(normalizeChord('Cmd+A')).toBe('Ctrl+A');
    expect(normalizeChord('+')).toBe('+');
  });

  it('labels the shared command modifier for the detected operating system', () => {
    expect(displayShortcut('Ctrl+Shift+Z', 'MacIntel')).toBe('Cmd+Shift+Z');
    expect(displayShortcut('Ctrl+S', 'Win32')).toBe('Ctrl+S');
    expect(displayShortcut('Ctrl+S', 'Linux x86_64')).toBe('Ctrl+S');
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

  it('resolves keyboard events to the bindings the handlers act on', () => {
    expect(chordOf({ key: 'z', ctrlKey: true, shiftKey: true })).toBe('Ctrl+Shift+Z');
    expect(chordOf({ key: ' ' })).toBe('Space');
    expect(bindingOf({ key: 's', metaKey: true })?.id).toBe('save');
    expect(bindingOf({ key: 'z', ctrlKey: true })?.id).toBe('undo');
    expect(bindingOf({ key: 'Z', ctrlKey: true, shiftKey: true })?.id).toBe('redo');
    expect(bindingOf({ key: 'y', ctrlKey: true })?.id).toBe('redo');
    expect(bindingOf({ key: 'x', ctrlKey: true })?.id).toBe('clipboard');
    expect(bindingOf({ key: 'x', ctrlKey: true, shiftKey: true })).toBeUndefined();
    expect(bindingOf({ key: 'a', ctrlKey: true })?.id).toBe('select-all');
    expect(bindingOf({ key: 'ArrowRight', shiftKey: true })?.id).toBe('extend-beat');
    expect(bindingOf({ key: 'ArrowLeft', ctrlKey: true, shiftKey: true })?.id).toBe('extend-measure');
    expect(bindingOf({ key: 'ArrowLeft' })?.id).toBe('navigate-beat');
    expect(bindingOf({ key: 'ArrowDown' })?.id).toBe('navigate-string');
    expect(bindingOf({ key: 'ArrowDown', altKey: true })?.id).toBe('switch-part');
    expect(bindingOf({ key: ' ' })?.id).toBe('play-pause');
    expect(bindingOf({ key: '7' })?.id).toBe('fret');
    expect(bindingOf({ key: '7', ctrlKey: true })).toBeUndefined();
    expect(bindingOf({ key: 'Enter' })?.id).toBe('enter');
    expect(bindingOf({ key: 'Escape' })?.id).toBe('escape');
    expect(bindingOf({ key: 'Backspace' })?.id).toBe('backspace');
    expect(bindingOf({ key: 'Delete' })?.id).toBe('delete');
    expect(bindingOf({ key: 'F10', shiftKey: true })?.id).toBe('context-menu');
    expect(bindingOf({ key: 'ContextMenu' })?.id).toBe('context-menu');
    expect(bindingOf({ key: 'q' })).toBeUndefined();
  });

  it('gives every id to one binding only', () => {
    const ids = KEY_BINDINGS.flatMap(binding => binding.id ? [binding.id] : []);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('shortcut labels without a browser platform', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('labels Ctrl where there is no navigator', () => {
    vi.stubGlobal('navigator', undefined);
    expect(displayShortcut('Ctrl+S')).toBe('Ctrl+S');
  });

  it('labels Ctrl when the navigator names no platform or user agent', () => {
    vi.stubGlobal('navigator', {});
    expect(displayShortcut('Ctrl+S')).toBe('Ctrl+S');
  });
});
