import type { ScoreDisplay } from '../appearance';

export type TabNote = { string: number; fret: number };
export type Beat = { duration: 4 | 8 | 16; notes: TabNote[] };
export type Score = {
  version: 1;
  title: string;
  // The score's own typeface and text size; absent means the defaults.
  display?: ScoreDisplay;
  tempo: number;
  tuning: number[];
  // 'fifth-string-neck': a fretted 5th-string note is written at its neck
  // fret, as printed banjo tab shows it (2 frets above the 5th string's
  // nut is 7). Scores saved before that counted from the 5th string's own
  // nut ('relative-to-string-nut'); normalizeScore converts them.
  fretConvention: 'fifth-string-neck' | 'relative-to-string-nut';
  measures: { beats: Beat[] }[];
};

// The neck fret at the 5th string's nut.
export const FIFTH_STRING_NUT = 5;
// A whole band arrangement runs to a few MB of MusicXML; keep in sync with
// ScoreDocument::MAX_SOURCE_BYTES.
export const MAX_MUSICXML_BYTES = 8_000_000;
// The most measures a score may have; keep in sync with ScoreDocument.
export const MAX_MEASURES = 512;

export type ImportedScoreDocument = {
  version: 2;
  kind: 'musicxml';
  title: string;
  display?: ScoreDisplay;
  sourceName: string;
  sourceFormat: 'musicxml' | 'tef' | 'pdf';
  source: string;
  warnings: string[];
};

export type StoredScore = Score | ImportedScoreDocument;

// Top-to-bottom tablature order: first through fifth string. MIDI concert pitch.
export const OPEN_G = [62, 59, 55, 50, 67];

export function validateScore(value: unknown): asserts value is Score {
  const fail = (message: string): never => { throw new Error(message); };
  if (!value || typeof value !== 'object') fail('Score must be an object.');
  const score = value as Score;
  if (score.version !== 1) fail('Unsupported score version.');
  if (typeof score.title !== 'string' || !score.title.trim() || score.title.length > 160) fail('Title must contain 1–160 characters.');
  if (!Number.isInteger(score.tempo) || score.tempo < 30 || score.tempo > 240) fail('Tempo must be 30–240 BPM.');
  if (JSON.stringify(score.tuning) !== JSON.stringify(OPEN_G)) fail('This first version supports open G tuning only.');
  if (score.fretConvention !== 'fifth-string-neck' && score.fretConvention !== 'relative-to-string-nut') fail('Frets must use a known numbering.');
  const neck = score.fretConvention === 'fifth-string-neck';
  if (!Array.isArray(score.measures) || score.measures.length < 1 || score.measures.length > MAX_MEASURES) fail(`Use 1–${MAX_MEASURES} measures.`);
  for (const measure of score.measures) {
    if (!measure || !Array.isArray(measure.beats) || ![4, 8, 16].includes(measure.beats.length)) fail('Each 4/4 measure needs 4, 8, or 16 equal beats.');
    for (const beat of measure.beats) {
      if (!beat || beat.duration !== measure.beats.length) fail('Beat durations must fill a 4/4 measure.');
      if (!Array.isArray(beat.notes) || beat.notes.length > 5) fail('Invalid chord.');
      const strings = new Set<number>();
      for (const note of beat.notes) {
        if (!note || !Number.isInteger(note.string) || note.string < 1 || note.string > 5 || !Number.isInteger(note.fret) || note.fret < 0 || note.fret > 22) fail('Notes need a string from 1–5 and a fret from 0–22.');
        if (neck && note.string === 5 && note.fret >= 1 && note.fret <= FIFTH_STRING_NUT) fail('The 5th string starts at the 5th fret, so its fretted notes are 6 or higher (0 is open).');
        if (strings.has(note.string)) fail('A chord cannot play a string twice.');
        strings.add(note.string);
      }
    }
  }
}

export function validateImportedScore(value: unknown): asserts value is ImportedScoreDocument {
  const fail = (message: string): never => { throw new Error(message); };
  if (!value || typeof value !== 'object') fail('Score must be an object.');
  const document = value as ImportedScoreDocument;
  if (document.version !== 2 || document.kind !== 'musicxml') fail('Unsupported imported score document.');
  if (typeof document.title !== 'string' || !document.title.trim() || document.title.length > 160) fail('Title must contain 1–160 characters.');
  if (typeof document.sourceName !== 'string' || !document.sourceName.trim() || document.sourceName.length > 160) fail('Imported filename must contain 1–160 characters.');
  if (document.sourceFormat !== 'musicxml' && document.sourceFormat !== 'tef' && document.sourceFormat !== 'pdf') fail('Unsupported imported score format.');
  if (typeof document.source !== 'string' || new TextEncoder().encode(document.source).length > MAX_MUSICXML_BYTES || !/<score-partwise[\s>]/.test(document.source)) fail('Imported MusicXML is invalid or too large.');
  if (!Array.isArray(document.warnings) || document.warnings.length > 20 || document.warnings.some(warning => typeof warning !== 'string' || warning.length > 500)) fail('Invalid import warnings.');
}

export function validateStoredScore(value: unknown): asserts value is StoredScore {
  if (value && typeof value === 'object' && (value as { version?: unknown }).version === 2) validateImportedScore(value);
  else validateScore(value);
}

export function isImportedScoreDocument(value: unknown): value is ImportedScoreDocument {
  return Boolean(value && typeof value === 'object' && (value as { version?: unknown; kind?: unknown }).version === 2 && (value as { kind?: unknown }).kind === 'musicxml');
}

export function pitch(note: TabNote, score: Score): number {
  const neck = score.fretConvention === 'fifth-string-neck' && note.string === 5 && note.fret > FIFTH_STRING_NUT;
  return score.tuning[note.string - 1] + note.fret - (neck ? FIFTH_STRING_NUT : 0);
}

// A score saved with 5th-string frets counted from that string's nut, in
// neck frets (2 becomes 7). Other scores are returned as they are.
export function normalizeScore<T extends StoredScore>(score: T): T {
  if (score.version !== 1 || score.fretConvention !== 'relative-to-string-nut') return score;
  return { ...score, fretConvention: 'fifth-string-neck', measures: score.measures.map(measure => ({ ...measure,
    beats: measure.beats.map(beat => ({ ...beat, notes: beat.notes.map(note =>
      note.string === 5 && note.fret > 0 ? { ...note, fret: note.fret + FIFTH_STRING_NUT } : note) })) })) };
}

export const demo: Score = {
  version: 1, title: 'An open-G kind of morning', tempo: 96,
  tuning: OPEN_G, fretConvention: 'fifth-string-neck',
  measures: [
    [3, 2, 1, 5, 2, 1, 3, 1],
    [4, 2, 1, 5, 2, 1, 4, 1],
    [3, 2, 1, 5, 2, 1, 3, 1],
    [4, 2, 1, 5, 3, 2, 1, 5],
  ].map((strings, index) => ({ beats: strings.map(string => ({
    duration: 8, notes: [{ string, fret: index === 1 && string === 4 ? 2 : 0 }],
  })) })),
};
