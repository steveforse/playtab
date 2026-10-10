// Reading a pitch off the standard-notation staff: where a note sits on the
// staff (its diatonic step), and the reverse, from the noteheads already drawn.
// A step counts letters upward from C0: octave * 7 + C=0, D=1 … B=6.

const LETTER_PITCH_CLASS = [0, 2, 4, 5, 7, 9, 11];
// The letter of each pitch class, spelled with sharps or with flats.
const SHARP_LETTERS = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const FLAT_LETTERS = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
// The letters a key signature alters, in the order sharps and flats are added.
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];

// Where a written pitch sits on the staff in a key: flats are used in a flat
// key (or when forced), sharps otherwise, as alphaTab spells it.
export function stepOf(midi: number, fifths: number, forced?: 'sharp' | 'flat' | 'natural'): number {
  const pitchClass = ((midi % 12) + 12) % 12;
  const flats = forced === 'flat' || (forced === undefined && fifths < 0);
  return (Math.floor(midi / 12) - 1) * 7 + (flats ? FLAT_LETTERS : SHARP_LETTERS)[pitchClass];
}

// The written pitch of a step in a key: the letter with its key signature accidental.
export function pitchOfStep(step: number, fifths: number): number {
  const letter = ((step % 7) + 7) % 7;
  const octave = Math.floor(step / 7);
  const altered = fifths >= 0 ? SHARP_ORDER.slice(0, fifths) : FLAT_ORDER.slice(0, -fifths);
  return (octave + 1) * 12 + LETTER_PITCH_CLASS[letter] + (altered.includes(letter) ? (fifths > 0 ? 1 : -1) : 0);
}

// How far an octave line shifts the written note from its sound: a note under
// an 8vb clef is written an octave above where it sounds.
export const writtenShift = (ottava: 'regular' | '8va' | '8vb' | '15ma' | '15mb') =>
  ({ regular: 0, '8vb': 12, '15mb': 24, '8va': -12, '15ma': -24 })[ottava];

export type StaffSample = { y: number; step: number };

// From noteheads already drawn (their vertical centres and steps), the step at
// any height: a line through them, a half staff space per step. With one
// notehead the spacing is taken from its own height, a staff space.
export function stepAtHeight(samples: StaffSample[], space: number): ((y: number) => number) | null {
  if (!samples.length) return null;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanStep = mean(samples.map(sample => sample.step));
  const meanY = mean(samples.map(sample => sample.y));
  const spread = samples.reduce((sum, sample) => sum + (sample.step - meanStep) ** 2, 0);
  let slope = -space / 2;
  if (spread > 0) {
    const fitted = samples.reduce((sum, sample) => sum + (sample.step - meanStep) * (sample.y - meanY), 0) / spread;
    // A line that does not look like a staff (spacing far from a staff space) is not trusted.
    if (Math.abs(fitted) > space * 0.3 && Math.abs(fitted) < space * 0.8 && fitted < 0) slope = fitted;
  }
  return y => Math.round(meanStep + (y - meanY) / slope);
}
