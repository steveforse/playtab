// Standard-notation marks on a beat: articulations, ornaments, tremolo,
// fermata, arpeggio and bowing. alphaTab draws the notation from the TAB
// staff's notes, so a mark is written on the beat's notes in every staff lane
// (the TAB staff to be drawn, the notation staff for other MusicXML programs).
import type { model } from '@coderline/alphatab';
import { child, children, directMeasures, ensureNotations, parseDocument, readDocument, scorePart, sourceTabStaff, text, serializeDocument } from './xml';
import { rhythmLanes, type RhythmPosition } from './time';
import { sourceBeatGroups } from './records';
import { tabStaffOf } from '../percussionStaff';

// 'drum' marks are offered only in the drum palette (they are not in the general Tremolo group).
export type MarkGroup = 'articulation' | 'ornament' | 'tremolo' | 'fermata' | 'arpeggio' | 'bowing' | 'slide' | 'breath' | 'harmonic' | 'drum';

export type MarkSpec = {
  label: string;
  group: MarkGroup;
  // The <notations> child holding the mark; null puts the element in <notations> itself.
  container: 'articulations' | 'ornaments' | 'technical' | null;
  element: string;
  attributes?: Record<string, string>;
  text?: string;
  // An empty child element the mark holds (<harmonic><natural/></harmonic>).
  child?: string;
  // Marks sharing an exclusive set replace one another: alphaTab keeps one
  // accent kind, one ornament, one fermata and one bow direction per note.
  exclusive?: string;
  // A mark drawn on a rest needs no pitch (a fermata over a rest).
  onRest?: boolean;
};

export const MARKS = {
  staccato: { label: 'Staccato', group: 'articulation', container: 'articulations', element: 'staccato', exclusive: 'staccato' },
  portato: { label: 'Portato', group: 'articulation', container: 'articulations', element: 'detached-legato', exclusive: 'staccato' },
  'snap-pizzicato': { label: 'Snap pizzicato', group: 'articulation', container: 'technical', element: 'snap-pizzicato', exclusive: 'staccato' },
  stopped: { label: 'Stopped (+)', group: 'articulation', container: 'technical', element: 'stopped', exclusive: 'staccato' },
  open: { label: 'Open (o)', group: 'articulation', container: 'technical', element: 'open', exclusive: 'staccato' },
  'soft-accent': { label: 'Soft accent', group: 'articulation', container: 'articulations', element: 'soft-accent', exclusive: 'staccato' },
  scoop: { label: 'Scoop', group: 'articulation', container: 'articulations', element: 'scoop', exclusive: 'jazz' },
  plop: { label: 'Plop', group: 'articulation', container: 'articulations', element: 'plop', exclusive: 'jazz' },
  doit: { label: 'Doit', group: 'articulation', container: 'articulations', element: 'doit', exclusive: 'jazz' },
  falloff: { label: 'Fall-off', group: 'articulation', container: 'articulations', element: 'falloff', exclusive: 'jazz' },
  staccatissimo: { label: 'Staccatissimo', group: 'articulation', container: 'articulations', element: 'staccatissimo', exclusive: 'staccato' },
  accent: { label: 'Accent', group: 'articulation', container: 'articulations', element: 'accent', exclusive: 'accent' },
  marcato: { label: 'Marcato', group: 'articulation', container: 'articulations', element: 'strong-accent', exclusive: 'accent' },
  tenuto: { label: 'Tenuto', group: 'articulation', container: 'articulations', element: 'tenuto', exclusive: 'accent' },
  trill: { label: 'Trill', group: 'ornament', container: 'ornaments', element: 'trill-mark', exclusive: 'ornament' },
  turn: { label: 'Turn', group: 'ornament', container: 'ornaments', element: 'turn', exclusive: 'ornament' },
  'inverted-turn': { label: 'Inverted turn', group: 'ornament', container: 'ornaments', element: 'inverted-turn', exclusive: 'ornament' },
  mordent: { label: 'Mordent', group: 'ornament', container: 'ornaments', element: 'mordent', exclusive: 'ornament' },
  schleifer: { label: 'Schleifer', group: 'ornament', container: 'ornaments', element: 'schleifer', exclusive: 'ornament' },
  shake: { label: 'Shake', group: 'ornament', container: 'ornaments', element: 'shake', exclusive: 'ornament' },
  'inverted-mordent': { label: 'Inverted mordent', group: 'ornament', container: 'ornaments', element: 'inverted-mordent', exclusive: 'ornament' },
  'tremolo-1': { label: 'Tremolo, 1 stroke', group: 'tremolo', container: 'ornaments', element: 'tremolo', attributes: { type: 'single' }, text: '1', exclusive: 'tremolo' },
  'tremolo-2': { label: 'Tremolo, 2 strokes', group: 'tremolo', container: 'ornaments', element: 'tremolo', attributes: { type: 'single' }, text: '2', exclusive: 'tremolo' },
  'tremolo-3': { label: 'Tremolo, 3 strokes', group: 'tremolo', container: 'ornaments', element: 'tremolo', attributes: { type: 'single' }, text: '3', exclusive: 'tremolo' },
  // An unmeasured tremolo with no strokes is a buzz roll (alphaTab draws it as one).
  'buzz-roll': { label: 'Buzz roll', group: 'drum', container: 'ornaments', element: 'tremolo', attributes: { type: 'unmeasured' }, text: '0', exclusive: 'tremolo' },
  fermata: { label: 'Fermata', group: 'fermata', container: null, element: 'fermata', text: 'normal', exclusive: 'fermata', onRest: true },
  'fermata-short': { label: 'Short fermata', group: 'fermata', container: null, element: 'fermata', text: 'angled', exclusive: 'fermata', onRest: true },
  'fermata-long': { label: 'Long fermata', group: 'fermata', container: null, element: 'fermata', text: 'square', exclusive: 'fermata', onRest: true },
  'arpeggio-up': { label: 'Arpeggio up', group: 'arpeggio', container: null, element: 'arpeggiate', attributes: { direction: 'up' }, exclusive: 'arpeggio' },
  'arpeggio-down': { label: 'Arpeggio down', group: 'arpeggio', container: null, element: 'arpeggiate', attributes: { direction: 'down' }, exclusive: 'arpeggio' },
  'breath-mark': { label: 'Breath mark', group: 'breath', container: 'articulations', element: 'breath-mark', exclusive: 'breath', onRest: true },
  caesura: { label: 'Caesura', group: 'breath', container: 'articulations', element: 'caesura', exclusive: 'breath', onRest: true },
  'harmonic-natural': { label: 'Natural harmonic', group: 'harmonic', container: 'technical', element: 'harmonic', child: 'natural', exclusive: 'harmonic' },
  'harmonic-artificial': { label: 'Artificial harmonic', group: 'harmonic', container: 'technical', element: 'harmonic', child: 'artificial', exclusive: 'harmonic' },
  'up-bow': { label: 'Up bow', group: 'bowing', container: 'technical', element: 'up-bow', exclusive: 'bow' },
  'down-bow': { label: 'Down bow', group: 'bowing', container: 'technical', element: 'down-bow', exclusive: 'bow' },
  // A slide out with no note to reach: Playtab's own annotation, not a MusicXML slide (see guitarPro.ts).
  'slide-out-up': { label: 'Slide out up', group: 'slide', container: 'technical', element: 'other-technical', text: 'Playtab slide out up', exclusive: 'slide-out' },
  'slide-out-down': { label: 'Slide out down', group: 'slide', container: 'technical', element: 'other-technical', text: 'Playtab slide out down', exclusive: 'slide-out' },
} as const satisfies Record<string, MarkSpec>;

export type MarkId = keyof typeof MARKS;

export const MARK_IDS = Object.keys(MARKS) as MarkId[];

const spec = (mark: MarkId): MarkSpec => MARKS[mark];

export type MarkState = {
  // The marks every note of the beat carries.
  marks: MarkId[];
  // A rest takes only the marks drawn over a rest.
  rest: boolean;
};

function holder(note: Element, mark: MarkSpec): Element | undefined {
  const notations = child(note, 'notations');
  if (!notations) return undefined;
  return mark.container ? child(notations, mark.container) : notations;
}

function matching(note: Element, mark: MarkSpec): Element[] {
  const parent = holder(note, mark);
  if (!parent) return [];
  return children(parent).filter(item => item.localName === mark.element
    && Object.entries(mark.attributes ?? {}).every(([name, value]) => item.getAttribute(name) === value)
    && (mark.child === undefined || Boolean(child(item, mark.child)))
    && (mark.text === undefined || text(item) === mark.text || (mark.element === 'fermata' && mark.text === 'normal' && !text(item))));
}

function carries(note: Element, mark: MarkId) {
  return matching(note, spec(mark)).length > 0;
}

// The elements of a mark's exclusive set on a note, whatever their value.
function exclusivePeers(note: Element, mark: MarkSpec): Element[] {
  const peers = MARK_IDS.map(spec).filter(other => other.exclusive === mark.exclusive).flatMap(other => {
    const parent = holder(note, other);
    return parent ? children(parent).filter(item => item.localName === other.element) : [];
  });
  // Marks of one element (the tremolo strokes) list it once.
  return [...new Set(peers)];
}

export function removeElement(element: Element) {
  const parent = element.parentNode as Element;
  parent.removeChild(element);
  // An emptied container, and an emptied <notations>, go with it.
  if (!children(parent).length && parent.localName !== 'note') {
    const grand = parent.parentNode as Element;
    grand.removeChild(parent);
    if (grand.localName === 'notations' && !children(grand).length) grand.parentNode?.removeChild(grand);
  }
}

export function addMark(note: Element, mark: MarkSpec) {
  const document = note.ownerDocument!;
  const notations = ensureNotations(note);
  let parent = notations;
  if (mark.container) {
    parent = child(notations, mark.container) ?? (() => {
      const created = document.createElement(mark.container!);
      notations.appendChild(created);
      return created;
    })();
  }
  const element = document.createElement(mark.element);
  for (const [name, value] of Object.entries(mark.attributes ?? {})) element.setAttribute(name, value);
  if (mark.text !== undefined) element.textContent = mark.text;
  if (mark.child) element.appendChild(document.createElement(mark.child));
  parent.appendChild(element);
}

// The beat's notes on every staff lane. A notation staff that cannot be
// matched safely is left alone: the TAB staff alone is what is drawn.
// A grace beat takes the marks written on its own notes (articulations, ornaments);
// the other notation edits need an ordinary beat.
export function beatLaneGroups(document: Document, score: model.Score, position: RhythmPosition, allowGrace = false) {
  const part = scorePart(document);
  const measure = part && directMeasures(part)[position.measure];
  const rendered = tabStaffOf(score.tracks?.[0])?.bars?.[position.measure]?.voices?.[position.voice]?.beats?.[position.beat];
  if (!measure || !rendered || (rendered.graceType && !allowGrace)) throw new Error('Select an ordinary beat to mark it.');
  const tabStaff = sourceTabStaff(document);
  const voice = String(position.voice + 1);
  let lanes: { staff: number; groups: Element[][] }[];
  try { lanes = rhythmLanes(document, measure, tabStaff, voice, position.beat); }
  catch { lanes = [{ staff: tabStaff, groups: sourceBeatGroups(measure, tabStaff, voice) }]; }
  const found = lanes.flatMap(lane => lane.groups[position.beat] ? [{ staff: lane.staff, group: lane.groups[position.beat] }] : []);
  if (!found.length) throw new Error('The selected beat cannot be marked safely.');
  return { part, measure, tabStaff, lanes: found };
}

export const beatLanes = (document: Document, score: model.Score, position: RhythmPosition) =>
  beatLaneGroups(document, score, position, true).lanes.map(lane => lane.group);

export const isRest = (group: Element[]) => group.every(note => Boolean(child(note, 'rest')));

export function inspectMusicXmlMarks(source: string, score: model.Score, position: RhythmPosition): MarkState {
  const groups = beatLanes(readDocument(source), score, position);
  const tab = groups[0];
  const notes = tab.filter(note => !child(note, 'rest'));
  const rest = isRest(tab);
  const subject = rest ? tab : notes;
  return { rest, marks: MARK_IDS.filter(mark => subject.length > 0 && subject.every(note => carries(note, mark))) };
}

// Turns a mark on or off for each position, in one command. Marks that
// exclude one another replace each other. A position that cannot take the
// mark (a rest, for a note mark) is skipped; if none can, the command fails.
export function setMusicXmlMarks(source: string, score: model.Score, positions: RhythmPosition[], mark: MarkId, on: boolean): string {
  const markSpec = spec(mark);
  const document = parseDocument(source);
  const targets = positions.flatMap(position => {
    const groups = beatLanes(document, score, position);
    if (isRest(groups[0]) && !markSpec.onRest) return [];
    return [groups];
  });
  if (!targets.length) throw new Error(`${markSpec.label} needs a note; a rest cannot take it.`);
  for (const groups of targets) {
    for (const group of groups) {
      const notes = isRest(group) ? group : group.filter(note => !child(note, 'rest'));
      for (const note of notes) {
        if (!on) { matching(note, markSpec).forEach(removeElement); continue; }
        // A mark that is already there is left in place.
        if (carries(note, mark)) continue;
        exclusivePeers(note, markSpec).forEach(removeElement);
        addMark(note, markSpec);
      }
    }
  }
  return serializeDocument(document);
}

export function setMusicXmlMark(source: string, score: model.Score, position: RhythmPosition, mark: MarkId, on: boolean): string {
  return setMusicXmlMarks(source, score, [position], mark, on);
}
