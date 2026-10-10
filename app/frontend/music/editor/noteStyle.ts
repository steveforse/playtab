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
const NOTE_ORDER = ['pitch', 'unpitched', 'rest', 'duration', 'tie', 'cue', 'instrument', 'type', 'dot', 'accidental', 'time-modification', 'stem',
  'notehead', 'notehead-text', 'staff', 'beam', 'notations', 'lyric', 'play'];

function setNoteChild(note: Element, name: string, value: string | null) {
  children(note).filter(item => item.localName === name).forEach(item => note.removeChild(item));
  if (value === null) return;
  const element = note.ownerDocument!.createElement(name);
  element.textContent = value;
  const rank = NOTE_ORDER.indexOf(name);
  note.insertBefore(element, children(note).find(item => NOTE_ORDER.indexOf(item.localName) > rank) ?? null);
}

export type NoteStyleInfo = {
  // The stem every note of the beat has; null when they differ.
  stem: StemDirection | null;
  notehead: Notehead | null;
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
  const { lanes } = beatLaneGroups(readDocument(source), score, position);
  const notes = lanes[0].group.filter(note => !child(note, 'rest'));
  if (!notes.length) return { stem: null, notehead: null, rest: true };
  const same = <T,>(values: T[]) => values.every(value => value === values[0]) ? values[0] : null;
  return { stem: same(notes.map(stemOf)), notehead: same(notes.map(headOf)), rest: false };
}

function pitchedNotes(document: Document, score: model.Score, positions: RhythmPosition[]) {
  const notes = positions.flatMap(position => beatLaneGroups(document, score, position).lanes.flatMap(lane => lane.group.filter(note => !child(note, 'rest'))));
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
