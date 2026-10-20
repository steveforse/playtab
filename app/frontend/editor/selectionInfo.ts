import type { ScoreSelection } from '../Player';
import { inspectMusicXmlTwoNoteTremolo, type TwoNoteTremoloInfo } from '../music/editor/twoNoteTremolo';
import { inspectMusicXmlTrillLine } from '../music/editor/trillLine';
import { inspectMusicXmlSystemBreak } from '../music/editor/systemBreaks';
import { inspectMusicXmlBarline, type BarlineStyle } from '../music/editor/barlines';
import { inspectMusicXmlMeasureRepeat } from '../music/editor/measureRepeat';
import { principalBeat } from './passage';
import { FIFTH_STRING_NUT, pitch as nativePitch, type Score } from '../music/score';
import { fifthStringNeck, fifthStringNut, writtenFret } from '../music/editor/tuning';
import { playerString } from '../music/editor/strings';
import { SPELLINGS, spellPitch } from '../music/editor/pitchSpelling';
import type { MusicXmlPreview } from '../music/musicxml';
import { graceBeatPlacement, inspectMusicXmlDuration, inspectMusicXmlDynamics, inspectMusicXmlPedal, inspectMusicXmlClef, inspectMusicXmlKey, inspectMusicXmlMarks, inspectMusicXmlNavigation, inspectMusicXmlNoteStyle, inspectMusicXmlSpanners, inspectMusicXmlSpelling, inspectMusicXmlNoteTechniques, inspectMusicXmlTie, inspectMusicXmlTransitions, inspectMusicXmlTriplet,
  type DynamicsInfo, type ClefInfo, type KeyInfo, type NavigationMark, type MarkState, type NoteStyleInfo, type SpannerInfo, type SpellingInfo, type NoteTechniqueInfo, type NoteTransition, type TiePosition } from '../music/musicxml-editor';
import { midiName } from './labels';
import { drumName } from '../music/drums';
import { tabStaffOf } from '../music/percussionStaff';

export function tiePosition(selection: ScoreSelection): TiePosition {
  return { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice,
    string: selection.string!, fret: selection.fret! };
}

// The string and fret that play a pitch most easily: the lowest fret, an open
// string first (the higher string when two tie).
export function suggestFret(pitch: number, tuning: number[], neck: boolean, nut: number): { string: number; fret: number } | null {
  let best: { string: number; fret: number } | null = null;
  tuning.forEach((open, index) => {
    const string = index + 1;
    const above = pitch - open;
    if (above < 0 || above > 24) return;
    const fret = writtenFret(string, above, neck, nut);
    if (!best || fret < best.fret || (fret === best.fret && string > best.string)) best = { string, fret };
  });
  return best;
}

// The string and fret for a pitch clicked on the notation staff of this score.
export function staffSuggestion(pitch: number, preview: MusicXmlPreview | null, score: Score) {
  const staff = tabStaffOf(preview?.score.tracks?.[0]);
  const tuning = preview ? (staff?.tuning ?? []).map(value => value + staff!.capo) : score.tuning;
  if (!tuning.length) return null;
  // A drum part's click on the percussion staff names a drum (its General MIDI key): the lane
  // that plays it with the lowest fret.
  if (preview?.score.tracks?.[0]?.playbackInfo?.primaryChannel === 9) {
    const lanes = tuning.map((value, index) => ({ string: index + 1, fret: pitch - value })).filter(lane => lane.fret >= 0 && lane.fret <= 36);
    return lanes.sort((a, b) => a.fret - b.fret)[0] ?? null;
  }
  const neck = tuning.length === 5 && (preview ? fifthStringNeck(preview.score) : true);
  const nut = preview ? fifthStringNut(preview.score) : FIFTH_STRING_NUT;
  return suggestFret(pitch, tuning, neck, nut);
}

// Everything the inspector, toolbar, menus and status bar show about the
// current selection, derived from the score without side effects.
export function inspectSelection(selection: ScoreSelection | null, preview: MusicXmlPreview | null, score: Score,
  moveString: string | null, moveMode: 'fret' | 'pitch') {
  const selectedBeats = selection ? tabStaffOf(preview?.score.tracks?.[0])?.bars?.[selection.measure - 1]?.voices?.[selection.voice - 1]?.beats : undefined;
  // A drum part's notes are drums, named rather than pitched.
  const drums = preview?.score.tracks?.[0]?.playbackInfo?.primaryChannel === 9;
  const noteName = (key: number) => drums ? drumName(key) : midiName(key);
  const selectedDetails = (() => {
    if (!selection) return null;
    const gcd = (left: number, right: number): number => right ? gcd(right, left % right) : left;
    let numerator = 0; let denominator = 1; let pitch: number | null = null; const staff = tabStaffOf(preview?.score.tracks?.[0]);
    // Sounding open strings: pitches below come from sounding note values.
    const tuning = preview ? (staff?.tuning ?? []).map(value => value + (staff?.capo ?? 0)) : score.tuning;
    if (preview) {
      const beat = selectedBeats?.[selection.beat - 1];
      if (!beat) return null;
      const ticks = Math.round(beat.playbackStart);
      // A positive denominator gives a positive gcd, including at offset zero.
      const divisor = gcd(ticks, 960);
      numerator = ticks / divisor; denominator = 960 / divisor;
      const note = beat.notes.find(item => selection.string !== null && playerString(item) === selection.string);
      // The written pitch: a harmonic's sounding pitch is not the string and fret the note is on.
      pitch = note ? note.realValueWithoutHarmonic ?? note.realValue : null;
    } else {
      const beats = score.measures[selection.measure - 1]?.beats ?? [];
      const sixteenths = beats.slice(0, selection.beat - 1).reduce((sum, beat) => sum + 16 / beat.duration, 0);
      const divisor = gcd(sixteenths, 4);
      numerator = sixteenths / divisor; denominator = 4 / divisor;
      const note = beats[selection.beat - 1]?.notes.find(item => item.string === selection.string);
      pitch = note ? nativePitch(note, score) : null;
    }
    const offset = numerator === 0 ? 'Offset 0' : `Offset ${denominator === 1 ? numerator : `${numerator}/${denominator}`} quarter note${numerator / denominator > 1 ? 's' : ''}`;
    let grace: { options: { label: string; beat: number }[] } | null = null;
    if (selectedBeats) {
      const index = selection.beat - 1;
      let destination = index;
      while (selectedBeats[destination]?.graceType) destination++;
      let start = destination;
      while (start > 0 && selectedBeats[start - 1]?.graceType) start--;
      if (start < destination && selectedBeats[destination]) {
        grace = { options: [...Array.from({ length: destination - start }, (_, at) => ({ label: `Grace ${at + 1}`, beat: start + at + 1 })), { label: 'Main', beat: destination + 1 }] };
      }
    }
    return { offset, pitch: pitch === null ? (drums ? 'Rest / empty lane' : 'Rest / empty string') : noteName(pitch), pitchValue: pitch, tuning, grace, drums };
  })();
  const moveOutcome = (() => {
    if (!selection || selection.kind !== 'note' || selection.fret === null || !selectedDetails || selectedDetails.pitchValue === null || moveString === null) return null;
    const destination = Number(moveString);
    if (!Number.isInteger(destination) || destination === selection.string) return null;
    // A fretted 5th-string note is written at its neck fret (7 for 2 frets
    // above that string's nut); native scores always number it that way.
    const neck = destination === 5 && selectedDetails.tuning.length === 5 && (preview ? fifthStringNeck(preview.score) : true);
    // On a long-neck banjo the 5th string's nut is its 8th fret.
    const nut = preview ? fifthStringNut(preview.score) : FIFTH_STRING_NUT;
    const sounding = (written: number) => neck && written > nut ? written - nut : written;
    const aboveOpen = selectedDetails.pitchValue - selectedDetails.tuning[destination - 1];
    const fret = moveMode === 'fret' ? selection.fret : neck && aboveOpen > 0 ? aboveOpen + nut : aboveOpen;
    const occupied = preview ? selectedBeats?.[selection.beat - 1]?.notes.some(note => playerString(note) === destination)
      : score.measures[selection.measure - 1]?.beats[selection.beat - 1]?.notes.some(note => note.string === destination);
    let reason: string | null = null;
    if (occupied) reason = `String ${destination} already has a note in this beat.`;
    else if (!Number.isInteger(fret) || fret < 0 || fret > 36) reason = `Keeping the pitch would need fret ${fret} on string ${destination}, outside 0–36.`;
    else if (neck && fret >= 1 && fret <= nut) reason = `The 5th string starts at the ${nut}th fret, so fret ${fret} is not on it.`;
    return { destination, fret, pitch: noteName(selectedDetails.tuning[destination - 1] + sounding(fret)), reason };
  })();
  const selectedBeatCount = selection ? (preview
    ? tabStaffOf(preview.score.tracks?.[0])?.bars?.[selection.measure - 1]?.voices?.[selection.voice - 1]?.beats.length ?? 1
    : score.measures[selection.measure - 1]?.beats.length ?? 1) : 1;
  const selectedNoteCount = selection ? (preview
    ? selectedBeats?.[selection.beat - 1]?.notes.length ?? 0
    : score.measures[selection.measure - 1]?.beats[selection.beat - 1]?.notes.length ?? 0) : 0;
  const selectedRhythm = selection ? preview
    ? inspectMusicXmlDuration(preview.source, { measure: selection.measure - 1, beat: selection.beat - 1,
      voice: selection.voice - 1 })
    : { denominator: score.measures[selection.measure - 1]?.beats[selection.beat - 1]?.duration ?? null,
      dots: 0, rest: selection.kind === 'rest', reason: undefined } : null;
  const selectedTriplet = selection && preview ? inspectMusicXmlTriplet(preview.source,
    { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }) : null;
  const selectedTupletLocked = Boolean(selectedTriplet?.triplet || selectedTriplet?.reason);
  const selectedTransitions: NoteTransition[] = (() => {
    if (!selection || !preview || selection.kind !== 'note' || selection.string === null || selection.fret === null) return [];
    try { return inspectMusicXmlTransitions(preview.source, preview.score, tiePosition(selection)).filter(item => item.kind !== 'tie'); }
    catch { return []; }
  })();
  const selectedTie = (() => {
    if (!selection || !preview || selection.kind !== 'note' || selection.string === null || selection.fret === null) return false;
    try { return inspectMusicXmlTie(preview.source, preview.score, tiePosition(selection)).canRemove; }
    catch { return false; }
  })();
  const selectedTechniques: NoteTechniqueInfo | null = (() => {
    if (!selection || selection.kind !== 'note' || selection.string === null || selection.fret === null) return null;
    if (!preview) return { picking: 'none', fretting: 'none', bend: 'none' };
    try { return inspectMusicXmlNoteTechniques(preview.source, preview.score, tiePosition(selection)); }
    catch (failure) {
      const reason = (failure as Error).message;
      return { picking: null, pickingReason: reason, fretting: null, frettingReason: reason, bend: null, bendReason: reason };
    }
  })();
  // The notation marks on the selected beat (nothing selected: none to offer).
  const selectedMarks: MarkState | null = (() => {
    if (!selection) return null;
    const rest = selection.kind !== 'note';
    if (!preview) return { marks: [], rest };
    try { return inspectMusicXmlMarks(preview.source, preview.score, { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }); }
    catch { return { marks: [], rest }; }
  })();
  // The dynamic written at the selected beat and the hairpin it is under.
  const selectedDynamics: DynamicsInfo | null = (() => {
    if (!selection || !preview) return null;
    try {
      const at = { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 };
      // A grace note shows the dynamic of the note it leads to.
      const position = selection.graceIndex !== null ? principalBeat(preview.score, at) : at;
      return position ? inspectMusicXmlDynamics(preview.source, preview.score, position) : null;
    }
    catch { return null; }
  })();
  // Whether the selected measure starts a new system.
  const selectedSystemBreak: boolean = (() => {
    if (!selection || !preview) return false;
    try { return inspectMusicXmlSystemBreak(preview.source, selection.measure - 1); } catch { return false; }
  })();
  // The style of the selected measure's closing barline.
  const selectedBarline: BarlineStyle = (() => {
    if (!selection || !preview) return 'regular';
    try { return inspectMusicXmlBarline(preview.source, selection.measure - 1); } catch { return 'regular'; }
  })();
  // Whether the selected measure is written as a repeat of the one before it.
  const selectedMeasureRepeat: boolean = (() => {
    if (!selection || !preview) return false;
    try { return inspectMusicXmlMeasureRepeat(preview.source, selection.measure - 1); } catch { return false; }
  })();
  // The two-note tremolo the selected beat belongs to.
  const selectedTwoNoteTremolo: TwoNoteTremoloInfo | null = (() => {
    if (!selection || !preview || selection.graceIndex !== null) return null;
    try { return inspectMusicXmlTwoNoteTremolo(preview.source, preview.score, { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }); } catch { return null; }
  })();
  // Whether the selected beat is under a trill line.
  const selectedTrillLine: boolean = (() => {
    if (!selection || !preview || selection.graceIndex !== null) return false;
    try { return inspectMusicXmlTrillLine(preview.source, preview.score, { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }); } catch { return false; }
  })();
  // Whether the selected beat is under a pedal mark.
  const selectedPedal: boolean = (() => {
    if (!selection || !preview) return false;
    try { return inspectMusicXmlPedal(preview.source, preview.score, { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }); }
    catch { return false; }
  })();
  // Whether the selected beat is under a slur, has a glissando, or is under an octave line.
  const selectedSpanners: SpannerInfo | null = (() => {
    if (!selection || !preview) return null;
    try { return inspectMusicXmlSpanners(preview.source, preview.score, { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }); }
    catch { return null; }
  })();
  // A note offered where the notation staff was clicked on no note.
  const staffNote = (() => {
    if (!selection || selection.staffPitch === undefined || selection.kind === 'note') return null;
    const found = staffSuggestion(selection.staffPitch, preview, score);
    return found && { ...found, pitch: noteName(selection.staffPitch) };
  })();
  // The other drums on the clicked line of a percussion staff, each with the lane and fret that play it.
  const staffAlternatives = (selection?.staffAlternatives ?? []).flatMap(key => {
    const found = selection?.kind === 'note' ? null : staffSuggestion(key, preview, score);
    return found ? [{ ...found, pitch: noteName(key) }] : [];
  });
  // The navigation marks on the selected measure.
  const selectedNavigation: NavigationMark[] | null = (() => {
    if (!selection) return null;
    if (!preview) return [];
    try { return inspectMusicXmlNavigation(preview.source, selection.measure - 1); } catch { return null; }
  })();
  // The clef and key signature in force at the selected measure.
  const selectedClef: ClefInfo | null = (() => {
    if (!selection || !preview) return selection ? { here: null, effective: null } : null;
    try { return inspectMusicXmlClef(preview.source, selection.measure - 1); } catch { return null; }
  })();
  const selectedKey: KeyInfo | null = (() => {
    if (!selection || !preview) return selection ? { here: selection.measure === 1 ? 0 : null, effective: 0 } : null;
    try { return inspectMusicXmlKey(preview.source, selection.measure - 1); } catch { return null; }
  })();
  // The stem and notehead of the selected beat's notes.
  const selectedNoteStyle: NoteStyleInfo | null = (() => {
    if (!selection) return null;
    if (!preview) return { stem: 'auto', notehead: 'normal', beam: 'auto', cue: false, color: 'auto', stemShift: 0, ghost: false, rest: selection.kind !== 'note' };
    try { return inspectMusicXmlNoteStyle(preview.source, preview.score, { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }); }
    catch { return null; }
  })();
  // How the selected beat's notes are spelled, and how they could be.
  const selectedSpelling: SpellingInfo | null = (() => {
    if (!selection) return null;
    // A native score has no accidentals to read yet: everything is left to the key.
    if (!preview) {
      const midi = selection.kind === 'note' ? selectedDetails?.pitchValue ?? null : null;
      return midi === null ? null : { spelling: 'auto', available: SPELLINGS.filter(option => spellPitch(midi, option) !== null), courtesy: null, quarter: null };
    }
    try { return inspectMusicXmlSpelling(preview.source, preview.score, { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }); }
    catch { return null; }
  })();
  // Grace groups before and after the selected beat (a selected grace note
  // reports the group it belongs to).
  const placementAt = (beat: number) => {
    if (!selection || !preview || !selectedBeats?.[beat]?.graceType) return null;
    try { return graceBeatPlacement(preview.source, preview.score, { measure: selection.measure - 1, beat, voice: selection.voice - 1 }); }
    catch { return null; }
  };
  const selectedGracePlacement = selection && selection.graceIndex !== null ? placementAt(selection.beat - 1) ?? 'before' : null;
  // placementAt is null for a beat that is not a grace beat, so it alone tells a grace group before the selection.
  const selectedHasGrace = Boolean(selection && (selection.graceIndex !== null || placementAt(selection.beat - 2) === 'before'));
  const selectedHasAfterGrace = Boolean(selection && selection.graceIndex === null && placementAt(selection.beat) === 'after');
  return { selectedBeats, selectedDetails, moveOutcome, selectedBeatCount, selectedNoteCount, selectedRhythm, selectedTriplet, selectedTupletLocked, selectedTransitions, selectedTie, selectedTechniques,
    staffNote, staffAlternatives, selectedPedal, selectedTrillLine, selectedTwoNoteTremolo, selectedMeasureRepeat, selectedBarline, selectedSystemBreak, selectedMarks, selectedDynamics, selectedSpanners, selectedNavigation, selectedClef, selectedKey, selectedNoteStyle, selectedSpelling, selectedHasGrace, selectedHasAfterGrace, selectedGracePlacement };
}

export type SelectionInfo = ReturnType<typeof inspectSelection>;
