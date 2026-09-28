// A silent note is fretted but never sounds: the note a left-hand pluck
// pulls off from. alphaTab plays a pull-off as a pitch change on the note
// before it, so skip the silent note and give the note it pulls off to its
// own attack. Version-pinned bridge: _generateNote is internal in 1.8.4.
import { midi, model } from '@coderline/alphatab';

export type SilentNote = model.Note & { playtabSilent?: boolean };
type Generator = { _generateNote: (note: model.Note, ...rest: unknown[]) => void };

const prototype = midi?.MidiFileGenerator?.prototype as unknown as Generator | undefined;
if (prototype?._generateNote) {
  const generateNote = prototype._generateNote;
  prototype._generateNote = function (this: Generator, note: model.Note, ...rest: unknown[]) {
    if ((note as SilentNote).playtabSilent) return;
    const origin = note.hammerPullOrigin;
    if (!(origin as SilentNote | null)?.playtabSilent) return generateNote.call(this, note, ...rest);
    note.hammerPullOrigin = null;
    try {
      generateNote.call(this, note, ...rest);
    } finally {
      note.hammerPullOrigin = origin;
    }
  };
}
