// A silent note is fretted but never sounds: the note a left-hand pluck
// pulls off from, or a bend's target held after the bend. alphaTab plays a
// pull-off as a pitch change on the note before it, so skip the silent note
// and give the note it pulls off to its own attack. A bent note followed by
// a silent note keeps sounding, bent, until the silent note ends.
// Version-pinned bridge: _generateNote is internal in 1.8.4.
import { midi, model } from '@coderline/alphatab';

export type SilentNote = model.Note & { playtabSilent?: boolean };
type Generator = { _generateNote: (note: model.Note, beatStart: number, beatDuration: number, ...rest: unknown[]) => void };

function nextOnString(note: model.Note) {
  const following: model.Beat[] = [];
  for (let beat = note.beat.nextBeat; beat; beat = beat.nextBeat) following.push(beat);
  return following.map(beat => beat.notes.find(item => item.string === note.string)).find(Boolean) ?? null;
}

const prototype = midi?.MidiFileGenerator?.prototype as unknown as Generator | undefined;
if (prototype?._generateNote) {
  const generateNote = prototype._generateNote;
  prototype._generateNote = function (this: Generator, note: model.Note, beatStart: number, beatDuration: number, ...rest: unknown[]) {
    if ((note as SilentNote).playtabSilent) return;
    const origin = note.hammerPullOrigin;
    if ((origin as SilentNote | null)?.playtabSilent) {
      note.hammerPullOrigin = null;
      try {
        return generateNote.call(this, note, beatStart, beatDuration, ...rest);
      } finally {
        note.hammerPullOrigin = origin;
      }
    }
    const held = note.hasBend ? nextOnString(note) as SilentNote | null : null;
    if (!held?.playtabSilent || !note.bendPoints) return generateNote.call(this, note, beatStart, beatDuration, ...rest);
    // Stretch the note over the held note. A bend that holds keeps its rise
    // where it was (its points are placed along the note's whole length); a
    // bend and release spreads over both notes, reaching its top about where
    // the held note starts, as TablEdit plays it.
    const end = held.beat.absolutePlaybackStart + held.beat.playbackDuration;
    const length = end - note.beat.absolutePlaybackStart;
    const points = note.bendPoints;
    const top = Math.max(...points.map(point => point.value));
    const scale = points[points.length - 1].value === top ? beatDuration / length : 1;
    note.bendPoints = [...points.map(point => new model.BendPoint(point.offset * scale, point.value)),
      new model.BendPoint(model.BendPoint.MaxPosition, points[points.length - 1].value)];
    try {
      return generateNote.call(this, note, beatStart, length, ...rest);
    } finally {
      note.bendPoints = points;
    }
  };
}
