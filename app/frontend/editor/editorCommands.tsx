// The editor command table: every ribbon, context-menu and Properties
// command with its label, state and action. App supplies the selection
// state and the handlers the commands run.
import { QUARTER_TONES, QUARTER_TONE_IDS, type QuarterTone } from '../music/editor/pitchSpelling';
import type { StemShiftMove } from '../music/musicxml-editor';
import { TWO_NOTE_TREMOLO_STROKES, type TwoNoteTremoloInfo, type TwoNoteTremoloStrokes } from '../music/editor/twoNoteTremolo';
import { TUPLET_RATIOS } from '../music/editor/time';
import { NOTE_COLOR_IDS, NOTE_COLORS, type NoteColor } from '../music/editor/noteStyle';
import { BARLINE_STYLES, type BarlineStyle } from '../music/editor/barlines';
import { STICKINGS, type Sticking } from '../music/editor/sticking';
import { type PlayerControls, type ScoreSelection } from '../Player';
import { type MeasureClipboard } from '../music/editor/clipboard';
import { TUPLET_SIZES, isCompoundTuplet, tupletName, type MusicXmlDurationInfo, type MusicXmlTripletInfo, type TupletSize } from '../music/editor/durations';
import { DYNAMICS, type DynamicId, type DynamicsInfo, type HairpinKind } from '../music/editor/dynamics';
import { OTTAVA_KINDS, type OttavaKind, type SpannerInfo } from '../music/editor/spanners';
import { SPELLINGS, type Spelling, type SpellingInfo } from '../music/editor/pitchSpelling';
import { BEAMS, NOTEHEADS, STEMS, type BeamMode, type NoteStyleInfo, type Notehead, type StemDirection } from '../music/editor/noteStyle';
import { CLEFS, type ClefId } from '../music/clefChanges';
import type { ClefInfo, KeyInfo } from '../music/editor/clefs';
import { NAVIGATION, type NavigationMark } from '../music/editor/navigation';
import { MARK_IDS, MARKS, type MarkId, type MarkState } from '../music/editor/notation';
import { type NoteTechniqueInfo, type NoteTransition, type TransitionKind } from '../music/editor/techniques';
import { type AnchorKind } from '../music/editor/text';
import { type PlaybackEndpoints } from './audition';
import { withinPassage } from './passage';
import { type EditorCommand, type EditorCommands } from './commands';
import { type History } from './history';
import { ANCHOR_NAMES, TRANSITION_NAMES, capitalized } from './labels';
import { dynamicCommandId, DYNAMIC_NAMES, markCommandId, OTTAVA_NAMES, PITCH_MOVES, SPELLING_NAMES, STEM_NAMES, BEAM_NAMES, NOTEHEAD_NAMES, notehead, CLEF_NAMES, KEY_FIFTHS, keyCommandId, keyName, NAVIGATION_NAMES, BARLINE_NAMES } from './notationEntries';
import { displayShortcut, KEY_BINDINGS, shortcutOfCommand } from './keymap';
import { DURATION_DENOMINATORS, type DurationDenominator } from './rhythm';
import { TRANSITION_COMMANDS } from './sidebar/TechniqueTools';
import { type Dispatch, type RefObject, type SetStateAction } from 'react';

const SPELLING_TOOLTIPS: Record<Spelling, string> = {
  auto: 'Restore automatic spelling for this pitch. The tablature fret and playback stay the same.',
  sharp: 'Spell the same pitch with a sharp (for example, G♯ instead of A♭) and show the accidental explicitly. The tab fret and sound stay the same.',
  flat: 'Spell the same pitch with a flat (for example, A♭ instead of G♯) and show the accidental explicitly. The tab fret and sound stay the same.',
  natural: 'Use a natural-note spelling for the same pitch where possible, and show its accidental explicitly. The tab fret and sound stay the same.',
  'double-sharp': 'Spell the same pitch with a double sharp and show it explicitly. The tab fret and sound stay the same.',
  'double-flat': 'Spell the same pitch with a double flat and show it explicitly. The tab fret and sound stay the same.',
};

export type RemovalMode = 'note' | 'rest' | 'grace';

export type EditorCommandContext = {
  checkFret: boolean;
  confirmSelectedFret: () => void;
  beginTransition: (kind: TransitionKind) => void;
  removeTransition: (transition: NoteTransition) => void;
  changeSelectedDuration: (denominator: DurationDenominator, dotted: boolean) => void;
  changeSelectedTriplet: (remove: boolean, size?: TupletSize) => void;
  clipboard: MeasureClipboard | null;
  copyPassage: () => void;
  openFretDialog: (opener: HTMLElement) => void;
  fretDraft: string;
  graceReason: "Not available on a grace note" | undefined;
  history: History;
  insertSelectedMeasure: (placement: "before" | "after") => void;
  measureCount: number;
  moveHistory: (direction: "undo" | "redo") => void;
  noteSelected: boolean;
  selectedNoteCount: number;
  onSelection: (run: (current: ScoreSelection) => void) => (_opener: HTMLElement) => void;
  openAnchorDialog: (kind: AnchorKind, opener: HTMLElement) => void;
  openBendDialog: (opener: HTMLElement) => void;
  openClearRange: (opener: HTMLElement | null) => void;
  openCutDialog: (opener: HTMLElement) => void;
  openFeelDialog: (opener: HTMLElement) => void;
  openGraceDialog: (opener: HTMLElement) => void;
  openInsertBeat: (opener: HTMLElement) => void;
  openLyricDialog: (opener: HTMLElement) => void;
  openMeterDialog: (opener: HTMLElement) => void;
  openPasteDialog: (opener: HTMLElement) => void;
  openPickupDialog: (opener: HTMLElement) => void;
  openRepeatDialog: (opener: HTMLElement) => void;
  openSettingsDialog: (opener: HTMLElement) => void;
  openPartsDialog: (opener: HTMLElement) => void;
  openStandaloneDialog: (opener: HTMLElement) => void;
  openTempoDialog: (opener: HTMLElement) => void;
  passage: PlaybackEndpoints | null;
  pendingTie: object | null;
  // The note-entry panel above the status line: one at a time, or none.
  entryPanel: 'piano' | 'fingerboard' | null;
  toggleEntryPanel: (panel: 'piano' | 'fingerboard') => void;
  playReason: "Playback is not ready yet" | undefined;
  playerControls: RefObject<PlayerControls | null>;
  previewDeleteMeasure: (opener: HTMLElement) => void;
  previewDuplicateMeasure: (opener: HTMLElement) => void;
  rangeReason: "Select a range first" | "Select whole measures first" | undefined;
  removeSelectedTie: () => void;
  requestRemoval: (selectionToDelete: ScoreSelection, mode?: RemovalMode) => void;
  secondVoice: boolean;
  selectWholeMeasure: () => void;
  selectedHasAfterGrace: boolean;
  selectedHasGrace: boolean;
  selectedMarks: MarkState | null;
  selectedDynamics: DynamicsInfo | null;
  selectedSpanners: SpannerInfo | null;
  selectedNavigation: NavigationMark[] | null;
  // Puts a segno, coda, To Coda, Fine, D.C. or D.S. on the selected measure, or takes it off.
  changeNavigation: (mark: NavigationMark, on: boolean) => void;
  selectedClef: ClefInfo | null;
  selectedKey: KeyInfo | null;
  // A clef from the selected measure on ('auto': the instrument's again).
  changeClef: (clef: ClefId | 'auto') => void;
  // A key signature from the selected measure on (null takes the change out).
  changeKey: (fifths: number | null) => void;
  selectedNoteStyle: NoteStyleInfo | null;
  // The stem direction and the notehead shape of the selected notes (or the range's).
  changeStem: (stem: StemDirection) => void;
  changeStemShift: (move: StemShiftMove) => void;
  changeNotehead: (shape: Notehead) => void;
  changeBeam: (beam: BeamMode) => void;
  changeColor: (color: NoteColor) => void;
  changeGhost: (ghost: boolean) => void;
  changeCourtesy: (courtesy: boolean) => void;
  changeSticking: (hand: Sticking) => void;
  changePedal: (on: boolean) => void;
  selectedPedal: boolean;
  changeTrillLine: (on: boolean) => void;
  selectedTrillLine: boolean;
  changeTwoNoteTremolo: (strokes: TwoNoteTremoloStrokes | null) => void;
  selectedTwoNoteTremolo: TwoNoteTremoloInfo | null;
  changeMeasureRepeat: (on: boolean, opener: HTMLElement) => void;
  selectedMeasureRepeat: boolean;
  changeBarline: (style: BarlineStyle) => void;
  selectedBarline: BarlineStyle;
  changeSystemBreak: (on: boolean) => void;
  selectedSystemBreak: boolean;
  selectedSticking: Sticking | null;
  drumPart: boolean;
  changeCue: (cue: boolean) => void;
  selectedSpelling: SpellingInfo | null;
  // Spells the selected notes (or the range's) with an accidental.
  changeQuarterTone: (quarter: QuarterTone | null) => void;
  changeSpelling: (spelling: Spelling) => void;
  // Moves the selected notes (or the range's) up or down by semitones.
  movePitch: (semitones: number) => void;
  // A slur or glissando from the selected note (a slur over the range, if one is set), or the one it is in taken out.
  changeSpanner: (kind: 'slur' | 'glissando', on: boolean) => void;
  // An octave line over the selected beat or range, or the one it is under taken out.
  changeOttava: (kind: OttavaKind, on: boolean) => void;
  // Sets (or with null, takes out) the selected beat's dynamic.
  changeDynamic: (dynamic: DynamicId | null) => void;
  // Puts a hairpin over the selected beat or range, or takes the one it is under out.
  changeHairpin: (kind: HairpinKind, on: boolean) => void;
  selectedRhythm: MusicXmlDurationInfo | null;
  selectedTechniques: NoteTechniqueInfo | null;
  selectedTransitions: NoteTransition[];
  selectedTie: boolean;
  selectedTriplet: MusicXmlTripletInfo | null;
  selectedTupletLocked: boolean;
  selection: ScoreSelection | null;
  setHelpOpen: Dispatch<SetStateAction<boolean>>;
  setPassage: Dispatch<SetStateAction<PlaybackEndpoints | null>>;
  // Turns a notation mark on or off for the selected beat, or the range.
  toggleMark: (mark: MarkId, on: boolean) => void;
  toggleSecondVoice: () => void;
  tupletReason: string | undefined;
  updateSelectionFret: (selectionToEdit: ScoreSelection, fret: number, group?: string | undefined) => void;
};

// Manual stem length and beam slant: a stem end moves in steps of half a staff space.
const STEM_SHIFTS: [StemShiftMove, string, string][] = [
  ['longer', 'Lengthen stem', 'Make the stem longer (the stem needs an up or down direction first)'],
  ['shorter', 'Shorten stem', 'Make the stem shorter (the stem needs an up or down direction first)'],
  ['up', 'Raise stem end', 'Raise the stem end; on the last note of a beam this slants the beam'],
  ['down', 'Lower stem end', 'Lower the stem end; on the last note of a beam this slants the beam'],
  ['reset', 'Reset stem length', 'Put the stem and beam back to the length and slant the staff chooses'],
];

export function buildEditorCommands(context: EditorCommandContext): EditorCommands {
  const { beginTransition, removeTransition, changeSelectedDuration, changeSelectedTriplet, checkFret, clipboard, confirmSelectedFret, copyPassage, openFretDialog, fretDraft, graceReason, history,
    insertSelectedMeasure, measureCount, moveHistory, noteSelected, onSelection, openAnchorDialog, openBendDialog,
    openClearRange, openCutDialog, openFeelDialog, openGraceDialog, openInsertBeat, openLyricDialog, openMeterDialog, openPasteDialog,
    openPickupDialog, openRepeatDialog, openSettingsDialog, openPartsDialog, openStandaloneDialog, openTempoDialog, passage, pendingTie, playReason, playerControls,
    previewDeleteMeasure, previewDuplicateMeasure, rangeReason, removeSelectedTie, requestRemoval, secondVoice, selectedNoteCount, selectWholeMeasure,
    selectedHasAfterGrace, selectedHasGrace, selectedMarks, selectedDynamics, changeDynamic, changeHairpin, selectedSpanners, changeSpanner, changeOttava, selectedNavigation, changeNavigation, selectedClef, selectedKey, changeClef, changeKey, selectedNoteStyle, changeStem, changeStemShift, changeNotehead, changeBeam, changeCue, changeColor, changeGhost, changeCourtesy, changeSticking, selectedSticking, changePedal, selectedPedal, changeTrillLine, selectedTrillLine, changeTwoNoteTremolo, selectedTwoNoteTremolo, changeMeasureRepeat, selectedMeasureRepeat, changeBarline, selectedBarline, changeSystemBreak, selectedSystemBreak, drumPart, selectedSpelling, changeSpelling, changeQuarterTone, movePitch, selectedRhythm, selectedTechniques, selectedTransitions, selectedTie, selectedTriplet, selectedTupletLocked, selection,
    setHelpOpen, setPassage, toggleMark, toggleSecondVoice, tupletReason, updateSelectionFret } = context;
  const barlineRange = selection && passage && withinPassage(passage, selection) ? passage : null;
  const firstBarlineMeasure = barlineRange?.start.measure ?? selection?.measure;
  const barlineUnavailable = !selection ? 'Select a measure first'
    : firstBarlineMeasure! >= measureCount ? 'The final measure always uses a final barline' : undefined;
  const commands: EditorCommands = {
    undo: { label: 'Undo', shortcut: displayShortcut('Ctrl+Z'), disabled: !history.undo.length,
      title: history.undo.length ? `Undo: ${history.undo.at(-1)!.description}` : 'Nothing to undo', run: () => moveHistory('undo') },
    redo: { label: 'Redo', shortcut: displayShortcut('Ctrl+Shift+Z'), disabled: !history.redo.length,
      title: history.redo.length ? `Redo: ${history.redo.at(-1)!.description}` : 'Nothing to redo', run: () => moveHistory('redo') },
    'apply-fret': { label: noteSelected ? 'Apply' : 'Add note', disabled: selection?.string == null,
      run: onSelection(current => updateSelectionFret(current, Number(fretDraft))) },
    'fret-lower': { label: 'Lower fret', icon: 'minus', iconOnly: true, disabled: selection?.fret == null || selection.fret <= 0,
      run: onSelection(current => current.fret !== null && updateSelectionFret(current, current.fret - 1)) },
    'fret-higher': { label: 'Raise fret', icon: 'add-note', iconOnly: true, disabled: selection?.string == null || (selection.fret ?? -1) >= 36,
      run: onSelection(current => updateSelectionFret(current, (current.fret ?? -1) + 1)) },
    'confirm-fret': { label: 'Fret is correct', hidden: !checkFret, title: 'This fret was hard to read in the scan; keep it as written', run: () => confirmSelectedFret() },
    'remove-note': { label: 'Remove note', shortcut: 'Delete', disabled: !noteSelected, run: onSelection(current => requestRemoval(current)) },
    'make-rest': { label: 'Replace chord with rest', hidden: !noteSelected || selection?.graceIndex !== null || selectedNoteCount < 2,
      run: onSelection(current => requestRemoval(current, 'rest')) },
    ...Object.fromEntries(DURATION_DENOMINATORS.map(value => [`duration-${value}`, {
      label: value === 1 ? '1' : `1/${value}`, iconOnly: true, ariaLabel: value === 1 ? 'Whole note duration' : `1/${value} duration`,
      pressed: selectedRhythm ? selectedRhythm.denominator === value && selectedRhythm.dots === 0 : undefined,
      disabled: !selectedRhythm || selectedTupletLocked, reason: tupletReason, run: () => changeSelectedDuration(value, false),
    } satisfies EditorCommand])),
    dotted: { label: 'Dotted', pressed: selectedRhythm ? selectedRhythm.dots === 1 : undefined,
      disabled: !selectedRhythm || selectedRhythm.denominator === null || selectedTupletLocked,
      run: () => selectedRhythm && changeSelectedDuration(selectedRhythm.denominator!, selectedRhythm.dots !== 1) },
    'split-rest': { label: 'Split rest',
      disabled: !selectedRhythm?.rest || selectedRhythm.denominator === null || selectedRhythm.denominator === 64 || selectedRhythm.dots !== 0 || selectedTupletLocked,
      reason: !selectedRhythm?.rest ? 'Select a rest first' : selectedTupletLocked ? tupletReason
        : selectedRhythm.denominator === 64 ? 'A 1/64 rest is the shortest rest; it cannot be split further.'
          : selectedRhythm.dots !== 0 ? 'A dotted rest cannot be split; choose an undotted duration first.' : undefined,
      run: () => selectedRhythm && changeSelectedDuration((selectedRhythm.denominator! * 2) as DurationDenominator, false) },
    'insert-beat': { label: 'Insert beat…', disabled: !selection, run: opener => openInsertBeat(opener) },
    'set-tempo': { label: 'Set tempo here…', disabled: !selection || selection.graceIndex !== null, reason: graceReason, run: opener => openTempoDialog(opener) },
    triplet: { label: 'Triplet',
      disabled: !selectedRhythm || selectedTupletLocked || selectedRhythm.denominator === null || selectedRhythm.denominator === 64 || selectedRhythm.dots !== 0,
      run: () => changeSelectedTriplet(false) },
    // The other tuplets split a beat into 5, 6, 7 or 9 notes (or, in compound time, a dotted beat into 2
    // or 4); the child note must not be shorter than 1/64.
    ...Object.fromEntries(TUPLET_SIZES.filter(size => size !== 3).map(size => {
      const name = tupletName(size);
      const compound = isCompoundTuplet(size);
      const factor = compound ? 2 : TUPLET_RATIOS[size];
      const wantedDots = compound ? 1 : 0;
      const tooShort = selectedRhythm?.denominator != null && selectedRhythm.denominator * factor > 64;
      return [`tuplet-${size}`, { label: `${name[0].toUpperCase()}${name.slice(1)}`,
        disabled: !selectedRhythm || selectedTupletLocked || selectedRhythm.denominator === null || selectedRhythm.dots !== wantedDots || tooShort,
        reason: !selectedRhythm ? 'Select a beat first' : selectedTupletLocked ? tupletReason
          : selectedRhythm.dots !== wantedDots ? (compound ? `A ${name} splits a dotted beat: choose a dotted duration first.` : 'Choose an undotted duration first.')
            : tooShort ? `The ${name}'s notes would be shorter than 1/64.` : undefined,
        title: compound ? `Split the dotted beat into ${size} equal notes in the time of 3 (compound time)` : `Split the selected beat into ${size} equal notes in the time of ${TUPLET_RATIOS[size]}`,
        run: () => changeSelectedTriplet(false, size) } satisfies EditorCommand];
    })),
    'remove-triplet': { label: selectedTriplet?.size && selectedTriplet.size !== 3 ? `Remove ${tupletName(selectedTriplet.size)}` : 'Remove triplet', hidden: !selectedTriplet?.triplet,
      disabled: !selectedTriplet?.canRemove, reason: selectedTriplet?.canRemove ? undefined : selectedTriplet?.reason, run: () => changeSelectedTriplet(true) },
    grace: { label: selectedHasGrace || selectedHasAfterGrace ? 'Edit grace…' : 'Add grace…', disabled: !noteSelected, reason: 'Select a note first', run: opener => openGraceDialog(opener) },
    'remove-grace': { label: 'Remove grace', hidden: !noteSelected || selection?.graceIndex === null, run: onSelection(current => requestRemoval(current, 'grace')) },
    bend: { label: 'Bend…', disabled: !selectedTechniques, reason: 'Select a note first', run: opener => openBendDialog(opener) },
    ...Object.fromEntries(DYNAMICS.map(dynamic => {
      const on = selectedDynamics?.dynamic === dynamic;
      const unavailable = !selection ? 'Select a beat first' : undefined;
      return [dynamicCommandId(dynamic), { label: DYNAMIC_NAMES[dynamic], pressed: on, disabled: Boolean(unavailable), reason: unavailable,
        run: () => changeDynamic(on ? null : dynamic) } satisfies EditorCommand];
    })),
    ...Object.fromEntries((['crescendo', 'diminuendo'] as HairpinKind[]).map(kind => {
      const on = selectedDynamics?.hairpin === kind;
      const unavailable = !selection ? 'Select a beat first' : undefined;
      return [`hairpin-${kind}`, { label: capitalized(kind), pressed: on, disabled: Boolean(unavailable), reason: unavailable,
        title: `${capitalized(kind)} hairpin over the selected beat or range`, run: () => changeHairpin(kind, !on) } satisfies EditorCommand];
    })),
    ...Object.fromEntries((['slur', 'glissando'] as const).map(kind => {
      const on = Boolean(selectedSpanners?.[kind]);
      const unavailable = !selection ? 'Select a note first' : selection.kind !== 'note' && !on ? 'Select a note, not a rest' : undefined;
      return [kind, { label: capitalized(kind), pressed: on, disabled: Boolean(unavailable), reason: unavailable,
        title: kind === 'slur' ? 'Slur from the selected note to the next note, or over the selected range' : 'Glissando from the selected note to the next note',
        run: () => changeSpanner(kind, !on) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(OTTAVA_KINDS.map(kind => {
      const on = selectedSpanners?.ottava === kind;
      const unavailable = !selection ? 'Select a beat first' : undefined;
      return [`ottava-${kind}`, { label: OTTAVA_NAMES[kind], pressed: on, disabled: Boolean(unavailable), reason: unavailable,
        run: () => changeOttava(kind, !on) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(SPELLINGS.map(spelling => {
      const on = selectedSpelling?.spelling === spelling;
      const unavailable = !selection ? 'Select a note first'
        : !selectedSpelling || !selectedSpelling.available.length ? 'Select a note, not a rest'
          : !selectedSpelling.available.includes(spelling) ? 'This pitch cannot be spelled that way' : undefined;
      return [`spell-${spelling}`, { label: SPELLING_NAMES[spelling], pressed: on, disabled: Boolean(unavailable), reason: unavailable,
        title: SPELLING_TOOLTIPS[spelling],
        run: () => changeSpelling(spelling) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(STICKINGS.map(hand => {
      const unavailable = !selection ? 'Select a drum hit first' : !drumPart ? 'Sticking is for drum parts' : undefined;
      return [`sticking-${hand.toLowerCase()}`, { label: hand === 'R' ? 'Sticking: right hand (R)' : 'Sticking: left hand (L)', pressed: selectedSticking === hand,
        disabled: Boolean(unavailable), reason: unavailable, title: `Write ${hand} over the selected hit; again takes it off`, run: () => changeSticking(hand) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(BARLINE_STYLES.map(style => [`barline-${style}`, { label: `${BARLINE_NAMES[style]} barline`, pressed: selectedBarline === style, disabled: Boolean(barlineUnavailable),
      reason: barlineUnavailable, title: 'The closing barline of the selected measure (or of every measure of the selected range)',
      run: () => changeBarline(style) } satisfies EditorCommand])),
    'system-break': { label: 'System break', pressed: selectedSystemBreak, disabled: !selection || selection.measure === 1,
      reason: !selection ? 'Select a measure first' : 'The first measure always starts a system',
      title: 'Start a new line of the score at the selected measure (paginated and vertical views)',
      run: () => changeSystemBreak(!selectedSystemBreak) } satisfies EditorCommand,
    'measure-repeat': { label: 'Measure repeat (%)', pressed: selectedMeasureRepeat, disabled: !selection, reason: 'Select a measure first',
      title: 'Write the selected measure (or range) as a "%" sign that repeats the measure before it; its notes are kept for when it is turned off',
      run: opener => changeMeasureRepeat(!selectedMeasureRepeat, opener) } satisfies EditorCommand,
    ...Object.fromEntries(TWO_NOTE_TREMOLO_STROKES.map(strokes => {
      const here = selectedTwoNoteTremolo?.strokes === strokes;
      return [`tremolo-pair-${strokes}`, { label: `Tremolo between notes, ${strokes} stroke${strokes === 1 ? '' : 's'}`, pressed: here, disabled: !selection || selection.graceIndex !== null,
        reason: !selection ? 'Select a note first' : 'Not available on a grace note',
        title: 'Alternate the selected note with the next one, with strokes between their stems',
        run: () => changeTwoNoteTremolo(here ? null : strokes) } satisfies EditorCommand];
    })),
    'trill-line': { label: 'Trill line', pressed: selectedTrillLine, disabled: !selection || (!selectedTrillLine && !passage),
      reason: !selection ? 'Select a note first' : 'Select the range of notes the trill line covers',
      title: 'tr and a wavy line over the selected range of notes (alphaTab trills them)', run: () => changeTrillLine(!selectedTrillLine) } satisfies EditorCommand,
    pedal: { label: 'Pedal mark', pressed: selectedPedal, disabled: !selection, reason: 'Select a beat first',
      title: 'Sustain pedal down at the first beat and up at the last of the selected range (or from this beat to the end of the measure)',
      run: () => changePedal(!selectedPedal) } satisfies EditorCommand,
    // A ghost note: its head drawn in parentheses, as a soft drum stroke.
    'drum-ghost': (() => {
      const unavailable = !selection ? 'Select a note first'
        : !drumPart ? 'Ghost notes are for drum parts'
          : !selectedNoteStyle || selectedNoteStyle.rest ? 'Select a note, not a rest' : undefined;
      return { label: 'Ghost note (in parentheses)', pressed: selectedNoteStyle?.ghost === true, disabled: Boolean(unavailable), reason: unavailable,
        title: 'Draw the selected drum hit\'s head in parentheses (a ghost note); again takes it off',
        run: () => changeGhost(selectedNoteStyle?.ghost !== true) } satisfies EditorCommand;
    })(),
    'courtesy-accidental': (() => {
      const unavailable = !selection ? 'Select a note first'
        : !selectedSpelling || !selectedSpelling.available.length ? 'Select a note, not a rest'
        : selectedSpelling.courtesy === null && selectedSpelling.spelling === 'auto' ? 'Spell the note with a sharp, flat or natural first' : undefined;
      return { label: 'Courtesy accidental (in parentheses)', pressed: selectedSpelling?.courtesy === true, disabled: Boolean(unavailable), reason: unavailable,
        title: 'Draw the accidental in parentheses, as a reminder rather than a change',
        run: () => changeCourtesy(selectedSpelling?.courtesy !== true) } satisfies EditorCommand;
    })(),
    ...Object.fromEntries(QUARTER_TONE_IDS.map(quarter => {
      const unavailable = !selection ? 'Select a note first' : !selectedSpelling || !selectedSpelling.available.length ? 'Select a note, not a rest' : undefined;
      const on = selectedSpelling?.quarter === quarter;
      return [`quarter-${quarter}`, { label: `${QUARTER_TONES[quarter]} (quarter tone)`, pressed: on, disabled: Boolean(unavailable), reason: unavailable,
        title: 'A quarter-tone accidental on a natural note: drawn with its sign and played a quarter tone off',
        run: () => changeQuarterTone(on ? null : quarter) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(PITCH_MOVES.map(move => {
      const unavailable = !selection ? 'Select a note first' : selection.graceIndex !== null ? 'Not available on a grace note'
        : !selectedSpelling || !selectedSpelling.available.length ? 'Select a note, not a rest' : undefined;
      return [move.id, { label: move.label, disabled: Boolean(unavailable), reason: unavailable,
        title: `${move.label}: moves the selected notes (or the range) along their strings`, run: () => movePitch(move.semitones) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(STEMS.map(stem => {
      const unavailable = !selection ? 'Select a note first'
        : !selectedNoteStyle || selectedNoteStyle.rest ? 'Select a note, not a rest' : undefined;
      return [`stem-${stem}`, { label: STEM_NAMES[stem], pressed: selectedNoteStyle?.stem === stem, disabled: Boolean(unavailable), reason: unavailable,
        run: () => changeStem(stem) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(STEM_SHIFTS.map(([move, label, title]) => {
      const unavailable = !selection ? 'Select a note first'
        : !selectedNoteStyle || selectedNoteStyle.rest ? 'Select a note, not a rest' : undefined;
      return [`stem-shift-${move}`, { label, disabled: Boolean(unavailable), reason: unavailable, title, run: () => changeStemShift(move) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(BEAMS.map(beam => {
      const unavailable = !selection ? 'Select a note first'
        : !selectedNoteStyle || selectedNoteStyle.rest ? 'Select a note, not a rest' : undefined;
      return [`beam-${beam}`, { label: BEAM_NAMES[beam], pressed: selectedNoteStyle?.beam === beam, disabled: Boolean(unavailable), reason: unavailable,
        run: () => changeBeam(beam) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(NOTE_COLOR_IDS.map(color => {
      const unavailable = !selection ? 'Select a note first' : !selectedNoteStyle || selectedNoteStyle.rest ? 'Select a note, not a rest' : undefined;
      return [`color-${color}`, { label: color === 'auto' ? 'Automatic colour' : `${color[0].toUpperCase()}${color.slice(1)} notes`, pressed: selectedNoteStyle?.color === (color === 'auto' ? 'auto' : NOTE_COLORS[color]),
        disabled: Boolean(unavailable), reason: unavailable, title: 'Colour the selected notes (a MusicXML colour other programs read too)', run: () => changeColor(color) } satisfies EditorCommand];
    })),
    'cue-note': (() => {
      const unavailable = !selection ? 'Select a note first'
        : !selectedNoteStyle || selectedNoteStyle.rest ? 'Select a note, not a rest' : undefined;
      return { label: 'Cue note', pressed: selectedNoteStyle?.cue === true, disabled: Boolean(unavailable), reason: unavailable,
        title: 'A cue note is drawn small and does not sound: it shows another part\'s line',
        run: () => changeCue(selectedNoteStyle?.cue !== true) } satisfies EditorCommand;
    })(),
    ...Object.fromEntries(NOTEHEADS.map(shape => {
      const unavailable = !selection ? 'Select a note first'
        : !selectedNoteStyle || selectedNoteStyle.rest ? 'Select a note, not a rest' : undefined;
      return [`notehead-${notehead(shape)}`, { label: NOTEHEAD_NAMES[shape], pressed: selectedNoteStyle?.notehead === shape, disabled: Boolean(unavailable), reason: unavailable,
        run: () => changeNotehead(shape) } satisfies EditorCommand];
    })),
    ...Object.fromEntries([...CLEFS, 'auto' as const].map(clef => {
      const unavailable = !selection ? 'Select a beat or measure first' : !selectedClef ? 'This measure cannot take a clef here'
        : clef === 'percussion' && !drumPart ? 'The percussion clef is for drum parts' : undefined;
      return [`clef-${clef}`, { label: CLEF_NAMES[clef], pressed: selectedClef ? (clef === 'auto' ? selectedClef.effective === null : selectedClef.effective === clef) : undefined,
        disabled: Boolean(unavailable), reason: unavailable, title: `${CLEF_NAMES[clef]} from the selected measure on`, run: () => changeClef(clef) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(KEY_FIFTHS.map(fifths => {
      const unavailable = !selection ? 'Select a beat or measure first' : !selectedKey ? 'This measure cannot take a key change here'
        : selection.measure === 1 ? 'The opening key is set in Score settings' : undefined;
      return [keyCommandId(fifths), { label: keyName(fifths), pressed: selectedKey ? selectedKey.effective === fifths : undefined, disabled: Boolean(unavailable), reason: unavailable,
        title: `Change to ${keyName(fifths)} from the selected measure on`, run: () => changeKey(fifths) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(NAVIGATION.map(mark => {
      const on = Boolean(selectedNavigation?.includes(mark));
      const unavailable = !selection ? 'Select a beat or measure first' : !selectedNavigation ? 'This measure cannot take it' : undefined;
      return [`nav-${mark}`, { label: NAVIGATION_NAMES[mark], pressed: on, disabled: Boolean(unavailable), reason: unavailable,
        title: `${NAVIGATION_NAMES[mark]} on the selected measure`, run: () => changeNavigation(mark, !on) } satisfies EditorCommand];
    })),
    'key-remove': { label: 'Remove key change', hidden: !selection || selection.measure === 1 || selectedKey?.here == null, run: () => changeKey(null) },
    'remove-hairpin': { label: 'Remove hairpin', hidden: !selectedDynamics?.hairpin, run: () => changeHairpin(selectedDynamics!.hairpin!, false) },
    ...Object.fromEntries(MARK_IDS.map(mark => {
      const spec: { label: string; onRest?: boolean } = MARKS[mark];
      const on = Boolean(selectedMarks?.marks.includes(mark));
      const unavailable = !selection ? 'Select a note first'
        : selectedMarks?.rest && !spec.onRest ? 'Select a note, not a rest' : undefined;
      return [markCommandId(mark), { label: spec.label, pressed: on, disabled: Boolean(unavailable), reason: unavailable,
        run: () => toggleMark(mark, !on) } satisfies EditorCommand];
    })),
    ...Object.fromEntries(TRANSITION_COMMANDS.map(kind => {
      const transition = selectedTransitions.find(item => item.kind === kind);
      const active = kind === 'tie' ? selectedTie : Boolean(transition);
      return [kind, {
        label: capitalized(TRANSITION_NAMES[kind]), pressed: active, disabled: !noteSelected || pendingTie !== null,
        reason: pendingTie ? 'Finish or cancel the pending transition first' : 'Select a note first',
        run: () => active ? kind === 'tie' ? removeSelectedTie() : removeTransition(transition!) : beginTransition(kind),
      } satisfies EditorCommand];
    })),
    'remove-tie': { label: 'Remove tie', hidden: !selectedTie, run: () => removeSelectedTie() },
    ...Object.fromEntries((['chord', 'section', 'words'] as AnchorKind[]).map(kind => [kind, {
      label: `${ANCHOR_NAMES[kind].title}…`, disabled: !selection || selection.graceIndex !== null, reason: graceReason, run: opener => openAnchorDialog(kind, opener),
    } satisfies EditorCommand])),
    lyric: { label: 'Lyric syllable…', disabled: !selection || selection.graceIndex !== null, reason: graceReason, run: opener => openLyricDialog(opener) },
    'lyrics-chords': { label: 'Lyrics & chords…', run: opener => openStandaloneDialog(opener) },
    'range-start': { label: 'Set range start', disabled: !selection, run: onSelection(current => setPassage({ start: current, end: current })) },
    'range-end': { label: 'Set range end', disabled: !passage || !selection, run: onSelection(current => {
      // The command is disabled until there is a range start.
      const start = passage!.start;
      const first = start.measure < current.measure || start.measure === current.measure && start.beat <= current.beat;
      setPassage(first ? { start, end: current } : { start: current, end: start });
    }) },
    'clear-passage': { label: 'Clear selection', disabled: !passage, run: () => setPassage(null) },
    'clear-range': { label: 'Clear to rests…', icon: 'make-rest', shortcut: 'Delete', disabled: !passage, run: opener => openClearRange(opener) },
    'copy-passage': { label: 'Copy passage', shortcut: displayShortcut('Ctrl+C'), disabled: Boolean(rangeReason), reason: rangeReason, run: () => copyPassage() },
    'cut-passage': { label: 'Cut passage…', shortcut: displayShortcut('Ctrl+X'), disabled: Boolean(rangeReason), reason: rangeReason, run: opener => openCutDialog(opener) },
    'paste-passage': { label: 'Paste passage…', shortcut: displayShortcut('Ctrl+V'), disabled: !clipboard || !selection, reason: 'Copy or cut measures first', run: opener => openPasteDialog(opener) },
    'select-measure': { label: 'Select measure', disabled: !selection, run: () => selectWholeMeasure() },
    'insert-measure-before': { label: 'Insert measure before', disabled: !selection, run: () => insertSelectedMeasure('before') },
    'insert-measure-after': { label: 'Insert measure after', disabled: !selection, run: () => insertSelectedMeasure('after') },
    'duplicate-measure': { label: 'Duplicate measure…', disabled: !selection, run: opener => previewDuplicateMeasure(opener) },
    feel: { label: 'Feel…', disabled: !selection, run: opener => openFeelDialog(opener) },
    'second-voice': { label: secondVoice ? 'Remove second voice' : 'Add second voice', disabled: !selection, run: () => toggleSecondVoice() },
    'delete-measure': { label: 'Delete measure…', disabled: !selection || measureCount <= 1, reason: 'The last remaining measure cannot be deleted', run: opener => previewDeleteMeasure(opener) },
    'time-signature': { label: 'Time signature…', disabled: !selection, run: opener => openMeterDialog(opener) },
    repeat: { label: 'Repeat / endings…', disabled: !selection, run: opener => openRepeatDialog(opener) },
    pickup: { label: selection?.measure === 1 ? 'Pickup…' : 'Measure length…', disabled: !selection, reason: 'Select a measure first', run: opener => openPickupDialog(opener) },
    'edit-fret': { label: noteSelected ? 'Edit fret…' : 'Add a note…', icon: noteSelected ? 'edit-tools' : 'add-note', disabled: selection?.string == null,
      reason: 'Select a string position first', run: opener => openFretDialog(opener) },
    'play-from-here': { label: 'Play from here', icon: 'play', disabled: !selection || Boolean(playReason), reason: playReason, run: () => playerControls.current?.playFrom() },
    'play-selection': { label: passage ? 'Play range' : 'Play selection', icon: 'play', disabled: !selection || Boolean(playReason), reason: playReason, run: () => playerControls.current?.playSelection() },
    'score-settings': { label: 'Score settings…', run: opener => openSettingsDialog(opener) },
    parts: { label: 'Parts…', icon: 'parts', title: 'Add parts and set each one\'s name, sound, tuning and capo', run: opener => openPartsDialog(opener) },
    'keyboard-help': { label: 'Keyboard help…', shortcut: '?', run: () => setHelpOpen(true) },
    'piano-keyboard': { label: 'Piano keyboard', icon: 'piano', title: 'Show a piano keyboard that enters notes by pitch', pressed: context.entryPanel === 'piano', run: () => context.toggleEntryPanel('piano') },
    fingerboard: { label: 'Fingerboard', icon: 'fretboard', title: 'Show a fingerboard that enters notes by string and fret', pressed: context.entryPanel === 'fingerboard', run: () => context.toggleEntryPanel('fingerboard') },
  };
  for (const { command } of KEY_BINDINGS) if (command && commands[command]) commands[command].shortcut = shortcutOfCommand(command);
  return commands;
}
