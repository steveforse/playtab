// A trill line: "tr" over the first note and a wavy line along the beats that follow, as MusicXML's
// <trill-mark/> with <wavy-line type="start|continue|stop"/>. alphaTab trills every note from the
// start to the stop (the stop note itself is not trilled), so the stop goes on the note after the
// range, or on the last note when nothing follows.
import type { model } from '@coderline/alphatab';
import { child, children, parseDocument, readDocument, serializeDocument } from './xml';
import { addMark, beatLanes, isRest, removeElement, type MarkSpec } from './notation';
import type { RhythmPosition } from './time';
import { tabStaffOf } from '../percussionStaff';

const wavy = (type: 'start' | 'continue' | 'stop'): MarkSpec => ({ label: 'Trill line', group: 'ornament', container: 'ornaments', element: 'wavy-line', attributes: { type, number: '1' } });
const TRILL: MarkSpec = { label: 'Trill', group: 'ornament', container: 'ornaments', element: 'trill-mark' };

const ornamentsOf = (note: Element) => child(child(note, 'notations') ?? note, 'ornaments');
const wavyOf = (note: Element) => children(ornamentsOf(note) ?? note).filter(item => item.localName === 'wavy-line');
const trillMarkOf = (note: Element) => children(ornamentsOf(note) ?? note).filter(item => item.localName === 'trill-mark');

// The first ordinary beat after the position in its voice that has a note, or null.
function followingNote(score: model.Score, position: RhythmPosition): RhythmPosition | null {
  const bars = tabStaffOf(score.tracks?.[0])?.bars ?? [];
  for (let measure = position.measure; measure < bars.length; measure++) {
    const beats = bars[measure]?.voices?.[position.voice]?.beats ?? [];
    for (let beat = measure === position.measure ? position.beat + 1 : 0; beat < beats.length; beat++) {
      if (!beats[beat].graceType && beats[beat].notes.length > 0) return { measure, beat, voice: position.voice };
    }
  }
  return null;
}

// The beats a trill line the position is under covers, from its start to its stop, or [] if none.
export function trillLineExtent(source: string, score: model.Score, position: RhythmPosition): RhythmPosition[] {
  const document = readDocument(source);
  const bars = tabStaffOf(score.tracks?.[0])?.bars ?? [];
  const beats: RhythmPosition[] = [];
  bars.forEach((bar, measure) => (bar.voices[position.voice]?.beats ?? []).forEach((beat, index) => {
    if (!beat.graceType && beat.notes.length > 0) beats.push({ measure, beat: index, voice: position.voice });
  }));
  const typeAt = (at: RhythmPosition): string | null => {
    const notes = beatLanes(document, score, at)[0].filter(note => !child(note, 'rest'));
    return wavyOf(notes[0] ?? document.documentElement)[0]?.getAttribute('type') ?? null;
  };
  const here = beats.findIndex(item => item.measure === position.measure && item.beat === position.beat);
  if (here < 0 || typeAt(beats[here]) === null) return [];
  let left = here;
  while (left > 0 && typeAt(beats[left]) !== 'start') left--;
  let right = here;
  while (right < beats.length - 1 && typeAt(beats[right]) !== 'stop') right++;
  return typeAt(beats[left]) === 'start' ? beats.slice(left, right + 1) : [];
}

// Whether the beat is under a trill line (the start, a continuation or the stop).
export function inspectMusicXmlTrillLine(source: string, score: model.Score, position: RhythmPosition): boolean {
  const group = beatLanes(readDocument(source), score, position)[0];
  return group.filter(note => !child(note, 'rest')).some(note => wavyOf(note).length > 0);
}

// Writes a trill line over the beats (two or more, in one voice), or takes it out.
export function setMusicXmlTrillLine(source: string, score: model.Score, positions: RhythmPosition[], on: boolean): string {
  if (on && positions.length < 2) throw new Error('A trill line needs at least two notes: select the range it covers.');
  const document = parseDocument(source);
  const clear = (position: RhythmPosition) => beatLanes(document, score, position).flatMap(group => isRest(group) ? [] : group.filter(note => !child(note, 'rest')))
    .forEach(note => wavyOf(note).forEach(removeElement));
  const write = (position: RhythmPosition, mark: MarkSpec, withTrill = false) => {
    for (const group of beatLanes(document, score, position)) {
      if (isRest(group)) continue;
      for (const note of group.filter(item => !child(item, 'rest'))) {
        wavyOf(note).forEach(removeElement);
        if (withTrill) { trillMarkOf(note).forEach(removeElement); }
        if (withTrill) addMark(note, TRILL);
        // Every write call supplies a start, continuation or stop marker.
        addMark(note, mark);
      }
    }
  };
  const next = followingNote(score, positions[positions.length - 1]);
  if (!on) {
    positions.forEach(position => { clear(position); beatLanes(document, score, position).flatMap(group => group.filter(note => !child(note, 'rest'))).forEach(note => trillMarkOf(note).forEach(removeElement)); });
    if (next) clear(next);
    return serializeDocument(document);
  }
  const [first, ...rest] = positions;
  const withStop = next !== null;
  write(first, wavy('start'), true);
  rest.forEach((position, index) => {
    const last = index === rest.length - 1;
    write(position, last && !withStop ? wavy('stop') : wavy('continue'));
  });
  if (next) write(next, wavy('stop'));
  return serializeDocument(document);
}
