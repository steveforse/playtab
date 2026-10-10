// Right-click menus: a short list of the common actions for what was
// clicked, most frequent first, with the rest in submenus. Every entry is
// also in the ribbon, which holds every command.
import type { ContextMenuRequest, ScoreSelection } from '../Player';
import type { MenuEntry } from './ContextMenu';
import { NOTATION_MENUS } from './notationEntries';
import { DURATION_COMMANDS } from './sidebar/RhythmTools';

export type ContextTarget = 'note' | 'grace' | 'position' | 'measure' | 'range';

const duration: MenuEntry = { label: 'Duration', items: [...DURATION_COMMANDS, 'dotted', 'split-rest', 'triplet', 'remove-triplet'] };
const techniques: MenuEntry = { label: 'Techniques', items: ['tie', 'hammer-on', 'pull-off', 'slide', 'bend', 'grace', 'remove-tie'] };
const text: MenuEntry = { label: 'Text', items: ['chord', 'section', 'words', 'lyric'] };
const notation: MenuEntry = { label: 'Notation', items: NOTATION_MENUS };

export const CONTEXT_ENTRIES: Record<ContextTarget, readonly MenuEntry[]> = {
  note: ['edit-fret', 'confirm-fret', 'remove-note', 'make-rest', '-', duration, techniques, notation, text, '-', 'play-from-here'],
  grace: ['grace', 'remove-grace', '-', techniques],
  position: ['edit-fret', 'insert-beat', '-', duration, notation, text, '-', 'paste-passage', '-', 'play-from-here'],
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
