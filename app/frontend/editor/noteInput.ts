import { pitchOfStep } from './staffPitch';

// Note input from the keyboard: the letters A to G name a note, entered at the
// octave nearest the one before it, with the key signature's accidental.
const LETTERS = 'CDEFGAB';

// Typed before a letter: semitones the next note moves.
export const INPUT_SHIFTS: Record<string, number> = { '+': 1, '-': -1, "'": 12, ',': -12 };

// Typed before a letter: the digits name the beat's duration, as MuseScore's do.
export const INPUT_DURATIONS: Record<string, 1 | 2 | 4 | 8 | 16 | 32 | 64> = { '1': 64, '2': 32, '3': 16, '4': 8, '5': 4, '6': 2, '7': 1 };

export const isNoteLetter = (key: string) => /^[a-gA-G]$/.test(key);

// The pitch of a letter nearest a reference pitch (the lower when two tie).
export function nearestPitch(letter: string, fifths: number, reference: number): number {
  const index = LETTERS.indexOf(letter.toUpperCase());
  let best = Infinity;
  let pitch = reference;
  for (let octave = Math.floor(reference / 12) - 2; octave <= Math.floor(reference / 12) + 1; octave++) {
    const candidate = pitchOfStep(octave * 7 + index, fifths);
    if (Math.abs(candidate - reference) < best) { best = Math.abs(candidate - reference); pitch = candidate; }
  }
  return pitch;
}
