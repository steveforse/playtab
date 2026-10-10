// Dynamics (pp, mf, sfz, …) and hairpins (crescendo, diminuendo) as MusicXML
// directions at a beat, written once per staff lane like anchored text. alphaTab
// applies a dynamic to every beat after it, and a hairpin to the beats between
// its start and its stop.
import type { model } from '@coderline/alphatab';
import { child, children, descendants, directMeasures, parseDocument, readDocument, serializeDocument, setText, text } from './xml';
import { measureTimeline, sameTime, timeGreater, type Rational, type RhythmPosition } from './time';
import { beatLaneGroups } from './notation';

export const DYNAMICS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fp', 'sf', 'sfz', 'sffz', 'rfz'] as const;
export type DynamicId = (typeof DYNAMICS)[number];

export type HairpinKind = 'crescendo' | 'diminuendo';

export type DynamicsInfo = {
  // The dynamic written at this very beat.
  dynamic: DynamicId | null;
  // The hairpin this beat is under, and whether it starts here.
  hairpin: HairpinKind | null;
};

const readDynamic = (direction: Element): DynamicId | null => {
  const marking = descendants(direction, 'dynamics')[0];
  const name = marking && children(marking)[0]?.localName;
  return DYNAMICS.includes(name as DynamicId) ? name as DynamicId : null;
};

const directionStaff = (direction: Element) => Number(text(child(direction, 'staff')) || '1');

type Moment = readonly [number, Rational];

const before = (left: Moment, right: Moment) => left[0] < right[0] || (left[0] === right[0] && timeGreater(right[1], left[1]));
const sameMoment = (left: Moment, right: Moment) => left[0] === right[0] && sameTime(left[1], right[1]);

function beatOnset(document: Document, score: model.Score, position: RhythmPosition) {
  const found = beatLaneGroups(document, score, position);
  const anchor = found.lanes[0].group.find(note => !child(note, 'grace')) ?? found.lanes[0].group[0];
  const onset = measureTimeline(found.part!, position.measure).onsets.get(anchor);
  if (!onset) throw new Error('The selected beat cannot be located safely.');
  return { ...found, onset, moment: [position.measure, onset] as Moment };
}

type Span = { kind: HairpinKind; number: string; staff: number; start: Element; stop: Element | null; startAt: Moment; stopAt: Moment | null };

// Every hairpin of the part: a start paired with the next stop of its number.
function hairpinSpans(part: Element): Span[] {
  const spans: Span[] = [];
  const open = new Map<string, Span>();
  directMeasures(part).forEach((measure, measureIndex) => {
    const { onsets } = measureTimeline(part, measureIndex);
    for (const direction of children(measure).filter(item => item.localName === 'direction')) {
      const onset = onsets.get(direction);
      if (!onset) continue;
      for (const wedge of descendants(direction, 'wedge')) {
        const type = wedge.getAttribute('type');
        const number = `${directionStaff(direction)}:${wedge.getAttribute('number') ?? '1'}`;
        const at: Moment = [measureIndex, onset];
        if (type === 'crescendo' || type === 'diminuendo') {
          const span: Span = { kind: type, number, staff: directionStaff(direction), start: wedge, stop: null, startAt: at, stopAt: null };
          open.set(number, span);
          spans.push(span);
        } else if (type === 'stop' && open.has(number)) {
          const span = open.get(number)!;
          span.stop = wedge; span.stopAt = at;
          open.delete(number);
        }
      }
    }
  });
  return spans;
}

const covers = (span: Span, moment: Moment) => !before(moment, span.startAt) && (!span.stopAt || before(moment, span.stopAt));

// A direction left empty by taking a marking out goes too.
function removeMarking(marking: Element) {
  const type = marking.parentNode as Element;
  type.removeChild(marking);
  if (children(type).length) return;
  const direction = type.parentNode as Element;
  direction.removeChild(type);
  if (!children(direction).some(item => item.localName === 'direction-type')) direction.parentNode?.removeChild(direction);
}

function makeDirection(document: Document, staff: number, marking: Element, placement = 'below') {
  const direction = document.createElement('direction');
  direction.setAttribute('placement', placement);
  const type = document.createElement('direction-type');
  type.appendChild(marking);
  direction.appendChild(type);
  setText(direction, 'staff', String(staff));
  return direction;
}

export function inspectMusicXmlDynamics(source: string, score: model.Score, position: RhythmPosition): DynamicsInfo {
  const document = readDocument(source);
  const { part, measure, lanes, onset, moment, tabStaff } = beatOnset(document, score, position);
  void lanes;
  const { onsets } = measureTimeline(part!, position.measure);
  const here = children(measure).filter(item => item.localName === 'direction' && directionStaff(item) === tabStaff && sameTime(onsets.get(item), onset));
  const dynamic = here.map(readDynamic).find(Boolean) ?? null;
  const span = hairpinSpans(part!).find(item => item.staff === tabStaff && covers(item, moment));
  return { dynamic, hairpin: span?.kind ?? null };
}

// Sets the dynamic written at the beat (null takes it out), in every staff lane.
export function setMusicXmlDynamic(source: string, score: model.Score, position: RhythmPosition, dynamic: DynamicId | null): string {
  if (dynamic !== null && !DYNAMICS.includes(dynamic)) throw new Error('Choose a dynamic from ppp to fff, fp, sf, sfz, sffz or rfz.');
  const document = parseDocument(source);
  const { part, measure, lanes, onset } = beatOnset(document, score, position);
  const { onsets } = measureTimeline(part!, position.measure);
  const existing = children(measure).filter(item => item.localName === 'direction' && sameTime(onsets.get(item), onset) && readDynamic(item));
  if (!existing.length && dynamic === null) return source;
  existing.forEach(direction => removeMarking(descendants(direction, 'dynamics')[0]));
  if (dynamic !== null) {
    for (const lane of lanes) {
      const marking = document.createElement('dynamics');
      marking.appendChild(document.createElement(dynamic));
      measure.insertBefore(makeDirection(document, lane.staff, marking), lane.group[0]);
    }
  }
  return serializeDocument(document);
}

// A hairpin from one beat through another of the same voice (in either order).
export function addMusicXmlHairpin(source: string, score: model.Score, from: RhythmPosition, to: RhythmPosition, kind: HairpinKind): string {
  if (from.voice !== to.voice) throw new Error('A hairpin stays in one voice.');
  const backwards = to.measure < from.measure || (to.measure === from.measure && to.beat < from.beat);
  const [first, last] = backwards ? [to, from] : [from, to];
  const document = parseDocument(source);
  const start = beatOnset(document, score, first);
  const end = beatOnset(document, score, last);
  const clash = hairpinSpans(start.part!).find(span => span.staff === start.tabStaff
    && !before(end.moment, span.startAt) && (!span.stopAt || before(start.moment, span.stopAt)));
  if (clash) throw new Error('A hairpin already covers part of this range. Remove it first.');
  for (const lane of start.lanes) {
    const stopLane = end.lanes.find(item => item.staff === lane.staff);
    if (!stopLane) throw new Error('The end of the hairpin cannot be placed safely.');
    const wedge = document.createElement('wedge');
    wedge.setAttribute('type', kind);
    wedge.setAttribute('number', '1');
    start.measure.insertBefore(makeDirection(document, lane.staff, wedge), lane.group[0]);
    const stop = document.createElement('wedge');
    stop.setAttribute('type', 'stop');
    stop.setAttribute('number', '1');
    const lastNote = stopLane.group[stopLane.group.length - 1];
    end.measure.insertBefore(makeDirection(document, lane.staff, stop), lastNote.nextSibling);
  }
  return serializeDocument(document);
}

// Takes out the hairpin the beat is under, in every staff lane.
export function removeMusicXmlHairpin(source: string, score: model.Score, position: RhythmPosition): string {
  const document = parseDocument(source);
  const here = beatOnset(document, score, position);
  const spans = hairpinSpans(here.part!);
  const target = spans.find(span => span.staff === here.tabStaff && covers(span, here.moment));
  if (!target) throw new Error('This beat is not under a hairpin.');
  for (const span of spans.filter(item => item.kind === target.kind && sameMoment(item.startAt, target.startAt))) {
    removeMarking(span.start);
    if (span.stop) removeMarking(span.stop);
  }
  return serializeDocument(document);
}
