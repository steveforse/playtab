import type { model } from '@coderline/alphatab';
import type { RhythmPosition } from '../music/editor/time';
import type { PlaybackEndpoints } from './audition';
import { tabStaffOf } from '../music/percussionStaff';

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
  const bars = tabStaffOf(score.tracks?.[0])?.bars ?? [];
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

// The ordinary beats of every voice that sound inside the passage, which another voice
// reaches by time (its beat numbers differ from the selection voice's). The selection
// voice's own beats come first.
export function passagePositionsAllVoices(score: model.Score, passage: PlaybackEndpoints, voice: number): RhythmPosition[] {
  const own = passagePositions(score, passage, voice);
  const bars = tabStaffOf(score.tracks?.[0])?.bars ?? [];
  const ownBeats = (position: RhythmPosition) => bars[position.measure]?.voices?.[voice]?.beats?.[position.beat];
  const first = own[0] && ownBeats(own[0]);
  const last = own[own.length - 1] && ownBeats(own[own.length - 1]);
  if (!first || !last) return own;
  const from = { measure: own[0].measure, time: first.displayStart };
  const to = { measure: own[own.length - 1].measure, time: last.displayStart + last.displayDuration };
  const others: RhythmPosition[] = [];
  for (let measure = from.measure; measure <= to.measure; measure++) {
    // The endpoints came from passagePositions, within the model's dense bar
    // array. Bar.voices and Voice.beats are initialized by their constructors.
    bars[measure].voices.forEach((candidate, index) => {
      if (index === voice) return;
      candidate.beats.forEach((beat, position) => {
        if (beat.graceType || beat.isEmpty) return;
        const start = beat.displayStart;
        if ((measure > from.measure || start >= from.time) && (measure < to.measure || start < to.time)) others.push({ measure, beat: position, voice: index });
      });
    });
  }
  return [...own, ...others];
}

// The ordinary beat a grace note leads to: the first beat after it in its bar and voice that is
// not itself a grace note. A dynamic, hairpin or octave line set on a grace note belongs there
// (they are placed in time, and a grace note has none of its own).
export function principalBeat(score: model.Score, position: RhythmPosition): RhythmPosition | null {
  const beats = tabStaffOf(score.tracks?.[0])?.bars?.[position.measure]?.voices?.[position.voice]?.beats ?? [];
  for (let beat = position.beat + 1; beat < beats.length; beat++) if (!beats[beat].graceType) return { ...position, beat };
  return null;
}
