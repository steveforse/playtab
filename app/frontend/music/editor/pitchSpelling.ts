// Pitch on the staff: how a note is spelled (sharp, flat, natural, double
// sharp or flat, or left to the key) and moving notes up or down by semitones
// and octaves. Pitch comes from a note's string and fret, so a spelling
// changes only what the staff shows, and a move changes the fret.
import type { model } from '@coderline/alphatab';
import { child, children, ensure, midiToPitch, parseDocument, pitchMidi, readDocument, removeChildren, scorePart, setPitch, setText, sourceTabStaff, text,
  directMeasures, serializeDocument, tabFretOf, tabStringOf } from './xml';
import { linkedStaffNotes, sourceBeatGroups } from './records';
import { transitionMarkersOf } from './techniques';
import { beatLaneGroups } from './notation';
import type { RhythmPosition } from './time';
import { documentFifthStringNeck, documentFifthStringNut, neckFretError, writtenFret } from './tuning';

export const SPELLINGS = ['auto', 'sharp', 'flat', 'natural', 'double-sharp', 'double-flat'] as const;
export type Spelling = (typeof SPELLINGS)[number];

const ALTER: Record<Exclude<Spelling, 'auto'>, number> = { sharp: 1, flat: -1, natural: 0, 'double-sharp': 2, 'double-flat': -2 };
// MusicXML's name for the accidental drawn.
const ACCIDENTAL: Record<Exclude<Spelling, 'auto'>, string> = { sharp: 'sharp', flat: 'flat', natural: 'natural', 'double-sharp': 'double-sharp', 'double-flat': 'flat-flat' };
const NATURAL_PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// The spelling of a MIDI pitch with an accidental, or null when no letter
// takes it (a natural on a black key).
export function spellPitch(midi: number, spelling: Spelling): { step: string; alter: number; octave: number } | null {
  if (spelling === 'auto') return midiToPitch(midi);
  const alter = ALTER[spelling];
  const base = midi - alter;
  const step = Object.keys(NATURAL_PITCH_CLASS).find(letter => NATURAL_PITCH_CLASS[letter] === ((base % 12) + 12) % 12);
  return step ? { step, alter, octave: Math.floor(base / 12) - 1 } : null;
}

function writeSpelling(note: Element, midi: number, spelling: Spelling) {
  const spelled = spellPitch(midi, spelling)!;
  const pitch = ensure(note, 'pitch');
  setText(pitch, 'step', spelled.step);
  if (spelled.alter) {
    const alter = child(pitch, 'alter') ?? pitch.ownerDocument!.createElement('alter');
    alter.textContent = String(spelled.alter);
    pitch.insertBefore(alter, child(pitch, 'octave') ?? null);
  } else removeChildren(pitch, 'alter');
  setText(pitch, 'octave', String(spelled.octave));
  removeChildren(note, 'accidental');
  if (spelling === 'auto') return;
  insertAccidental(note, ACCIDENTAL[spelling]);
}

function insertAccidental(note: Element, value: string) {
  const accidental = note.ownerDocument!.createElement('accidental');
  accidental.textContent = value;
  // After the note's type and dots, before the elements MusicXML puts later.
  const later = children(note).find(item => ['time-modification', 'stem', 'notehead', 'staff', 'beam', 'notations', 'lyric', 'play'].includes(item.localName));
  note.insertBefore(accidental, later ?? null);
}

// Quarter-tone accidentals (MusicXML's names). The written pitch stays on its semitone: alphaTab
// (patched) draws the sign and plays the note a quarter or three quarters of a tone off.
export const QUARTER_TONES = { 'quarter-flat': 'Quarter flat', 'quarter-sharp': 'Quarter sharp', 'three-quarters-flat': 'Three-quarters flat', 'three-quarters-sharp': 'Three-quarters sharp' } as const;
export type QuarterTone = keyof typeof QUARTER_TONES;
export const QUARTER_TONE_IDS = Object.keys(QUARTER_TONES) as QuarterTone[];
const quarterOf = (note: Element): QuarterTone | null => QUARTER_TONE_IDS.find(item => item === text(child(note, 'accidental'))) ?? null;

const spellingOf = (note: Element): Spelling => {
  const accidental = text(child(note, 'accidental'));
  return (Object.keys(ACCIDENTAL) as Exclude<Spelling, 'auto'>[]).find(item => ACCIDENTAL[item] === accidental) ?? 'auto';
};

// The tied notes that sound together with this one, itself included: the
// whole chain, so a spelling or a move keeps the tie between equal pitches.
function tieChain(notes: Element[], note: Element): Element[] {
  const midi = (item: Element) => pitchMidi(child(item, 'pitch'));
  const marks = (item: Element, type: string) => children(item).some(entry => entry.localName === 'tie' && entry.getAttribute('type') === type);
  const chain = [note];
  let at = notes.indexOf(note);
  let current = note;
  while (marks(current, 'start')) {
    const next = notes.findIndex((item, index) => index > at && midi(item) === midi(note));
    if (next < 0) break;
    chain.push(notes[next]); current = notes[next]; at = next;
  }
  at = notes.indexOf(note);
  current = note;
  while (marks(current, 'stop')) {
    let previous = -1;
    notes.forEach((item, index) => { if (index < at && midi(item) === midi(note)) previous = index; });
    if (previous < 0) break;
    chain.unshift(notes[previous]); current = notes[previous]; at = previous;
  }
  return chain;
}

// The pitched TAB-staff notes of one voice, in score order, for following ties.
function voiceNotes(part: Element, tabStaff: number, voice: string) {
  return directMeasures(part).flatMap(measure => sourceBeatGroups(measure, tabStaff, voice).flatMap(group => group
    .filter(note => Boolean(child(note, 'pitch')) && !child(note, 'grace'))));
}

// The notes of the given beats, with their tie chains and the notes paired
// with them on the other staves.
function targetNotes(document: Document, score: model.Score, positions: RhythmPosition[]) {
  const part = scorePart(document)!;
  const tabStaff = sourceTabStaff(document);
  const linked = linkedStaffNotes(document);
  const targets = new Set<Element>();
  const seeds: { note: Element; voice: string }[] = [];
  for (const position of positions) {
    const { lanes } = beatLaneGroups(document, score, position, true);
    // beatLaneGroups resolves the TAB target before adding any paired lanes.
    const tab = lanes.find(lane => lane.staff === tabStaff)!;
    tab.group.filter(note => Boolean(child(note, 'pitch'))).forEach(note => seeds.push({ note, voice: String(position.voice + 1) }));
  }
  const sequences = new Map<string, Element[]>();
  for (const { note, voice } of seeds) {
    if (!sequences.has(voice)) sequences.set(voice, voiceNotes(part, tabStaff, voice));
    for (const member of tieChain(sequences.get(voice)!, note)) targets.add(member);
  }
  // Each note's partners are found before anything changes.
  const tab = [...targets];
  const everything = new Map<Element, Element[]>(tab.map(note => {
    let partners: Element[] = [];
    try { partners = linked(note); } catch { /* the tab note alone is edited */ }
    return [note, partners];
  }));
  const voiceOf = new Map<Element, string>();
  sequences.forEach((sequence, voice) => sequence.forEach(note => voiceOf.set(note, voice)));
  return {
    // Every caller passes a member of tab (or a filtered subset of it).
    tab, partnersOf: (note: Element) => everything.get(note)!,
    // The note a hammer-on, pull-off or slide joins this one to, on the same string.
    joinedTo: (note: Element) => {
      const sequence = sequences.get(voiceOf.get(note) ?? '') ?? [];
      const at = sequence.indexOf(note);
      const joins = transitionMarkersOf(note).map(marker => marker.getAttribute('type'));
      const string = tabStringOf(note);
      const found: Element[] = [];
      if (joins.includes('start')) { const next = sequence.find((item, index) => index > at && tabStringOf(item) === string); if (next) found.push(next); }
      if (joins.includes('stop')) { const previous = sequence.filter((item, index) => index < at && tabStringOf(item) === string).pop(); if (previous) found.push(previous); }
      return found;
    },
  };
}

export type SpellingInfo = {
  // The accidental every note of the beat is drawn with ('auto': left to the key).
  spelling: Spelling | null;
  // The spellings every note of the beat can take.
  available: Spelling[];
  // Whether the accidentals drawn are in parentheses (a courtesy accidental); null when the
  // beat's notes differ, or none has an accidental written to put in parentheses.
  courtesy: boolean | null;
  // The quarter-tone accidental every note of the beat carries; null when none, or they differ.
  quarter: QuarterTone | null;
};

export function inspectMusicXmlSpelling(source: string, score: model.Score, position: RhythmPosition): SpellingInfo {
  const document = readDocument(source);
  const { lanes } = beatLaneGroups(document, score, position, true);
  const notes = lanes[0].group.filter(note => Boolean(child(note, 'pitch')));
  if (!notes.length) return { spelling: null, available: [], courtesy: null, quarter: null };
  const spellings = notes.map(spellingOf);
  const marked = notes.flatMap(note => child(note, 'accidental') ? [child(note, 'accidental')!.getAttribute('parentheses') === 'yes'] : []);
  const courtesy = marked.length && marked.every(item => item === marked[0]) ? marked[0] : null;
  const available = SPELLINGS.filter(option => notes.every(note => {
    const midi = pitchMidi(child(note, 'pitch'));
    return midi !== null && spellPitch(midi, option) !== null;
  }));
  const quarters = notes.map(quarterOf);
  const quarter = quarters.every(item => item === quarters[0]) ? quarters[0] : null;
  // A quarter tone is not one of the semitone spellings.
  return { spelling: quarter === null && spellings.every(item => item === spellings[0]) ? spellings[0] : null, available, courtesy, quarter };
}

// Spells the notes of each beat (and the notes tied to them) with an
// accidental, in every staff lane. A note that cannot take the spelling (a
// natural on a black key) is left as it is; if none can, the command fails.
export function setMusicXmlSpelling(source: string, score: model.Score, positions: RhythmPosition[], spelling: Spelling): string {
  if (!SPELLINGS.includes(spelling)) throw new Error('Choose automatic, sharp, flat, natural, double sharp or double flat.');
  const document = parseDocument(source);
  const { tab, partnersOf } = targetNotes(document, score, positions);
  const spellable = tab.filter(note => {
    const midi = pitchMidi(child(note, 'pitch'));
    return midi !== null && spellPitch(midi, spelling) !== null;
  });
  if (!spellable.length) throw new Error('These notes cannot be spelled that way.');
  for (const note of spellable) {
    const midi = pitchMidi(child(note, 'pitch'))!;
    for (const item of [note, ...partnersOf(note)]) writeSpelling(item, midi, spelling);
  }
  return serializeDocument(document);
}

// Gives the notes of each beat (and the notes tied to them) a quarter-tone accidental, in every staff
// lane, or takes it away. It is written from a natural note: a note with a sharp or flat spelling
// must be made natural first.
export function setMusicXmlQuarterTone(source: string, score: model.Score, positions: RhythmPosition[], quarter: QuarterTone | null): string {
  if (quarter !== null && !QUARTER_TONE_IDS.includes(quarter)) throw new Error('Choose a quarter-tone accidental from the list.');
  const document = parseDocument(source);
  const { tab, partnersOf } = targetNotes(document, score, positions);
  const notes = tab.filter(note => Boolean(child(note, 'pitch')));
  if (!notes.length) throw new Error('Select a note; a rest has no accidental.');
  if (quarter !== null && notes.some(note => Number(text(child(child(note, 'pitch')!, 'alter')) || 0) !== 0)) {
    throw new Error('A quarter tone is written from a natural note: choose the natural spelling first.');
  }
  for (const note of notes) for (const item of [note, ...partnersOf(note)]) {
    // Only a quarter-tone accidental is replaced here; a semitone spelling is left to the spelling commands.
    if (quarter === null && quarterOf(item) === null) continue;
    removeChildren(item, 'accidental');
    if (quarter !== null) insertAccidental(item, quarter);
  }
  return serializeDocument(document);
}

// Puts the accidentals the beats' notes are drawn with in parentheses, as a courtesy
// accidental, or takes the parentheses off. A note with no accidental written has nothing to
// put in parentheses: spell it (sharp, flat or natural) first.
export function setMusicXmlCourtesy(source: string, score: model.Score, positions: RhythmPosition[], courtesy: boolean): string {
  const document = parseDocument(source);
  const { tab, partnersOf } = targetNotes(document, score, positions);
  const accidentals = tab.flatMap(note => [note, ...partnersOf(note)]).flatMap(note => child(note, 'accidental') ? [child(note, 'accidental')!] : []);
  if (!accidentals.length) throw new Error('Spell the note with a sharp, flat or natural first; then it can go in parentheses.');
  for (const accidental of accidentals) {
    if (courtesy) accidental.setAttribute('parentheses', 'yes'); else accidental.removeAttribute('parentheses');
  }
  return serializeDocument(document);
}

// Moves the notes of each beat (and the notes tied to them) up or down by
// semitones along their strings, in every staff lane.
export function transposeMusicXmlBeats(source: string, score: model.Score, positions: RhythmPosition[], semitones: number): string {
  if (!Number.isInteger(semitones) || semitones === 0 || Math.abs(semitones) > 24) throw new Error('Move by 1 to 24 semitones.');
  const document = parseDocument(source);
  const neck = documentFifthStringNeck(document);
  const nut = documentFifthStringNut(document);
  const { tab, partnersOf, joinedTo } = targetNotes(document, score, positions);
  if (!tab.length) throw new Error('Select a note to move.');
  // Moving one end of a hammer-on, pull-off or slide would change what it
  // means (its direction follows the frets): both ends move together or not at all.
  for (const note of tab) {
    if (joinedTo(note).some(other => !tab.includes(other))) {
      throw new Error('This note is joined to another by a hammer-on, pull-off or slide. Select both notes, or the range, to move them together.');
    }
  }
  const moves = tab.map(note => {
    const string = tabStringOf(note);
    const fret = tabFretOf(note);
    const midi = pitchMidi(child(note, 'pitch'));
    if (!Number.isInteger(string) || !Number.isInteger(fret) || midi === null) throw new Error('A selected note has no string and fret to move.');
    const aboveOpen = string === 5 && neck && fret > nut ? fret - nut : fret;
    const target = aboveOpen + semitones;
    const written = writtenFret(string, target, neck, nut);
    const problem = target < 0 || written > 36 ? `${semitones > 0 ? 'Raising' : 'Lowering'} by ${Math.abs(semitones)} would put a note on string ${string} at fret ${written}, off the neck.` : neckFretError(string, written, neck, nut);
    if (problem) throw new Error(problem);
    return { note, written, midi: midi + semitones };
  });
  for (const { note, written, midi } of moves) {
    for (const item of [note, ...partnersOf(note)]) {
      const technical = child(child(item, 'notations') ?? item, 'technical');
      if (technical && child(technical, 'fret')) setText(technical, 'fret', String(written));
      setPitch(item, midi);
    }
  }
  return serializeDocument(document);
}
