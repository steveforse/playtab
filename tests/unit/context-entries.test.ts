import { describe, expect, it } from 'vitest';
import { CONTEXT_ENTRIES, contextTarget } from '../../app/frontend/editor/contextEntries';
import { ribbonCommandIds } from '../../app/frontend/editor/EditorToolbar';
import type { MenuEntry } from '../../app/frontend/editor/ContextMenu';
import type { ScoreSelection } from '../../app/frontend/Player';

const ids = (entries: readonly MenuEntry[]): string[] => entries.flatMap(entry => entry === '-' ? [] : typeof entry === 'string' ? [entry] : ids(entry.items));
const topLevel = (entries: readonly MenuEntry[]) => entries.filter(entry => entry !== '-').length;

describe('right-click menus', () => {
  it('are short lists of commands that are also in the ribbon', () => {
    const ribbon = ribbonCommandIds();
    for (const [target, entries] of Object.entries(CONTEXT_ENTRIES)) {
      const contextOnly = (id: string) => id === 'play-selection' || /^voice-[1-4]$/.test(id) || /^move-(fret|pitch)-string-\d+$/.test(id);
      expect(ids(entries).filter(id => !ribbon.has(id) && !contextOnly(id)), target).toEqual([]);
      // Hidden commands (confirm-fret) do not count against the length.
      expect(topLevel(entries.filter(entry => entry !== 'confirm-fret')), target).toBeLessThanOrEqual(10);
    }
  });

  it('offers voice and fret- or pitch-preserving string moves from note context menus', () => {
    expect(ids(CONTEXT_ENTRIES.note)).toContain('voice-2');
    expect(ids(CONTEXT_ENTRIES.note)).toContain('move-fret-string-3');
    expect(ids(CONTEXT_ENTRIES.note)).toContain('move-pitch-string-3');
    expect(ids(CONTEXT_ENTRIES.grace)).toContain('voice-2');
    expect(ids(CONTEXT_ENTRIES.position)).toContain('voice-2');
    expect(ids(CONTEXT_ENTRIES.range)).not.toContain('voice-2');
  });

  it('follow what was clicked', () => {
    const selection = (changes: Partial<ScoreSelection>) => ({ kind: 'note', graceIndex: null, ...changes }) as ScoreSelection;
    expect(contextTarget('range', selection({}))).toBe('range');
    expect(contextTarget('measure', selection({}))).toBe('measure');
    expect(contextTarget('beat', selection({ graceIndex: 0 }))).toBe('grace');
    expect(contextTarget('beat', selection({}))).toBe('note');
    expect(contextTarget('beat', selection({ kind: 'rest' }))).toBe('position');
    expect(contextTarget(undefined, null)).toBe('position');
  });
});
