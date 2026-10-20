// Directions that span a range of beats (hairpins, octave lines): a start
// written before the range's first beat and a stop after its last note, once
// per staff lane. alphaTab applies such a direction to the beats between them.
import type { model } from '@coderline/alphatab';
import { child, children, descendants, directMeasures, parseDocument, readDocument, serializeDocument, setText, text } from './xml';
import { measureTimeline, sameTime, timeGreater, type Rational, type RhythmPosition } from './time';
import { beatLaneGroups } from './notation';
import { derived } from '../xml-cache';

export type Moment = readonly [number, Rational];

export const before = (left: Moment, right: Moment) => left[0] < right[0] || (left[0] === right[0] && timeGreater(right[1], left[1]));
export const sameMoment = (left: Moment, right: Moment) => left[0] === right[0] && sameTime(left[1], right[1]);

export const directionStaff = (direction: Element) => Number(text(child(direction, 'staff')) || '1');

export function beatOnset(document: Document, score: model.Score, position: RhythmPosition) {
  const found = beatLaneGroups(document, score, position);
  const anchor = found.lanes[0].group.find(note => !child(note, 'grace')) ?? found.lanes[0].group[0];
  const onset = measureTimeline(found.part!, position.measure).onsets.get(anchor);
  // measureTimeline gives every note of the measure an onset, and the anchor is one of them.
  return { ...found, onset: onset!, moment: [position.measure, onset!] as Moment };
}

// What a start or a stop marking means; null leaves a marking out of the spans.
export type RangeClassifier<K extends string> = (marking: Element) => { role: 'start'; kind: K } | { role: 'stop' } | null;

// Makes the start or the stop marking of a span; `number` tells apart spans that overlap in one staff.
export type RangeBuilder = (document: Document, role: 'start' | 'stop', number: string) => Element;

export type RangeSpan<K extends string> = { kind: K; staff: number; start: Element; stop: Element | null; startAt: Moment; stopAt: Moment | null };

const spanCache = new WeakMap<Document, Map<string, RangeSpan<string>[]>>();

// Every span of the part: a start paired with the next stop in its staff. A
// shared read-only document keeps its spans, which every selection asks for.
export function rangeSpans<K extends string>(document: Document, part: Element, element: string, classify: RangeClassifier<K>): RangeSpan<K>[] {
  const known = derived(spanCache, document, () => new Map<string, RangeSpan<string>[]>());
  if (!known.has(element)) known.set(element, scanSpans(part, element, classify));
  return known.get(element) as RangeSpan<K>[];
}

function scanSpans<K extends string>(part: Element, element: string, classify: RangeClassifier<K>): RangeSpan<K>[] {
  const spans: RangeSpan<K>[] = [];
  const open = new Map<string, RangeSpan<K>>();
  directMeasures(part).forEach((measure, measureIndex) => {
    const { onsets } = measureTimeline(part, measureIndex);
    for (const direction of children(measure).filter(item => item.localName === 'direction')) {
      const onset = onsets.get(direction);
      if (!onset) continue;
      for (const marking of descendants(direction, element)) {
        const role = classify(marking);
        if (!role) continue;
        const staff = directionStaff(direction);
        const number = `${staff}:${marking.getAttribute('number') ?? '1'}`;
        const at: Moment = [measureIndex, onset];
        if (role.role === 'start') {
          const span: RangeSpan<K> = { kind: role.kind, staff, start: marking, stop: null, startAt: at, stopAt: null };
          open.set(number, span);
          spans.push(span);
        } else if (open.has(number)) {
          const span = open.get(number)!;
          span.stop = marking; span.stopAt = at;
          open.delete(number);
        }
      }
    }
  });
  return spans;
}

export const covers = (span: RangeSpan<string>, moment: Moment) => !before(moment, span.startAt) && (!span.stopAt || before(moment, span.stopAt));

// A direction left empty by taking a marking out goes too.
export function removeMarking(marking: Element) {
  const type = marking.parentNode as Element;
  type.removeChild(marking);
  if (children(type).length) return;
  const direction = type.parentNode as Element;
  direction.removeChild(type);
  if (!children(direction).some(item => item.localName === 'direction-type')) direction.parentNode?.removeChild(direction);
}

export function makeDirection(document: Document, staff: number, marking: Element, placement = 'below') {
  const direction = document.createElement('direction');
  direction.setAttribute('placement', placement);
  const type = document.createElement('direction-type');
  type.appendChild(marking);
  direction.appendChild(type);
  setText(direction, 'staff', String(staff));
  return direction;
}

export function inspectRange<K extends string>(source: string, score: model.Score, position: RhythmPosition, element: string, classify: RangeClassifier<K>): K | null {
  const document = readDocument(source);
  const here = beatOnset(document, score, position);
  return rangeSpans(document, here.part!, element, classify).find(span => span.staff === here.tabStaff && covers(span, here.moment))?.kind ?? null;
}

// A span from one beat through another of the same voice (in either order).
// `build` makes the start or the stop marking in the edited document.
export function addRange<K extends string>(source: string, score: model.Score, from: RhythmPosition, to: RhythmPosition, element: string,
  classify: RangeClassifier<K>, build: RangeBuilder, name: string): string {
  const document = parseDocument(source);
  addRangesTo(document, score, [[from, to]], element, classify, build, name);
  return serializeDocument(document);
}

// One span per voice over the given ranges, in one document. Each range must be in one voice,
// and is refused if it overlaps a span already in the document. Several ranges are numbered 1, 2, ...
// so their spans stay apart in MusicXML; a single range keeps number 1.
export function addRangesTo<K extends string>(document: Document, score: model.Score, ranges: readonly (readonly [RhythmPosition, RhythmPosition])[],
  element: string, classify: RangeClassifier<K>, build: RangeBuilder, name: string): void {
  const planned = ranges.map(([from, to]) => {
    if (from.voice !== to.voice) throw new Error(`${name} stays in one voice.`);
    const backwards = to.measure < from.measure || (to.measure === from.measure && to.beat < from.beat);
    const [first, last] = backwards ? [to, from] : [from, to];
    const start = beatOnset(document, score, first);
    const end = beatOnset(document, score, last);
    const clash = rangeSpans(document, start.part!, element, classify).find(span => span.staff === start.tabStaff
      && !before(end.moment, span.startAt) && (!span.stopAt || before(start.moment, span.stopAt)));
    if (clash) throw new Error(`${name} already covers part of this range. Remove it first.`);
    for (const lane of start.lanes) {
      if (!end.lanes.some(item => item.staff === lane.staff)) throw new Error(`The end of the ${name.toLowerCase()} cannot be placed safely.`);
    }
    return { start, end };
  });
  planned.forEach(({ start, end }, index) => {
    const number = planned.length > 1 ? String(index + 1) : '1';
    for (const lane of start.lanes) {
      const stopLane = end.lanes.find(item => item.staff === lane.staff)!;
      start.measure.insertBefore(makeDirection(document, lane.staff, build(document, 'start', number)), lane.group[0]);
      const lastNote = stopLane.group[stopLane.group.length - 1];
      end.measure.insertBefore(makeDirection(document, lane.staff, build(document, 'stop', number)), lastNote.nextSibling);
    }
  });
}

// Takes out the span the beat is under, in every staff lane.
export function removeRange<K extends string>(source: string, score: model.Score, position: RhythmPosition, element: string,
  classify: RangeClassifier<K>, name: string): string {
  const document = parseDocument(source);
  removeRangesFrom(document, score, [position], element, classify, name);
  return serializeDocument(document);
}

// Takes out, in every staff lane, the span each position is under. A position in no span is skipped;
// it is an error only when no position is under one.
export function removeRangesFrom<K extends string>(document: Document, score: model.Score, positions: readonly RhythmPosition[], element: string,
  classify: RangeClassifier<K>, name: string): void {
  const targets = new Set<RangeSpan<string>>();
  let spans: RangeSpan<string>[] = [];
  for (const position of positions) {
    const here = beatOnset(document, score, position);
    spans = rangeSpans(document, here.part!, element, classify);
    const target = spans.find(span => span.staff === here.tabStaff && covers(span, here.moment));
    if (target) targets.add(target);
  }
  if (!targets.size) throw new Error(`This beat is not under ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name.toLowerCase()}.`);
  // A span of the same kind that starts at the same moment goes with its target, in every staff.
  const removed = new Set<RangeSpan<string>>();
  for (const target of targets) {
    spans.filter(item => item.kind === target.kind && sameMoment(item.startAt, target.startAt)).forEach(span => removed.add(span));
  }
  for (const span of removed) {
    removeMarking(span.start);
    if (span.stop) removeMarking(span.stop);
  }
}
