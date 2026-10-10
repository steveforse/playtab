import type { ReactNode } from 'react';
import { TUNING_LIMITS } from '../music/musicxml-editor';
import { FIFTH_NUT_CHOICES, FIFTH_STRING_NUT, LONG_NECK_NUT } from '../music/editor/tuning';
import { midiName } from './labels';
import { tuningsFor } from '../music/instruments';
import { DRUM_KEYS, drumName } from '../music/drums';

// Open strings 1–5 (1 is the highest-pitched long string, 5 the short drone).
// Some named tunings are another tuning played with a capo (the 5th-string
// capo follows at capo + the 5th string's nut); those carry the capo. A preset
// for an instrument whose 5th string starts further up the neck, a long-neck
// banjo's fret 8, carries that nut; the others leave it as it is.
export type TuningPresetInfo = { name: string; tuning: readonly number[]; capo?: number; nut?: number };
export const TUNING_PRESETS: ReadonlyArray<TuningPresetInfo> = [
  { name: 'Open G', tuning: [62, 59, 55, 50, 67] },
  { name: 'Double C', tuning: [62, 60, 55, 48, 67] },
  { name: 'Sawmill (G modal)', tuning: [62, 60, 55, 50, 67] },
  { name: 'Standard C', tuning: [62, 59, 55, 48, 67] },
  { name: 'Open C', tuning: [64, 60, 55, 48, 67] },
  { name: 'Open D', tuning: [62, 57, 54, 50, 66] },
  { name: 'Double D', tuning: [62, 60, 55, 48, 67], capo: 2 },
  { name: 'Open A', tuning: [62, 59, 55, 50, 67], capo: 2 },
  // Three frets longer than a standard neck and tuned a minor third lower; the
  // 5th string starts at fret 8.
  { name: 'Long neck (E)', tuning: [59, 56, 52, 47, 64], nut: LONG_NECK_NUT },
];

const LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// How players say a tuning: 5th string first, lower-case, e.g. "gDGBD".
export const tuningLetters = (tuning: readonly number[]) =>
  [4, 3, 2, 1, 0].map((string, at) => { const name = LETTERS[((tuning[string] % 12) + 12) % 12]; return at === 0 ? name.toLowerCase() : name; }).join('');
const sameTuning = (preset: TuningPresetInfo, tuning: readonly number[]) => preset.tuning.every((value, index) => value === tuning[index]);
// A capo preset matches only its own capo; a plain preset matches its
// tuning at any capo. Without a capo (New score), only plain presets apply. A
// preset also has to agree on where the 5th string starts (a standard 5).
export const tuningPreset = (tuning: readonly number[], capo?: number, nut = FIFTH_STRING_NUT) => {
  const fits = (preset: TuningPresetInfo) => sameTuning(preset, tuning) && (preset.nut ?? FIFTH_STRING_NUT) === nut;
  return (capo === undefined ? undefined : TUNING_PRESETS.find(preset => preset.capo !== undefined && preset.capo === capo && fits(preset)))
    ?? TUNING_PRESETS.find(preset => preset.capo === undefined && fits(preset));
};
// The pitches heard with a capo: every string rises, the 5th with its own capo.
const sounding = (preset: TuningPresetInfo) => preset.tuning.map(value => value + (preset.capo ?? 0));
// Other instruments' tunings read from the lowest string, e.g. "E A D G B E".
const noteLetters = (tuning: readonly number[]) => [...tuning].reverse().map(note => midiName(note).replace(/-?\d+$/, '')).join(' ');
const presetLabel = (preset: TuningPresetInfo) => preset.tuning.length !== 5 ? `${preset.name} — ${noteLetters(preset.tuning)}`
  : `${preset.name} — ${tuningLetters(sounding(preset))}${preset.capo ? ` (${tuningPreset(preset.tuning)?.name ?? 'tuning'}, capo ${preset.capo})` : ''}`;
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

// A preset menu plus one compact note menu per string (5th string first).
// Editing a string by hand turns the preset into "Custom".
export function TuningPicker({ tuning, capo, nut, onChange, label = '', children, drums = false }: {
  // nut: where the 5th string starts (5, or a long neck's 8); leave it out where
  // it is not chosen. A preset that carries a nut passes it back as the third value.
  tuning: number[]; capo?: number; nut?: number; onChange: (tuning: number[], capo?: number, nut?: number) => void; label?: string; children?: ReactNode;
  // A drum part: each lane is a General MIDI drum, chosen by name.
  drums?: boolean;
}) {
  const prefixed = label ? `${label} ` : '';
  if (drums) return <div className="settings-strings settings-lanes" role="group" aria-label={capital(`${prefixed}lanes`)}>
    {tuning.map((key, index) => <label key={index} className="settings-string settings-lane"><span>Lane {index + 1}</span>
      <select aria-label={capital(`${prefixed}lane ${index + 1} drum`)} value={key}
        onChange={event => onChange(tuning.map((item, at) => at === index ? Number(event.target.value) : item))}>
        {!DRUM_KEYS.includes(key) && <option value={key}>{drumName(key)}</option>}
        {DRUM_KEYS.map(drum => <option key={drum} value={drum}>{drumName(drum)}</option>)}
      </select></label>)}
    {children}
  </div>;
  // Five strings take the banjo's named tunings; other parts take those of
  // instruments with their number of strings.
  const banjo = tuning.length === 5;
  const presets: TuningPresetInfo[] = banjo ? TUNING_PRESETS.filter(item => capo !== undefined || item.capo === undefined)
    : tuningsFor(tuning.length).map(item => ({ name: item.name, tuning: item.tuning }));
  const preset = banjo ? tuningPreset(tuning, capo, nut) : presets.find(item => sameTuning(item, tuning));
  // A capo preset sets its capo; leaving one for a plain preset removes the
  // capo it added, while a plain-to-plain change keeps the current capo. A
  // preset with a nut sets it; the others leave it as it is.
  const choose = (chosen: TuningPresetInfo) => {
    const chosenCapo = capo === undefined ? undefined : chosen.capo ?? (preset?.capo !== undefined ? 0 : capo);
    if (chosen.nut === undefined) onChange([...chosen.tuning], chosenCapo); else onChange([...chosen.tuning], chosenCapo, chosen.nut);
  };
  const prefix = label ? `${label} ` : '';
  return <>
    <div className="settings-tuning-top"><label className="anchor-text">Preset<select aria-label={capital(`${prefix}tuning preset`)} value={preset?.name ?? ''}
      onChange={event => { const chosen = presets.find(item => item.name === event.target.value); if (chosen) choose(chosen); }}>
      {!preset && <option value="">Custom — {banjo ? tuningLetters(tuning) : noteLetters(tuning)}</option>}
      {presets.map(item => <option key={item.name} value={item.name}>{presetLabel(item)}</option>)}
    </select></label>
    {banjo && nut !== undefined && <label className="anchor-text">5th string starts at<select aria-label={capital(`${prefix}5th string start`)} value={nut}
      onChange={event => onChange([...tuning], capo, Number(event.target.value))}>
      {FIFTH_NUT_CHOICES.map(fret => <option key={fret} value={fret}>{fret === FIFTH_STRING_NUT ? `Fret ${fret} (standard)` : `Fret ${fret} (long neck)`}</option>)}
    </select></label>}
    {children}</div>
    <div className="settings-strings" role="group" aria-label={capital(`${prefix}open strings`)}>
      {tuning.map((_, index) => tuning.length - index).map(string => {
        const value = tuning[string - 1];
        // An octave either side of the current note; Up/Down step a semitone.
        const notes = Array.from({ length: 25 }, (_, index) => value - 12 + index).filter(note => note >= TUNING_LIMITS.min && note <= TUNING_LIMITS.max);
        return <label key={string} className="settings-string"><span>{banjo && string === 5 ? '5th' : string}</span>
          <select aria-label={capital(`${prefix}string ${string} note`)} value={value}
            onChange={event => onChange(tuning.map((item, index) => index === string - 1 ? Number(event.target.value) : item))}>
            {notes.map(note => <option key={note} value={note}>{midiName(note)}</option>)}
          </select></label>;
      })}
    </div>
  </>;
}
