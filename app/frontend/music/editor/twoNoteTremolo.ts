// A two-note (fingered) tremolo: strokes between the stems of two notes that alternate, written as
// MusicXML's <tremolo type="start">N</tremolo> on the first note and type="stop" on the second.
// alphaTab (patched) draws the strokes between the two stems and plays the two pitches in turn.
// The selected beat is paired with the beat after it in its voice.
import type { model } from '@coderline/alphatab';
import { child, children, parseDocument, readDocument, serializeDocument, text } from './xml';
import { addMark, beatLanes, removeElement, type MarkSpec } from './notation';
import type { RhythmPosition } from './time';
import { tabStaffOf } from '../percussionStaff';

export const TWO_NOTE_TREMOLO_STROKES = [1, 2, 3] as const;
export type TwoNoteTremoloStrokes = (typeof TWO_NOTE_TREMOLO_STROKES)[number];

const tremolo = (type: 'start' | 'stop', strokes: number): MarkSpec => ({ label: 'Two-note tremolo', group: 'tremolo', container: 'ornaments', element: 'tremolo', attributes: { type }, text: String(strokes) });

const ornamentsOf = (note: Element) => child(child(note, 'notations') ?? note, 'ornaments');
const tremolosOf = (note: Element) => children(ornamentsOf(note) ?? note).filter(item => item.localName === 'tremolo');
const pairTremolo = (note: Element) => tremolosOf(note).find(item => item.getAttribute('type') === 'start' || item.getAttribute('type') === 'stop');

// The beat after the position in its voice (across the barline), if it is an ordinary beat.
function nextBeat(score: model.Score, position: RhythmPosition): RhythmPosition | null {
  const bars = tabStaffOf(score.tracks?.[0])?.bars ?? [];
  const beats = bars[position.measure]?.voices?.[position.voice]?.beats ?? [];
  if (position.beat + 1 < beats.length) return { ...position, beat: position.beat + 1 };
  const after = bars[position.measure + 1]?.voices?.[position.voice]?.beats;
  return after?.length ? { measure: position.measure + 1, beat: 0, voice: position.voice } : null;
}

export type TwoNoteTremoloInfo = { strokes: TwoNoteTremoloStrokes; role: 'start' | 'stop' };

// The tremolo pair the beat belongs to, with its stroke count, or null.
export function inspectMusicXmlTwoNoteTremolo(source: string, score: model.Score, position: RhythmPosition): TwoNoteTremoloInfo | null {
  const group = beatLanes(readDocument(source), score, position)[0];
  const marked = pairTremolo(group.find(note => !child(note, 'rest')) ?? group[0]);
  if (!marked) return null;
  const strokes = Number(text(marked));
  return { strokes: (TWO_NOTE_TREMOLO_STROKES.includes(strokes as TwoNoteTremoloStrokes) ? strokes : 3) as TwoNoteTremoloStrokes, role: marked.getAttribute('type') === 'stop' ? 'stop' : 'start' };
}

// The beats of the pair the position is in, first then second.
function pairAt(source: string, score: model.Score, position: RhythmPosition): [RhythmPosition, RhythmPosition] | null {
  const info = inspectMusicXmlTwoNoteTremolo(source, score, position);
  if (!info) return null;
  if (info.role === 'start') { const second = nextBeat(score, position); return second ? [position, second] : null; }
  // Inspection already resolved a rendered beat on this tablature staff.
  const bars = tabStaffOf(score.tracks[0])!.bars;
  const measure = position.beat > 0 ? position.measure : position.measure - 1;
  const index = position.beat > 0 ? position.beat - 1 : (bars[measure]?.voices?.[position.voice]?.beats?.length ?? 1) - 1;
  return measure < 0 ? null : [{ measure, beat: index, voice: position.voice }, position];
}

// Puts the tremolo (1 to 3 strokes) between the beat and the one after it, or, with null, takes out
// the pair the beat belongs to. A single-note tremolo on either note is replaced.
export function setMusicXmlTwoNoteTremolo(source: string, score: model.Score, position: RhythmPosition, strokes: TwoNoteTremoloStrokes | null): string {
  const document = parseDocument(source);
  const clear = (at: RhythmPosition) => beatLanes(document, score, at).flatMap(group => group.filter(note => !child(note, 'rest')))
    .forEach(note => tremolosOf(note).forEach(removeElement));
  if (strokes === null) {
    const pair = pairAt(source, score, position);
    if (!pair) throw new Error('This beat is not part of a two-note tremolo.');
    pair.forEach(clear);
    return serializeDocument(document);
  }
  if (!TWO_NOTE_TREMOLO_STROKES.includes(strokes)) throw new Error('Choose one, two or three strokes.');
  const second = nextBeat(score, position);
  const rendered = (at: RhythmPosition) => tabStaffOf(score.tracks?.[0])?.bars?.[at.measure]?.voices?.[at.voice]?.beats?.[at.beat];
  const firstBeat = rendered(position);
  const secondBeat = second && rendered(second);
  if (!firstBeat || !secondBeat || second === null) throw new Error('A two-note tremolo needs a note after this one.');
  if (firstBeat.graceType || secondBeat.graceType || firstBeat.notes.length === 0 || secondBeat.notes.length === 0) throw new Error('A two-note tremolo joins two notes, not a rest or a grace note.');
  if (firstBeat.playbackDuration !== secondBeat.playbackDuration) throw new Error('The two notes of a tremolo must last the same time.');
  for (const [at, type] of [[position, 'start'], [second, 'stop']] as const) {
    clear(at);
    for (const group of beatLanes(document, score, at)) {
      for (const note of group.filter(item => !child(item, 'rest'))) addMark(note, tremolo(type, strokes));
    }
  }
  return serializeDocument(document);
}
