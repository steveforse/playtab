// Open-string tuning and capo arithmetic shared by import and editing.
import type { model } from '@coderline/alphatab';
import { descendants, drumPart, scorePart, text } from './xml';
import { tabStaffOf } from '../percussionStaff';

// The neck fret at the 5th string's nut: 5 on a standard banjo, 8 on a
// long-neck banjo (three frets longer, so its 5th-string peg is three frets
// further up).
export const FIFTH_STRING_NUT = 5;
export const LONG_NECK_NUT = 8;
export const FIFTH_NUT_FIELD = 'playtab-fifth-string-nut';
// The starts a score may use: the value written in the MusicXML.
export const FIFTH_NUT_CHOICES = [FIFTH_STRING_NUT, LONG_NECK_NUT] as const;

// The usual 5th-string spike for a neck capo: the 5th string starts at its
// nut fret, so on a standard banjo capo 2 pairs with a spike at 7.
export const defaultFifthCapo = (capo: number, nut = FIFTH_STRING_NUT) => capo > 0 ? capo + nut : null;

// Semitones the 5th string sounds above its open tuning, relative to what a
// capo applied to every string would give it.
export function fifthStringOffset(capo: number, fifthCapo: number | null, nut = FIFTH_STRING_NUT) {
  return (fifthCapo === null ? 0 : fifthCapo - nut) - capo;
}

type OffsetScore = model.Score & { playtabFifthStringOffset?: number; playtabFifthStringNeck?: boolean; playtabFifthStringNut?: number };
export type NeckStaff = model.Staff & { playtabFifthStringNeck?: boolean; playtabFifthStringNut?: number };
export type NeckNote = model.Note & { playtabFifthStringNeck?: boolean };

// The nut a MusicXML source writes; anything else is a standard banjo's.
const nutOf = (value: string | undefined) => (FIFTH_NUT_CHOICES as readonly number[]).includes(Number(value)) ? Number(value) : FIFTH_STRING_NUT;

// alphaTab applies the capo to every string. A 5th-string capo other than
// capo + nut sounds by offsetting the 5th string's playback tuning; the offset
// is recorded so editing can recover the written open tuning.
//
// Without a 5th-string capo, a fretted 5th-string note is written at its
// neck fret, as TablEdit and printed banjo tab show it: 2 frets above the
// 5th string's nut is 7 (10 on a long neck). Open stays 0. The score and tab
// staff are marked so pitches (and alphaTab's playback) count from the 5th
// string's nut.
function fifthCapoSetting(tab: model.Staff, source: string) {
  const nut = nutOf(new RegExp(`<miscellaneous-field\\s+name="${FIFTH_NUT_FIELD}"\\s*>([^<]*)<`).exec(source)?.[1]?.trim());
  const field = /<miscellaneous-field\s+name="playtab-fifth-string-capo"\s*>([^<]*)</.exec(source)?.[1]?.trim();
  const fifthCapo = field === undefined ? defaultFifthCapo(tab.capo, nut) : field === 'none' ? null : Number(field);
  // A drum part's five lanes are not a banjo's strings.
  const drums = tab.track?.playbackInfo?.primaryChannel === 9;
  return fifthCapo !== null && !Number.isInteger(fifthCapo) || tab.tuning.length !== 5 || drums ? null : { field, fifthCapo, nut };
}

// Marks neck numbering on its own, so a fretted 5th-string note sounds
// right before anything compares the tablature's pitches.
export function markFifthStringNeck(score: model.Score, tab: model.Staff, source: string) {
  const setting = fifthCapoSetting(tab, source);
  if (!setting || setting.fifthCapo !== null) return;
  (score as OffsetScore).playtabFifthStringNeck = true;
  (tab as NeckStaff).playtabFifthStringNeck = true;
  (score as OffsetScore).playtabFifthStringNut = setting.nut;
  (tab as NeckStaff).playtabFifthStringNut = setting.nut;
}

export function applyFifthStringCapo(score: model.Score, tab: model.Staff, source: string) {
  const setting = fifthCapoSetting(tab, source);
  if (!setting) return;
  const { field, fifthCapo, nut } = setting;
  markFifthStringNeck(score, tab, source);
  if (field === undefined) return;
  const offset = fifthStringOffset(tab.capo, fifthCapo, nut);
  if (!offset) return;
  tab.tuning[4] += offset;
  (score as OffsetScore).playtabFifthStringOffset = offset;
}

// Whether 5th-string frets are written at their neck fret (no 5th-string capo).
export const fifthStringNeck = (score: model.Score) => Boolean((score as OffsetScore).playtabFifthStringNeck);

// The fret where the 5th string starts: 5, or 8 on a long-neck banjo.
export const fifthStringNut = (score: model.Score) => (score as OffsetScore).playtabFifthStringNut ?? FIFTH_STRING_NUT;

// The written open-string tuning (strings 1–5), without any playback offset.
export function openTabTuning(score: model.Score): number[] {
  const tuning = [...(tabStaffOf(score.tracks?.[0])?.tuning ?? [])];
  const offset = (score as OffsetScore).playtabFifthStringOffset ?? 0;
  if (offset && tuning.length === 5) tuning[4] -= offset;
  return tuning;
}

// The fret where the 5th string starts, read from a MusicXML document.
export function documentFifthStringNut(document: Document) {
  const field = descendants(document, 'miscellaneous-field').find(item => item.getAttribute('name') === FIFTH_NUT_FIELD);
  return nutOf(field ? text(field).trim() : undefined);
}

// The same rule read from a MusicXML document: a five-string tablature with
// no 5th-string capo writes fretted 5th-string notes at their neck fret.
export function documentFifthStringNeck(document: Document) {
  const part = scorePart(document);
  const attributes = part ? descendants(part, 'attributes')[0] : undefined;
  const tunings = attributes ? descendants(attributes, 'staff-tuning') : [];
  // A drum part's five lanes are not a banjo's strings.
  if (tunings.length !== 5 || drumPart(document, part!)) return false;
  const capo = Number(text(descendants(attributes!, 'capo')[0])) || 0;
  const field = descendants(document, 'miscellaneous-field').find(item => item.getAttribute('name') === 'playtab-fifth-string-capo');
  const fifthCapo = field ? (text(field) === 'none' ? null : Number(text(field))) : defaultFifthCapo(capo, documentFifthStringNut(document));
  return fifthCapo === null;
}

// The MIDI pitch of a written fret, given whether the 5th string uses neck frets.
export const writtenFretPitch = (tuning: number[], string: number, fret: number, neck: boolean, nut = FIFTH_STRING_NUT) =>
  tuning[string - 1] + (string === 5 && neck && fret > nut ? fret - nut : fret);

// The written fret for a number of frets above the open string.
export const writtenFret = (string: number, aboveOpen: number, neck: boolean, nut = FIFTH_STRING_NUT) =>
  string === 5 && neck && aboveOpen > 0 ? aboveOpen + nut : aboveOpen;

// The nuts in use (5 and 8) both take "th".
export const neckFretError = (string: number, fret: number, neck: boolean, nut = FIFTH_STRING_NUT) => string === 5 && neck && fret >= 1 && fret <= nut
  ? `The 5th string starts at the ${nut}th fret, so its fretted notes are ${nut + 1} or higher (0 is open).` : null;
