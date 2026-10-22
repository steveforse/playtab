import { model, Settings } from '@coderline/alphatab';
import { guitarProToMusicXml, type GuitarProConversion } from './guitarPro';

// Guitar Pro 1.0x and 2.2x files (.gtp) are older than the GP3 layout alphaTab reads, so
// they are decoded here, following TuxGuitar's GP1 and GP2 readers, and built into an
// alphaTab score. The MusicXML writer in guitarPro.ts then handles them like any other
// Guitar Pro file, so the warnings and the dialect are the same. The layout is in
// docs/design/guitar-pro-legacy-format.md.

type Version = { gp2: boolean; code: number };

// The header strings this reader takes: a length byte, then the version text.
const VERSIONS = new Map<string, Version>([
  ['FICHIER GUITARE PRO v1', { gp2: false, code: 0 }],
  ['FICHIER GUITARE PRO v1.01', { gp2: false, code: 1 }],
  ['FICHIER GUITARE PRO v1.02', { gp2: false, code: 2 }],
  ['FICHIER GUITARE PRO v1.03', { gp2: false, code: 3 }],
  ['FICHIER GUITARE PRO v1.04', { gp2: false, code: 4 }],
  ['FICHIER GUITAR PRO v2.20', { gp2: true, code: 4 }],
  ['FICHIER GUITAR PRO v2.21', { gp2: true, code: 4 }],
]);

// A beat effect or a note effect: its kind byte, and a bend in semitones for the kinds that bend (zero otherwise).
export type Effect = { kind: number; bend: number };
export type LegacyNote = { stringBit: number; fret: number; dynamic: number; effect: Effect | null };
export type LegacyChord = { name: string; firstFret: number; frets: number[] };
export type LegacyBeat = {
  duration: number; dotted: boolean; tuplet: boolean; rest: boolean; tie: boolean; text: string | null;
  chord: LegacyChord | null; beatEffect: Effect | null; notes: LegacyNote[]; graces: number; tempo: number | null;
};
export type LegacyBar = {
  numerator: number; denominator: number; repeatOpen: boolean; repeatClose: number | null; alternative: number;
  tempo: number | null; voices: LegacyBeat[][];
};
export type LegacyTrack = { strings: number[]; program: number; name: string; offset: number };
export type LegacySong = { version: string; title: string; author: string; copyright: string; tempo: number; key: number; tracks: LegacyTrack[]; bars: LegacyBar[] };

const MAX_STRINGS = 8;
const MAX_BARS = 5000;
const MAX_BEATS = 127;
const DAMAGED = 'This Guitar Pro file is damaged or incomplete.';
const DURATIONS = new Map<number, number>([[-4, model.Duration.QuadrupleWhole], [-3, model.Duration.DoubleWhole], [-2, model.Duration.Whole], [-1, model.Duration.Half], [0, model.Duration.Quarter], [1, model.Duration.Eighth], [2, model.Duration.Sixteenth], [3, model.Duration.ThirtySecond], [4, model.Duration.SixtyFourth]]);
const NOTE_VALUES = new Map<number, number>([[1, model.Duration.Whole], [2, model.Duration.Half], [4, model.Duration.Quarter], [8, model.Duration.Eighth], [16, model.Duration.Sixteenth], [32, model.Duration.ThirtySecond], [64, model.Duration.SixtyFourth]]);
const DYNAMICS = [model.DynamicValue.PPP, model.DynamicValue.PP, model.DynamicValue.P, model.DynamicValue.MP, model.DynamicValue.MF, model.DynamicValue.F, model.DynamicValue.FF];

// The version a file's header names, or null when it is not a Guitar Pro 1 or 2 file.
function versionOf(bytes: Uint8Array): Version & { name: string } | null {
  if (bytes.length < 1) return null;
  const length = Math.min(bytes[0], 30);
  const name = new TextDecoder('windows-1252').decode(bytes.subarray(1, 1 + length));
  const version = VERSIONS.get(name);
  return version ? { ...version, name } : null;
}

export function isGuitarProLegacy(bytes: Uint8Array): boolean {
  return versionOf(bytes) !== null;
}

class Reader {
  private position = 0;
  constructor(private readonly bytes: Uint8Array) {}

  private take(count: number): Uint8Array {
    if (this.position + count > this.bytes.length) throw new Error(DAMAGED);
    const out = this.bytes.subarray(this.position, this.position + count);
    this.position += count;
    return out;
  }

  byte(): number { return this.take(1)[0]; }
  signed(): number { return (this.byte() << 24) >> 24; }
  skip(count: number): void { this.take(count); }

  int(): number {
    const b = this.take(4);
    return b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24);
  }

  // A string in a block of `size` bytes, of which `length` are text (zero size reads `length` bytes).
  private text(size: number, length: number): string {
    const count = size > 0 ? size : length;
    const raw = this.take(count);
    return new TextDecoder('windows-1252').decode(raw.subarray(0, length <= count ? length : count));
  }

  // A length byte, then that many bytes of text.
  shortText(): string {
    const length = this.byte();
    return this.text(0, length);
  }

  // The title-style string: a total size byte (one more than the text), a length byte, then the block.
  sizedText(): string {
    const total = this.byte();
    const length = this.byte();
    return this.text(total - 1, length);
  }
}

// Reads an effect's bytes. A bend is 8 bytes: six unknown, its amount (eight steps to the semitone, from 26 semitones down), and one more.
function readEffect(reader: Reader, kind: number, beatLevel: boolean): Effect {
  const bending = beatLevel ? kind === 3 : kind === 5 || kind === 6;
  if (!bending) return { kind, bend: 0 };
  reader.skip(6);
  const amount = reader.byte();
  reader.skip(1);
  return { kind, bend: Math.max(amount / 8 - 26, 1) };
}

function readChord(reader: Reader, structured: boolean): LegacyChord | null {
  if (!structured) {
    // Older chords carry a name only, and no diagram.
    reader.sizedText();
    return null;
  }
  const name = reader.shortText();
  reader.skip(1);
  if (reader.int() < 12) reader.skip(32);
  const firstFret = reader.int();
  const frets = firstFret !== 0 ? Array.from({ length: 6 }, () => reader.int()) : [];
  return { name, firstFret, frets };
}

// A mix table change: only its tempo is kept.
function readMix(reader: Reader): number | null {
  const flags = reader.byte();
  let tempo: number | null = null;
  if (flags & 0x20) {
    tempo = reader.int();
    reader.skip(1);
  }
  if (flags & 0x10) reader.skip(2);
  if (flags & 0x08) reader.skip(2);
  if (flags & 0x04) reader.skip(2);
  if (flags & 0x02) reader.skip(2);
  if (flags & 0x01) reader.skip(1);
  return tempo;
}

function readBeat(reader: Reader, version: Version): LegacyBeat {
  reader.int();
  const duration = reader.signed();
  const flags = reader.byte();
  let flags2 = 0;
  let tempo: number | null = null;
  if (version.gp2) {
    flags2 = reader.byte();
    if (flags2 & 0x02) tempo = readMix(reader);
    if (flags2 & 0x01) reader.skip(2);
  }
  const beat: LegacyBeat = { duration, dotted: (flags & 0x10) !== 0, tuplet: (flags & 0x20) !== 0, rest: false, tie: (flags & 0x40) !== 0, text: null, chord: null, beatEffect: null, notes: [], graces: 0, tempo };
  if (beat.tuplet) reader.skip(1);
  if (flags & 0x04) {
    const kind = reader.byte();
    beat.beatEffect = readEffect(reader, kind, true);
  }
  if (flags & 0x02) beat.chord = readChord(reader, version.gp2 || version.code > 3);
  if (flags & 0x01) beat.text = reader.shortText();
  // A tied beat repeats the notes of the one before it, so it carries no notes of its own.
  if (!beat.tie && !(flags & 0x08)) {
    const strings = reader.byte();
    const effects = reader.byte();
    const grace = version.gp2 ? reader.byte() : 0;
    for (let bit = 5; bit >= 0; bit--) {
      if (strings & (1 << bit)) {
        const fret = reader.byte();
        const dynamic = version.gp2 ? reader.byte() : 0;
        const effect = effects & (1 << bit) ? readEffect(reader, reader.byte(), false) : null;
        beat.notes.push({ stringBit: bit, fret, dynamic, effect });
      }
      if (grace & (1 << bit)) {
        reader.skip(3);
        beat.graces++;
      }
    }
  } else if (!beat.tie) beat.rest = true;
  return beat;
}

// Repeat endings as a bit mask, as TuxGuitar reads them: an ending counts only if no earlier bar in its repeat already used it.
function endingsMask(bars: LegacyBar[], value: number): number {
  let existing = 0;
  for (const bar of bars) {
    if (bar.repeatOpen) existing = 0;
    existing |= bar.alternative;
  }
  let mask = 0;
  for (let i = 0; i < 8; i++) if (value > i && (existing & (1 << i)) === 0) mask |= 1 << i;
  return mask;
}

function readBar(reader: Reader, version: Version, trackCount: number, bars: LegacyBar[]): LegacyBar {
  const numerator = reader.byte();
  const denominator = reader.byte();
  reader.skip(6);
  const counts: number[] = [];
  for (let i = 0; i < trackCount; i++) {
    reader.skip(2);
    const beats = reader.byte();
    counts.push(beats > MAX_BEATS ? 0 : beats);
    reader.skip(9);
  }
  reader.skip(2);
  const flags = reader.byte();
  const bar: LegacyBar = { numerator, denominator, repeatOpen: (flags & 0x01) !== 0, repeatClose: null, alternative: 0, tempo: null, voices: [] };
  if (flags & 0x02) bar.repeatClose = reader.byte();
  if (flags & 0x04) bar.alternative = endingsMask(bars, reader.byte());
  for (const count of counts) {
    const beats: LegacyBeat[] = [];
    for (let j = 0; j < count; j++) beats.push(readBeat(reader, version));
    bar.voices.push(beats);
    for (const beat of beats) if (beat.tempo !== null) bar.tempo = beat.tempo;
  }
  if (numerator < 1 || denominator < 1) throw new Error(DAMAGED);
  return bar;
}

/** Decodes a Guitar Pro 1.0x or 2.2x file. Throws an Error with a message the user can read when it cannot. */
export function parseGuitarProLegacy(bytes: Uint8Array): LegacySong {
  const header = versionOf(bytes);
  if (!header) throw new Error('Not a Guitar Pro 1 or 2 file.');
  const reader = new Reader(bytes);
  reader.byte();
  reader.skip(30);
  const version: Version = header;
  const extended = version.gp2 || version.code > 2;
  const title = reader.sizedText();
  const author = reader.sizedText();
  const copyright = reader.sizedText();
  const tempo = reader.int();
  reader.int(); // triplet feel
  const key = extended ? reader.int() : 0;
  const trackCount = extended ? 8 : 1;
  const tracks: LegacyTrack[] = [];
  for (let i = 0; i < trackCount; i++) {
    const count = version.gp2 || version.code > 1 ? reader.int() : 6;
    if (count < 0 || count > MAX_STRINGS) throw new Error(DAMAGED);
    const strings = Array.from({ length: count }, () => reader.int());
    tracks.push({ strings, program: 0, name: '', offset: 0 });
  }
  const barCount = reader.int();
  if (barCount < 0 || barCount > MAX_BARS) throw new Error(DAMAGED);
  for (const track of tracks) {
    track.program = reader.int();
    if (extended) {
      reader.int(); // frets
      track.name = reader.sizedText();
      reader.skip(1); // solo
      reader.int(); reader.int(); reader.int(); reader.int(); // volume, balance, chorus, reverb
      track.offset = reader.int();
    }
  }
  if (extended) reader.skip(10);
  const bars: LegacyBar[] = [];
  for (let i = 0; i < barCount; i++) bars.push(readBar(reader, version, trackCount, bars));
  if (bars.length === 0) throw new Error('This Guitar Pro file has no measures.');
  return { version: header.name, title, author, copyright, tempo, key, tracks, bars };
}

// The rests that fill an empty bar: one per beat of the bar's time signature (a whole-bar rest when the denominator has no note value).
function silentBeats(numerator: number, denominator: number): { count: number; duration: number } {
  const duration = NOTE_VALUES.get(denominator);
  return duration === undefined ? { count: 1, duration: model.Duration.Whole } : { count: numerator, duration };
}

// Counts of what the import leaves out, by what it was.
type Dropped = Map<string, number>;
const drop = (dropped: Dropped, what: string, count = 1) => dropped.set(what, (dropped.get(what) ?? 0) + count);

// Beat and note effects that alphaTab's model holds, as the score is built.
function applyBeatEffect(beat: model.Beat, notes: model.Note[], effect: Effect, dropped: Dropped): void {
  switch (effect.kind) {
    case 1:
    case 2:
      for (const note of notes) note.vibrato = model.VibratoType.Slight;
      break;
    case 3:
      for (const note of notes) if (!note.bendPoints) note.bendPoints = bendPoints(effect.bend);
      break;
    case 4:
      drop(dropped, 'fade-ins not imported', 1);
      break;
    case 5:
      beat.tap = true;
      break;
    case 6:
      beat.slap = true;
      break;
    case 7:
      beat.pop = true;
      break;
    case 8:
    case 9: {
      const type = effect.kind === 8 ? model.HarmonicType.Natural : model.HarmonicType.Artificial;
      for (const note of notes) note.harmonicType = type;
      break;
    }
    default:
      break;
  }
}

function applyNoteEffect(note: model.Note, effect: Effect, dropped: Dropped): void {
  switch (effect.kind) {
    case 1:
    case 2:
      note.isHammerPullOrigin = true;
      break;
    case 3:
    case 4:
      note.slideOutType = model.SlideOutType.Shift;
      break;
    case 5:
    case 6:
      note.bendPoints = bendPoints(effect.bend);
      break;
    default:
      drop(dropped, 'note effects of an unknown kind not imported');
  }
}

// A bend that rises to its amount by the middle and holds to the end. alphaTab counts half semitones.
function bendPoints(semitones: number): model.BendPoint[] {
  const value = Math.round(semitones * 2);
  return [new model.BendPoint(0, 0), new model.BendPoint(30, value), new model.BendPoint(60, value)];
}

function buildBeat(legacy: LegacyBeat, voice: model.Voice, staff: model.Staff, chordId: () => string, dropped: Dropped, previous: model.Beat | null): model.Beat {
  const beat = new model.Beat();
  const duration = DURATIONS.get(legacy.duration);
  if (duration === undefined) throw new Error(DAMAGED);
  beat.duration = duration;
  beat.dots = legacy.dotted ? 1 : 0;
  if (legacy.tuplet) {
    beat.tupletNumerator = 3;
    beat.tupletDenominator = 2;
  }
  if (legacy.text) beat.text = legacy.text;
  voice.addBeat(beat);
  if (legacy.chord) {
    const id = chordId();
    const chord = new model.Chord();
    chord.name = legacy.chord.name;
    chord.firstFret = legacy.chord.firstFret;
    chord.strings = legacy.chord.firstFret !== 0 ? legacy.chord.frets.slice(0, staff.tuning.length) : [];
    staff.addChord(id, chord);
    beat.chordId = id;
  }
  const count = staff.tuning.length;
  for (const legacyNote of legacy.notes) {
    const string = count - legacyNote.stringBit;
    if (string < 1 || string > count) {
      drop(dropped, 'notes on strings the track does not have not imported');
      continue;
    }
    const note = new model.Note();
    note.string = string;
    note.fret = legacyNote.fret < 100 ? legacyNote.fret : 0;
    note.isDead = legacyNote.fret >= 100;
    beat.addNote(note);
    if (legacyNote.effect) applyNoteEffect(note, legacyNote.effect, dropped);
  }
  // The first note's dynamic (1 to 7, pianissimo to fortissimo) stands for the beat; a file without one keeps alphaTab's default.
  const dynamic = legacy.notes.find(note => note.dynamic >= 1 && note.dynamic <= DYNAMICS.length);
  if (dynamic) beat.dynamics = DYNAMICS[dynamic.dynamic - 1];
  if (legacy.beatEffect) applyBeatEffect(beat, beat.notes, legacy.beatEffect, dropped);
  // A tied beat repeats the notes of the beat before it, and those notes are tied on.
  if (legacy.tie && previous) {
    for (const origin of previous.notes) {
      const note = new model.Note();
      note.string = origin.string;
      note.fret = origin.fret;
      note.isTieDestination = true;
      origin.tieDestination = note;
      beat.addNote(note);
    }
  }
  if (legacy.graces) drop(dropped, 'grace notes not imported', legacy.graces);
  return beat;
}

/** Builds an alphaTab score from a decoded song, and finishes it. Things the model cannot hold are counted in `dropped`. */
export function legacyToScore(song: LegacySong, dropped: Dropped = new Map()): model.Score {
  const score = new model.Score();
  score.title = song.title;
  score.artist = song.author;
  score.copyright = song.copyright;
  const key = Math.abs(song.key) <= 7 ? song.key : 0;
  // The first bar always carries the tempo, as alphaTab's score tempo reads from it; a later bar carries one only on a change.
  let tempo = song.tempo;
  song.bars.forEach((bar, index) => {
    const masterBar = new model.MasterBar();
    masterBar.timeSignatureNumerator = bar.numerator;
    masterBar.timeSignatureDenominator = bar.denominator;
    masterBar.isRepeatStart = bar.repeatOpen;
    if (bar.repeatClose !== null) masterBar.repeatCount = bar.repeatClose + 1;
    masterBar.alternateEndings = bar.alternative;
    const next = bar.tempo ?? tempo;
    if (index === 0 || next !== tempo) {
      const automation = new model.Automation();
      automation.value = next;
      masterBar.tempoAutomations.push(automation);
    }
    tempo = next;
    score.addMasterBar(masterBar);
  });
  let chords = 0;
  const chordId = () => `chord-${++chords}`;
  // Tracks with no notes or rests in any bar (the file has eight, and most songs use three or four) are not imported.
  song.tracks.forEach((legacy, trackIndex) => {
    if (!song.bars.some(bar => bar.voices[trackIndex].length > 0)) return;
    const track = new model.Track();
    track.ensureStaveCount(1);
    track.name = legacy.name;
    track.playbackInfo.program = legacy.program;
    score.addTrack(track);
    const staff = track.staves[0];
    // alphaTab keeps the tuning from the lowest string up, and the file lists it from string 1.
    staff.stringTuning.tunings = [...legacy.strings].reverse();
    // The track offset is a capo (TuxGuitar writes it as the MusicXML capo), so it is kept as the staff's capo.
    staff.capo = Math.max(0, legacy.offset);
    let previous: model.Beat | null = null;
    for (const bar of song.bars) {
      const barModel = new model.Bar();
      barModel.keySignature = key;
      staff.addBar(barModel);
      const beats = bar.voices[trackIndex];
      const voice = new model.Voice();
      barModel.addVoice(voice);
      if (beats.length === 0) {
        // alphaTab chains each bar to the next one's voice, so a bar the track leaves empty gets rests.
        const silence = silentBeats(bar.numerator, bar.denominator);
        for (let i = 0; i < silence.count; i++) {
          const rest = new model.Beat();
          rest.duration = silence.duration;
          voice.addBeat(rest);
        }
      }
      for (const legacyBeat of beats) {
        previous = buildBeat(legacyBeat, voice, staff, chordId, dropped, previous);
      }
    }
  });
  score.finish(new Settings());
  return score;
}

/** Reads a Guitar Pro 1 or 2 file, and converts it to MusicXML as the Guitar Pro importer does. */
export function readGuitarProLegacy(bytes: Uint8Array): GuitarProConversion {
  const song = parseGuitarProLegacy(bytes);
  const dropped: Dropped = new Map();
  const score = legacyToScore(song, dropped);
  const converted = guitarProToMusicXml(score);
  return { musicxml: converted.musicxml, warnings: [...[...dropped].map(([what, count]) => `${count} ${what}`), ...converted.warnings] };
}
