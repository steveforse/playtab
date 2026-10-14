// Source records: TAB notes, paired-staff links and per-voice beat groups.
import type { model } from '@coderline/alphatab';
import { derived, isReadOnlyDocument, originDocument, readSourceDocument } from '../xml-cache';
import { child, children, directMeasures, scorePart, sourceTabStaff, text } from './xml';
import { tabStaffOf } from '../percussionStaff';

export const recordCache = new WeakMap<Document, ReturnType<typeof computeTabNoteRecords>>();

export function sourceTabNoteRecords(document: Document) {
  return derived(recordCache, document, () => computeTabNoteRecords(document));
}

type MeasureRecord = { child: number; beat: number; voice: string; string: number; fret: number; grace: boolean;
  graceGroup: number | null; graceIndex: number | null; chordMember: number };
// A measure's tablature notes, by their position among its child elements,
// so an edited copy can reuse them for measures it did not change.
const measureRecordStore = new WeakMap<Element, { staff: number; records: MeasureRecord[] }>();

function measureTabRecords(measure: Element, staff: number): MeasureRecord[] {
  const beatByVoice = new Map<string, number>();
  const memberByVoice = new Map<string, number>();
  const graceGroupByVoice = new Map<string, number>();
  const graceIndexByVoice = new Map<string, number>();
  const graceActiveByVoice = new Map<string, boolean>();
  return children(measure).flatMap((note, position) => {
    if (note.localName !== 'note' || Number(text(child(note, 'staff')) || '1') !== staff) return [];
    const voice = text(child(note, 'voice')) || '1';
    const chord = Boolean(child(note, 'chord'));
    const grace = Boolean(child(note, 'grace')) || (chord && graceActiveByVoice.get(voice) === true);
    if (!chord) {
      beatByVoice.set(voice, (beatByVoice.get(voice) ?? -1) + 1);
      memberByVoice.set(voice, 0);
      if (grace) {
        if (!graceActiveByVoice.get(voice)) graceGroupByVoice.set(voice, (graceGroupByVoice.get(voice) ?? -1) + 1);
        // An active grace run already initialized its first note's index.
        graceIndexByVoice.set(voice, graceActiveByVoice.get(voice) ? graceIndexByVoice.get(voice)! + 1 : 0);
      }
      graceActiveByVoice.set(voice, grace);
    } else memberByVoice.set(voice, (memberByVoice.get(voice) ?? 0) + 1);
    const technical = child(child(note, 'notations') ?? note, 'technical');
    if (!technical || !child(technical, 'string')) return [];
    return [{ child: position, beat: beatByVoice.get(voice) ?? 0, voice, string: Number(text(child(technical, 'string'))),
      fret: Number(text(child(technical, 'fret'))), grace, graceGroup: grace ? graceGroupByVoice.get(voice) ?? 0 : null,
      // Both ordinary heads and chord members assign their member index above.
      graceIndex: grace ? graceIndexByVoice.get(voice) ?? 0 : null, chordMember: memberByVoice.get(voice)! }];
  });
}

export function computeTabNoteRecords(document: Document) {
  const staff = sourceTabStaff(document);
  const part = scorePart(document);
  if (!part) return [];
  const origin = originDocument(document);
  const originPart = origin && scorePart(origin);
  const originMeasures = originPart ? directMeasures(originPart) : [];
  const keep = isReadOnlyDocument(document);
  return directMeasures(part).flatMap((measure, measureIndex) => {
    const previous = originMeasures[measureIndex];
    const known = previous && measureRecordStore.get(previous);
    const reuse = known && known.staff === staff && previous.isEqualNode(measure);
    const records = reuse ? known.records : measureTabRecords(measure, staff);
    if (keep) measureRecordStore.set(measure, reuse ? known : { staff, records });
    const elements = records.length ? children(measure) : [];
    return records.map(record => ({ note: elements[record.child], measure: measureIndex, beat: record.beat,
      voice: record.voice, string: record.string, fret: record.fret, grace: record.grace, graceGroup: record.graceGroup,
      graceIndex: record.graceIndex, chordMember: record.chordMember,
      id: `${measureIndex}:${record.voice}:${record.beat}:${record.graceGroup ?? 'main'}:${record.graceIndex ?? 'main'}:${record.string}` }));
  });
}


// Match the original source before either representation is changed. Use
// musical position and pitch, never parallel note-array indexes: chords may
// be written in a different order on the two staves.
export const linkedCache = new WeakMap<Document, (note: Element) => Element[]>();

export function linkedStaffNotes(document: Document) {
  return derived(linkedCache, document, () => computeLinkedStaffNotes(document));
}

export function computeLinkedStaffNotes(document: Document) {
  const find = measureLinks(document);
  const part = scorePart(document);
  // Every measure is read now, before a command changes any of them.
  (part ? directMeasures(part) : []).forEach(measure => find.index(measure));
  return find.linked;
}

// The same matching, reading each measure only when one of its notes is
// first asked about. A command may use it only when it asks about every note
// before changing that note's measure.
export function lazyLinkedStaffNotes(document: Document) {
  return measureLinks(document).linked;
}

function measureLinks(document: Document) {
  type Fraction = [number, number];
  const fraction = (n: number, d = 1): Fraction => {
    const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
    const divisor = gcd(Math.abs(n), d) || 1;
    return [n / divisor, d / divisor];
  };
  const add = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
  const part = scorePart(document);
  const measures = part ? directMeasures(part) : [];
  const measureIndexes = new Map(measures.map((measure, index) => [measure, index]));
  const tabStaff = sourceTabStaff(document);
  const indexes = new Map<Element, { keyFor: Map<Element, string>; byStaff: Map<number, Map<string, Element[]>> }>();
  // The divisions in force where a measure starts: the last given before it.
  const startDivisions = (measureIndex: number) => {
    for (let index = measureIndex - 1; index >= 0; index--) {
      const attributes = children(measures[index]).filter(item => item.localName === 'attributes');
      for (let at = attributes.length - 1; at >= 0; at--) {
        const divisions = Number(text(child(attributes[at], 'divisions')));
        if (divisions) return divisions;
      }
    }
    return 1;
  };
  const index = (measure: Element) => {
    const known = indexes.get(measure);
    if (known) return known;
    const measureIndex = measureIndexes.get(measure)!;
    const keyFor = new Map<Element, string>();
    const byStaff = new Map<number, Map<string, Element[]>>();
    let divisions = startDivisions(measureIndex);
    let position: Fraction = [0, 1];
    const previous = new Map<string, Fraction>();
    const graceCounts = new Map<string, number>();
    for (const item of children(measure)) {
      if (item.localName === 'attributes') divisions = Number(text(child(item, 'divisions'))) || divisions;
      const duration = fraction(Number(text(child(item, 'duration'))) || 0, divisions);
      if (item.localName === 'backup' || item.localName === 'forward') {
        position = add(position, [duration[0] * (item.localName === 'backup' ? -1 : 1), duration[1]]);
      }
      if (item.localName !== 'note') continue;
      const staff = Number(text(child(item, 'staff')) || '1');
      const voice = text(child(item, 'voice')) || '1';
      const lane = `${staff}:${voice}`;
      const onset = child(item, 'chord') ? previous.get(lane) ?? position : position;
      previous.set(lane, onset);
      const grace = Boolean(child(item, 'grace'));
      const graceKey = `${lane}:${onset.join('/')}`;
      if (grace && !child(item, 'chord')) graceCounts.set(graceKey, (graceCounts.get(graceKey) ?? 0) + 1);
      if (!grace && !child(item, 'chord')) position = add(position, duration);
      const pitch = child(item, 'pitch');
      if (!pitch) continue;
      const pitchValue = (Number(text(child(pitch, 'octave'))) + 1) * 12
        + ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[text(child(pitch, 'step'))] ?? 0)
        + Number(text(child(pitch, 'alter')) || 0);
      const key = `${measureIndex}:${onset.join('/')}:${duration.join('/')}:${grace ? graceCounts.get(graceKey) : 'main'}:${pitchValue}`;
      keyFor.set(item, key);
      if (!byStaff.has(staff)) byStaff.set(staff, new Map());
      const notes = byStaff.get(staff)!;
      notes.set(key, [...(notes.get(key) ?? []), item]);
    }
    const built = { keyFor, byStaff };
    indexes.set(measure, built);
    return built;
  };
  const linked = (note: Element): Element[] => {
    const measure = note.parentNode as Element | null;
    if (!measure || !measureIndexes.has(measure)) return [];
    const { keyFor, byStaff } = index(measure);
    const key = keyFor.get(note);
    if (!key) return [];
    const result: Element[] = [];
    for (const [staff, notes] of byStaff) {
      if (staff === tabStaff) continue;
      const candidates = notes.get(key) ?? [];
      if (candidates.length !== 1 || byStaff.get(tabStaff)?.get(key)?.length !== 1) {
        throw new Error('This note cannot be uniquely matched to its paired notation staff.');
      }
      result.push(candidates[0]);
    }
    return result;
  };
  return { index, linked };
}

export function modelNotes(score: model.Score) {
  const tab = tabStaffOf(score.tracks?.[0]);
  return tab?.bars?.flatMap((bar, measure) => bar.voices.flatMap((voice, voiceIndex) => voice.beats.flatMap((beat, beatIndex) => beat.notes.map(note => ({ note, measure, beat: beatIndex, voice: voiceIndex }))))) ?? [];
}

export function sourceBeatGroups(measure: Element, staff: number, voice?: string): Element[][] {
  const groups: Element[][] = [];
  children(measure).filter(item => item.localName === 'note' && Number(text(child(item, 'staff')) || '1') === staff
    && (voice === undefined || (text(child(item, 'voice')) || '1') === voice)).forEach(note => {
    if (child(note, 'chord') && groups.length) groups[groups.length - 1].push(note);
    else groups.push([note]);
  });
  return groups;
}
