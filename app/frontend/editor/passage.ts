import type { model } from '@coderline/alphatab';
import type { RhythmPosition } from '../music/editor/time';
import type { PlaybackEndpoints } from './audition';

// Whether a beat lies inside the passage, whichever string was clicked.
export function withinPassage(passage: PlaybackEndpoints | null, selection: { measure: number; beat: number }) {
  if (!passage) return false;
  const before = (a: { measure: number; beat: number }, b: { measure: number; beat: number }) => a.measure < b.measure || a.measure === b.measure && a.beat <= b.beat;
  return before(passage.start, selection) && before(selection, passage.end);
}

// The ordinary beats of one voice from the passage's first beat to its last,
// for a command that applies to every beat of a range (grace notes are not
// beats a mark applies to).
export function passagePositions(score: model.Score, passage: PlaybackEndpoints, voice: number): RhythmPosition[] {
  const bars = score.tracks?.[0]?.staves?.[0]?.bars ?? [];
  const positions: RhythmPosition[] = [];
  for (let measure = passage.start.measure - 1; measure <= passage.end.measure - 1; measure++) {
    const beats = bars[measure]?.voices?.[voice]?.beats ?? [];
    const first = measure === passage.start.measure - 1 ? passage.start.beat - 1 : 0;
    const last = measure === passage.end.measure - 1 ? passage.end.beat - 1 : beats.length - 1;
    for (let beat = first; beat <= last && beat < beats.length; beat++) {
      if (!beats[beat].graceType) positions.push({ measure, beat, voice });
    }
  }
  return positions;
}
