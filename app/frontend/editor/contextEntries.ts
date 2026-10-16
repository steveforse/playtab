// Right-click menus: a short list of the common actions for what was
// clicked, most frequent first, with the rest in submenus. Most entries are
// also in the ribbon; voice and string-position choices only apply here.
import type { ContextMenuRequest, ScoreSelection } from '../Player';
import type { MenuEntry } from './ContextMenu';
import { NOTATION_MENUS } from './notationEntries';
import { DURATION_COMMANDS } from './sidebar/RhythmTools';

export type ContextTarget = 'note' | 'grace' | 'position' | 'measure' | 'range';

const duration: MenuEntry = { label: 'Duration', items: [...DURATION_COMMANDS, 'dotted', 'split-rest', 'triplet', 'remove-triplet'] };
const techniques: MenuEntry = { label: 'Techniques', items: ['tie', 'hammer-on', 'pull-off', 'slide', 'bend', 'grace', 'remove-tie'] };
const text: MenuEntry = { label: 'Text', items: ['chord', 'section', 'words', 'lyric'] };
const notation: MenuEntry = { label: 'Notation', items: NOTATION_MENUS };
const voice: MenuEntry = { label: 'Voice', items: ['voice-1', 'voice-2', 'voice-3', 'voice-4'] };
const strings = (mode: 'fret' | 'pitch'): MenuEntry => ({ label: mode === 'fret' ? 'Keep fret' : 'Keep pitch',
  items: Array.from({ length: 12 }, (_, index) => `move-${mode}-string-${index + 1}`) });
const moveNote: MenuEntry = { label: 'Move note', items: [strings('fret'), strings('pitch')] };

export const CONTEXT_ENTRIES: Record<ContextTarget, readonly MenuEntry[]> = {
  note: ['edit-fret', 'confirm-fret', 'remove-note', '-', duration, techniques, notation, text, '-', voice, moveNote,
    { label: 'More', items: ['make-rest', 'play-from-here'] }],
  grace: ['grace', 'remove-grace', '-', techniques, voice, moveNote],
  position: ['edit-fret', 'insert-beat', '-', duration, notation, text, '-', voice, 'paste-passage', '-', 'play-from-here'],
  measure: ['copy-passage', 'cut-passage', 'paste-passage', '-', 'insert-measure-before', 'insert-measure-after', 'duplicate-measure', 'delete-measure', '-',
    'time-signature', 'repeat', { label: 'More', items: ['feel', 'pickup', 'second-voice'] }],
  range: ['copy-passage', 'cut-passage', 'paste-passage', 'clear-range', '-', 'play-selection', 'clear-passage', '-',
    { label: 'Measure', items: ['insert-measure-before', 'insert-measure-after', 'duplicate-measure', 'delete-measure', 'time-signature', 'repeat', 'feel', 'second-voice'] }],
};

// What a right-click is on: the scope the score reports, then the selection.
export function contextTarget(scope: ContextMenuRequest['scope'] | undefined, selection: ScoreSelection | null): ContextTarget {
  if (scope === 'range') return 'range';
  if (scope === 'measure') return 'measure';
  if (selection?.graceIndex != null) return 'grace';
  return selection?.kind === 'note' ? 'note' : 'position';
}
