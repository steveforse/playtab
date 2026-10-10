// Dynamics (pp, mf, sfz, …) and hairpins (crescendo, diminuendo) as MusicXML
// directions at a beat, written once per staff lane like anchored text. alphaTab
// applies a dynamic to every beat after it, and a hairpin to the beats between
// its start and its stop.
import type { model } from '@coderline/alphatab';
import { children, descendants, parseDocument, readDocument, serializeDocument, text } from './xml';
import { measureTimeline, sameTime, type RhythmPosition } from './time';
import { addRange, beatOnset, directionStaff, inspectRange, makeDirection, removeMarking, removeRange, type RangeClassifier } from './rangeDirections';

export const DYNAMICS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fp', 'sf', 'sfz', 'sffz', 'rfz'] as const;
export type DynamicId = (typeof DYNAMICS)[number];

export type HairpinKind = 'crescendo' | 'diminuendo';

export type DynamicsInfo = {
  // The dynamic written at this very beat.
  dynamic: DynamicId | null;
  // The hairpin this beat is under.
  hairpin: HairpinKind | null;
};

const readDynamic = (direction: Element): DynamicId | null => {
  const marking = descendants(direction, 'dynamics')[0];
  const name = marking && children(marking)[0]?.localName;
  return DYNAMICS.includes(name as DynamicId) ? name as DynamicId : null;
};

const classifyHairpin: RangeClassifier<HairpinKind> = wedge => {
  const type = wedge.getAttribute('type');
  if (type === 'crescendo' || type === 'diminuendo') return { role: 'start', kind: type };
  return type === 'stop' ? { role: 'stop' } : null;
};

export function inspectMusicXmlDynamics(source: string, score: model.Score, position: RhythmPosition): DynamicsInfo {
  const document = readDocument(source);
  const { part, measure, onset, tabStaff } = beatOnset(document, score, position);
  const { onsets } = measureTimeline(part!, position.measure);
  const here = children(measure).filter(item => item.localName === 'direction' && directionStaff(item) === tabStaff && sameTime(onsets.get(item), onset));
  return { dynamic: here.map(readDynamic).find(Boolean) ?? null, hairpin: inspectRange(source, score, position, 'wedge', classifyHairpin) };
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
  const build = (document: Document, role: 'start' | 'stop') => {
    const wedge = document.createElement('wedge');
    wedge.setAttribute('type', role === 'start' ? kind : 'stop');
    wedge.setAttribute('number', '1');
    return wedge;
  };
  return addRange(source, score, from, to, 'wedge', classifyHairpin, build, 'Hairpin');
}

// Takes out the hairpin the beat is under, in every staff lane.
export function removeMusicXmlHairpin(source: string, score: model.Score, position: RhythmPosition): string {
  return removeRange(source, score, position, 'wedge', classifyHairpin, 'Hairpin');
}
