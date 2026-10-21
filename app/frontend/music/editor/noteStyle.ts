// How a note is drawn on the staff: its stem direction and its notehead
// shape. Both are children of the <note>, written on the notes of the beat in
// every staff lane; alphaTab draws the notation from the TAB staff's notes.
import type { model } from '@coderline/alphatab';
import { child, children, parseDocument, readDocument, text, serializeDocument } from './xml';
import { beatLaneGroups } from './notation';
import type { RhythmPosition } from './time';

export const STEMS = ['auto', 'up', 'down'] as const;
export type StemDirection = (typeof STEMS)[number];

// The shapes alphaTab draws, by MusicXML's notehead names; normal is the default.
export const NOTEHEADS = ['normal', 'x', 'diamond', 'triangle', 'inverted triangle', 'square', 'slash', 'circle-x', 'cross'] as const;
export type Notehead = (typeof NOTEHEADS)[number];

// MusicXML's order of a note's children: a new one goes before the first
// existing child that belongs after it.
const NOTE_ORDER = ['pitch', 'unpitched', 'rest', 'duration', 'tie', 'instrument', 'type', 'dot', 'accidental', 'time-modification', 'stem',
  'notehead', 'notehead-text', 'staff', 'beam', 'notations', 'lyric', 'play'];

function setNoteChild(note: Element, name: string, value: string | null, attributes: Record<string, string> = {}) {
  children(note).filter(item => item.localName === name).forEach(item => note.removeChild(item));
  if (value === null) return;
  const element = note.ownerDocument!.createElement(name);
  element.textContent = value;
  for (const [attribute, content] of Object.entries(attributes)) element.setAttribute(attribute, content);
  const rank = NOTE_ORDER.indexOf(name);
  note.insertBefore(element, children(note).find(item => NOTE_ORDER.indexOf(item.localName) > rank) ?? null);
}

// How a beat's beam meets the next beat: left to the rhythm, broken, or joined.
export const BEAMS = ['auto', 'split', 'join'] as const;
export type BeamMode = (typeof BEAMS)[number];

const beamOf = (note: Element): BeamMode => {
  const beam = children(note).find(item => item.localName === 'beam' && (item.getAttribute('number') ?? '1') === '1');
  const value = beam ? text(beam) : '';
  return value === 'end' ? 'split' : value === 'begin' || value === 'continue' ? 'join' : 'auto';
};

export type NoteStyleInfo = {
  // The beam to the next beat; null when the notes differ.
  beam: BeamMode | null;
  // The stem every note of the beat has; null when they differ.
  stem: StemDirection | null;
  notehead: Notehead | null;
  // Whether every note is a cue note (drawn small, silent); null when they differ.
  cue: boolean | null;
  // The colour every note carries ("#RRGGBB"), 'auto' for none; null when they differ.
  color: string | null;
  // How far the stem end is moved from where the staff puts it, in tenths of a staff space (up is
  // positive), the same for every note of the beat; null when they differ. 0 is the staff's own length.
  stemShift: number | null;
  // Whether every note's head is drawn in parentheses (a ghost note); null when they differ.
  ghost: boolean | null;
  // A rest has neither.
  rest: boolean;
};

const shiftOf = (note: Element) => Number(child(note, 'stem')?.getAttribute('relative-y') ?? 0) || 0;

const stemOf = (note: Element): StemDirection => {
  const value = text(child(note, 'stem'));
  return value === 'up' || value === 'down' ? value : 'auto';
};

const ghostOf = (note: Element) => child(note, 'notehead')?.getAttribute('parentheses') === 'yes';

const headOf = (note: Element): Notehead => {
  const value = text(child(note, 'notehead')) as Notehead;
  return NOTEHEADS.includes(value) ? value : 'normal';
};

export function inspectMusicXmlNoteStyle(source: string, score: model.Score, position: RhythmPosition): NoteStyleInfo {
  const { lanes } = beatLaneGroups(readDocument(source), score, position, true);
  const notes = lanes[0].group.filter(note => !child(note, 'rest'));
  if (!notes.length) return { stem: null, notehead: null, beam: null, cue: null, color: null, stemShift: null, ghost: null, rest: true };
  const same = <T,>(values: T[]) => values.every(value => value === values[0]) ? values[0] : null;
  return { stem: same(notes.map(stemOf)), notehead: same(notes.map(headOf)), beam: same(notes.map(beamOf)), cue: same(notes.map(note => Boolean(child(note, 'cue')))), color: same(notes.map(note => note.getAttribute('color') ?? 'auto')), stemShift: same(notes.map(shiftOf)), ghost: same(notes.map(ghostOf)), rest: false };
}

function pitchedNotes(document: Document, score: model.Score, positions: RhythmPosition[]) {
  const notes = positions.flatMap(position => beatLaneGroups(document, score, position, true).lanes.flatMap(lane => lane.group.filter(note => !child(note, 'rest'))));
  if (!notes.length) throw new Error('Select a note; a rest has no stem or notehead.');
  return notes;
}

// Sets the stem direction of each beat's notes (auto leaves it to the staff).
export function setMusicXmlStems(source: string, score: model.Score, positions: RhythmPosition[], stem: StemDirection): string {
  if (!STEMS.includes(stem)) throw new Error('Choose automatic, up or down.');
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) {
    // A manual stem length (relative-y) belongs to the direction it was made for; keep it with the new one.
    const shift = shiftOf(note);
    setNoteChild(note, 'stem', stem === 'auto' ? null : stem, shift && stem !== 'auto' ? { 'relative-y': String(shift) } : {});
  }
  return serializeDocument(document);
}

export const STEM_SHIFT_STEP = 5;
export const STEM_SHIFT_LIMIT = 40;

// Moves the stem end of each beat's notes: by 'up' or 'down' (raw, so a beam's slant is made by
// moving its last beat), by 'longer' or 'shorter' (along the stem's own direction), or back to the
// staff's own length ('reset'). The staff chooses a direction only when drawing, so the stem must
// have an explicit one first. On a beamed group the first and last beats set the beam's ends.
export type StemShiftMove = 'up' | 'down' | 'longer' | 'shorter' | 'reset';
export function setMusicXmlStemShift(source: string, score: model.Score, positions: RhythmPosition[], move: StemShiftMove): string {
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) {
    const direction = stemOf(note);
    if (move === 'reset') {
      const stem = child(note, 'stem');
      stem?.removeAttribute('relative-y');
      continue;
    }
    if (direction === 'auto') throw new Error('Set the stem direction (up or down) before changing its length.');
    const sign = move === 'up' ? 1 : move === 'down' ? -1 : (move === 'longer') === (direction === 'up') ? 1 : -1;
    const next = Math.max(-STEM_SHIFT_LIMIT, Math.min(STEM_SHIFT_LIMIT, shiftOf(note) + sign * STEM_SHIFT_STEP));
    const stem = child(note, 'stem')!;
    if (next === 0) stem.removeAttribute('relative-y'); else stem.setAttribute('relative-y', String(next));
  }
  return serializeDocument(document);
}

// Sets each beat's stem length to a shift in tenths of a staff space (up positive; 0 is the staff's own
// length), as one edit: the stem handle's drag. A stem with no direction takes the one the staff drew it in
// (`up`), as the drag fixes it before it lengthens.
export function setMusicXmlStemLength(source: string, score: model.Score, positions: RhythmPosition[], shift: number, up: boolean): string {
  if (Math.abs(shift) > STEM_SHIFT_LIMIT || shift % STEM_SHIFT_STEP !== 0) throw new Error('Choose a stem length in half staff spaces, up to four spaces either way.');
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) {
    const direction = stemOf(note) === 'auto' ? (up ? 'up' : 'down') : stemOf(note);
    setNoteChild(note, 'stem', direction, shift ? { 'relative-y': String(shift) } : {});
  }
  return serializeDocument(document);
}

// Sets the notehead shape of each beat's notes (normal is the usual head).
export function setMusicXmlNoteheads(source: string, score: model.Score, positions: RhythmPosition[], notehead: Notehead): string {
  if (!NOTEHEADS.includes(notehead)) throw new Error('Choose a notehead from the list.');
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) setNoteChild(note, 'notehead', notehead === 'normal' ? null : notehead);
  return serializeDocument(document);
}

// Draws each beat's noteheads in parentheses (a ghost note, played softly), or takes the parentheses away.
// The head keeps its shape; a plain head with nothing else left is removed.
export function setMusicXmlGhost(source: string, score: model.Score, positions: RhythmPosition[], ghost: boolean): string {
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) {
    const head = child(note, 'notehead');
    if (ghost) {
      if (head) head.setAttribute('parentheses', 'yes');
      else setNoteChild(note, 'notehead', 'normal', { parentheses: 'yes' });
    } else if (head) {
      head.removeAttribute('parentheses');
      if (!head.attributes.length && ['', 'normal'].includes(text(head))) note.removeChild(head);
    }
  }
  return serializeDocument(document);
}

// Breaks the beam after each beat, joins it to the next beat, or leaves it to the rhythm.
export function setMusicXmlBeams(source: string, score: model.Score, positions: RhythmPosition[], beam: BeamMode): string {
  if (!BEAMS.includes(beam)) throw new Error('Choose automatic, split or join.');
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) setNoteChild(note, 'beam', beam === 'auto' ? null : beam === 'split' ? 'end' : 'continue', { number: '1' });
  return serializeDocument(document);
}

// Makes each beat's notes cue notes (small, and silent) or ordinary notes again. A note's
// <cue/> comes after its <grace/> and before everything else.
export function setMusicXmlCues(source: string, score: model.Score, positions: RhythmPosition[], cue: boolean): string {
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) {
    children(note).filter(item => item.localName === 'cue').forEach(item => note.removeChild(item));
    if (!cue) continue;
    const element = document.createElement('cue');
    const grace = children(note).find(item => item.localName === 'grace');
    note.insertBefore(element, grace ? grace.nextSibling : note.firstChild);
  }
  return serializeDocument(document);
}

// The colours a note can be given: MusicXML's `color` attribute on the note, which alphaTab draws on
// its head, accidental and fret number and other programs read too. Auto takes it away.
export const NOTE_COLORS = { auto: null, red: '#D32F2F', orange: '#F57C00', gold: '#F9A825', green: '#388E3C', blue: '#1976D2', purple: '#7B1FA2', grey: '#757575' } as const;
export type NoteColor = keyof typeof NOTE_COLORS;
export const NOTE_COLOR_IDS = Object.keys(NOTE_COLORS) as NoteColor[];

export function setMusicXmlColors(source: string, score: model.Score, positions: RhythmPosition[], color: NoteColor): string {
  if (!(color in NOTE_COLORS)) throw new Error('Choose a colour from the list.');
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) {
    const value = NOTE_COLORS[color];
    if (value === null) note.removeAttribute('color'); else note.setAttribute('color', value);
  }
  return serializeDocument(document);
}

