import { model } from '@coderline/alphatab';

// While editing, the other parts shown are drawn in grey around the part
// being edited. A part's own styles (an imported colour) come back when it
// is no longer dimmed.
type Styled = { style?: unknown };
const originals = new WeakMap<object, unknown>();

function enumValues(values: object) {
  return Object.values(values).filter((value): value is number => typeof value === 'number');
}

function greyed<T extends number>(Style: new () => { colors: Map<T, model.Color | null> }, subElements: object, colour: model.Color) {
  const style = new Style();
  for (const element of enumValues(subElements)) style.colors.set(element as T, colour);
  return style;
}

function setStyle(element: Styled, style: unknown | null) {
  if (style) {
    if (!originals.has(element)) originals.set(element, element.style);
    element.style = style;
  } else if (originals.has(element)) {
    element.style = originals.get(element);
    originals.delete(element);
  }
}

export function dimTrack(track: model.Track, dim: boolean) {
  if (!dim && !originals.has(track)) return;
  const colour = new model.Color(150, 158, 146, 255);
  const style = <T extends number>(Style: new () => { colors: Map<T, model.Color | null> }, subElements: object) =>
    dim ? greyed(Style, subElements, colour) : null;
  setStyle(track as Styled, style(model.TrackStyle, model.TrackSubElement));
  const bar = style(model.BarStyle, model.BarSubElement);
  const voice = style(model.VoiceStyle, model.VoiceSubElement);
  const beat = style(model.BeatStyle, model.BeatSubElement);
  const note = style(model.NoteStyle, model.NoteSubElement);
  for (const staff of track.staves) for (const staffBar of staff.bars) {
    setStyle(staffBar as Styled, bar);
    for (const staffVoice of staffBar.voices) {
      setStyle(staffVoice as Styled, voice);
      for (const staffBeat of staffVoice.beats) {
        setStyle(staffBeat as Styled, beat);
        for (const staffNote of staffBeat.notes) setStyle(staffNote as Styled, note);
      }
    }
  }
}

// Dims every shown part but the edited one (the first), or none.
export function dimOtherParts(score: model.Score, editing: boolean) {
  (score.tracks ?? []).forEach((track, index) => dimTrack(track, editing && index > 0));
}
