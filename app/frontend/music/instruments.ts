// Instruments a banjo player's band plays, with their usual tunings (open
// strings from the highest, as MIDI numbers) and General MIDI sounds
// (zero-based programs). General MIDI has no mandolin or dobro; they play
// the steel-string guitar.
export type InstrumentPreset = { id: string; name: string; tuning: readonly number[]; program: number; drums?: boolean };

export const INSTRUMENT_PRESETS: readonly InstrumentPreset[] = [
  { id: 'banjo', name: 'Banjo', tuning: [62, 59, 55, 50, 67], program: 105 },
  { id: 'guitar', name: 'Guitar', tuning: [64, 59, 55, 50, 45, 40], program: 25 },
  { id: 'mandolin', name: 'Mandolin', tuning: [76, 69, 62, 55], program: 25 },
  { id: 'fiddle', name: 'Fiddle', tuning: [76, 69, 62, 55], program: 110 },
  { id: 'upright-bass', name: 'Upright bass', tuning: [43, 38, 33, 28], program: 32 },
  { id: 'electric-bass', name: 'Electric bass', tuning: [43, 38, 33, 28], program: 33 },
  { id: 'tenor-banjo', name: 'Tenor banjo', tuning: [69, 62, 55, 48], program: 105 },
  { id: 'dobro', name: 'Dobro', tuning: [62, 59, 55, 50, 47, 43], program: 25 },
  { id: 'ukulele', name: 'Ukulele', tuning: [69, 64, 60, 67], program: 24 },
  // A drum part's lines are General MIDI drums (fret 0 plays the line's
  // key): closed hi-hat, snare and bass drum.
  { id: 'drums', name: 'Drums', tuning: [42, 38, 36], program: 0, drums: true },
];

export type NamedTuning = { name: string; tuning: readonly number[] };

// Named tunings of parts that are not five-string banjos (those are in
// TuningPicker), by number of strings.
const OTHER_TUNINGS: readonly NamedTuning[] = [
  { name: 'Guitar standard', tuning: [64, 59, 55, 50, 45, 40] },
  { name: 'Guitar drop D', tuning: [64, 59, 55, 50, 45, 38] },
  { name: 'Guitar open G', tuning: [62, 59, 55, 50, 43, 38] },
  { name: 'Guitar open D', tuning: [62, 57, 54, 50, 45, 38] },
  { name: 'Guitar DADGAD', tuning: [62, 57, 55, 50, 45, 38] },
  { name: 'Dobro open G', tuning: [62, 59, 55, 50, 47, 43] },
  { name: 'Mandolin / fiddle (GDAE)', tuning: [76, 69, 62, 55] },
  { name: 'Bass (EADG)', tuning: [43, 38, 33, 28] },
  { name: 'Tenor banjo (CGDA)', tuning: [69, 62, 55, 48] },
  { name: 'Irish tenor banjo (GDAE)', tuning: [64, 57, 50, 43] },
  { name: 'Ukulele (GCEA)', tuning: [69, 64, 60, 67] },
];

export function tuningsFor(strings: number): NamedTuning[] {
  return OTHER_TUNINGS.filter(item => item.tuning.length === strings);
}
