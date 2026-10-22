// The notation commands, grouped as submenus for the ribbon's Notation menu
// and the right-click menu, and as a palette in the contextual toolbox.
import { QUARTER_TONE_IDS } from '../music/editor/pitchSpelling';
import { TWO_NOTE_TREMOLO_STROKES } from '../music/editor/twoNoteTremolo';
import { NOTE_COLOR_IDS, NOTE_COLORS } from '../music/editor/noteStyle';
import { BARLINE_STYLES, type BarlineStyle } from '../music/editor/barlines';
import type { MenuEntry } from './ContextMenu';
import { MARKS, type MarkGroup, type MarkId } from '../music/editor/notation';
import { DYNAMICS, type DynamicId } from '../music/editor/dynamics';
import { OTTAVA_KINDS, type OttavaKind } from '../music/editor/spanners';
import { SPELLINGS, type Spelling } from '../music/editor/pitchSpelling';
import { BEAMS, NOTEHEADS, STEMS, type BeamMode, type Notehead, type StemDirection } from '../music/editor/noteStyle';
import { CLEFS, type ClefId } from '../music/clefChanges';
import { NAVIGATION, type NavigationMark } from '../music/editor/navigation';

export const markCommandId = (mark: MarkId) => `mark-${mark}`;
export const dynamicCommandId = (dynamic: DynamicId) => `dynamic-${dynamic}`;

const MARK_GROUPS: [MarkGroup, string][] = [['articulation', 'Articulation'], ['ornament', 'Ornament'], ['tremolo', 'Tremolo'],
  ['fermata', 'Fermata'], ['breath', 'Breath'], ['harmonic', 'Harmonic'], ['arpeggio', 'Arpeggio'], ['bowing', 'Bowing'], ['slide', 'Slide']];

const marksOf = (group: MarkGroup) => (Object.keys(MARKS) as MarkId[]).filter(id => MARKS[id].group === group);

export const DYNAMIC_NAMES: Record<DynamicId, string> = {
  ppp: 'Pianississimo (ppp)', pp: 'Pianissimo (pp)', p: 'Piano (p)', mp: 'Mezzo piano (mp)', mf: 'Mezzo forte (mf)', f: 'Forte (f)',
  ff: 'Fortissimo (ff)', fff: 'Fortississimo (fff)', fp: 'Forte-piano (fp)', sf: 'Sforzando (sf)', sfz: 'Sforzando (sfz)',
  sffz: 'Sforzatissimo (sffz)', rfz: 'Rinforzando (rfz)',
};

// SMuFL code points (Bravura) the palette draws each command with. A dynamic is
// spelled with the letter glyphs: p, m, f, r (rinforzando), s (subito), z.
const LETTERS: Record<string, string> = { p: '', m: '', f: '', r: '', s: '', z: '' };
const dynamicGlyph = (dynamic: DynamicId) => [...dynamic].map(letter => LETTERS[letter]).join('');

const MARK_GLYPHS: Record<MarkId, string> = {
  staccatissimo: '\uE4A6', portato: '\uE4B2', 'soft-accent': '\uED40', scoop: '\uE5D0', plop: '\uE5E0', doit: '\uE5D5', falloff: '\uE5D8', 'snap-pizzicato': '\uE631', stopped: '\uE633', open: '\uE5E7', shake: '\uE56E', schleifer: '\uE587', 'harmonic-natural': '\u25C7', 'harmonic-artificial': '\u25C6', 'breath-mark': '\uE4CE', caesura: '\uE4D1',
  staccato: '', accent: '', marcato: '', tenuto: '',
  trill: '', turn: '', 'inverted-turn': '', mordent: '\uE56D', 'inverted-mordent': '\uE56C',
  'tremolo-1': '', 'tremolo-2': '', 'tremolo-3': '', 'buzz-roll': '\uE22A',
  fermata: '', 'fermata-short': '', 'fermata-long': '',
  'arpeggio-up': '', 'arpeggio-down': '',
  'up-bow': '\uE612', 'down-bow': '\uE610',
  'slide-out-up': '\u2197', 'slide-out-down': '\u2198',
};

export const OTTAVA_NAMES: Record<OttavaKind, string> = { '8va': '8va (octave higher)', '8vb': '8vb (octave lower)', '15ma': '15ma (two octaves higher)', '15mb': '15mb (two octaves lower)' };

const OTTAVA_GLYPHS: Record<OttavaKind, string> = { '8va': '', '8vb': '', '15ma': '', '15mb': '' };

export const SPELLING_NAMES: Record<Spelling, string> = { auto: 'Automatic spelling', sharp: 'Sharp (♯)', flat: 'Flat (♭)', natural: 'Natural (♮)',
  'double-sharp': 'Double sharp', 'double-flat': 'Double flat' };

const SPELLING_GLYPHS: Record<Spelling, string> = { auto: 'auto', sharp: '', flat: '', natural: '', 'double-sharp': '', 'double-flat': '' };

// Moving the selected notes: the semitones, each with its command name.
export const PITCH_MOVES = [
  { id: 'pitch-up', label: 'Raise a semitone', semitones: 1, glyph: '↑1' }, { id: 'pitch-down', label: 'Lower a semitone', semitones: -1, glyph: '↓1' },
  { id: 'octave-up', label: 'Raise an octave', semitones: 12, glyph: '↑12' }, { id: 'octave-down', label: 'Lower an octave', semitones: -12, glyph: '↓12' },
] as const;

export const STEM_NAMES: Record<StemDirection, string> = { auto: 'Automatic stem', up: 'Stem up', down: 'Stem down' };

const STEM_GLYPHS: Record<StemDirection, string> = { auto: 'auto', up: '↑', down: '↓' };

export const BEAM_NAMES: Record<BeamMode, string> = { auto: 'Automatic beam', split: 'Break the beam after this beat', join: 'Join the beam to the next beat' };
const BEAM_GLYPHS: Record<BeamMode, string> = { auto: 'auto', split: '| |', join: '▬' };

export const notehead = (shape: Notehead) => shape.replace(' ', '-');

export const NOTEHEAD_NAMES: Record<Notehead, string> = { normal: 'Normal notehead', x: 'X notehead', diamond: 'Diamond notehead', triangle: 'Triangle notehead',
  'inverted triangle': 'Inverted triangle notehead', square: 'Square notehead', slash: 'Slash notehead', 'circle-x': 'Circled X notehead', cross: 'Plus notehead' };

const NOTEHEAD_GLYPHS: Record<Notehead, string> = { normal: '', x: '', diamond: '', triangle: '', 'inverted triangle': '\uE0C7',
  square: '', slash: '\uE100', 'circle-x': '', cross: '' };

export const BARLINE_NAMES: Record<BarlineStyle, string> = { regular: 'Single', double: 'Double', final: 'Final', dashed: 'Dashed', dotted: 'Dotted', heavy: 'Heavy' };
const BARLINE_GLYPHS: Record<BarlineStyle, string> = { regular: '\uE030', double: '\uE031', final: '\uE032', dashed: '\uE036', dotted: '\uE037', heavy: '\uE034' };

export const NAVIGATION_NAMES: Record<NavigationMark, string> = { segno: 'Segno sign', coda: 'Coda sign', 'to-coda': 'To Coda', fine: 'Fine',
  dacapo: 'D.C. (back to the start)', dalsegno: 'D.S. (back to the segno)' };

const NAVIGATION_GLYPHS: Record<NavigationMark, string> = { segno: '', coda: '', 'to-coda': 'To Coda', fine: 'Fine', dacapo: 'D.C.', dalsegno: 'D.S.' };

export const CLEF_NAMES: Record<ClefId | 'auto', string> = { treble: 'Treble clef', 'treble-8vb': 'Treble clef, octave down (8vb)', 'treble-8va': 'Treble clef, octave up (8va)',
  bass: 'Bass clef', alto: 'Alto clef', tenor: 'Tenor clef', percussion: 'Percussion clef', auto: 'Automatic clef (the instrument\'s)' };

const CLEF_GLYPHS: Record<ClefId | 'auto', string> = { treble: '', 'treble-8vb': '', 'treble-8va': '', bass: '', alto: '', tenor: '', percussion: '\uE069', auto: 'auto' };
const CLEF_CAPTIONS: Partial<Record<ClefId | 'auto', string>> = { alto: 'alto', tenor: 'tenor' };

// A key signature, by its number of sharps (negative: flats), with the major key it names.
export const KEY_FIFTHS = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7] as const;
const MAJOR_KEYS = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
export const keyName = (fifths: number) => `${MAJOR_KEYS[fifths + 7]} major${fifths ? ` (${Math.abs(fifths)} ${fifths > 0 ? 'sharp' : 'flat'}${Math.abs(fifths) === 1 ? '' : 's'})` : ''}`;
export const keyCommandId = (fifths: number) => `key-${fifths < 0 ? `flats-${-fifths}` : fifths}`;

// A caption tells apart two commands drawn with one SMuFL glyph (alto and tenor are both cClef).
export type PaletteGroup = { label: string; commands: { id: string; glyph: string; color?: string; caption?: string }[] };

export const NOTATION_GROUPS: PaletteGroup[] = [
  ...MARK_GROUPS.slice(0, 1).map(([group, label]) => ({ label, commands: marksOf(group).map(mark => ({ id: markCommandId(mark), glyph: MARK_GLYPHS[mark] })) })),
  { label: 'Accidental', commands: [...SPELLINGS.map(spelling => ({ id: `spell-${spelling}`, glyph: SPELLING_GLYPHS[spelling] })), { id: 'courtesy-accidental', glyph: '(\u266F)' }] },
  { label: 'Quarter tone', commands: QUARTER_TONE_IDS.map(quarter => ({ id: `quarter-${quarter}`, glyph: { 'quarter-flat': '\uE280', 'quarter-sharp': '\uE282', 'three-quarters-flat': '\uE281', 'three-quarters-sharp': '\uE283' }[quarter] })) },
  { label: 'Stem length and beam slant', commands: [{ id: 'stem-shift-longer', glyph: '\u2195' }, { id: 'stem-shift-shorter', glyph: '\u2194' }, { id: 'stem-shift-up', glyph: '\u2197' }, { id: 'stem-shift-down', glyph: '\u2198' }, { id: 'stem-shift-reset', glyph: '\u21BA' }] },
  { label: 'Pitch', commands: PITCH_MOVES.map(move => ({ id: move.id, glyph: move.glyph })) },
  { label: 'Clef', commands: [...CLEFS, 'auto' as const].map(clef => ({ id: `clef-${clef}`, glyph: CLEF_GLYPHS[clef], caption: CLEF_CAPTIONS[clef] })) },
  { label: 'Key signature', commands: [...KEY_FIFTHS.map(fifths => ({ id: keyCommandId(fifths), glyph: MAJOR_KEYS[fifths + 7] })), { id: 'key-remove', glyph: '✕' }] },
  { label: 'Navigation', commands: NAVIGATION.map(mark => ({ id: `nav-${mark}`, glyph: NAVIGATION_GLYPHS[mark] })) },
  { label: 'Stem', commands: STEMS.map(stem => ({ id: `stem-${stem}`, glyph: STEM_GLYPHS[stem] })) },
  { label: 'Beam', commands: BEAMS.map(beam => ({ id: `beam-${beam}`, glyph: BEAM_GLYPHS[beam] })) },
  { label: 'Layout', commands: [{ id: 'system-break', glyph: '\u21B5' }] },
  { label: 'Barline', commands: BARLINE_STYLES.map(style => ({ id: `barline-${style}`, glyph: BARLINE_GLYPHS[style] })) },
  { label: 'Measure repeat', commands: [{ id: 'measure-repeat', glyph: '\uE500' }] },
  { label: 'Tremolo between notes', commands: TWO_NOTE_TREMOLO_STROKES.map(strokes => ({ id: `tremolo-pair-${strokes}`, glyph: ['\uE220', '\uE221', '\uE222'][strokes - 1] })) },
  { label: 'Trill line', commands: [{ id: 'trill-line', glyph: '\uE566' }] },
  { label: 'Pedal', commands: [{ id: 'pedal', glyph: '\uE650' }] },
  { label: 'Sticking', commands: [{ id: 'sticking-r', glyph: 'R' }, { id: 'sticking-l', glyph: 'L' }] },
  // Drum strokes: a buzz roll (not in the general palette), and marks a drum uses too (accent, open and
  // closed hi-hat, tremolo strokes), gathered for drum parts.
  { label: 'Drum', commands: [
    { id: markCommandId('accent'), glyph: MARK_GLYPHS.accent }, { id: markCommandId('marcato'), glyph: MARK_GLYPHS.marcato },
    { id: markCommandId('open'), glyph: MARK_GLYPHS.open }, { id: markCommandId('stopped'), glyph: MARK_GLYPHS.stopped },
    { id: markCommandId('buzz-roll'), glyph: MARK_GLYPHS['buzz-roll'] },
    { id: markCommandId('tremolo-1'), glyph: MARK_GLYPHS['tremolo-1'] }, { id: markCommandId('tremolo-2'), glyph: MARK_GLYPHS['tremolo-2'] },
    { id: markCommandId('tremolo-3'), glyph: MARK_GLYPHS['tremolo-3'] },
    { id: 'drum-ghost', glyph: '(\u25CF)' },
  ] },
  { label: 'Colour', commands: NOTE_COLOR_IDS.map(color => ({ id: `color-${color}`, glyph: color === 'auto' ? 'auto' : '\u25A0', ...(NOTE_COLORS[color] ? { color: NOTE_COLORS[color] } : {}) })) },
  { label: 'Cue note', commands: [{ id: 'cue-note', glyph: '\uE0A4' }] },
  { label: 'Notehead', commands: NOTEHEADS.map(shape => ({ id: `notehead-${notehead(shape)}`, glyph: NOTEHEAD_GLYPHS[shape] })) },
  { label: 'Dynamics', commands: DYNAMICS.map(dynamic => ({ id: dynamicCommandId(dynamic), glyph: dynamicGlyph(dynamic) })) },
  { label: 'Hairpin', commands: [{ id: 'hairpin-crescendo', glyph: '' }, { id: 'hairpin-diminuendo', glyph: '' }] },
  { label: 'Lines', commands: [{ id: 'slur', glyph: '⌒' }, { id: 'glissando', glyph: '\uEAAF' }] },
  { label: 'Octave line', commands: OTTAVA_KINDS.map(kind => ({ id: `ottava-${kind}`, glyph: OTTAVA_GLYPHS[kind] })) },
  ...MARK_GROUPS.slice(1).map(([group, label]) => ({ label, commands: marksOf(group).map(mark => ({ id: markCommandId(mark), glyph: MARK_GLYPHS[mark] })) })),
];

export const NOTATION_MENUS: readonly MenuEntry[] = NOTATION_GROUPS.map(group => ({
  label: group.label,
  // The hairpin menu also offers taking one out.
  items: [...group.commands.map(command => command.id), ...(group.label === 'Hairpin' ? ['remove-hairpin'] : [])],
}));

