// Spanners between notes: slurs and glissandi (a start and a stop on two
// notes, written on every staff the note is paired on) and octave lines (a
// direction range, like a hairpin).
import { principalBeat } from '../../editor/passage';
import type { model } from '@coderline/alphatab';
import { child, children, directMeasures, ensureNotations, parseDocument, readDocument, scorePart, sourceTabStaff, serializeDocument } from './xml';
import { linkedStaffNotes, sourceBeatGroups } from './records';
import { derived } from '../xml-cache';
import type { RhythmPosition } from './time';
import { addRange, addRangesTo, inspectRange, removeRange, removeRangesFrom, type RangeBuilder, type RangeClassifier } from './rangeDirections';
import { tabStaffOf } from '../percussionStaff';

export type OttavaKind = '8va' | '8vb' | '15ma' | '15mb';

export const OTTAVA_KINDS: readonly OttavaKind[] = ['8va', '8vb', '15ma', '15mb'];

// MusicXML's shift direction is where the notes are written relative to the
// sound: an 8va line is a shift "down".
const SHIFTS: Record<OttavaKind, { type: 'up' | 'down'; size: string }> = {
  '8va': { type: 'down', size: '8' }, '8vb': { type: 'up', size: '8' }, '15ma': { type: 'down', size: '15' }, '15mb': { type: 'up', size: '15' },
};

const classifyOttava: RangeClassifier<OttavaKind> = shift => {
  const type = shift.getAttribute('type');
  if (type === 'stop') return { role: 'stop' };
  const kind = OTTAVA_KINDS.find(item => SHIFTS[item].type === type && SHIFTS[item].size === (shift.getAttribute('size') ?? '8'));
  return kind ? { role: 'start', kind } : null;
};

export type SpannerInfo = {
  // The beat is under a slur, or has a glissando to or from it.
  slur: boolean;
  glissando: boolean;
  ottava: OttavaKind | null;
};

type VoiceBeat = { measure: number; index: number; group: Element[] };

// The beats of one voice of the TAB staff in order, across measures, without
// grace notes: what a slur or glissando runs along.
const beatsCache = new WeakMap<Document, Map<string, VoiceBeat[]>>();
const pairsCache = new WeakMap<VoiceBeat[], Map<string, Pair[]>>();

function voiceBeats(document: Document, part: Element, tabStaff: number, voice: string): VoiceBeat[] {
  // A shared read-only document keeps them: every selection asks.
  const known = derived(beatsCache, document, () => new Map<string, VoiceBeat[]>());
  if (!known.has(voice)) known.set(voice, scanVoiceBeats(part, tabStaff, voice));
  return known.get(voice)!;
}

function scanVoiceBeats(part: Element, tabStaff: number, voice: string): VoiceBeat[] {
  return directMeasures(part).flatMap((measure, measureIndex) => sourceBeatGroups(measure, tabStaff, voice)
    .map((group, index) => ({ measure: measureIndex, index, group })).filter(beat => !child(beat.group[0], 'grace')));
}

const pitched = (beat: VoiceBeat) => beat.group.some(note => Boolean(child(note, 'pitch')));
const firstPitched = (beat: VoiceBeat) => beat.group.find(note => Boolean(child(note, 'pitch')))!;

function context(document: Document, score: model.Score, position: RhythmPosition) {
  const part = scorePart(document);
  const rendered = tabStaffOf(score.tracks?.[0])?.bars?.[position.measure]?.voices?.[position.voice]?.beats?.[position.beat];
  if (!part || !rendered || rendered.graceType) throw new Error('Select an ordinary beat first.');
  const tabStaff = sourceTabStaff(document);
  const beats = voiceBeats(document, part, tabStaff, String(position.voice + 1));
  const at = beats.findIndex(beat => beat.measure === position.measure && beat.index === position.beat);
  if (at < 0) throw new Error('The selected beat cannot be located safely.');
  return { part, tabStaff, beats, at };
}

type Pair = { name: 'slur' | 'glissando'; number: string; start: Element; stop: Element | null; startAt: number; stopAt: number | null };

function markers(note: Element, name: Pair['name']) {
  const notations = child(note, 'notations');
  return notations ? children(notations).filter(item => item.localName === name) : [];
}

// Every pair of one name in the voice: a start paired with the next stop of its number.
function pairs(beats: VoiceBeat[], name: Pair['name']): Pair[] {
  // A read-only document hands out one array per voice, so its pairs are found once.
  const known = pairsCache.get(beats) ?? new Map<string, Pair[]>();
  pairsCache.set(beats, known);
  if (!known.has(name)) known.set(name, scanPairs(beats, name));
  return known.get(name)!;
}

function scanPairs(beats: VoiceBeat[], name: Pair['name']): Pair[] {
  const found: Pair[] = [];
  const open = new Map<string, Pair>();
  beats.forEach((beat, at) => {
    for (const note of beat.group) {
      for (const marker of markers(note, name)) {
        const number = marker.getAttribute('number') ?? '1';
        if (marker.getAttribute('type') === 'start') {
          const pair: Pair = { name, number, start: note, stop: null, startAt: at, stopAt: null };
          open.set(number, pair);
          found.push(pair);
        } else if (marker.getAttribute('type') === 'stop' && open.has(number)) {
          const pair = open.get(number)!;
          pair.stop = note; pair.stopAt = at;
          open.delete(number);
        }
      }
    }
  });
  return found;
}

// The note and the notes paired with it on the other staves.
function pairedNotes(document: Document, note: Element) {
  try { return [note, ...linkedStaffNotes(document)(note)]; }
  catch { return [note]; }
}

function addMarker(note: Element, name: Pair['name'], type: 'start' | 'stop', number: string) {
  const marker = note.ownerDocument!.createElement(name);
  marker.setAttribute('type', type);
  marker.setAttribute('number', number);
  if (name === 'glissando' && type === 'start') marker.setAttribute('line-type', 'wavy');
  ensureNotations(note).appendChild(marker);
}

function removeMarkers(note: Element, name: Pair['name'], number: string, type: string) {
  const notations = child(note, 'notations');
  if (!notations) return;
  children(notations).filter(item => item.localName === name && (item.getAttribute('number') ?? '1') === number && item.getAttribute('type') === type)
    .forEach(item => notations.removeChild(item));
  if (!children(notations).length) note.removeChild(notations);
}

// A grace note's slur runs to the ordinary note it leads to. The grace group and that
// note are found in the TAB staff's beats of the measure (rendered beats share the index).
function graceSlurContext(document: Document, score: model.Score, position: RhythmPosition) {
  const part = scorePart(document);
  const rendered = tabStaffOf(score.tracks?.[0])?.bars?.[position.measure]?.voices?.[position.voice]?.beats?.[position.beat];
  const measure = part && directMeasures(part)[position.measure];
  if (!measure || !rendered?.graceType) throw new Error('Select a grace note first.');
  const groups = sourceBeatGroups(measure, sourceTabStaff(document), String(position.voice + 1));
  const grace = groups[position.beat];
  const lead = grace?.find(note => Boolean(child(note, 'pitch')));
  if (!lead || !child(grace[0], 'grace')) throw new Error('The selected grace note cannot be located safely.');
  const target = groups.slice(position.beat + 1).find(group => !child(group[0], 'grace') && group.some(note => Boolean(child(note, 'pitch'))));
  return { lead, target: target?.find(note => Boolean(child(note, 'pitch'))) };
}

const slurNumbers = (note: Element, type: string, name: Pair['name'] = 'slur') => markers(note, name).filter(item => item.getAttribute('type') === type).map(item => item.getAttribute('number') ?? '1');

// Slurs (or slides, for a glissando) the grace note into the note it leads to.
export function addMusicXmlGraceSlur(source: string, score: model.Score, position: RhythmPosition, name: Pair['name'] = 'slur'): string {
  const document = parseDocument(source);
  const { lead, target } = graceSlurContext(document, score, position);
  if (!target) throw new Error(`A grace note needs the note it leads to for a ${name}.`);
  if (slurNumbers(lead, 'start', name).length) throw new Error(`This grace note already has a ${name}. Remove it first.`);
  const used = new Set([...slurNumbers(lead, 'stop', name), ...slurNumbers(target, 'start', name), ...slurNumbers(target, 'stop', name)]);
  const number = ['1', '2', '3', '4', '5', '6'].find(candidate => !used.has(candidate));
  if (!number) throw new Error('Too many slurs overlap here.');
  pairedNotes(document, lead).forEach(note => addMarker(note, name, 'start', number));
  pairedNotes(document, target).forEach(note => addMarker(note, name, 'stop', number));
  return serializeDocument(document);
}

// Takes a grace note's slur or glissando out.
export function removeMusicXmlGraceSlur(source: string, score: model.Score, position: RhythmPosition, name: Pair['name'] = 'slur'): string {
  const document = parseDocument(source);
  const { lead, target } = graceSlurContext(document, score, position);
  const number = slurNumbers(lead, 'start', name)[0];
  if (number === undefined) throw new Error(`This grace note has no ${name}.`);
  pairedNotes(document, lead).forEach(note => removeMarkers(note, name, number, 'start'));
  if (target) pairedNotes(document, target).forEach(note => removeMarkers(note, name, number, 'stop'));
  return serializeDocument(document);
}

export function inspectMusicXmlSpanners(source: string, score: model.Score, position: RhythmPosition): SpannerInfo {
  const document = readDocument(source);
  if (tabStaffOf(score.tracks?.[0])?.bars?.[position.measure]?.voices?.[position.voice]?.beats?.[position.beat]?.graceType) {
    const { lead } = graceSlurContext(document, score, position);
    // The octave line is the one over the note the grace leads to.
    const principal = principalBeat(score, position);
    const ottava = principal ? inspectMusicXmlSpanners(source, score, principal).ottava : null;
    return { slur: slurNumbers(lead, 'start').length > 0, glissando: slurNumbers(lead, 'start', 'glissando').length > 0, ottava };
  }
  const { beats, at } = context(document, score, position);
  const under = (name: Pair['name']) => pairs(beats, name).some(pair => pair.startAt <= at && (pair.stopAt === null || at <= pair.stopAt));
  return { slur: under('slur'), glissando: under('glissando'), ottava: inspectRange(source, score, position, 'octave-shift', classifyOttava) };
}

// Adds a slur or glissando from one beat to another (or to the next note) in one document.
function addPairTo(document: Document, score: model.Score, name: Pair['name'], from: RhythmPosition, to: RhythmPosition | null): void {
  const { beats, at } = context(document, score, from);
  let end: number;
  if (to) {
    end = context(document, score, to).at;
  } else {
    end = beats.findIndex((beat, index) => index > at && pitched(beat));
    if (end < 0) throw new Error(`There is no later note to put a ${name} to.`);
  }
  const [first, last] = at <= end ? [at, end] : [end, at];
  // A range may start or end on a rest: the line runs between its first and last note.
  const firstNote = beats.findIndex((beat, index) => index >= first && index <= last && pitched(beat));
  let lastNote = -1;
  beats.forEach((beat, index) => { if (index >= first && index <= last && pitched(beat)) lastNote = index; });
  if (firstNote < 0 || firstNote === lastNote) throw new Error(`A ${name} needs two notes.`);
  const existing = pairs(beats, name);
  const overlapping = existing.filter(pair => pair.startAt <= lastNote && (pair.stopAt === null || pair.stopAt >= firstNote));
  if (name === 'glissando' && overlapping.length) throw new Error('A glissando already runs here. Remove it first.');
  const used = new Set(overlapping.map(pair => pair.number));
  const number = ['1', '2', '3', '4', '5', '6'].find(candidate => !used.has(candidate));
  if (!number) throw new Error('Too many slurs overlap here.');
  pairedNotes(document, firstPitched(beats[firstNote])).forEach(note => addMarker(note, name, 'start', number));
  pairedNotes(document, firstPitched(beats[lastNote])).forEach(note => addMarker(note, name, 'stop', number));
}

function addPair(source: string, score: model.Score, name: Pair['name'], from: RhythmPosition, to: RhythmPosition | null): string {
  const document = parseDocument(source);
  addPairTo(document, score, name, from, to);
  return serializeDocument(document);
}

// The innermost pair of one name the beat is in, if any.
function coveringPair(document: Document, score: model.Score, name: Pair['name'], position: RhythmPosition): Pair | null {
  const { beats, at } = context(document, score, position);
  return pairs(beats, name).filter(pair => pair.stop && pair.startAt <= at && at <= pair.stopAt!)
    .sort((left, right) => (right.startAt - left.startAt) || (left.stopAt! - right.stopAt!))[0] ?? null;
}

function dropPair(document: Document, name: Pair['name'], pair: Pair) {
  pairedNotes(document, pair.start).forEach(note => removeMarkers(note, name, pair.number, 'start'));
  pairedNotes(document, pair.stop!).forEach(note => removeMarkers(note, name, pair.number, 'stop'));
}

function removePair(source: string, score: model.Score, name: Pair['name'], position: RhythmPosition): string {
  const document = parseDocument(source);
  const target = coveringPair(document, score, name, position);
  if (!target) throw new Error(`This beat is not under a ${name}.`);
  dropPair(document, name, target);
  return serializeDocument(document);
}

// A slur from one beat to another (either order), or to the next note when
// there is no second beat.
export function addMusicXmlSlur(source: string, score: model.Score, from: RhythmPosition, to: RhythmPosition | null): string {
  return addPair(source, score, 'slur', from, to);
}

export function removeMusicXmlSlur(source: string, score: model.Score, position: RhythmPosition): string {
  return removePair(source, score, 'slur', position);
}

// A glissando from the beat's note to the next note.
export function addMusicXmlGlissando(source: string, score: model.Score, position: RhythmPosition): string {
  return addPair(source, score, 'glissando', position, null);
}

export function removeMusicXmlGlissando(source: string, score: model.Score, position: RhythmPosition): string {
  return removePair(source, score, 'glissando', position);
}

const ottavaBuilder = (kind: OttavaKind): RangeBuilder => (document, role, number) => {
  const shift = document.createElement('octave-shift');
  shift.setAttribute('type', role === 'start' ? SHIFTS[kind].type : 'stop');
  shift.setAttribute('size', SHIFTS[kind].size);
  shift.setAttribute('number', number);
  return shift;
};

export function addMusicXmlOttava(source: string, score: model.Score, from: RhythmPosition, to: RhythmPosition, kind: OttavaKind): string {
  if (!OTTAVA_KINDS.includes(kind)) throw new Error('Choose 8va, 8vb, 15ma or 15mb.');
  return addRange(source, score, from, to, 'octave-shift', classifyOttava, ottavaBuilder(kind), 'Octave line');
}

export function removeMusicXmlOttava(source: string, score: model.Score, position: RhythmPosition): string {
  return removeRange(source, score, position, 'octave-shift', classifyOttava, 'Octave line');
}


// The first and last note of each voice among the positions, with how many notes the voice has
// there. Positions are beats of the range in any voice; grace notes are not among them.
type VoiceNotes = { first: RhythmPosition; last: RhythmPosition; count: number };

function voiceNotes(document: Document, score: model.Score, positions: readonly RhythmPosition[]): VoiceNotes[] {
  const voices = new Map<number, VoiceNotes>();
  for (const position of [...positions].sort((left, right) => (left.measure - right.measure) || (left.beat - right.beat))) {
    const { beats, at } = context(document, score, position);
    if (!pitched(beats[at])) continue;
    const known = voices.get(position.voice);
    if (known) { known.last = position; known.count++; }
    else voices.set(position.voice, { first: position, last: position, count: 1 });
  }
  return [...voices.values()];
}

// The anchor beat, then every beat of the other voices in the range. Removing takes out the span
// the anchor is under and, in each other voice, the spans its beats in the range are under.
const removalTargets = (anchor: RhythmPosition, positions: readonly RhythmPosition[]) => [anchor, ...positions.filter(position => position.voice !== anchor.voice)];

// A slur in each voice that has at least two notes in the range, from its first note to its last.
export function addMusicXmlSlurRange(source: string, score: model.Score, positions: readonly RhythmPosition[]): string {
  const document = parseDocument(source);
  const voices = voiceNotes(document, score, positions).filter(voice => voice.count >= 2);
  if (!voices.length) throw new Error('A slur needs two notes.');
  for (const voice of voices) addPairTo(document, score, 'slur', voice.first, voice.last);
  return serializeDocument(document);
}

// Takes out the slur the anchor is under, and the slurs of the other voices in the range.
export function removeMusicXmlSlurRange(source: string, score: model.Score, anchor: RhythmPosition, positions: readonly RhythmPosition[]): string {
  const document = parseDocument(source);
  const found = new Set<Pair>();
  for (const position of removalTargets(anchor, positions)) {
    const pair = coveringPair(document, score, 'slur', position);
    if (pair) found.add(pair);
  }
  if (!found.size) throw new Error('This beat is not under a slur.');
  for (const pair of found) dropPair(document, 'slur', pair);
  return serializeDocument(document);
}

// An octave line in each voice that has a note in the range, from its first note to its last.
export function addMusicXmlOttavaRange(source: string, score: model.Score, positions: readonly RhythmPosition[], kind: OttavaKind): string {
  if (!OTTAVA_KINDS.includes(kind)) throw new Error('Choose 8va, 8vb, 15ma or 15mb.');
  const document = parseDocument(source);
  const voices = voiceNotes(document, score, positions);
  if (!voices.length) throw new Error('Select the notes the octave line covers.');
  addRangesTo(document, score, voices.map(voice => [voice.first, voice.last] as const), 'octave-shift', classifyOttava, ottavaBuilder(kind), 'Octave line');
  return serializeDocument(document);
}

// Takes out the octave line the anchor is under, and the lines the other voices' range beats are under.
export function removeMusicXmlOttavaRange(source: string, score: model.Score, anchor: RhythmPosition, positions: readonly RhythmPosition[]): string {
  const document = parseDocument(source);
  removeRangesFrom(document, score, removalTargets(anchor, positions), 'octave-shift', classifyOttava, 'Octave line');
  return serializeDocument(document);
}
