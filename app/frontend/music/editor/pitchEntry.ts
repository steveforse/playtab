// Note entry by pitch: a piano key's MIDI pitch becomes a string and fret, using
// the same written-fret rules as fret entry (see tuning.ts).
import { FIFTH_STRING_NUT, writtenFret } from './tuning';

// The most frets the editor accepts above an open string.
export const MAX_ENTRY_FRET = 22;
// The keys of a full piano keyboard: A0 (MIDI 21) to C8 (MIDI 108). The keys
// the instrument cannot sound are disabled rather than hidden.
export const PIANO_LOWEST = 21;
export const PIANO_KEY_COUNT = 88;

export type Placement = { string: number; fret: number };

/**
 * Where a pitch is written: on the preferred string when it can sound there,
 * otherwise on the string that needs the lowest fret. Null when no string can
 * sound the pitch within the fret range.
 */
export function placementFor(pitch: number, tuning: number[], neck: boolean, preferredString: number | null, nut = FIFTH_STRING_NUT): Placement | null {
  const options: Placement[] = [];
  tuning.forEach((open, index) => {
    const aboveOpen = pitch - open;
    if (aboveOpen < 0) return;
    const string = index + 1;
    const fret = writtenFret(string, aboveOpen, neck, nut);
    if (fret <= MAX_ENTRY_FRET) options.push({ string, fret });
  });
  if (options.length === 0) return null;
  return options.find(option => option.string === preferredString)
    ?? options.reduce((best, option) => (option.fret < best.fret ? option : best));
}

/** The pitches the keyboard shows: all 88 keys, whatever the tuning. */
export function keyboardPitches(): number[] {
  return Array.from({ length: PIANO_KEY_COUNT }, (_, index) => PIANO_LOWEST + index);
}

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

// MIDI 60 is C4, as printed music and the editor's tuning use.
export const pitchName = (pitch: number) => `${NOTE_NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;

export const isBlackKey = (pitch: number) => [1, 3, 6, 8, 10].includes(((pitch % 12) + 12) % 12);
