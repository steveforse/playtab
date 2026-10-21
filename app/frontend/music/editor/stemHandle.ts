import { STEM_SHIFT_LIMIT, STEM_SHIFT_STEP } from './noteStyle';

// Where the staff drew a beat's stem end, in the score's own coordinates (the bounds alphaTab reports).
// The patch records it while painting; `moves` is false where a manual length would not move the stem
// (a middle note of a beam), and `up` is the direction the staff drew the stem in.
export type StemEnd = { x: number; y: number; space: number; up: boolean; moves: boolean };

// The manual stem length of a beat (tenths of a staff space, up positive; 0 is the staff's own length).
export function stemShiftOf(beat: object): number {
  return (beat as { playtabStemShift?: number }).playtabStemShift ?? 0;
}

// The stem end recorded for a beat; undefined for a beat with no stem (a rest, a whole note).
export function stemEndOf(beat: object): StemEnd | undefined {
  return (beat as { playtabStemEnd?: StemEnd }).playtabStemEnd;
}

// The stem end of a beat's bounds. The render runs in a worker, so the record travels with the bounds; a render on
// this thread keeps the record on the beat itself.
export function stemEndOfBounds(bounds: { beat: object }): StemEnd | undefined {
  return (bounds as { playtabStemEnd?: StemEnd | null }).playtabStemEnd ?? stemEndOf(bounds.beat);
}

// The shift (tenths of a staff space, up positive) a drag ends at: the pointer's upward movement in
// pixels, from the shift the drag began at, snapped to half staff spaces and kept within the commands'
// limit. `pixelsPerSpace` is how many screen pixels one staff space covers.
export function stemShiftForDrag(start: number, upPixels: number, pixelsPerSpace: number): number {
  if (!(pixelsPerSpace > 0)) return start;
  const exact = start + upPixels / pixelsPerSpace * 10;
  const snapped = Math.round(exact / STEM_SHIFT_STEP) * STEM_SHIFT_STEP;
  return Math.max(-STEM_SHIFT_LIMIT, Math.min(STEM_SHIFT_LIMIT, snapped));
}
