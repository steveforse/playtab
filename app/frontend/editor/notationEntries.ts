// The notation commands, grouped as submenus for the ribbon's Notation menu
// and the right-click menu, and as a palette in the Properties panel.
import type { MenuEntry } from './ContextMenu';
import { MARKS, type MarkGroup, type MarkId } from '../music/editor/notation';

export const markCommandId = (mark: MarkId) => `mark-${mark}`;

export const MARK_GROUPS: [MarkGroup, string][] = [['articulation', 'Articulation'], ['ornament', 'Ornament'], ['tremolo', 'Tremolo'],
  ['fermata', 'Fermata'], ['arpeggio', 'Arpeggio'], ['bowing', 'Bowing']];

export const marksOf = (group: MarkGroup) => (Object.keys(MARKS) as MarkId[]).filter(id => MARKS[id].group === group);

export const MARK_MENUS: readonly MenuEntry[] = MARK_GROUPS.map(([group, label]) => ({
  label, items: marksOf(group).map(markCommandId),
}));

// SMuFL code points (Bravura) the palette draws each mark with.
export const MARK_GLYPHS: Record<MarkId, string> = {
  staccato: '', accent: '', marcato: '', tenuto: '',
  trill: '', turn: '', 'inverted-turn': '', mordent: '', 'inverted-mordent': '',
  'tremolo-1': '', 'tremolo-2': '', 'tremolo-3': '',
  fermata: '', 'fermata-short': '', 'fermata-long': '',
  'arpeggio-up': '', 'arpeggio-down': '',
  'up-bow': '', 'down-bow': '',
};
