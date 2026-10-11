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
  // A rest has neither.
  rest: boolean;
};

const stemOf = (note: Element): StemDirection => {
  const value = text(child(note, 'stem'));
  return value === 'up' || value === 'down' ? value : 'auto';
};

const headOf = (note: Element): Notehead => {
  const value = text(child(note, 'notehead')) as Notehead;
  return NOTEHEADS.includes(value) ? value : 'normal';
};

export function inspectMusicXmlNoteStyle(source: string, score: model.Score, position: RhythmPosition): NoteStyleInfo {
  const { lanes } = beatLaneGroups(readDocument(source), score, position, true);
  const notes = lanes[0].group.filter(note => !child(note, 'rest'));
  if (!notes.length) return { stem: null, notehead: null, beam: null, cue: null, color: null, rest: true };
  const same = <T,>(values: T[]) => values.every(value => value === values[0]) ? values[0] : null;
  return { stem: same(notes.map(stemOf)), notehead: same(notes.map(headOf)), beam: same(notes.map(beamOf)), cue: same(notes.map(note => Boolean(child(note, 'cue')))), color: same(notes.map(note => note.getAttribute('color') ?? 'auto')), rest: false };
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
  for (const note of pitchedNotes(document, score, positions)) setNoteChild(note, 'stem', stem === 'auto' ? null : stem);
  return serializeDocument(document);
}

// Sets the notehead shape of each beat's notes (normal is the usual head).
export function setMusicXmlNoteheads(source: string, score: model.Score, positions: RhythmPosition[], notehead: Notehead): string {
  if (!NOTEHEADS.includes(notehead)) throw new Error('Choose a notehead from the list.');
  const document = parseDocument(source);
  for (const note of pitchedNotes(document, score, positions)) setNoteChild(note, 'notehead', notehead === 'normal' ? null : notehead);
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

