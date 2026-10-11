// Standard notation for a drum part (docs/design/drum-notation.md, step 2). A drum part is
// stored as tab lanes: a "string" per drum and a "fret" that picks the General MIDI key. alphaTab
// draws percussion notation only for notes that are not stringed and carry a percussion
// articulation, so the part gets a second, derived staff whose notes are those hits. The tab
// stays the staff the editor edits; the percussion staff is rebuilt with every read, is never
// played (its notes are flagged silent), and is shown only while Notation is on.
import { model, Settings } from '@coderline/alphatab';

type Json = Map<string, any>;

// alphaTab ships JsonConverter but its type declarations leave it out.
const JsonConverter = (model as unknown as { JsonConverter: {
  scoreToJsObject: (score: model.Score) => unknown;
  jsObjectToScore: (json: unknown, settings: Settings) => model.Score;
} }).JsonConverter;

export type PercussionStaff = model.Staff & { playtabPercussionOf?: model.Staff };

// The articulation id alphaTab draws for a General MIDI key: alphaTab names every drum from 35 to
// 81 by its key. Anything else is drawn as a snare, so the hit is not lost.
const articulationFor = (key: number): number => key >= 35 && key <= 81 ? key : 38;

const hits = (clone: Json, tuning: number[], fn: (note: Json, key: number) => void) => {
  for (const bar of clone.get('bars') as Json[]) for (const voice of bar.get('voices') as Json[]) for (const beat of voice.get('beats') as Json[]) {
    for (const note of (beat.get('notes') ?? []) as Json[]) {
      const lane = note.get('string') as number;
      fn(note, (note.get('fret') as number) + (tuning[tuning.length - lane] ?? 0));
    }
  }
};

// Adds the percussion staff after the tab staff of every drum part in the score. A score with no
// drum part is untouched; one whose staff cannot be derived keeps its tab alone.
export function addPercussionStaves(score: model.Score): void {
  const drumTracks = score.tracks.filter(track => track.playbackInfo?.primaryChannel === 9 && track.staves.length === 1 && track.staves[0].showTablature && track.staves[0].tuning.length > 0);
  if (!drumTracks.length) return;
  try {
    const json = JsonConverter.scoreToJsObject(score) as Json;
    const tracks = json.get('tracks') as Json[];
    for (const track of drumTracks) {
      const staves = tracks[score.tracks.indexOf(track)].get('staves') as Json[];
      const clone = structuredClone(staves[0]) as Json;
      clone.set('ispercussion', true);
      clone.set('showtablature', false);
      clone.set('showstandardnotation', false);
      hits(clone, [...track.staves[0].tuning], (note, key) => {
        note.set('string', -1);
        note.set('fret', -1);
        note.set('percussionarticulation', articulationFor(key));
      });
      clone.set('stringtuning', []);
      // The map's positions are on a five-line staff, whatever number of lanes the tab has.
      clone.set('standardnotationlinecount', 5);
      staves.push(clone);
    }
    const derived = JsonConverter.jsObjectToScore(json, new Settings());
    for (const track of drumTracks) {
      const staff = derived.tracks[score.tracks.indexOf(track)].staves[1] as PercussionStaff;
      const tab = track.staves[0];
      track.addStaff(staff);
      staff.playtabPercussionOf = tab;
      // Notation above tab: the percussion staff leads, and the tab keeps its own bars.
      track.staves = [staff, tab];
      track.staves.forEach((item, index) => { item.index = index; });
      for (const bar of staff.bars) {
        bar.clef = model.Clef.Neutral;
        for (const voice of bar.voices) for (const beat of voice.beats) for (const note of beat.notes) (note as model.Note & { playtabSilent?: boolean }).playtabSilent = true;
      }
    }
  } catch {
    // The tab alone is still a complete part.
  }
}

export const isPercussionStaff = (staff: model.Staff): boolean => Boolean((staff as PercussionStaff).playtabPercussionOf);

// The tab beat a beat on a percussion staff was derived from, or null for any other beat.
export function tabBeatOf(beat: model.Beat): model.Beat | null {
  const staff = beat.voice.bar.staff as PercussionStaff;
  const tab = staff.playtabPercussionOf;
  return tab?.bars[beat.voice.bar.index]?.voices[beat.voice.index]?.beats[beat.index] ?? null;
}

// The tab note a note on a percussion staff was derived from (they sit at the same place in
// their beats).
export function tabNoteOf(note: model.Note): model.Note | null {
  return tabBeatOf(note.beat)?.notes[note.beat.notes.indexOf(note)] ?? null;
}

// The beat and note on a track's percussion staves that were derived from a tab beat and note.
export function percussionTwins(beat: model.Beat, note: model.Note | null): { beat: model.Beat; note: model.Note | null }[] {
  const bar = beat.voice.bar;
  return bar.staff.track.staves.filter(staff => (staff as PercussionStaff).playtabPercussionOf === bar.staff).flatMap(staff => {
    const twin = staff.bars[bar.index]?.voices[beat.voice.index]?.beats[beat.index];
    return twin ? [{ beat: twin, note: note ? twin.notes[beat.notes.indexOf(note)] ?? null : null }] : [];
  });
}

// A part's tablature staff: the staff the editor edits. A drum part's percussion staff comes
// first (notation above tab), so the tab is not always `staves[0]`.
export function tabStaffOf(track: Partial<model.Track> | undefined): model.Staff | undefined {
  return track?.staves?.find(staff => !isPercussionStaff(staff)) ?? track?.staves?.[0];
}
