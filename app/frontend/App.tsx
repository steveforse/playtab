import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { QuarterTone } from './music/editor/pitchSpelling';
import { setMusicXmlTwoNoteTremolo, type TwoNoteTremoloStrokes } from './music/editor/twoNoteTremolo';
import { setMusicXmlTrillLine, trillLineExtent } from './music/editor/trillLine';
import { setMusicXmlSystemBreak } from './music/editor/systemBreaks';
import { BARLINE_NAMES } from './editor/notationEntries';
import { setMusicXmlBarlines, type BarlineStyle } from './music/editor/barlines';
import { tupletName, type TupletSize } from './music/editor/durations';
import { setMusicXmlMeasureRepeat } from './music/editor/measureRepeat';
import { flushSync } from 'react-dom';
import { defaultPlayerPreferences, Player, type ContextMenuRequest, type PlayerControls, type PlayerPreferences, type ScoreSelection, type TabNoteHoverTarget } from './Player';
import { demo, isImportedScoreDocument, MAX_MUSICXML_BYTES, normalizeScore, validateScore, type Score, type StoredScore } from './music/score';
import { parseAscii } from './music/ascii';
import { createBlankMusicXml, promoteNativeScore, readMusicXml, toImportedScoreDocument, type MusicXmlPreview } from './music/musicxml';
import { GUITAR_PRO_EXTENSIONS, GUITAR_PRO_MAX_BYTES, readGuitarPro } from './music/guitarPro';
import { isGuitarProLegacy, readGuitarProLegacy } from './music/guitarProLegacy';
import { cutMusicXmlMeasures, copyMusicXmlMeasures, connectMusicXmlTransition, inspectMusicXmlTransitions, removeMusicXmlTransition, inspectMusicXmlScoreSettings, inspectMusicXmlTempo, setMusicXmlLocalTempo, inspectMusicXmlLyrics, setMusicXmlLyric, setMusicXmlStandaloneLyrics, changeMusicXmlAnchor, chordSpellingName, inspectMusicXmlAnchor, setMusicXmlBend, setMusicXmlHand, inspectMusicXmlGraceGroup, removeMusicXmlGraceGroup, graceBeatPlacement, addMusicXmlNote, applyMusicXmlEdits, removeMusicXmlGrace, changeMusicXmlDuration, createMusicXmlTriplet, createMusicXmlTuplet, insertMusicXmlBeat,
  addMusicXmlVoice, removeMusicXmlVoice, measureTabVoices, confirmMusicXmlFret, inspectMusicXmlFeel, setMusicXmlFeel, deleteMusicXmlMeasure, duplicateMusicXmlMeasure, inspectMusicXmlRepeatEndings, inspectMusicXmlTie, inspectMusicXmlTriplet, insertMusicXmlMeasure, musicXmlEditorState,
  removeMusicXmlNotes, removeMusicXmlRepeat, removeMusicXmlTie, removeMusicXmlTriplet, sourceTabNoteRecords, setMusicXmlMarks, setMusicXmlDynamic, addMusicXmlHairpin, removeMusicXmlHairpin, addMusicXmlSlur, removeMusicXmlSlur, addMusicXmlGraceSlur, removeMusicXmlGraceSlur, addMusicXmlGlissando, removeMusicXmlGlissando, addMusicXmlOttava, removeMusicXmlOttava, addMusicXmlOttavaRange, removeMusicXmlOttavaRange, addMusicXmlSlurRange, removeMusicXmlSlurRange, setMusicXmlSpelling, setMusicXmlQuarterTone, transposeMusicXmlBeats, setMusicXmlStems, setMusicXmlStemShift, setMusicXmlStemLength, type StemShiftMove, setMusicXmlNoteheads, setMusicXmlBeams, setMusicXmlCues, setMusicXmlColors, type NoteColor, setMusicXmlCourtesy, inspectSticking, toggleSticking, addMusicXmlPedal, removeMusicXmlPedal, type Sticking, type BeamMode, setMusicXmlClef, setMusicXmlKey, inspectMusicXmlKey, setMusicXmlNavigation, type NavigationMark, type ClefId, type StemDirection, type Notehead, type Spelling, type OttavaKind, type MarkId, type DynamicId, type HairpinKind, setMusicXmlGhost,
  type Feel, type MeasureClipboard, type MeasureCut, type NoteTransition, type TransitionKind, type LocalTempoInfo, type ScoreSettingsInfo, type BeatLyric, type LyricSyllabic, type TextPlacement, type AnchorItem, type AnchorKind, type ChordSpelling, type FrettingHand, type NoteBend, type PickingHand, type GraceBeatSpec, type GracePlacement, type RepeatEndings, type RepeatRegion, type TiePosition } from './music/musicxml-editor';
import { documentKey, emptyHistory, record, travel, type Snapshot } from './editor/history';
import { passagePositions, passagePositionsAllVoices, principalBeat, withinPassage } from './editor/passage';
import { INPUT_DURATIONS, INPUT_SHIFTS, nearestPitch } from './editor/noteInput';
import type { DurationDenominator } from './editor/rhythm';
import { addMusicXmlPart, moveMusicXmlPart, partNoteCount, removeMusicXmlPart, setEditedPart, setPartInstrument, type NewPart } from './music/editor/parts';
import { AddPartDialog, RemovePartDialog, unusedPartName } from './editor/dialogs/AddPartDialog';
import { INSTRUMENT_PRESETS } from './music/instruments';
import { playerString, staffStrings } from './music/editor/strings';
import type { PartChange } from './PartsPanel';
import type { PlaybackEndpoints } from './editor/audition';
import { sourceBeatCount, type IdentityCarry } from './music/source-identity';
import { readSourceDocument } from './music/xml-cache';

// Whole measures are edited in every voice; a partial range in one. Where
// the range's measures hold more than one voice, the description says so.
function rangeDescription(passage: PlaybackEndpoints, whole: { first: number; last: number } | null, source?: string) {
  const { start, end } = passage;
  const measures = Array.from({ length: end.measure - start.measure + 1 }, (_, index) => start.measure + index);
  const voices = source ? measures.map(measure => measureTabVoices(source, measure - 1)) : [];
  const several = voices.some(list => list.length > 1);
  if (whole) return `${whole.first === whole.last ? `Measure ${whole.first}` : `Measures ${whole.first}–${whole.last}`} selected${several ? ', all voices' : ''}`;
  const rank = voices.find(list => list.length > 1)?.indexOf(String(start.voice)) ?? -1;
  return `M${start.measure} B${start.beat} – M${end.measure} B${end.beat} selected${several && rank >= 0 ? `, voice ${rank + 1}` : ''}`;
}

type PendingRemoval = { beforeSource: string; afterSource: string; selection: ScoreSelection; mode: RemovalMode; actionLabel: string; dependencies: string[] };
function removalActionLabel(selection: ScoreSelection, mode: RemovalMode, beatNoteCount = 1) {
  if (mode === 'grace') return 'Remove grace';
  if (selection.graceIndex !== null) return 'Remove grace note';
  if (mode === 'rest') return beatNoteCount > 1 ? 'Replace chord with rest' : 'Make rest';
  return 'Remove note';
}
type PendingDuplication = { originalKey: string; base: MusicXmlPreview; source: string; measureIndex: number;
  excluded: string[]; noteCount: number; restCount: number };
type PendingMeasureDeletion = { originalKey: string; base: MusicXmlPreview; source: string; measureIndex: number;
  noteCount: number; restCount: number; labelCount: number };
type MeterTarget = { originalKey: string; base: MusicXmlPreview; measureIndex: number };
type PickupTarget = { originalKey: string; base: MusicXmlPreview; measure: number };
type RepeatTarget = { originalKey: string; base: MusicXmlPreview; measure: number };
type MeasureRepeatChoiceTarget = RepeatTarget & { selection: ScoreSelection; range: { start: number; end: number } | null };
type RepeatRemoval = RepeatTarget & { region: RepeatRegion; endings: RepeatEndings | null };
type GraceTarget = { originalKey: string; base: MusicXmlPreview; selection: ScoreSelection; destination: number; placement: GracePlacement; sides: Record<GracePlacement, GraceSide> };
type BendTarget = { originalKey: string; selection: ScoreSelection; existing: NoteBend | 'none' | null; reason?: string };
type AnchorTarget = { originalKey: string; base: MusicXmlPreview; selection: ScoreSelection; kind: AnchorKind; items: AnchorItem[] };
type LyricTarget = { originalKey: string; base: MusicXmlPreview; selection: ScoreSelection; lyrics: BeatLyric[] };
type StandaloneTarget = { originalKey: string; base: MusicXmlPreview };
type SettingsTarget = { originalKey: string; base: MusicXmlPreview; info: ScoreSettingsInfo };
type TempoTarget = { originalKey: string; base: MusicXmlPreview; selection: ScoreSelection; info: LocalTempoInfo };
type FeelTarget = FeelDialogTarget & { originalKey: string; base: MusicXmlPreview; selection: ScoreSelection };
type PasteTarget = { originalKey: string; base: MusicXmlPreview; measure: number; replaceFrom: number | null; replaceCount: number };
type CutTarget = { originalKey: string; base: MusicXmlPreview; first: number; last: number; cut: Pick<MeasureCut, 'source' | 'notes' | 'labels' | 'lyrics' | 'spans'> & { clipboard?: MeasureClipboard };
  mode?: 'cut' | 'clear'; label?: string };
type PendingTie = { originalKey: string; base: MusicXmlPreview; origin: ScoreSelection; kind: TransitionKind };
import { AnchorDialog } from './editor/dialogs/AnchorDialog';
import { DeleteMeasureDialog, DuplicateMeasureDialog, RepeatRemovalDialog } from './editor/dialogs/ConfirmMeasureDialogs';
import { MeterDialog, type MeterCandidate } from './editor/dialogs/MeterDialog';
import { PickupDialog } from './editor/dialogs/PickupDialog';
import { RepeatDialog, type RepeatDraft } from './editor/dialogs/RepeatDialog';
import { MeasureRepeatChoiceDialog, type MeasureRepeatChoice } from './editor/dialogs/MeasureRepeatChoiceDialog';
import { GraceDialog, type GraceSide } from './editor/dialogs/GraceDialog';
import { NewScoreDialog, type NewScoreDraft } from './editor/dialogs/NewScoreDialog';
import { PasteDialog } from './editor/dialogs/PasteDialog';
import { SettingsDialog, type SettingsDraft } from './editor/dialogs/SettingsDialog';
import { PartsDialog, type PartsDraft } from './editor/dialogs/PartsDialog';
import { BendDialog } from './editor/dialogs/BendDialog';
import { LyricDialog } from './editor/dialogs/LyricDialog';
import { CutDialog } from './editor/dialogs/CutDialog';
import { KeyboardHelpDialog } from './editor/dialogs/KeyboardHelpDialog';
import { StandaloneTextDialog } from './editor/dialogs/StandaloneTextDialog';
import { TempoDialog } from './editor/dialogs/TempoDialog';
import { FeelDialog, type FeelDialogTarget } from './editor/dialogs/FeelDialog';
import { useScoreSession, type OpenRequest, type SessionSnapshot } from './editor/useScoreSession';
import { queryShown } from './ui/shown';
import { apiRequest } from './api';
import { readImportedDocument, withPreviewTitle } from './music/previewDocument';
import { Icon } from './ui/icons';
import { CONTEXT_ENTRIES, contextTarget } from './editor/contextEntries';
import { buildEditorCommands, type RemovalMode } from './editor/editorCommands';
import { inspectSelection, staffSuggestion, tiePosition } from './editor/selectionInfo';
import { useEditorShortcuts } from './editor/useEditorShortcuts';
import { ContextMenu } from './editor/ContextMenu';
import { EditorToolbar } from './editor/EditorToolbar';
import { ContextualToolbox, toolboxInstrumentKind, type EditingSurface, type ToolboxInstrumentCapability } from './editor/ContextualToolbox';
import { ErrorToast } from './ui/ErrorToast';
import './styles/contextual-toolbox.css';
import './styles/contextual-layout.css';
import './styles/error-toast.css';
import { durationText as formatRhythmDuration } from './editor/sidebar/RhythmTools';
import { fifthStringNeck, fifthStringNut, openTabTuning, writtenFretPitch } from './music/editor/tuning';
import { keyboardPitches, placementFor } from './music/editor/pitchEntry';
import { PianoKeyboard } from './editor/PianoKeyboard';
import { Fingerboard } from './editor/Fingerboard';
import { TabNoteHoverCard } from './editor/TabNoteHoverCard';
import { MARKS } from './music/editor/notation';
import { drumName } from './music/drums';
import { altCommandFor } from './editor/keymap';
import { CLEF_NAMES, keyName, NAVIGATION_NAMES, BEAM_NAMES, NOTEHEAD_NAMES, PITCH_MOVES, SPELLING_NAMES, STEM_NAMES } from './editor/notationEntries';
import { InsertBeatDialog, type InsertBeatDraft } from './editor/dialogs/InsertBeatDialog';
import { FretDialog } from './editor/dialogs/FretDialog';
import { ConflictDialog, DiscardDialog, LeaveDialog, RemovalDialog, SaveCopyDialog } from './editor/dialogs/SessionDialogs';
import { ANCHOR_NAMES, BEND_LABELS, capitalized, midiName, TRANSITION_NAMES } from './editor/labels';
import { applyColorMode, defaultScoreDisplay, readAppearance, scoreDisplayOf, writeColourMode, type AppearanceSettings, type ScoreDisplay } from './appearance';
import { AppearancePanel, type AppearancePanelHandle } from './AppearancePanel';
import { tabStaffOf } from './music/percussionStaff';
const userEmail = () => document.getElementById('playtab-root')?.dataset.userEmail ?? '';
const userAvatarUrl = () => document.getElementById('playtab-root')?.dataset.userAvatar?.trim() ?? '';
function ProfileMenu({ onSignOut, onOpenAppearance }: { onSignOut: () => void; onOpenAppearance: () => void }) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const email = userEmail();
  const avatarUrl = userAvatarUrl();
  useEffect(() => {
    // A pointer event on the document always targets a node, and the menu is mounted for as long as this listener is.
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current!.contains(event.target as Node)) menuRef.current!.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !menuRef.current?.open) return;
      menuRef.current.open = false;
      menuRef.current.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);
  return <details ref={menuRef} className="wb-profile-menu">
    <summary className="wb-profile-trigger" aria-label="Profile menu" title={email || 'Profile'}>
      <span className="wb-profile-avatar" aria-hidden="true">
        <span>{email.trim().charAt(0).toUpperCase() || '?'}</span>
        {avatarUrl && <img src={avatarUrl} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
      </span>
      <Icon name="chevron" size={12} />
    </summary>
    <div className="wb-profile-popover">
      {email && <span className="wb-profile-email">{email}</span>}
      <button type="button" className="wb-profile-appearance" onClick={() => {
        menuRef.current!.open = false;
        onOpenAppearance();
      }}><Icon name="settings" size={16} />Appearance</button>
      <button type="button" className="wb-profile-signout" onClick={() => {
        menuRef.current!.open = false;
        onSignOut();
      }}><Icon name="sign-out" size={16} />Sign out</button>
    </div>
  </details>;
}
function structuralCarries(preview: MusicXmlPreview, selection: ScoreSelection, carryBeat = true): IdentityCarry[] {
  const measure = selection.measure - 1;
  const address = `${measure}:${selection.voice}:${selection.beat - 1}`;
  const measureId = selection.sourceMeasureId ?? preview.sourceIdentity?.measureIds[measure];
  const beatId = selection.sourceBeatId ?? preview.sourceBeatIdByAddress?.get(address);
  return [
    ...(measureId ? [{ kind: 'measure' as const, id: measureId, address: String(measure) }] : []),
    ...(carryBeat && beatId ? [{ kind: 'beat' as const, id: beatId, address }] : []),
  ];
}
function readdressMeasureCarries(preview: MusicXmlPreview, addressFor: (index: number) => number | null): IdentityCarry[] {
  if (!preview.sourceIdentity) return [];
  const measures: IdentityCarry[] = preview.sourceIdentity.measureIds.flatMap((id, index) => {
    const next = addressFor(index);
    return next === null ? [] : [{ kind: 'measure', id, address: String(next) }];
  });
  const events: IdentityCarry[] = [...(preview.sourceBeatIdByAddress ?? new Map<string, string>())].flatMap(([address, id]) => {
    const separator = address.indexOf(':');
    const next = addressFor(Number(address.slice(0, separator)));
    return next === null ? [] : [{ kind: 'beat', id, address: `${next}${address.slice(separator)}` }];
  });
  const notes = sourceTabNoteRecords(readSourceDocument(preview.source));
  const noteCarries: IdentityCarry[] = notes.flatMap((record, index) => {
    const next = addressFor(record.measure);
    return next === null ? [] : [{ kind: 'note', id: preview.sourceIdentity!.noteIds[index],
      address: record.id.replace(/^\d+:/, `${next}:`) }];
  });
  return [...measures, ...events, ...noteCarries];
}
function shiftedMeasureCarries(preview: MusicXmlPreview, insertionIndex: number): IdentityCarry[] {
  return readdressMeasureCarries(preview, index => index >= insertionIndex ? index + 1 : index);
}
function deletedMeasureCarries(preview: MusicXmlPreview, deletedIndex: number): IdentityCarry[] {
  return readdressMeasureCarries(preview, index => index === deletedIndex ? null : index > deletedIndex ? index - 1 : index);
}
function refreshStructuralSelection(selection: ScoreSelection, preview: MusicXmlPreview) {
  selection.sourceMeasureId = preview.sourceIdentity?.measureIds[selection.measure - 1];
  selection.sourceBeatId = preview.sourceBeatIdByAddress?.get(`${selection.measure - 1}:${selection.voice}:${selection.beat - 1}`);
}
function selectionAtPosition(current: ScoreSelection, score: Score, preview: MusicXmlPreview | null,
  changes: Partial<Pick<ScoreSelection, 'measure' | 'beat' | 'voice' | 'string'>>): ScoreSelection {
  const measure = Math.max(1, Math.min(changes.measure ?? current.measure, preview?.score.masterBars.length ?? score.measures.length));
  const voice = changes.voice ?? current.voice;
  const importedBeats = tabStaffOf(preview?.score.tracks?.[0])?.bars?.[measure - 1]?.voices?.[voice - 1]?.beats;
  const nativeBeats = preview ? undefined : score.measures[measure - 1]?.beats;
  const beatNumber = Math.max(1, Math.min(changes.beat ?? current.beat, importedBeats?.length ?? nativeBeats?.length ?? 1));
  const string = changes.string === undefined ? current.string : changes.string;
  const importedBeat = importedBeats?.[beatNumber - 1];
  const nativeBeat = nativeBeats?.[beatNumber - 1];
  const importedNote = importedBeat?.notes.find(item => string !== null && playerString(item) === string);
  const nativeNote = nativeBeat?.notes.find(item => item.string === string);
  const kind = importedNote || nativeNote ? 'note' : importedBeat?.isRest || nativeBeat?.notes.length === 0 ? 'rest' : 'empty';
  const noteId = importedNote?.id ?? null;
  return { ...current, measure, beat: beatNumber, voice, string, kind, noteId, fret: importedNote?.fret ?? nativeNote?.fret ?? null,
    graceIndex: importedBeat?.graceType ? importedBeat.graceIndex : null,
    graceGroupId: importedBeat?.graceGroup?.id ?? null,
    mappingReason: undefined,
    sourceId: noteId === null ? undefined : preview?.sourceIdByModelNoteId?.get(noteId),
    sourceMeasureId: preview?.sourceIdentity?.measureIds[measure - 1],
    sourceBeatId: preview?.sourceBeatIdByAddress?.get(`${measure - 1}:${voice}:${beatNumber - 1}`),
  };
}

type TabInfo = { title: string; unsaved: boolean; untouched: boolean; savedId: number | null };
type DocumentHandle = { leave: (action: () => void) => void; open: (request: OpenRequest) => void; status: () => TabInfo };
type DocumentProps = {
  showing: boolean;
  initial: OpenRequest | null;
  onInfo: (info: TabInfo) => void;
  openTab: (request: OpenRequest) => void;
  guardAll: (then: () => void) => void;
  register: (handle: DocumentHandle) => void;
  tabBar: ReactNode;
  clipboard: MeasureClipboard | null;
  setClipboard: Dispatch<SetStateAction<MeasureClipboard | null>>;
};

// Each open score is its own mounted document; the shell shows the tab bar
// only while more than one is open.
// The parts' names by track (the edited part first) and the order the file
// lists them in, so the Parts dialog's dropdown keeps one order.
function partListing(base: MusicXmlPreview) {
  const names = base.score.tracks.map(track => (track.name ?? '').replaceAll(' ', ' ').trim());
  const order = names.map((_, index) => index).sort((a, b) => (base.partOrder?.[a] ?? a) - (base.partOrder?.[b] ?? b));
  return { names, order };
}

// A score carries its display settings only when they differ from the
// defaults, so an unchanged score is saved exactly as it was before.
function withScoreDisplay(document: StoredScore, display: ScoreDisplay): StoredScore {
  const rest = { ...document } as StoredScore & { display?: ScoreDisplay };
  delete rest.display;
  if (display.scoreFace === defaultScoreDisplay.scoreFace && display.scoreScale === defaultScoreDisplay.scoreScale) return rest;
  return { ...rest, display: { scoreFace: display.scoreFace, scoreScale: display.scoreScale } };
}

export function App() {
  const [tabs, setTabs] = useState<{ id: number; initial: OpenRequest | null; info: TabInfo }[]>(() => [
    { id: 1, initial: null, info: { title: 'Practice demo', unsaved: false, untouched: true, savedId: null } },
  ]);
  const [activeId, setActiveId] = useState(1);
  // Copied measures are shared by every open score, so they paste across them.
  const [clipboard, setClipboard] = useState<MeasureClipboard | null>(null);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeRef = useRef(activeId);
  activeRef.current = activeId;
  const handles = useRef(new Map<number, DocumentHandle>());
  const nextId = useRef(2);

  function activate(id: number) {
    if (id === activeRef.current) return;
    activeRef.current = id;
    setActiveId(id);
  }
  // A score's own status, read as it is now; the reported copy lags a render.
  function statusOf(id: number): TabInfo | undefined {
    return handles.current.get(id)?.status();
  }
  function reportInfo(id: number, info: TabInfo) {
    setTabs(list => list.map(tab => (tab.id === id ? { ...tab, info } : tab)));
  }
  function openTab(request: OpenRequest) {
    if (request.kind === 'song') {
      const open = tabsRef.current.find(tab => statusOf(tab.id)?.savedId === request.id);
      if (open) { activate(open.id); return; }
    }
    if (statusOf(activeRef.current)?.untouched) { handles.current.get(activeRef.current)?.open(request); return; }
    const id = nextId.current++;
    setTabs(list => [...list, { id, initial: request, info: { title: 'Untitled', unsaved: false, untouched: false, savedId: null } }]);
    activate(id);
  }
  // Leaves through each unsaved score in turn, showing its own dialog.
  function guardTabs(ids: number[], then: () => void) {
    const step = (rest: number[]) => {
      // The shown score decides for itself; hidden ones are checked by their report.
      const index = rest.findIndex(id => id === activeRef.current || statusOf(id)?.unsaved);
      if (index < 0) { then(); return; }
      const id = rest[index];
      activate(id);
      handles.current.get(id)?.leave(() => step(rest.slice(index + 1)));
    };
    step(ids);
  }
  function closeTab(id: number) {
    guardTabs([id], () => {
      const list = tabsRef.current;
      const index = list.findIndex(tab => tab.id === id);
      const remaining = list.filter(tab => tab.id !== id);
      handles.current.delete(id);
      setTabs(remaining);
      if (activeRef.current === id) activate(remaining[Math.max(0, index - 1)].id);
    });
  }

  const tabBar = tabs.length > 1 ? <nav className="doc-tabs" aria-label="Open scores">
    {tabs.map(tab => <div key={tab.id} className={tab.id === activeId ? "doc-tab is-active" : "doc-tab"}>
      <button type="button" className="doc-tab-title" aria-pressed={tab.id === activeId} onClick={() => activate(tab.id)}>
        <span className="doc-tab-name">{tab.info.title}</span>
      </button>
      <button type="button" className="doc-tab-close" data-unsaved={tab.info.unsaved || undefined} aria-label={`Close ${tab.info.title}`} title={tab.info.unsaved ? 'Unsaved changes' : undefined} onClick={() => closeTab(tab.id)}>
        <Icon name="clear" size={10} strokeWidth={1.6} />
        {tab.info.unsaved && <span className="doc-tab-dot" aria-hidden="true" />}
      </button>
    </div>)}
  </nav> : null;
  return <>
    {tabs.map(tab => <div key={tab.id} className="doc-panel" hidden={tab.id !== activeId}>
      <ScoreDocument showing={tab.id === activeId} initial={tab.initial} onInfo={info => reportInfo(tab.id, info)} openTab={openTab}
        guardAll={then => guardTabs(tabsRef.current.map(item => item.id), then)} tabBar={tabBar} clipboard={clipboard} setClipboard={setClipboard}
        register={handle => { handles.current.set(tab.id, handle); }} />
    </div>)}
  </>;
}

function ScoreDocument({ showing, initial, onInfo, openTab, guardAll, register, tabBar, clipboard, setClipboard }: DocumentProps) {
  const [score, setScore] = useState<Score>(demo);
  const [preview, setPreview] = useState<MusicXmlPreview | null>(null);
  // The edited part's strings: a banjo's five, a guitar's six, a bass's four.
  const editedStrings = preview ? staffStrings(tabStaffOf(preview.score.tracks?.[0])) : 5;
  const [source, setSource] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setErrorState] = useState('');
  const [errorToast, setErrorToast] = useState('');
  const [playerErrorToast, setPlayerErrorToast] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [showWarnings, setShowWarnings] = useState(false);
  const fileMenu = useRef<HTMLDetailsElement>(null);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  // The File menu is a native details element, which stays open until its
  // summary is clicked again. Close it on an outside press, as the toolbar's
  // menus do, and when the window resizes or loses focus.
  useEffect(() => {
    const menu = fileMenu.current!;
    const close = () => { menu.open = false; setFileMenuOpen(false); };
    const outside = (event: Event) => { if (menu.open && !menu.contains(event.target as Node)) close(); };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, []);
  const [editMode, setEditMode] = useState(false);
  const [selection, setSelection] = useState<ScoreSelection | null>(null);
  const [tabNoteHover, setTabNoteHover] = useState<TabNoteHoverTarget | null>(null);
  // Runs a handler on the selection, and does nothing without one (its commands are disabled then).
  const whenSelected = <Args extends unknown[]>(handler: (selection: ScoreSelection, ...args: Args) => void) => (...args: Args) => { if (selection) handler(selection, ...args); };
  const [passage, setPassage] = useState<PlaybackEndpoints | null>(null);
  // A fret draft belongs to the selection it was typed for. Keying it this
  // way means a new selection never inherits the previous note's draft, even
  // for the render before any effect runs.
  const selectionFretKey = selection ? `${selection.measure}:${selection.beat}:${selection.voice}:${selection.graceIndex ?? ''}:${selection.string}:${selection.noteId}:${selection.fret}` : '';
  const selectionFretText = selection?.fret === null || selection?.fret === undefined ? '' : String(selection.fret);
  const [fretEdit, setFretEdit] = useState<{ key: string; value: string; buffer: boolean } | null>(null);
  const fretDraft = fretEdit?.key === selectionFretKey ? fretEdit.value : selectionFretText;
  const setFretDraft = (value: string, buffer = false) => setFretEdit({ key: selectionFretKey, value, buffer });
  const [helpOpen, setHelpOpen] = useState(false);
  const [fretDialogOpen, setFretDialogOpen] = useState(false);
  const setError = (message: string) => {
    setErrorState(message);
    setErrorToast(message && !fretDialogOpen ? message : '');
  };
  useEffect(() => { if (!fretDialogOpen && error) setErrorToast(error); }, [error, fretDialogOpen]);
  const fretDialogOpener = useRef<HTMLElement | null>(null);
  const lastInputPitch = useRef<number | null>(null);
  // A semitone or octave shift typed before the next letter: + - raise and lower, ' and , move an octave.
  const pendingShift = useRef(0);
  // In notation view, the duration last typed applies to notes entered afterward.
  const inputDuration = useRef<{ denominator: DurationDenominator; dots: boolean } | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null);
  const [pendingDuplication, setPendingDuplication] = useState<PendingDuplication | null>(null);
  const [pendingMeasureDeletion, setPendingMeasureDeletion] = useState<PendingMeasureDeletion | null>(null);
  const [meterTarget, setMeterTarget] = useState<MeterTarget | null>(null);
  const meterOpener = useRef<HTMLElement | null>(null);
  const [repeatTarget, setRepeatTarget] = useState<RepeatTarget | null>(null);
  const [measureRepeatChoiceTarget, setMeasureRepeatChoiceTarget] = useState<MeasureRepeatChoiceTarget | null>(null);
  const [repeatRemovalError, setRepeatRemovalError] = useState('');
  const [repeatRemoval, setRepeatRemoval] = useState<RepeatRemoval | null>(null);
  const repeatOpener = useRef<HTMLElement | null>(null);
  const measureRepeatChoiceOpener = useRef<HTMLElement | null>(null);
  const [graceTarget, setGraceTarget] = useState<GraceTarget | null>(null);
  const [anchorTarget, setAnchorTarget] = useState<AnchorTarget | null>(null);
  const anchorOpener = useRef<HTMLElement | null>(null);
  const [lyricTarget, setLyricTarget] = useState<LyricTarget | null>(null);
  const [standaloneTarget, setStandaloneTarget] = useState<StandaloneTarget | null>(null);
  const textOpener = useRef<HTMLElement | null>(null);
  const [newScoreOpen, setNewScoreOpen] = useState(false);
  const newScoreOpener = useRef<HTMLElement | null>(null);
  const [narrow, setNarrow] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 800px)').matches);
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [bottombarHeight, setBottombarHeight] = useState(44);
  const titlebarRef = useRef<HTMLDivElement>(null);
  const [titlebarHeight, setTitlebarHeight] = useState(48);
  useLayoutEffect(() => {
    const titlebar = titlebarRef.current!;
    // offsetHeight is in layout pixels. getBoundingClientRect is scaled by CSS zoom
    // and transforms, so feeding it back into --edit-titlebar (which sizes this bar)
    // grew the bar on every measure under a 200% zoom, to the browser's height limit.
    const measure = () => setTitlebarHeight(titlebar.offsetHeight || 48);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(titlebar);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!editMode) return;
    // Edit mode always renders the bottom bar in this document.
    const bar = queryShown<HTMLElement>('.wb-bottombar')!;
    const measure = () => setBottombarHeight(bar.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [editMode]);
  const [contextMenu, setContextMenu] = useState<ContextMenuRequest | null>(null);
  const playerControls = useRef<PlayerControls | null>(null);
  const [transportHost, setTransportHost] = useState<HTMLElement | null>(null);
  const [viewHost, setViewHost] = useState<HTMLElement | null>(null);
  const [partsHost, setPartsHost] = useState<HTMLElement | null>(null);
  const [partsMixerOpen, setPartsMixerOpen] = useState(false);
  const partsMixerOpener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(max-width: 800px)');
    const update = () => setNarrow(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  const [pasteTarget, setPasteTarget] = useState<PasteTarget | null>(null);
  const [cutTarget, setCutTarget] = useState<CutTarget | null>(null);
  const [settingsTarget, setSettingsTarget] = useState<SettingsTarget | null>(null);
  const [addPartOpen, setAddPartOpen] = useState(false);
  const [partsOpen, setPartsOpen] = useState(false);
  const [partsNotice, setPartsNotice] = useState('');
  const [partRemoval, setPartRemoval] = useState<{ index: number; name: string; notes: number; edited: boolean } | null>(null);
  const [tempoTarget, setTempoTarget] = useState<TempoTarget | null>(null);
  const [feelTarget, setFeelTarget] = useState<FeelTarget | null>(null);
  const [bendTarget, setBendTarget] = useState<BendTarget | null>(null);
  const bendOpener = useRef<HTMLElement | null>(null);
  const graceOpener = useRef<HTMLElement | null>(null);
  const [pickupTarget, setPickupTarget] = useState<PickupTarget | null>(null);
  const [pendingTie, setPendingTie] = useState<PendingTie | null>(null);
  const pickupOpener = useRef<HTMLElement | null>(null);
  const duplicateOpener = useRef<HTMLElement | null>(null);
  const deleteMeasureOpener = useRef<HTMLElement | null>(null);
  const [insertOpen, setInsertOpen] = useState(false);
  const insertOpener = useRef<HTMLElement | null>(null);
  const removalOpener = useRef<HTMLElement | null>(null);
  const [history, setHistory] = useState(emptyHistory);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [entryPanel, setEntryPanel] = useState<'piano' | 'fingerboard' | null>(null);
  // The written open tuning and 5th-string numbering that pitch entry uses.
  const entryTuning = preview ? openTabTuning(preview.score) : score.tuning;
  const entryNeck = preview ? fifthStringNeck(preview.score) : score.fretConvention === 'fifth-string-neck';
  // Where the 5th string starts: fret 5, or 8 on a long-neck banjo.
  const entryNut = preview ? fifthStringNut(preview.score) : 5;
  // This score's own typeface and text size, saved with it.
  const [appearance, setAppearance] = useState<AppearanceSettings>(readAppearance);
  const appearancePanel = useRef<AppearancePanelHandle>(null);
  const currentDocument = withScoreDisplay(preview ? toImportedScoreDocument(preview, warnings) : score,
    { scoreFace: appearance.scoreFace, scoreScale: appearance.scoreScale });
  const pendingFret = editMode && selection?.string !== null && selection?.string !== undefined && fretDraft !== (selection.fret === null ? '' : String(selection.fret));
  const pendingFretRef = useRef<{ selection: ScoreSelection; value: string } | null>(null);
  pendingFretRef.current = pendingFret && selection ? { selection, value: fretDraft } : null;
  const {
    library, savedId, dirty, setDirty, saving, saveError, setSaveError, conflicted, failedCopyName, copyTitle, copyOpen, setCopyOpen,
    leaveOpen, discardOpen, setDiscardOpen, conflictOpen, setConflictOpen, guardError, currentDocumentRef, savedBaseline, initialSnapshot, savedSnapshot,
    session, beginSession, requestLeave, cancelLeave, discardAndLeave, askDiscard, confirmDiscard, saveCurrent, saveAndContinue, openSong, loadSong, hasUnsavedWork,
    reloadSavedVersion, save, openCopyDialog, signOut,
  } = useScoreSession({ currentDocument, pendingFretRef, source, warnings, preview, score, setPreview, setScore, setMessage, setError, setHistoryRevision,
    commitPendingFret, load, loadPreview, restoreSnapshot, applyDisplay, onSignOut: () => setClipboard(null), openTab });
  const appliedInitial = useRef(false);
  function applyRequest(request: OpenRequest) {
    if (request.kind === 'score') load(request.score, request.original ?? null, request.diagnostics ?? []);
    else if (request.kind === 'preview') loadPreview(request.preview, request.diagnostics);
    else if (request.kind === 'song') void loadSong(request.id);
    else openCreatedScore(request.source, request.title);
  }
  useEffect(() => {
    if (!initial || appliedInitial.current) return;
    appliedInitial.current = true;
    applyRequest(initial);
  }, []);
  const scoreTitle = preview?.score.title ?? score.title;
  const status = (): TabInfo => ({
    title: scoreTitle, unsaved: hasUnsavedWork(), savedId,
    untouched: savedId === null && preview === null && !hasUnsavedWork() && history.undo.length === 0,
  });
  useLayoutEffect(() => {
    register({ leave: action => requestLeave(action), open: applyRequest, status });
  });
  useEffect(() => {
    onInfo(status());
  }, [scoreTitle, savedId, dirty, preview, score, source, pendingFret, saving, historyRevision, history]);
  const hasDocumentEdits = documentKey(currentDocument) !== (savedBaseline.current ?? documentKey(initialSnapshot.current.document));
  const importInput = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [playerPreferences, setPlayerPreferences] = useState<PlayerPreferences>(defaultPlayerPreferences);
  const [editingSurface, setEditingSurface] = useState<EditingSurface>('tab');
  const [showBoth, setShowBoth] = useState(false);
  const partSurfaces = useRef<Record<string, EditingSurface>>({});
  const editedPartId = preview?.partIds?.[0] ?? 'native';
  const tabSurfaceAvailable = !preview || Boolean(tabStaffOf(preview.score.tracks?.[0])?.tuning?.length);
  useEffect(() => {
    inputDuration.current = null;
    pendingShift.current = 0;
  }, [editingSurface]);
  // Undo and redo change the score, never the view: the surface the user had is kept when
  // moveHistory restores a score (it can change the edited part, e.g. back to a native source).
  const restoredSurface = useRef<EditingSurface | null>(null);
  useEffect(() => {
    if (!editMode) return;
    if (restoredSurface.current !== null) {
      setEditingSurface(tabSurfaceAvailable ? restoredSurface.current : 'notation');
      return;
    }
    // The first edit materializes a native score as MusicXML and gives its
    // selected part a stable id. Keep the surface the user chose before that.
    if (editedPartId !== 'native' && partSurfaces.current.native !== undefined) {
      partSurfaces.current[editedPartId] ??= partSurfaces.current.native;
      delete partSurfaces.current.native;
    }
    setEditingSurface(tabSurfaceAvailable
      ? partSurfaces.current[editedPartId] ?? (playerPreferences.showNotation ? 'notation' : 'tab')
      : 'notation');
  }, [editedPartId, editMode, tabSurfaceAvailable]);
  // Runs after every commit, so a restored surface applies to the one commit that restored it.
  useEffect(() => { restoredSurface.current = null; });
  const [colorModeRevision, setColorModeRevision] = useState(0);
  // The dark palette hangs on one attribute on the root element. The layout's
  // inline script sets it before the first paint; this keeps it current, and a
  // system-mode page follows the OS the moment the OS changes.
  useEffect(() => {
    applyColorMode(appearance.colorMode);
    if (typeof window.matchMedia !== 'function') return;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');
    const follow = () => {
      applyColorMode(appearance.colorMode);
      setColorModeRevision(value => value + 1);
    };
    prefersDark.addEventListener('change', follow);
    return () => prefersDark.removeEventListener('change', follow);
  }, [appearance.colorMode]);


  function load(next: Score, original: string | null, diagnostics: string[] = [], id: number | null = null, revision: number | null = null) {
    beginSession({ document: next, original, diagnostics, id, revision }, next);
    setHistory(emptyHistory()); setHistoryRevision(value => value + 1);
    setPreview(null);
    setEditMode(false);
    setSelection(null);
    setTabNoteHover(null);
    setPassage(null);
    setPendingRemoval(null);
    setPendingTie(null);
    setScore(next); setSource(original); setWarnings(diagnostics); setShowWarnings(diagnostics.length > 0); setMessage(''); setError('');
  }
  function loadPreview(next: MusicXmlPreview, diagnostics: string[] = [], id: number | null = null, revision: number | null = null, original: string | null = null) {
    const document = toImportedScoreDocument(next, diagnostics);
    beginSession({ document, original, diagnostics, id, revision }, document);
    setHistory(emptyHistory()); setHistoryRevision(value => value + 1);
    setEditMode(false);
    setSelection(null);
    setTabNoteHover(null);
    setPassage(null);
    setPendingRemoval(null);
    setPendingTie(null);
    setPreview(next); setScore(demo); setSource(original); setWarnings(diagnostics); setShowWarnings(diagnostics.length > 0); setMessage(''); setError('');
  }
  function toggleEditMode() {
    if (editMode) setPendingTie(null);
    else setPassage(null);
    setTabNoteHover(null);
    setHistoryRevision(value => value + 1);
    setEditMode(current => !current);
  }
  // Digits typed on the score build a visible buffer; nothing changes until
  // Enter, Tab, navigation or another editor action commits it.
  const fretDraftRef = useRef(fretDraft);
  fretDraftRef.current = fretDraft;
  // Typing a digit on a selected string changes the fret at once. A second
  // digit typed quickly on the same position makes a two-digit fret (up to
  // 36); both digits form one undo step. Other keys are left to the caller.
  const typing = useRef<{ key: string; text: string; at: number; group: string } | null>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const [typedFret, setTypedFret] = useState<{ key: string; text: string } | null>(null);
  const positionKey = (target: ScoreSelection) => `${target.measure}:${target.beat}:${target.voice}:${target.string}`;
  function endTyping() {
    typing.current = null;
    window.clearTimeout(typingTimer.current);
    setTypedFret(null);
  }
  // Music Notation keyboard entry: enter the letter's pitch at the beat and move on.
  function enterLetter(target: ScoreSelection, key: string): boolean {
    if (target.graceIndex !== null) { setError('Select an ordinary beat to enter a note.'); return true; }
    if (key in INPUT_SHIFTS) { pendingShift.current += INPUT_SHIFTS[key]; setMessage(`Next note ${pendingShift.current > 0 ? 'up' : 'down'} ${Math.abs(pendingShift.current)} semitone${Math.abs(pendingShift.current) === 1 ? '' : 's'}.`); return true; }
    if (key === 'r') {
      if (target.kind === 'note') requestRemoval(target, 'rest');
      else navigateInspector({ beat: target.beat + 1 });
      return true;
    }
    if (target.kind === 'note') { setError('This beat already has a note. Select an empty beat to enter another note.'); return true; }
    const fifths = preview ? inspectMusicXmlKey(preview.source, target.measure - 1).effective : 0;
    const natural = nearestPitch(key, fifths, lastInputPitch.current ?? selectedDetails?.pitchValue ?? 67);
    const pitch = natural + pendingShift.current;
    pendingShift.current = 0;
    const found = staffSuggestion(pitch, preview, score);
    if (!found) { setError(`No string plays ${midiName(pitch)}.`); return true; }
    lastInputPitch.current = pitch;
    const wanted = inputDuration.current;
    // An unknown current duration is left to the edit itself, which does nothing when they match.
    const differs = wanted !== null && !selectedTupletLocked && (!selectedRhythm || selectedRhythm.denominator === null
      || selectedRhythm.denominator !== wanted.denominator || (selectedRhythm.dots === 1) !== wanted.dots);
    if (wanted && differs) enterWithDuration({ ...target, string: found.string }, found.fret, wanted);
    else updateSelectionFret({ ...target, string: found.string }, found.fret);
    navigateInspector({ beat: target.beat + 1 });
    return true;
  }
  // A notation-entry duration and note are applied to the empty beat as one undo step.
  // When the duration does not fit (it would pass the barline), the note keeps the beat's own.
  function enterWithDuration(target: ScoreSelection, fret: number, wanted: { denominator: DurationDenominator; dots: boolean }) {
    const position = { measure: target.measure - 1, beat: target.beat - 1, voice: target.voice - 1 };
    changeNotation(target, base => {
      let source = base.source;
      let rendered = base.score;
      try {
        const resized = changeMusicXmlDuration(base.source, base.score, position, wanted.denominator, wanted.dots);
        rendered = readMusicXml(resized, base.filename, base.sourceFormat,
          base.sourceIdentity ? { source: base.source, map: base.sourceIdentity, carries: structuralCarries(base, target) } : undefined).score;
        source = resized;
      } catch { /* the beat keeps its own duration */ }
      return addMusicXmlNote(source, rendered, { ...position, string: target.string!, fret });
    }, `Enter a note at measure ${target.measure} beat ${target.beat}`, 'Note entered.');
  }
  // On the Music Notation surface, digits 1–7 pick duration and . toggles the dot.
  function setInputDuration(key: string): boolean {
    // A locked tuplet always has a reason: its supplied reason or the shared default below.
    if (selectedTupletLocked) { setError(tupletReason!); return true; }
    if (key !== '.') inputDuration.current = { denominator: INPUT_DURATIONS[key], dots: false };
    if (!selectedRhythm || selectedRhythm.denominator === null) return true;
    const dotted = key === '.' ? selectedRhythm.dots !== 1 : false;
    const denominator = key === '.' ? selectedRhythm.denominator : INPUT_DURATIONS[key];
    inputDuration.current = { denominator, dots: dotted };
    changeSelectedDuration(denominator, dotted);
    return true;
  }
  function handleFretKey(target: ScoreSelection, key: string): boolean {
    if (editingSurface === 'notation') {
      if (INPUT_DURATIONS[key] || key === '.') return setInputDuration(key);
      if (/^[a-z+\-',]$/.test(key)) return /^([a-gr]|[+\-',])$/.test(key) ? enterLetter(target, key) : false;
    }
    if (editingSurface === 'tab' && /^[0-9]$/.test(key)) {
      if (target.string === null) return false;
      const now = Date.now();
      const position = positionKey(target);
      const session = typing.current;
      const continuing = session !== null && session.key === position && session.text.length === 1
        && now - session.at < 1200 && Number(session.text + key) <= 36;
      const text = continuing ? session.text + key : key;
      const group = continuing ? session.group : `type-fret:${position}:${now}`;
      typing.current = { key: position, text, at: now, group };
      setTypedFret({ key: position, text });
      window.clearTimeout(typingTimer.current);
      typingTimer.current = window.setTimeout(() => { typing.current = null; setTypedFret(null); }, 1200);
      setFretEdit(null);
      setError('');
      updateSelectionFret(target, Number(text), group);
      return true;
    }
    if (key === 'Backspace') {
      const session = typing.current;
      if (!session || session.key !== positionKey(target) || session.text.length < 2) return false;
      const text = session.text.slice(0, 1);
      typing.current = { ...session, text, at: Date.now() };
      setTypedFret({ key: session.key, text });
      updateSelectionFret(target, Number(text), session.group);
      return true;
    }
    if (key === 'Enter' || key === 'Escape' || key === 'Tab') {
      const active = typing.current !== null;
      endTyping();
      return key === 'Enter' && active;
    }
    return false;
  }
  function remember(after: Snapshot, description: string, group?: string) {
    setHistory(current => record(current, { before: { document: currentDocument, selection, sourceIdentity: preview?.sourceIdentity }, after, description, group }));
    setDirty(documentKey(after.document) !== savedBaseline.current);
    setFretEdit(null);
  }
  // The newest revision that the notation actually rendered. A revision that
  // fails to render is undone so the draft, playback and exports stay usable.
  const lastRenderedKey = useRef<string | null>(null);
  function handleRenderResult(result: { ok: true } | { ok: false; message: string }) {
    const key = documentKey(currentDocumentRef.current);
    if (result.ok) { lastRenderedKey.current = key; return; }
    // Render failures are reported through the document-level error channel
    // below, which may replace the raw renderer message with an undo notice.
    setPlayerErrorToast('');
    if (lastRenderedKey.current !== null && key !== lastRenderedKey.current && history.undo.length) {
      const description = history.undo.at(-1)!.description;
      moveHistory('undo');
      setMessage('');
      setError(`“${description}” could not be displayed, so it was undone: ${result.message}`);
      return;
    }
    setError(result.message);
  }
  function moveHistory(direction: 'undo' | 'redo') {
    const result = travel(history, direction);
    if (!result) return;
    try {
      const document = result.snapshot.document;
      // Parse before publishing; a failed restoration keeps the current draft.
      const restored = isImportedScoreDocument(document) ? readImportedDocument(document, result.snapshot.sourceIdentity) : null;
      // The view stays: the surface, and the selection (which the editor moves to the nearest
      // position if the restored score no longer has it). The history's own selection is not restored.
      restoredSurface.current = editingSurface;
      setPreview(restored);
      if (!isImportedScoreDocument(document)) setScore(document);
      else setWarnings(document.warnings);
      setPendingRemoval(null);
      setPendingTie(null);
      setHistory(result.history);
      setHistoryRevision(value => value + 1);
      setFretEdit(null);
      setDirty(documentKey(document) !== savedBaseline.current);
      setError(''); setMessage(result.description);
      documentRefocus();
    } catch (error) { setError((error as Error).message); }
  }
  function openFretDialog(opener: HTMLElement) {
    fretDialogOpener.current = opener;
    setError('');
    setFretDialogOpen(true);
  }
  function applyFretDialog() {
    if (!selection || !/^\d+$/.test(fretDraft)) { setError('Enter a whole-number fret from 0 to 36.'); return; }
    const fret = Number(fretDraft);
    if (fret > 36) { setError('Frets must be whole numbers from 0 to 36.'); return; }
    if (fret === selection.fret || updateSelectionFret(selection, fret)) {
      setError('');
      setFretDialogOpen(false);
    }
  }
  function documentRefocus() { queryShown<HTMLElement>('[data-testid="notation"]')?.focus({ preventScroll: true }); }
  // Ctrl/Cmd+C, X and V act on the editing range and Playtab's measure
  // clipboard; without a range they leave the browser's own behaviour alone.
  useEditorShortcuts(editMode && showing, {
    save: () => { void saveCurrent(); },
    history: moveHistory,
    clipboard: key => {
      const active = document.activeElement;
      const opener = (active instanceof HTMLElement && active !== document.body ? active : queryShown<HTMLElement>('[data-testid="notation"]')) ?? document.body;
      if (key === 'c') { if (!passage) return false; copyPassage(); return true; }
      if (key === 'x') { if (!passage) return false; openCutDialog(opener); return true; }
      if (!clipboard || !selection) return false;
      openPasteDialog(opener);
      return true;
    },
  });
  function updateSelectedScore(selectionToEdit: ScoreSelection, editNative: (notes: { string: number; fret: number }[]) => void, editImported: undefined | ((note: ReturnType<typeof musicXmlEditorState>['notes'][number]) => void), afterSelection: ScoreSelection, description: string, group?: string, movedToString?: number) {
    if (preview) {
      try {
        if (selectionToEdit.kind === 'note' && selectionToEdit.noteId !== null && !selectionToEdit.sourceId) {
          setError('This rendered note has no unique source identity. Its original MusicXML is preserved; select another note to edit.');
          return false;
        }
        const state = musicXmlEditorState(preview.source, preview.score, preview.sourceIdentity);
        const note = selectionToEdit.sourceId
          ? state.notes.find(candidate => candidate.sourceIdentity?.id === selectionToEdit.sourceId)
          : state.notes.find(candidate => candidate.measure === selectionToEdit.measure - 1 && candidate.beat === selectionToEdit.beat - 1
            && candidate.voice === selectionToEdit.voice - 1 && candidate.string === selectionToEdit.string);
        if (!note) {
          setError(selectionToEdit.sourceId ? 'The selected source note is no longer available. Select it again before editing.' : 'This imported position has no source note to edit yet.');
          return false;
        }
        editImported?.(note);
        const nextSource = applyMusicXmlEdits(preview.source, state, [note.index]);
        const carries: IdentityCarry[] = note.sourceIdentity?.address && preview.sourceIdentity
          ? [...structuralCarries(preview, selectionToEdit), { id: note.sourceIdentity.id, address: movedToString === undefined
            ? note.sourceIdentity.address
            : `${note.sourceIdentity.address.slice(0, note.sourceIdentity.address.lastIndexOf(':') + 1)}${movedToString}` }]
          : [];
        const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview.filename, preview.sourceFormat,
          preview.sourceIdentity ? { source: preview.source, map: preview.sourceIdentity, carries } : undefined), preview.score.title);
        if (note.sourceIdentity) {
          afterSelection.sourceId = note.sourceIdentity.id;
          const location = nextPreview.sourceLocationById?.get(note.sourceIdentity.id);
          if (location) Object.assign(afterSelection, location);
        }
        refreshStructuralSelection(afterSelection, nextPreview);
        remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: afterSelection, sourceIdentity: nextPreview.sourceIdentity }, description, group);
        setPreview(nextPreview);
        setError('');
        return true;
      } catch (error) {
        setError((error as Error).message);
        return false;
      }
    }
    const measureIndex = selectionToEdit.measure - 1;
    const beatIndex = selectionToEdit.beat - 1;
    const measure = score.measures[measureIndex];
    if (!measure?.beats[beatIndex]) return false;
    const next = {
      ...score,
      measures: score.measures.map((currentMeasure, currentMeasureIndex) => currentMeasureIndex === measureIndex ? {
        ...currentMeasure,
        beats: currentMeasure.beats.map((currentBeat, currentBeatIndex) => currentBeatIndex === beatIndex ? { ...currentBeat, notes: currentBeat.notes.map(note => ({ ...note })) } : currentBeat),
      } : currentMeasure),
    };
    const nextBeat = next.measures[measureIndex].beats[beatIndex];
    editNative(nextBeat.notes);
    try { validateScore(next); } catch (error) { setError((error as Error).message); return false; }
    setScore(next);
    remember({ document: next, selection: afterSelection }, description, group);
    setError('');
    return true;
  }
  // A piano key enters its pitch at the selected beat, on the selected string
  // when that can sound it, otherwise on the string needing the lowest fret.
  function enterPitch(pitch: number) {
    // The keyboard disables a key with no placement, so a key that is pressed has one.
    const placement = placementFor(pitch, entryTuning, entryNeck, selection?.string ?? null, entryNut)!;
    enterPosition(placement.string, placement.fret);
  }
  // A string and fret, from the fingerboard or a piano key's placement: sounds
  // the note, then enters it at the selected beat.
  function enterPosition(string: number, fret: number) {
    playerControls.current?.playPitch(writtenFretPitch(entryTuning, string, fret, entryNeck, entryNut));
    if (!selection) { setError('Select a beat to enter a note.'); return; }
    const sameString = selection.string === string;
    updateSelectionFret({ ...selection, string, kind: sameString && selection.kind === 'note' ? 'note' : 'empty',
      noteId: sameString ? selection.noteId : null, fret: sameString ? selection.fret : null }, fret);
  }
  // One entry panel at a time: choosing the open one closes it.
  function toggleEntryPanel(panel: 'piano' | 'fingerboard') { setEntryPanel(current => current === panel ? null : panel); }
  // Returns whether the fret was changed.
  function updateSelectionFret(selectionToEdit: ScoreSelection, fret: number, group?: string): boolean {
    if (!Number.isInteger(fret) || fret < 0 || fret > 36) {
      setError('Frets must be whole numbers from 0 to 36.');
      return false;
    }
    if (selectionToEdit.kind === 'note' && selectionToEdit.fret === fret) return false;
    const after: ScoreSelection = { ...selectionToEdit, kind: 'note', noteId: null, fret };
    if (!preview && fret > 22) {
      try {
        validateScore(score);
        const filename = `${score.title.slice(0, 148)}.musicxml`;
        const promoted = withPreviewTitle(readMusicXml(promoteNativeScore(score), filename), score.title);
        let nextSource: string;
        if (selectionToEdit.kind === 'note') {
          const state = musicXmlEditorState(promoted.source, promoted.score, promoted.sourceIdentity);
          const note = state.notes.find(candidate => candidate.measure === selectionToEdit.measure - 1 && candidate.beat === selectionToEdit.beat - 1 && candidate.string === selectionToEdit.string);
          if (!note) throw new Error('The selected note could not be matched after promotion.');
          note.fret = fret;
          nextSource = applyMusicXmlEdits(promoted.source, state, [note.index]);
        } else nextSource = addMusicXmlNote(promoted.source, promoted.score, {
          // Every caller passes a selection with a string (see the Fret field's disabled check and the callers' guards).
          measure: selectionToEdit.measure - 1, beat: selectionToEdit.beat - 1,
          voice: selectionToEdit.voice - 1, string: selectionToEdit.string!, fret,
        });
        const nextPreview = withPreviewTitle(readMusicXml(nextSource, filename, 'musicxml',
          promoted.sourceIdentity ? { source: promoted.source, map: promoted.sourceIdentity } : undefined), score.title);
        after.sourceId = nextPreview.sourceIdByLocation?.get(`${after.measure}:${after.beat}:${after.voice}:${after.string}:${fret}`);
        refreshStructuralSelection(after, nextPreview);
        remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, `Promote score and change fret to ${fret}`);
        setPreview(nextPreview); setSelection(after); setError('');
        return true;
      } catch (error) { setError((error as Error).message); return false; }
    }
    if (preview && selectionToEdit.kind !== 'note') {
      try {
        const nextSource = addMusicXmlNote(preview.source, preview.score, {
          measure: selectionToEdit.measure - 1, beat: selectionToEdit.beat - 1,
          voice: selectionToEdit.voice - 1, string: selectionToEdit.string!, fret,
        });
        const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview.filename, preview.sourceFormat,
          preview.sourceIdentity ? { source: preview.source, map: preview.sourceIdentity,
            carries: structuralCarries(preview, selectionToEdit) } : undefined), preview.score.title);
        after.sourceId = nextPreview.sourceIdByLocation?.get(`${after.measure}:${after.beat}:${after.voice}:${after.string}:${fret}`);
        refreshStructuralSelection(after, nextPreview);
        remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, `Add fret ${fret}`, group);
        setPreview(nextPreview);
        setSelection(after);
        setError('');
        return true;
      } catch (error) { setError((error as Error).message); return false; }
    }
    if (!updateSelectedScore(selectionToEdit, notes => {
      const existing = notes.find(note => note.string === selectionToEdit.string);
      if (existing) existing.fret = fret;
      else notes.push({ string: selectionToEdit.string!, fret });
      notes.sort((left, right) => left.string - right.string);
    }, note => { note.fret = fret; }, after, `Change fret to ${fret}`, group)) return false;
    setSelection(after);
    return true;
  }
  // Another part becomes the one edited (from the parts list, a click on
  // one of its notes, or Alt+Up/Down); the selection moves into it at the
  // same place, and the change can be undone. From viewing, it opens the
  // editor.
  function editPart(trackIndex: number, at?: ScoreSelection | null) {
    if (!preview?.partIds?.[trackIndex]) return;
    if (pendingFretRef.current && !commitPendingFret()) return;
    try {
      if (trackIndex > 0) {
        const nextSource = setEditedPart(preview.source, preview.partIds[trackIndex]);
        const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview.filename, preview.sourceFormat), preview.score.title);
        const voice = Math.min(at?.voice ?? 1, tabStaffOf(nextPreview.score.tracks[0])?.bars[(at?.measure ?? 1) - 1]?.voices.length ?? 1);
        const after = at ? selectionAtPosition({ ...at, track: 1, staff: 1, voice }, score, nextPreview, {}) : null;
        remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity },
          `Edit ${nextPreview.score.tracks[0]?.name.replaceAll('\u00a0', ' ') || 'another part'}`);
        setSelection(after);
        setPassage(null);
        setPreview(nextPreview);
        setMessage(`Editing ${nextPreview.score.tracks[0]?.name.replaceAll('\u00a0', ' ') || 'another part'}.`);
      }
      setError('');
      if (!editMode) toggleEditMode();
    } catch (error) { setError((error as Error).message); }
  }
  // A part's name or sound changes in the file; no note moves, and the
  // change can be undone.
  function changePart(trackIndex: number, change: PartChange) {
    const partId = preview?.partIds?.[trackIndex];
    if (!preview || !partId) return false;
    try {
      const nextSource = setPartInstrument(preview.source, partId, change);
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview.filename, preview.sourceFormat,
        preview.sourceIdentity ? { source: preview.source, map: preview.sourceIdentity } : undefined), preview.score.title);
      const partName = change.name?.trim() || preview.score.tracks[trackIndex]?.name || 'part';
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection, sourceIdentity: nextPreview.sourceIdentity },
        change.program !== undefined ? `Change the sound of ${partName}` : `Rename ${partName}`);
      setPreview(nextPreview);
      setError('');
      return true;
    } catch (error) { setError((error as Error).message); return false; }
  }
  const changeSelectedDuration = whenSelected((selection, denominator: DurationDenominator, dotted: boolean) => {
    if (pendingFret) { setError('Apply the pending fret before changing this beat.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const nextSource = changeMusicXmlDuration(base.source, base.score,
        { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 }, denominator, dotted);
      if (nextSource === base.source && preview) return;
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity,
          carries: structuralCarries(base, selection) } : undefined), base.score.title);
      const after = selectionAtPosition(selection, score, nextPreview, {});
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, `${dotted ? 'Dotted ' : ''}${denominator === 1 ? 'whole' : `1/${denominator}`} duration`);
      setPreview(nextPreview); setSelection(after); setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  const changeSelectedTriplet = whenSelected((selection, remove: boolean, size: TupletSize = 3) => {
    if (pendingFret) { setError('Apply the pending fret before changing this beat.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const position = { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 };
      const nextSource = remove ? removeMusicXmlTriplet(base.source, base.score, position)
        : size === 3 ? createMusicXmlTriplet(base.source, base.score, position) : createMusicXmlTuplet(base.source, base.score, position, size);
      const firstBeat = remove ? inspectMusicXmlTriplet(base.source, position).start ?? position.beat : position.beat;
      const beatId = base.sourceBeatIdByAddress?.get(`${position.measure}:${selection.voice}:${firstBeat}`)
        ?? (firstBeat === position.beat ? selection.sourceBeatId : undefined);
      const carries: IdentityCarry[] = [...structuralCarries(base, selection, false),
        ...(beatId ? [{ kind: 'beat' as const, id: beatId, address: `${position.measure}:${selection.voice}:${firstBeat}` }] : [])];
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity, carries } : undefined), base.score.title);
      const after = selectionAtPosition(selection, score, nextPreview, { beat: firstBeat + 1 });
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, remove ? 'Remove tuplet' : `Create ${tupletName(size)}`);
      setPreview(nextPreview); setSelection(after); setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  const openInsertBeat = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before inserting a beat.'); return; }
    insertOpener.current = opener;
    setError('');
    setInsertOpen(true);
  });
  const confirmInsertBeat = whenSelected((selection, insertDraft: InsertBeatDraft) => {
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const position = { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 };
      const nextSource = insertMusicXmlBeat(base.source, base.score, { ...position, ...insertDraft });
      const beatId = selection.sourceBeatId ?? base.sourceBeatIdByAddress?.get(`${position.measure}:${selection.voice}:${position.beat}`);
      const carries: IdentityCarry[] = [
        ...structuralCarries(base, selection, false),
        ...(beatId ? [{ kind: 'beat' as const, id: beatId,
          address: `${position.measure}:${selection.voice}:${position.beat + (insertDraft.placement === 'before' ? 1 : 0)}` }] : []),
      ];
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity, carries } : undefined), base.score.title);
      const insertedBeat = selection.beat + (insertDraft.placement === 'after' ? 1 : 0);
      const after = selectionAtPosition(selection, score, nextPreview, { beat: insertedBeat,
        string: insertDraft.kind === 'note' ? insertDraft.string! : selection.string });
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, `Insert ${insertDraft.kind} ${insertDraft.placement} beat`);
      setPreview(nextPreview); setSelection(after); setInsertOpen(false); setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  const insertSelectedMeasure = whenSelected((selection, placement: 'before' | 'after') => {
    if (pendingFret) { setError('Apply the pending fret before inserting a measure.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const selectedIndex = selection.measure - 1;
      const nextSource = insertMusicXmlMeasure(base.source, base.score, selectedIndex, placement);
      const carries = shiftedMeasureCarries(base, selectedIndex + (placement === 'after' ? 1 : 0));
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity, carries } : undefined), base.score.title);
      const insertedMeasure = selectedIndex + (placement === 'after' ? 2 : 1);
      const after = selectionAtPosition(selection, score, nextPreview,
        { measure: insertedMeasure, beat: 1 });
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, `Insert measure ${placement} selected`);
      setPreview(nextPreview); setSelection(after);
      if (passage) { setPassage(null); setMessage('Playback selection cleared after inserting a measure.'); }
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  const confirmSelectedFret = whenSelected((selection) => {
    try {
      const nextSource = confirmMusicXmlFret(preview!.source, preview!.score, selection.noteId!);
      commitText(preview!, selection, nextSource, `Confirm fret at measure ${selection.measure}, beat ${selection.beat}`, `Fret ${selection.fret} confirmed.`);
    } catch (failure) { setError((failure as Error).message); }
  });
  const toggleSecondVoice = whenSelected((selection) => {
    if (pendingFret) { setError('Apply the pending fret before changing voices.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const index = selection.measure - 1;
      const voices = measureTabVoices(base.source, index);
      const adding = voices.length < 2;
      const added = adding ? addMusicXmlVoice(base.source, base.score, index) : null;
      const nextSource = added ? added.source : removeMusicXmlVoice(base.source, base.score, index);
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      // Removing is only chosen when the dense voice list has at least two members.
      const after = selectionAtPosition(selection, score, nextPreview, { measure: selection.measure, beat: 1,
        voice: Number(added ? added.voice : voices[0]) });
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity },
        adding ? `Add second voice to measure ${selection.measure}` : `Remove second voice from measure ${selection.measure}`);
      setPreview(nextPreview); setSelection(after); setError('');
      setMessage(adding ? `Measure ${selection.measure} has a second voice; its rests are selected.` : `Removed the second voice from measure ${selection.measure}.`);
    } catch (failure) { setError((failure as Error).message); }
  });
  const previewDuplicateMeasure = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before duplicating a measure.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const measureIndex = selection.measure - 1;
      const candidate = duplicateMusicXmlMeasure(base.source, base.score, measureIndex);
      const parsed = readSourceDocument(base.source);
      const part = Array.from(parsed.getElementsByTagName('*')).find(element => element.localName === 'part');
      const measure = part && Array.from(part.children).filter(element => element.localName === 'measure')[measureIndex];
      const notes = measure ? Array.from(measure.children).filter(element => element.localName === 'note') : [];
      duplicateOpener.current = opener;
      setPendingDuplication({ originalKey: documentKey(currentDocument), base, source: candidate.source,
        measureIndex, excluded: candidate.excluded,
        noteCount: notes.filter(note => !Array.from(note.children).some(element => element.localName === 'rest')).length,
        restCount: notes.filter(note => Array.from(note.children).some(element => element.localName === 'rest')).length });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function confirmDuplicateMeasure() {
    if (pendingDuplication!.originalKey !== documentKey(currentDocument)) {
      setPendingDuplication(null); setError('The score changed since this duplication preview. Open it again.'); return;
    }
    try {
      const { base, source: nextSource, measureIndex } = pendingDuplication!;
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity,
          carries: shiftedMeasureCarries(base, measureIndex + 1) } : undefined), base.score.title);
      const after = selectionAtPosition(selection!, score, nextPreview, { measure: measureIndex + 2, beat: 1 });
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, `Duplicate measure ${measureIndex + 1}`);
      setPreview(nextPreview); setSelection(after); setPendingDuplication(null);
      if (passage) { setPassage(null); setMessage('Playback selection cleared after duplicating a measure.'); }
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  const previewDeleteMeasure = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before deleting a measure.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const measureIndex = selection.measure - 1;
      const candidate = deleteMusicXmlMeasure(base.source, base.score, measureIndex);
      deleteMeasureOpener.current = opener;
      setPendingMeasureDeletion({ originalKey: documentKey(currentDocument), base, source: candidate.source,
        measureIndex, noteCount: candidate.noteCount, restCount: candidate.restCount, labelCount: candidate.labelCount });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function confirmDeleteMeasure() {
    if (pendingMeasureDeletion!.originalKey !== documentKey(currentDocument)) {
      setPendingMeasureDeletion(null); setError('The score changed since this deletion preview. Open it again.'); return;
    }
    try {
      const { base, source: nextSource, measureIndex } = pendingMeasureDeletion!;
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity,
          carries: deletedMeasureCarries(base, measureIndex) } : undefined), base.score.title);
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: null,
        sourceIdentity: nextPreview.sourceIdentity }, `Delete measure ${measureIndex + 1}`);
      setPreview(nextPreview); setSelection(null); setPendingMeasureDeletion(null);
      if (passage) {
        const endpointsDeleted = [passage.start, passage.end].some(endpoint => endpoint.measure === measureIndex + 1);
        if (endpointsDeleted) setPassage(null);
        else setPassage({ start: selectionAtPosition(passage.start, score, nextPreview,
          { measure: passage.start.measure > measureIndex + 1 ? passage.start.measure - 1 : passage.start.measure }),
        end: selectionAtPosition(passage.end, score, nextPreview,
          { measure: passage.end.measure > measureIndex + 1 ? passage.end.measure - 1 : passage.end.measure }) });
        setMessage(endpointsDeleted ? 'Playback selection cleared because it touched the deleted measure.'
          : 'Measure deleted. Playback selection moved with surviving measures.');
      } else setMessage('Measure deleted. Edit selection cleared.');
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  const openMeterDialog = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before changing the time signature.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const measureIndex = selection.measure - 1;
      const master = base.score.masterBars[measureIndex];
      if (!master) throw new Error('The selected measure cannot be identified safely.');
      meterOpener.current = opener;
      setMeterTarget({ originalKey: documentKey(currentDocument), base, measureIndex });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function confirmMeterChange(candidate: MeterCandidate): string | null {
    if (meterTarget!.originalKey !== documentKey(currentDocument)) {
      setMeterTarget(null); setError('The score changed since this meter preview. Open it again.'); return null;
    }
    try {
      const { base } = meterTarget!;
      const nextPreview = withPreviewTitle(readMusicXml(candidate.source, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: null,
        sourceIdentity: nextPreview.sourceIdentity }, `Change time signature in measures ${candidate.firstMeasure}–${candidate.lastMeasure}`);
      setPreview(nextPreview); setSelection(null); setMeterTarget(null); setPassage(null);
      setMessage(`Time signature changed in measures ${candidate.firstMeasure}–${candidate.lastMeasure}. Edit and playback selections cleared.`);
      setError('');
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  const openRepeatDialog = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before editing repeats.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      repeatOpener.current = opener;
      setRepeatTarget({ originalKey: documentKey(currentDocument), base, measure: selection.measure }); setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function commitRepeatChange(target: RepeatTarget, candidate: string, description: string, status: string): string | null {
    if (target.originalKey !== documentKey(currentDocument)) {
      setRepeatTarget(null); setRepeatRemoval(null);
      setError('The score changed since this repeat preview. Open it again.'); return null;
    }
    try {
      const { base } = target;
      const nextPreview = withPreviewTitle(readMusicXml(candidate, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection,
        sourceIdentity: nextPreview.sourceIdentity }, description);
      setPreview(nextPreview); setRepeatTarget(null); setRepeatRemoval(null); setError(''); setMessage(status);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  // RepeatDialog only mounts these synchronous actions while their target exists.
  function confirmRepeat(candidate: string, repeatDraft: RepeatDraft): string | null {
    return commitRepeatChange(repeatTarget!, candidate,
      `Repeat measures ${repeatDraft.start}–${repeatDraft.end} ×${repeatDraft.count}`,
      `Repeat added: measures ${repeatDraft.start}–${repeatDraft.end}, ${repeatDraft.count} plays.`);
  }
  function addRepeatEndings(candidate: string, region: RepeatRegion): string | null {
    return commitRepeatChange(repeatTarget!, candidate,
      `Add endings to measures ${region.start + 1}–${region.end + 1}`,
      `First and second endings added to measures ${region.start + 1}–${region.end + 1}.`);
  }
  function previewRepeatRemoval(region: RepeatRegion): string | null {
    try {
      const endings = inspectMusicXmlRepeatEndings(repeatTarget!.base.source, region.start, region.end);
      removeMusicXmlRepeat(repeatTarget!.base.source, repeatTarget!.base.score, region.start, region.end);
      setRepeatRemoval({ ...repeatTarget!, region, endings }); setRepeatTarget(null); setRepeatRemovalError('');
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  function confirmRepeatRemoval() {
    try {
      const { region, base } = repeatRemoval!;
      const candidate = removeMusicXmlRepeat(base.source, base.score, region.start, region.end);
      setRepeatRemovalError(commitRepeatChange(repeatRemoval!, candidate, `Remove repeat measures ${region.start + 1}–${region.end + 1}`,
        `Repeat in measures ${region.start + 1}–${region.end + 1} removed with its dependent endings.`) ?? '');
    } catch (failure) { setRepeatRemovalError((failure as Error).message); }
  }
  function openGraceDialog(opener: HTMLElement) {
    if (!selection || selection.kind !== 'note' || selection.string === null || selection.fret === null) {
      setError('Select a note to add or edit its grace group.'); return;
    }
    if (pendingFret) { setError('Apply the pending fret before editing grace notes.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const position = { measure: selection.measure - 1, beat: selection.beat - 1, voice: selection.voice - 1 };
      // A selected grace note opens the group it belongs to; an ordinary note
      // opens its existing group (before first), or a new one before it.
      const selected = selection.graceIndex !== null ? graceBeatPlacement(base.source, base.score, position) ?? 'before' : null;
      const opened = inspectMusicXmlGraceGroup(base.source, base.score, position, selected ?? 'before');
      const main = { ...position, beat: opened.destination };
      const side = (placement: GracePlacement): GraceSide => {
        try {
          const info = placement === (selected ?? 'before') ? opened : inspectMusicXmlGraceGroup(base.source, base.score, main, placement);
          const existing = info.graceBeats.length > 0;
          return { existing, first: info.first ?? info.destination - info.graceBeats.length, readOnly: info.readOnly, connections: info.connections,
            initialBeats: existing ? info.graceBeats : [{ denominator: 16, notes: [{ string: selection.string!, fret: selection.fret!, transition: 'none' }] }] };
        } catch (failure) { return { unavailable: (failure as Error).message }; }
      };
      const sides = { before: side('before'), after: side('after') };
      const has = (placement: GracePlacement) => { const item = sides[placement]; return !('unavailable' in item) && item.existing; };
      const placement: GracePlacement = selected ?? (!has('before') && has('after') ? 'after' : 'before');
      graceOpener.current = opener;
      setGraceTarget({ originalKey: documentKey(currentDocument), base, selection, destination: opened.destination, placement, sides });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  function commitGraceSource(candidate: string, description: string, message: string, beatNumber: number, string: number | null): string | null {
    if (graceTarget!.originalKey !== documentKey(currentDocument)) {
      setGraceTarget(null); setError('The score changed since this grace preview. Open it again.'); return null;
    }
    try {
      const { base, selection: opened } = graceTarget!;
      const nextPreview = withPreviewTitle(readMusicXml(candidate, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      const after = selectionAtPosition(opened, score, nextPreview, { beat: beatNumber, string });
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, description);
      setPreview(nextPreview); setSelection(after); setGraceTarget(null); setError(''); setMessage(message);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  function confirmGrace(candidate: string, graceBeats: GraceBeatSpec[], placement: GracePlacement): string | null {
    const { selection: opened } = graceTarget!;
    // The dialog shows no Apply button for a side that is unavailable.
    const { first, existing } = graceTarget!.sides[placement] as Exclude<GraceSide, { unavailable: string }>;
    const where = placement === 'after' ? 'after' : 'before';
    return commitGraceSource(candidate, `${existing ? 'Edit' : 'Add'} grace group ${placement === 'after' ? 'after a beat ' : ''}in measure ${opened.measure}`,
      existing ? 'Grace group updated.' : `Grace group added ${where} the selected beat.`, first + 1, graceBeats[0].notes[0].string);
  }
  function removeGraceGroup(placement: GracePlacement): string | null {
    const { base, selection: opened } = graceTarget!;
    // The dialog shows no Remove button for a side that is unavailable.
    const { first } = graceTarget!.sides[placement] as Exclude<GraceSide, { unavailable: string }>;
    try {
      const removed = removeMusicXmlGraceGroup(base.source, base.score, { measure: opened.measure - 1, beat: graceTarget!.destination, voice: opened.voice - 1 },
        placement);
      return commitGraceSource(removed.source, `Remove grace group in measure ${opened.measure}`, 'Grace group removed.', first + 1, opened.string);
    } catch (failure) { return (failure as Error).message; }
  }

  // Hand annotations and bends are note-local source edits; a native score
  // is promoted first, exactly like other imported-only techniques.
  function changeNoteTechnique(target: ScoreSelection, change: (base: MusicXmlPreview, position: TiePosition) => string,
    description: string, message: string) {
    if (pendingFret) { setError('Apply the pending fret before changing this note’s techniques.'); return false; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const nextSource = change(base, tiePosition(target));
      if (nextSource === base.source && preview) return true;
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      const after = selectionAtPosition(target, score, nextPreview, {});
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, description);
      setPreview(nextPreview); setSelection(after); setError(''); setMessage(message);
      return true;
    } catch (failure) { setError((failure as Error).message); return false; }
  }
  // An edit of the selected beat's notation (marks, dynamics, …), which is
  // not about one fretted note: a native score is promoted first.
  function changeNotation(target: ScoreSelection, change: (base: MusicXmlPreview) => string, description: string, message: string) {
    if (pendingFret) { setError('Apply the pending fret before changing the notation.'); return false; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const nextSource = change(base);
      if (nextSource === base.source && preview) return true;
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      const after = selectionAtPosition(target, score, nextPreview, {});
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, description);
      setPreview(nextPreview); setSelection(after); setError(''); setMessage(message);
      return true;
    } catch (failure) { setError((failure as Error).message); return false; }
  }
  // A notation mark turns on or off for the selected beat, or for every beat
  // of the range the beat is in.
  const toggleMark = whenSelected((selection, mark: MarkId, on: boolean) => {
    const name = MARKS[mark].label;
    const range = withinPassage(passage, selection) ? passage : null;
    changeNotation(selection, base => {
      const positions = range ? passagePositionsAllVoices(base.score, range, selection.voice - 1) : [anchorPosition(selection)];
      return setMusicXmlMarks(base.source, base.score, positions, mark, on);
    }, `${on ? 'Add' : 'Remove'} ${name.toLowerCase()} at measure ${selection.measure}`,
    `${name} ${on ? 'added' : 'removed'}${range ? ' on the range' : ''}.`);
  });
  // The dynamic written at the selected beat (null takes it out).
  const changeDynamic = whenSelected((selection, dynamic: DynamicId | null) => {
    changeNotation(selection, base => setMusicXmlDynamic(base.source, base.score, principalPosition(base, selection), dynamic),
      dynamic ? `Dynamic ${dynamic} at measure ${selection.measure}` : `Remove dynamic at measure ${selection.measure}`,
      dynamic ? `Dynamic ${dynamic} set.` : 'Dynamic removed.');
  });
  // A hairpin over the selected beat, or the range it is in; or the one the
  // beat is under taken out.
  const changeHairpin = whenSelected((selection, kind: HairpinKind, on: boolean) => {
    const range = withinPassage(passage, selection) ? passage : null;
    changeNotation(selection, base => {
      if (!on) return removeMusicXmlHairpin(base.source, base.score, principalPosition(base, selection));
      const positions = range ? passagePositions(base.score, range, selection.voice - 1) : [principalPosition(base, selection)];
      if (!positions.length) throw new Error('Select the notes the hairpin covers.');
      return addMusicXmlHairpin(base.source, base.score, positions[0], positions[positions.length - 1], kind);
    }, `${on ? 'Add' : 'Remove'} ${kind} at measure ${selection.measure}`, `${capitalized(kind)} ${on ? 'added' : 'removed'}.`);
  });
  // The selected measure starts a new system (a new line of the score), or no longer does.
  const changeSystemBreak = whenSelected((selection, on: boolean) => {
    changeNotation(selection, base => setMusicXmlSystemBreak(base.source, selection.measure - 1, on),
      `${on ? 'Start a system' : 'Join the system'} at measure ${selection.measure}`, on ? 'System break added.' : 'System break removed.');
  });
  // The closing barline of the selected measure (or of every measure of the range).
  const changeBarline = whenSelected((selection, style: BarlineStyle) => {
    const first = withinPassage(passage, selection) && passage ? passage.start.measure : selection.measure;
    const last = withinPassage(passage, selection) && passage ? passage.end.measure : selection.measure;
    // The renderer supplies the final barline at the end of the score, so a
    // selected range stops before that non-editable measure (the command is
    // disabled on the final measure, barlineUnavailable, so one is always left).
    const lastEditable = Math.min(last, measureCount - 1);
    const measures = Array.from({ length: lastEditable - first + 1 }, (_, index) => first - 1 + index);
    changeNotation(selection, base => setMusicXmlBarlines(base.source, measures, style),
      `${BARLINE_NAMES[style]} barline at measure ${first}${lastEditable > first ? `–${lastEditable}` : ''}`, `${BARLINE_NAMES[style]} barline set.`);
  });
  // The selected measure (or every measure of the range) written as a "%" repeat of the one before it, or back.
  const changeMeasureRepeat = whenSelected((selection, on: boolean, opener: HTMLElement) => {
    const first = withinPassage(passage, selection) && passage ? passage.start.measure : selection.measure;
    const last = withinPassage(passage, selection) && passage ? passage.end.measure : selection.measure;
    const measures = Array.from({ length: last - first + 1 }, (_, index) => first - 1 + index);
    if (!on) {
      changeNotation(selection, base => setMusicXmlMeasureRepeat(base.source, measures, false),
        `Unrepeat measure ${first}${last > first ? `–${last}` : ''}`, 'Measure repeat removed.');
      return;
    }
    if (pendingFret) { setError('Apply the pending fret before adding a measure repeat.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      measureRepeatChoiceOpener.current = opener;
      setMeasureRepeatChoiceTarget({ originalKey: documentKey(currentDocument), base, measure: selection.measure,
        selection, range: withinPassage(passage, selection) && passage ? { start: first, end: last } : null });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function applyMeasureRepeatChoice(choice: MeasureRepeatChoice): string | null {
    const target = measureRepeatChoiceTarget!;
    if (target.originalKey !== documentKey(currentDocument)) {
      // The dialog closes with its target, so the refusal goes to the error toast as the other stale previews do.
      setMeasureRepeatChoiceTarget(null); setError('The score changed since this repeat choice was opened. Open it again.'); return null;
    }
    try {
      const { base, selection: originalSelection } = target;
      let candidate = base.source;
      let carries: IdentityCarry[] = [];
      let nextMeasure = originalSelection.measure;
      if (choice === 'replace') {
        candidate = setMusicXmlMeasureRepeat(candidate, [target.measure - 1], true);
      } else if (choice === 'after') {
        const selectedIndex = target.measure - 1;
        candidate = insertMusicXmlMeasure(candidate, base.score, selectedIndex, 'after');
        candidate = setMusicXmlMeasureRepeat(candidate, [selectedIndex + 1], true);
        carries = shiftedMeasureCarries(base, selectedIndex + 1);
        nextMeasure = selectedIndex + 2;
      } else {
        // The dialog offers this choice only for a range of at least two measures.
        const { start, end } = target.range!;
        const first = start - 1;
        const last = end - 1;
        let workingScore = base.score;
        for (let originalIndex = first + 1; originalIndex <= last; originalIndex++) {
          const insertAt = originalIndex + (originalIndex - first - 1);
          candidate = insertMusicXmlMeasure(candidate, workingScore, insertAt, 'before');
          candidate = setMusicXmlMeasureRepeat(candidate, [insertAt], true);
          workingScore = readMusicXml(candidate, base.filename, base.sourceFormat).score;
        }
        const shiftedIndex = (index: number) => index + Math.max(0, Math.min(index - first, last - first));
        carries = readdressMeasureCarries(base, shiftedIndex);
        nextMeasure = shiftedIndex(originalSelection.measure - 1) + 1;
      }
      const nextPreview = withPreviewTitle(readMusicXml(candidate, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity, carries } : undefined), base.score.title);
      const after = selectionAtPosition(originalSelection, score, nextPreview, { measure: nextMeasure });
      const description = choice === 'after' ? `Insert repeat after measure ${target.measure}`
        : choice === 'before-range' ? `Insert repeats through measures ${target.range!.start}–${target.range!.end}`
          : `Show measure ${target.measure} as a repeat`;
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, description);
      setPreview(nextPreview); setSelection(after); setMeasureRepeatChoiceTarget(null); setPassage(null);
      setError(''); setMessage('Measure repeat added.');
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  // A tremolo between the selected note and the next (alternating notes), or the pair taken out.
  const changeTwoNoteTremolo = whenSelected((selection, strokes: TwoNoteTremoloStrokes | null) => {
    changeNotation(selection, base => setMusicXmlTwoNoteTremolo(base.source, base.score, anchorPosition(selection), strokes),
      strokes === null ? `Remove two-note tremolo at measure ${selection.measure}` : `Two-note tremolo (${strokes}) at measure ${selection.measure}`,
      strokes === null ? 'Two-note tremolo removed.' : `Two-note tremolo with ${strokes} stroke${strokes === 1 ? '' : 's'} added.`);
  });
  // A trill line (tr and a wavy line) over the selected range, or the one the beat is under taken out.
  const changeTrillLine = whenSelected((selection, on: boolean) => {
    const range = withinPassage(passage, selection) ? passage : null;
    changeNotation(selection, base => {
      if (!on) {
        const extent = trillLineExtent(base.source, base.score, anchorPosition(selection));
        if (!extent.length) throw new Error('This beat is not under a trill line.');
        return setMusicXmlTrillLine(base.source, base.score, extent, false);
      }
      const positions = range ? passagePositions(base.score, range, selection.voice - 1) : [];
      return setMusicXmlTrillLine(base.source, base.score, positions, true);
    }, `${on ? 'Add' : 'Remove'} trill line at measure ${selection.measure}`, `Trill line ${on ? 'added' : 'removed'}.`);
  });
  // A pedal mark over the selected range, or from the selected beat to the end of its measure;
  // or the one the beat is under taken out.
  const changePedal = whenSelected((selection, on: boolean) => {
    const range = withinPassage(passage, selection) ? passage : null;
    changeNotation(selection, base => {
      if (!on) return removeMusicXmlPedal(base.source, base.score, anchorPosition(selection));
      const beats = tabStaffOf(base.score.tracks?.[0])?.bars?.[selection.measure - 1]?.voices?.[selection.voice - 1]?.beats ?? [];
      const toEnd = passagePositions(base.score, { start: selection, end: { ...selection, beat: beats.length } } as never, selection.voice - 1);
      const positions = range ? passagePositions(base.score, range, selection.voice - 1) : toEnd;
      if (positions.length < 2) throw new Error('A pedal mark needs at least two beats: select the range it covers.');
      return addMusicXmlPedal(base.source, base.score, positions[0], positions[positions.length - 1]);
    }, `${on ? 'Add' : 'Remove'} pedal at measure ${selection.measure}`, `Pedal ${on ? 'added' : 'removed'}.`);
  });
  // A slur (from the selected note to the next, or over the range) or a
  // glissando (to the next note), or the one the beat is in taken out.
  const changeSpanner = whenSelected((selection, kind: 'slur' | 'glissando', on: boolean) => {
    // A slur over a selected range covers the range, even from a grace note; the grace slur is for a grace note with no range.
    const range = kind === 'slur' && withinPassage(passage, selection) ? passage : null;
    if (selection.graceIndex !== null && !(on && range)) {
      changeNotation(selection, base => on ? addMusicXmlGraceSlur(base.source, base.score, anchorPosition(selection), kind) : removeMusicXmlGraceSlur(base.source, base.score, anchorPosition(selection), kind),
        `${on ? 'Add' : 'Remove'} grace ${kind} at measure ${selection.measure}`, `${capitalized(kind)} ${on ? 'added' : 'removed'}.`);
      return;
    }
    changeNotation(selection, base => {
      const covered = range ? passagePositionsAllVoices(base.score, range, selection.voice - 1) : [];
      if (!on) {
        if (kind === 'glissando') return removeMusicXmlGlissando(base.source, base.score, anchorPosition(selection));
        return range ? removeMusicXmlSlurRange(base.source, base.score, anchorPosition(selection), covered) : removeMusicXmlSlur(base.source, base.score, anchorPosition(selection));
      }
      if (kind === 'glissando') return addMusicXmlGlissando(base.source, base.score, anchorPosition(selection));
      if (!range) return addMusicXmlSlur(base.source, base.score, anchorPosition(selection), null);
      if (!covered.length) throw new Error('Select the notes the slur covers.');
      return addMusicXmlSlurRange(base.source, base.score, covered);
    }, `${on ? 'Add' : 'Remove'} ${kind} at measure ${selection.measure}`, `${capitalized(kind)} ${on ? 'added' : 'removed'}.`);
  });
  // An octave line over the selected beat or range, or the one the beat is
  // under taken out.
  const changeOttava = whenSelected((selection, kind: OttavaKind, on: boolean) => {
    const range = withinPassage(passage, selection) ? passage : null;
    changeNotation(selection, base => {
      const covered = range ? passagePositionsAllVoices(base.score, range, selection.voice - 1) : [];
      if (!on) return range ? removeMusicXmlOttavaRange(base.source, base.score, principalPosition(base, selection), covered) : removeMusicXmlOttava(base.source, base.score, principalPosition(base, selection));
      if (!range) return addMusicXmlOttava(base.source, base.score, principalPosition(base, selection), principalPosition(base, selection), kind);
      if (!covered.length) throw new Error('Select the notes the octave line covers.');
      return addMusicXmlOttavaRange(base.source, base.score, covered, kind);
    }, `${on ? 'Add' : 'Remove'} ${kind} line at measure ${selection.measure}`, `${kind} line ${on ? 'added' : 'removed'}.`);
  });
  // The beats a pitch command applies to: the range the selection is in, or the selected beat.
  function pitchPositions(base: MusicXmlPreview) {
    return withinPassage(passage, selection!) && passage ? passagePositionsAllVoices(base.score, passage, selection!.voice - 1) : [anchorPosition(selection!)];
  }
  // A segno, coda, To Coda, Fine, D.C. or D.S. on the selected measure.
  const changeNavigation = whenSelected((selection, mark: NavigationMark, on: boolean) => {
    changeNotation(selection, base => setMusicXmlNavigation(base.source, selection.measure - 1, mark, on),
      `${on ? 'Add' : 'Remove'} ${NAVIGATION_NAMES[mark]} at measure ${selection.measure}`, `${NAVIGATION_NAMES[mark]} ${on ? 'added to' : 'removed from'} measure ${selection.measure}.`);
  });
  // A clef or a key signature from the selected measure on.
  const changeClef = whenSelected((selection, clef: ClefId | 'auto') => {
    changeNotation(selection, base => setMusicXmlClef(base.source, selection.measure - 1, clef),
      `${CLEF_NAMES[clef]} at measure ${selection.measure}`, `${CLEF_NAMES[clef]} from measure ${selection.measure}.`);
  });
  const changeKey = whenSelected((selection, fifths: number | null) => {
    changeNotation(selection, base => setMusicXmlKey(base.source, selection.measure - 1, fifths),
      fifths === null ? `Remove key change at measure ${selection.measure}` : `${keyName(fifths)} at measure ${selection.measure}`,
      fifths === null ? 'Key change removed.' : `${keyName(fifths)} from measure ${selection.measure}.`);
  });
  // The stem direction and the notehead shape of the selected notes (or the range's).
  const changeStem = whenSelected((selection, stem: StemDirection) => {
    changeNotation(selection, base => setMusicXmlStems(base.source, base.score, pitchPositions(base), stem),
      `${STEM_NAMES[stem]} at measure ${selection.measure}`, `${STEM_NAMES[stem]} set.`);
  });
  // Moves the selected notes' stem ends (a manual stem length, or a beam's slant by its last beat).
  const changeStemShift = whenSelected((selection, move: StemShiftMove) => {
    const names = { up: 'Stem end raised', down: 'Stem end lowered', longer: 'Stem lengthened', shorter: 'Stem shortened', reset: 'Stem length reset' } as const;
    changeNotation(selection, base => setMusicXmlStemShift(base.source, base.score, pitchPositions(base), move),
      `${names[move]} at measure ${selection.measure}`, `${names[move]}.`);
  });
  // The stem length handle's drag: the stem is set to the shift it ends at, as one edit.
  function changeStemLength(selection: ScoreSelection, shift: number, up: boolean) {
    changeNotation(selection, base => setMusicXmlStemLength(base.source, base.score, pitchPositions(base), shift, up),
      `Stem length set at measure ${selection.measure}`, shift ? 'Stem length set.' : 'Stem length reset.');
  }
  const changeBeam = whenSelected((selection, beam: BeamMode) => {
    changeNotation(selection, base => setMusicXmlBeams(base.source, base.score, pitchPositions(base), beam),
      `${BEAM_NAMES[beam]} at measure ${selection.measure}`, `${BEAM_NAMES[beam]}: done.`);
  });
  // R or L over the selected drum hit's beat (the same hand again takes it off).
  const changeSticking = whenSelected((selection, hand: Sticking) => {
    changeNotation(selection, base => toggleSticking(base.source, base.score, principalPosition(base, selection), hand),
      `Sticking ${hand} at measure ${selection.measure}`, `Sticking ${hand} set.`);
  });
  // The selected drum notes drawn in parentheses (ghost notes), or not.
  const changeGhost = whenSelected((selection, ghost: boolean) => {
    changeNotation(selection, base => setMusicXmlGhost(base.source, base.score, pitchPositions(base), ghost),
      `${ghost ? 'Ghost' : 'Unghost'} note at measure ${selection.measure}`, ghost ? 'Ghost note set.' : 'Ghost note cleared.');
  });
  // The accidental drawn in parentheses (a courtesy accidental), or without.
  const changeCourtesy = whenSelected((selection, courtesy: boolean) => {
    changeNotation(selection, base => setMusicXmlCourtesy(base.source, base.score, pitchPositions(base), courtesy),
      `${courtesy ? 'Parenthesise' : 'Unparenthesise'} accidental at measure ${selection.measure}`, courtesy ? 'Courtesy accidental set.' : 'Parentheses removed.');
  });
  // The selected notes' colour (a MusicXML colour on the note; auto takes it away).
  const changeColor = whenSelected((selection, color: NoteColor) => {
    changeNotation(selection, base => setMusicXmlColors(base.source, base.score, pitchPositions(base), color),
      `${color === 'auto' ? 'Clear' : 'Set'} note colour at measure ${selection.measure}`, color === 'auto' ? 'Colour cleared.' : `Colour ${color} set.`);
  });
  // A cue note is drawn small and stays silent.
  const changeCue = whenSelected((selection, cue: boolean) => {
    changeNotation(selection, base => setMusicXmlCues(base.source, base.score, pitchPositions(base), cue),
      `${cue ? 'Make' : 'Unmake'} cue note at measure ${selection.measure}`, cue ? 'Cue note set.' : 'Cue note cleared.');
  });
  const changeNotehead = whenSelected((selection, shape: Notehead) => {
    changeNotation(selection, base => setMusicXmlNoteheads(base.source, base.score, pitchPositions(base), shape),
      `${NOTEHEAD_NAMES[shape]} at measure ${selection.measure}`, `${NOTEHEAD_NAMES[shape]} set.`);
  });
  // A quarter-tone accidental on the selected notes (or the range's); null takes it away.
  const changeQuarterTone = whenSelected((selection, quarter: QuarterTone | null) => {
    changeNotation(selection, base => setMusicXmlQuarterTone(base.source, base.score, pitchPositions(base), quarter),
      `${quarter === null ? 'Remove' : 'Set'} quarter tone at measure ${selection.measure}`, quarter === null ? 'Quarter tone removed.' : 'Quarter tone set.');
  });
  // How the staff spells the selected notes (or the range's): only the
  // accidental drawn changes, not the sound.
  const changeSpelling = whenSelected((selection, spelling: Spelling) => {
    changeNotation(selection, base => setMusicXmlSpelling(base.source, base.score, pitchPositions(base), spelling),
      `Spell as ${SPELLING_NAMES[spelling].toLowerCase()} at measure ${selection.measure}`, `Spelled as ${SPELLING_NAMES[spelling].toLowerCase()}.`);
  });
  // Moves the selected notes (or the range's) along their strings.
  const movePitch = whenSelected((selection, semitones: number) => {
    if (selection.graceIndex !== null) { setError('Select an ordinary beat to move its notes.'); return; }
    const name = PITCH_MOVES.find(move => move.semitones === semitones)?.label ?? `Move by ${semitones}`;
    changeNotation(selection, base => transposeMusicXmlBeats(base.source, base.score, pitchPositions(base), semitones),
      `${name} at measure ${selection.measure}`, `${name}: done.`);
  });
  // A notehead dragged on the staff: the selected note moves to that pitch.
  // A drum hit dragged on the percussion staff to another drum's line: it moves to the lane
  // that plays that drum, on the same beat, as one undo step.
  function moveDrumHit(target: ScoreSelection, key: number) {
    // The Player reports a drag only when it starts on a hit, so the target is always a note on a lane.
    const found = staffSuggestion(key, preview, score);
    if (!found) { setError('No lane of this drum part plays that drum.'); return; }
    // The same lane plays the other drum at another fret: only the fret changes.
    if (found.string === target.string) {
      if (found.fret !== target.fret && updateSelectionFret({ ...target, noteId: null }, found.fret)) setMessage('Hit moved.');
      return;
    }
    const position = { measure: target.measure - 1, beat: target.beat - 1, voice: target.voice - 1 };
    changeNotation({ ...target, string: found.string, fret: found.fret, noteId: null }, base => {
      const added = addMusicXmlNote(base.source, base.score, { ...position, string: found.string, fret: found.fret });
      const between = readMusicXml(added, base.filename, base.sourceFormat, base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined);
      const removed = removeMusicXmlNotes(added, between.score, { ...position, string: target.string! });
      if (!removed) throw new Error('The hit to move could not be found.');
      if (removed.dependencies.length) throw new Error(`This hit has ${removed.dependencies.join(', ')}; remove that before moving it.`);
      return removed.source;
    }, `Move hit to ${drumName(key)}`, 'Hit moved.');
  }
  function dragNoteToPitch(target: ScoreSelection, pitch: number) {
    if (preview?.score.tracks?.[0]?.playbackInfo?.primaryChannel === 9) { moveDrumHit(target, pitch); return; }
    if (target.kind !== 'note' || !selectedDetails || selectedDetails.pitchValue === null || pitch === selectedDetails.pitchValue) return;
    movePitch(pitch - selectedDetails.pitchValue);
  }
  // Alt+drag a note onto another beat: it is added there (same string and fret) and taken
  // from where it was, as one undo step. A note with a tie or other attachment stays put.
  function moveNoteToBeat(from: ScoreSelection, to: ScoreSelection) {
    if (from.kind !== 'note' || from.string === null || from.fret === null || from.graceIndex !== null || to.graceIndex !== null) return;
    if (to.voice !== from.voice) { setError('A note moves within its voice.'); return; }
    changeNotation(to, base => {
      const added = addMusicXmlNote(base.source, base.score, { measure: to.measure - 1, beat: to.beat - 1, voice: to.voice - 1, string: from.string!, fret: from.fret! });
      const between = readMusicXml(added, base.filename, base.sourceFormat, base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined);
      const removed = removeMusicXmlNotes(added, between.score, { measure: from.measure - 1, beat: from.beat - 1, voice: from.voice - 1, string: from.string! });
      if (!removed) throw new Error('The note to move could not be found.');
      if (removed.dependencies.length) throw new Error(`This note has ${removed.dependencies.join(', ')}; remove that before moving it.`);
      return removed.source;
    }, `Move note to measure ${to.measure} beat ${to.beat}`, 'Note moved.');
  }
  const changeHand = whenSelected((selection, hand: 'picking' | 'fretting', value: PickingHand | FrettingHand) => {
    const label = hand === 'picking' ? 'Picking hand' : 'Fretting hand';
    const shown = value === 'none' ? 'None' : value === 'T' ? 'Thumb' : value === 'R' ? 'Ring (R)' : value === 'P' ? 'Pinky (P)' : value;
    changeNoteTechnique(selection, (base, position) => setMusicXmlHand(base.source, base.score, position, hand, value),
      `${label}: ${shown}`, `${label} set to ${shown}.`);
  });
  const openBendDialog = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before changing this note’s techniques.'); return; }
    bendOpener.current = opener;
    const existing = selectedTechniques ? selectedTechniques.bend : 'none';
    setBendTarget({ originalKey: documentKey(currentDocument), selection, existing, reason: selectedTechniques?.bendReason });
  });
  function applyBend(bend: NoteBend | null) {
    if (bendTarget!.originalKey !== documentKey(currentDocument)) { setBendTarget(null); setError('The score changed since this bend was opened. Open it again.'); return; }
    const shape = bend ? `${bend.shape === 'release' ? 'Bend and release' : 'Bend'} ${BEND_LABELS[bend.amount]}` : '';
    if (changeNoteTechnique(bendTarget!.selection, (base, position) => setMusicXmlBend(base.source, base.score, position, bend),
      bend ? shape : 'Remove bend', bend ? `${shape} applied.` : 'Bend removed.')) setBendTarget(null);
  }
  // Where a dynamic, hairpin or octave line goes: the selected beat, or for a grace note the
  // ordinary note it leads to.
  function principalPosition(base: MusicXmlPreview, target: ScoreSelection) {
    const position = anchorPosition(target);
    if (target.graceIndex === null) return position;
    const principal = principalBeat(base.score, position);
    if (!principal) throw new Error('This grace note has no note after it to place that on.');
    return principal;
  }
  function anchorPosition(target: ScoreSelection) {
    return { measure: target.measure - 1, beat: target.beat - 1, voice: target.voice - 1 };
  }
  const openAnchorDialog = whenSelected((selection, kind: AnchorKind, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before editing text.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      const info = inspectMusicXmlAnchor(base.source, base.score, anchorPosition(selection));
      const items = kind === 'chord' ? info.chords : kind === 'words' ? info.words : info.sections;
      anchorOpener.current = opener;
      setAnchorTarget({ originalKey: documentKey(currentDocument), base, selection, kind, items });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function applyAnchor(anchorChoice: number | 'new', value: ChordSpelling | string | null, placement?: TextPlacement): string | null {
    const { base, selection: target, kind, items } = anchorTarget!;
    if (anchorTarget!.originalKey !== documentKey(currentDocument)) { setAnchorTarget(null); setError('The score changed since this text was opened. Open it again.'); return null; }
    const name = ANCHOR_NAMES[kind].item;
    const remove = value === null;
    const shown = value === null ? items[anchorChoice as number].text : typeof value === 'string' ? value.trim() : chordSpellingName(value);
    const where = kind === 'section' ? `measure ${target.measure}` : `measure ${target.measure}, beat ${target.beat}`;
    try {
      const nextSource = placement === undefined
        ? changeMusicXmlAnchor(base.source, base.score, anchorPosition(target), kind, anchorChoice === 'new' ? null : anchorChoice, value)
        : changeMusicXmlAnchor(base.source, base.score, anchorPosition(target), kind, anchorChoice === 'new' ? null : anchorChoice, value, placement);
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      const after = selectionAtPosition(target, score, nextPreview, {});
      const verb = remove ? 'Remove' : anchorChoice === 'new' ? 'Add' : 'Change';
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity },
        `${verb} ${name} “${shown}” at ${where}`);
      setPreview(nextPreview); setSelection(after); setAnchorTarget(null); setError('');
      setMessage(`${name[0].toUpperCase()}${name.slice(1)} “${shown}” ${remove ? 'removed from' : anchorChoice === 'new' ? 'added at' : 'updated at'} ${where}.`);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  function textBase() {
    return preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
  }
  function commitText(base: MusicXmlPreview, target: ScoreSelection | null, nextSource: string, description: string, message: string) {
    const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
      base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
    const after = target ? selectionAtPosition(target, score, nextPreview, {}) : selection;
    remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, description);
    setPreview(nextPreview); setSelection(after); setError(''); setMessage(message);
  }
  const openLyricDialog = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before editing text.'); return; }
    try {
      const base = textBase();
      const lyrics = inspectMusicXmlLyrics(base.source, base.score, anchorPosition(selection));
      textOpener.current = opener;
      setLyricTarget({ originalKey: documentKey(currentDocument), base, selection, lyrics });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function applyLyric(verse: number, value: { text: string; syllabic: LyricSyllabic; placement: TextPlacement } | null): string | null {
    const { base, selection: target } = lyricTarget!;
    const remove = value === null;
    if (lyricTarget!.originalKey !== documentKey(currentDocument)) { setLyricTarget(null); setError('The score changed since this lyric was opened. Open it again.'); return null; }
    try {
      const nextSource = setMusicXmlLyric(base.source, base.score, anchorPosition(target), verse, value);
      const where = `measure ${target.measure}, beat ${target.beat}`;
      commitText(base, target, nextSource, `${remove ? 'Remove' : 'Set'} verse ${verse} lyric at ${where}`,
        remove ? `Verse ${verse} lyric removed from ${where}.` : `Verse ${verse} lyric “${value.text.trim()}” applied at ${where}.`);
      setLyricTarget(null);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  function openStandaloneDialog(opener: HTMLElement) {
    if (pendingFret) { setError('Apply the pending fret before editing text.'); return; }
    try {
      const base = textBase();
      textOpener.current = opener;
      setStandaloneTarget({ originalKey: documentKey(currentDocument), base });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  function applyStandalone(text: string): string | null {
    const { base } = standaloneTarget!;
    if (standaloneTarget!.originalKey !== documentKey(currentDocument)) { setStandaloneTarget(null); setError('The score changed since this text was opened. Open it again.'); return null; }
    try {
      const nextSource = setMusicXmlStandaloneLyrics(base.source, text);
      if (nextSource === base.source && preview) { setStandaloneTarget(null); return null; }
      const removed = !text.trim();
      commitText(base, null, nextSource, removed ? 'Remove Lyrics & chords text' : 'Edit Lyrics & chords text',
        removed ? 'Lyrics & chords text removed.' : 'Lyrics & chords text updated.');
      setStandaloneTarget(null);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  function openAddPartDialog(opener: HTMLElement) {
    if (pendingFret) { setError('Apply the pending fret before adding a part.'); return; }
    textOpener.current = opener;
    setAddPartOpen(true);
    setError('');
  }
  // A new part of rests; in the editor it becomes the edited part, ready to
  // fill in. One undo step removes it.
  function addPart(part: NewPart): string | null {
    try {
      const base = textBase();
      const added = addMusicXmlPart(base.source, base.score, part);
      const nextSource = editMode ? setEditedPart(added.source, added.partId) : added.source;
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      const name = part.name.replace(/\s+/g, ' ').trim();
      const after = editMode && selection ? selectionAtPosition({ ...selection, voice: 1 }, score, nextPreview, {}) : null;
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, `Add ${name}`);
      setPreview(nextPreview); setSelection(after); setPassage(null); setAddPartOpen(false); setError('');
      setMessage(editMode ? `${name} added. Editing ${name}.` : `${name} added.`);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  // Moving a part changes the order parts are shown, printed and exported in.
  function movePart(trackIndex: number, direction: 'up' | 'down') {
    const partId = preview?.partIds?.[trackIndex];
    if (!preview || !partId) return;
    try {
      const nextSource = moveMusicXmlPart(preview.source, partId, direction);
      if (nextSource === preview.source) return;
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview.filename, preview.sourceFormat,
        preview.sourceIdentity ? { source: preview.source, map: preview.sourceIdentity } : undefined), preview.score.title);
      const name = (preview.score.tracks[trackIndex]?.name ?? 'part').replaceAll('\u00a0', ' ');
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection, sourceIdentity: nextPreview.sourceIdentity }, `Move ${name} ${direction}`);
      setPreview(nextPreview); setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  function requestPartRemoval(trackIndex: number, opener: HTMLElement) {
    const partId = preview?.partIds?.[trackIndex];
    if (!preview || !partId) return;
    if (pendingFret) { setError('Apply the pending fret before removing a part.'); return; }
    textOpener.current = opener;
    setPartRemoval({ index: trackIndex, name: (preview.score.tracks[trackIndex]?.name ?? 'this part').replaceAll('\u00a0', ' '),
      notes: partNoteCount(preview.source, partId), edited: trackIndex === 0 });
  }
  function removePart() {
    const current = preview!;
    const removal = partRemoval!;
    const partId = current.partIds?.[removal.index];
    try {
      const nextSource = removeMusicXmlPart(current.source, partId!);
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, current.filename, current.sourceFormat,
        current.sourceIdentity ? { source: current.source, map: current.sourceIdentity } : undefined), current.score.title);
      const after = removal.edited ? null : selection;
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, `Remove ${removal.name}`);
      setPreview(nextPreview); setSelection(after); if (removal.edited) setPassage(null);
      setMessage(`${removal.name} removed.`); setPartsNotice(`${removal.name} removed.`); setError('');
    } catch (failure) { setError((failure as Error).message); }
    setPartRemoval(null);
  }
  function openSettingsDialog(opener: HTMLElement) {
    if (pendingFret) { setError('Apply the pending fret before changing score settings.'); return; }
    try {
      const base = textBase();
      const info = inspectMusicXmlScoreSettings(base.source, base.score);
      textOpener.current = opener;
      setSettingsTarget({ originalKey: documentKey(currentDocument), base, info });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  function applySettings(candidate: { source: string; tuningRange: { first: number; last: number } }, settingsDraft: SettingsDraft): string | null {
    const { base } = settingsTarget!;
    if (settingsTarget!.originalKey !== documentKey(currentDocument)) { setSettingsTarget(null); setError('The score changed since settings were opened. Open them again.'); return null; }
    try {
      const title = settingsDraft.title.trim();
      const nextPreview = withPreviewTitle(readMusicXml(candidate.source, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), title);
      const after = selection ? selectionAtPosition(selection, score, nextPreview, {}) : null;
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, 'Change score settings');
      setPreview(nextPreview); setSelection(after); setSettingsTarget(null); setError('');
      setAppearance(current => ({ ...current, scoreFace: settingsDraft.scoreFace, scoreScale: settingsDraft.scoreScale }));
      setMessage('Score settings applied.');
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  // The Parts dialog: the edited part's name, sound, tuning and capo, with the
  // other parts a choice away. Its target follows the score, so choosing or
  // adding a part (which makes it the edited one) shows that part's settings.
  const partsTarget = useMemo(() => {
    if (!partsOpen) return null;
    try {
      const base = textBase();
      return { base, info: inspectMusicXmlScoreSettings(base.source, base.score) };
    } catch { return null; }
  }, [partsOpen, preview, score]);
  const partsListing = partsTarget ? partListing(partsTarget.base) : { names: [], order: [] };
  function openPartsDialog(opener: HTMLElement) {
    if (pendingFret) { setError('Apply the pending fret before changing the parts.'); return; }
    textOpener.current = opener;
    setPartsNotice('');
    setPartsOpen(true);
    setError('');
  }
  function applyPartSettings(candidate: { source: string; tuningRange: { first: number; last: number } }, partDraft: PartsDraft): string | null {
    const { base, info } = partsTarget!;
    try {
      const tuningChanged = partDraft.tuning.some((value, index) => Number(value) !== info.tuning[index]);
      const nextPreview = withPreviewTitle(readMusicXml(candidate.source, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      const after = selection ? selectionAtPosition(selection, score, nextPreview, {}) : null;
      const name = partDraft.partName.replace(/\s+/g, ' ').trim() || 'part';
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, `Change ${name}`);
      setPreview(nextPreview); setSelection(after); setError('');
      const capo = partDraft.capo !== info.capo ? (partDraft.capo ? ` Capo at fret ${partDraft.capo}.` : ' Capo removed.') : '';
      setPartsNotice(`${name} updated.${tuningChanged ? ` Tuning changed for measures ${candidate.tuningRange.first}–${candidate.tuningRange.last}.` : ''}${capo}`);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  const openFeelDialog = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before changing the feel.'); return; }
    try {
      const base = textBase();
      textOpener.current = opener;
      setFeelTarget({ originalKey: documentKey(currentDocument), base, selection, measure: selection.measure, info: inspectMusicXmlFeel(base.source, selection.measure - 1) });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function applyFeel(feel: Feel | null): string | null {
    const { base, selection: target, measure } = feelTarget!;
    if (feelTarget!.originalKey !== documentKey(currentDocument)) { setFeelTarget(null); setError('The score changed since this feel was opened. Open it again.'); return null; }
    try {
      const nextSource = setMusicXmlFeel(base.source, measure - 1, feel);
      const name = { straight: 'straight', swing: 'swung', dotted: 'dotted' };
      commitText(base, target, nextSource, feel === null ? `Remove feel change at measure ${measure}` : `Set ${name[feel]} feel from measure ${measure}`,
        feel === null ? `Feel change removed at measure ${measure}; ${name[feelTarget!.info.inherited]} eighths continue.` : `${name[feel][0].toUpperCase()}${name[feel].slice(1)} eighths from measure ${measure}.`);
      setFeelTarget(null);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  const openTempoDialog = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before changing the tempo.'); return; }
    try {
      const base = textBase();
      const info = inspectMusicXmlTempo(base.source, base.score, anchorPosition(selection));
      textOpener.current = opener;
      setTempoTarget({ originalKey: documentKey(currentDocument), base, selection, info });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function applyTempo(tempo: number | null, duration = 0): string | null {
    const { base, selection: target } = tempoTarget!;
    const remove = tempo === null;
    if (tempoTarget!.originalKey !== documentKey(currentDocument)) { setTempoTarget(null); setError('The score changed since this tempo was opened. Open it again.'); return null; }
    try {
      const nextSource = setMusicXmlLocalTempo(base.source, base.score, anchorPosition(target), tempo, duration);
      const where = `measure ${target.measure}, beat ${target.beat}`;
      commitText(base, target, nextSource, remove ? `Remove local tempo at ${where}` : `Set tempo ${tempo} BPM at ${where}`,
        remove ? `Local tempo removed at ${where}; ${tempoTarget!.info.inherited} BPM continues.` : `Tempo ${tempo} BPM set at ${where}${duration ? `, reached over ${duration} quarter notes` : ''}.`);
      setTempoTarget(null);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  function measureBeatCount(measure: number, voice: number) {
    return preview ? tabStaffOf(preview.score.tracks?.[0])?.bars?.[measure - 1]?.voices?.[voice - 1]?.beats?.length ?? 0
      : score.measures[measure - 1]?.beats.length ?? 0;
  }
  const selectWholeMeasure = whenSelected((selection) => {
    const last = measureBeatCount(selection.measure, selection.voice);
    setPassage({ start: selectionAtPosition(selection, score, preview, { beat: 1 }), end: selectionAtPosition(selection, score, preview, { beat: Math.max(1, last) }) });
    setMessage(`Measure ${selection.measure} selected as a passage.`); setError('');
  });
  function wholeMeasurePassage() {
    if (!passage) return null;
    const { start, end } = passage;
    return start.voice === end.voice && start.beat === 1 && end.beat === measureBeatCount(end.measure, end.voice) ? { first: start.measure, last: end.measure } : null;
  }
  function openCutDialog(opener: HTMLElement) {
    const range = wholeMeasurePassage();
    if (!range) { setError('Select whole measures to cut. Use Select measure, or set the range from a first beat to a last beat.'); return; }
    if (pendingFret) { setError('Apply the pending fret before cutting.'); return; }
    try {
      const base = textBase();
      const cut = cutMusicXmlMeasures(base.source, base.score, range.first - 1, range.last - 1);
      textOpener.current = opener;
      setCutTarget({ originalKey: documentKey(currentDocument), base, first: range.first, last: range.last, cut });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  // Clears the selected range to rests after the Cut-style confirmation:
  // whole measures through the measure cut, partial ranges beat by beat.
  function openClearRange(opener: HTMLElement | null) {
    if (pendingFret) { setError('Apply the pending fret before clearing the range.'); return; }
    textOpener.current = opener;
    try {
      const base = textBase();
      const whole = wholeMeasurePassage();
      if (whole) {
        const cut = cutMusicXmlMeasures(base.source, base.score, whole.first - 1, whole.last - 1);
        setCutTarget({ originalKey: documentKey(currentDocument), base, first: whole.first, last: whole.last, cut, mode: 'clear' });
        setError(''); return;
      }
      const { start, end } = passage!;
      let current = base;
      let notes = 0;
      const dependencies = new Set<string>();
      for (let measure = start.measure; measure <= end.measure; measure++) {
        const count = tabStaffOf(current.score.tracks[0])?.bars[measure - 1]?.voices[start.voice - 1]?.beats.length ?? 0;
        const last = measure === end.measure ? end.beat : count;
        for (let beatNumber = measure === start.measure ? start.beat : 1; beatNumber <= last; beatNumber++) {
          const beat = tabStaffOf(current.score.tracks[0])?.bars[measure - 1]?.voices[start.voice - 1]?.beats[beatNumber - 1];
          if (!beat || beat.isRest || beat.notes.length === 0 || beat.graceType) continue;
          const result = removeMusicXmlNotes(current.source, current.score, { measure: measure - 1, beat: beatNumber - 1, voice: start.voice - 1 });
          if (!result) continue;
          notes += beat.notes.length;
          result.dependencies.forEach(item => dependencies.add(item));
          current = readMusicXml(result.source, base.filename, base.sourceFormat);
        }
      }
      if (!notes) { setMessage('The selected range already holds only rests.'); setError(''); return; }
      setCutTarget({ originalKey: documentKey(currentDocument), base, first: start.measure, last: end.measure, mode: 'clear',
        label: `M${start.measure} B${start.beat} – M${end.measure} B${end.beat}`,
        cut: { source: current.source, notes, labels: 0, lyrics: 0, spans: [...dependencies] } });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  function confirmCut() {
    const { base, first, last, cut } = cutTarget!;
    const clearing = cutTarget!.mode === 'clear';
    setCutTarget(null);
    if (cutTarget!.originalKey !== documentKey(currentDocument)) { setError('The score changed since Cut was opened. Select the measures again.'); return; }
    try {
      const nextPreview = withPreviewTitle(readMusicXml(cut.source, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      const after = selection ? selectionAtPosition(selection, score, nextPreview, {}) : null;
      const range = cutTarget!.label ?? (first === last ? `measure ${first}` : `measures ${first}–${last}`);
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, `${clearing ? 'Clear' : 'Cut'} ${range}`);
      if (!clearing && cut.clipboard) setClipboard({ ...cut.clipboard, title: base.score.title });
      setPreview(nextPreview); setSelection(after); setPassage(null); setError('');
      setMessage(clearing ? `Cleared ${range}; it now holds rests.` : `Cut ${range} to the clipboard; the measures now hold rests.`);
    } catch (failure) { setError((failure as Error).message); }
  }
  function copyPassage() {
    const { start, end } = passage!;
    if (!wholeMeasurePassage()) {
      setError('Select whole measures to copy. Use Select measure, or set the range from a first beat to a last beat.'); return;
    }
    try {
      const base = textBase();
      const copied = copyMusicXmlMeasures(base.source, base.score, start.measure - 1, end.measure - 1);
      setClipboard({ ...copied, title: base.score.title });
      const count = copied.measures.length;
      setMessage(`Copied ${count} measure${count === 1 ? '' : 's'} (${start.measure}${count > 1 ? `–${end.measure}` : ''}).`); setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  const openPasteDialog = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before pasting.'); return; }
    try {
      textOpener.current = opener;
      const range = wholeMeasurePassage();
      setPasteTarget({ originalKey: documentKey(currentDocument), base: textBase(), measure: selection.measure,
        replaceFrom: range?.first ?? null, replaceCount: range ? range.last - range.first + 1 : 0 });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function applyPaste(candidate: string, replacing: boolean): string | null {
    const { base } = pasteTarget!;
    const measure = replacing ? pasteTarget!.replaceFrom! : pasteTarget!.measure;
    if (pasteTarget!.originalKey !== documentKey(currentDocument)) { setPasteTarget(null); setError('The score changed since paste was opened. Open it again.'); return null; }
    try {
      const count = clipboard!.measures.length;
      const nextPreview = withPreviewTitle(readMusicXml(candidate, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity, carries: replacing ? [] : shiftedMeasureCarries(base, measure - 1) } : undefined), base.score.title);
      const first = selectionAtPosition({ ...(selection ?? passage!.start), measure, beat: 1 }, score, nextPreview, { measure, beat: 1 });
      const plural = `${count} measure${count === 1 ? '' : 's'}`;
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: first, sourceIdentity: nextPreview.sourceIdentity },
        replacing ? `Paste ${plural} over measure ${measure}` : `Paste ${plural} before measure ${measure}`);
      setPreview(nextPreview); setSelection(first); setPassage(null); setPasteTarget(null); setError('');
      setMessage(replacing ? `Replaced measures ${measure}–${measure + count - 1} with the copied ${plural}.`
        : `Pasted ${plural} before measure ${measure}; they are now measures ${measure}–${measure + count - 1}.`);
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  function openNewScoreDialog(opener: HTMLElement) {
    newScoreOpener.current = opener;
    setNewScoreOpen(true);
  }
  function createNewScore(newScoreDraft: NewScoreDraft): string | null {
    let source: string;
    const title = newScoreDraft.title.trim();
    try {
      const main = INSTRUMENT_PRESETS.find(item => item.id === newScoreDraft.instrument && !item.drums) ?? INSTRUMENT_PRESETS[0];
      source = createBlankMusicXml({ title, tempo: Number(newScoreDraft.tempo), numerator: Number(newScoreDraft.numerator),
        denominator: Number(newScoreDraft.denominator), measures: Number(newScoreDraft.measures),
        tuning: newScoreDraft.tuning, part: main.id === 'banjo' ? undefined : { name: main.name, program: main.program },
        fifthNut: main.id === 'banjo' ? newScoreDraft.fifthNut : undefined });
      // The other instruments chosen become parts after the first, which is
      // the part edited.
      const names = [main.name];
      for (const id of newScoreDraft.others) {
        const preset = INSTRUMENT_PRESETS.find(item => item.id === id)!;
        const name = unusedPartName(preset.name, names);
        names.push(name);
        source = addMusicXmlPart(source, readMusicXml(source, 'new.musicxml', 'musicxml').score,
          { name, tuning: [...preset.tuning], program: preset.program, drums: preset.drums }).source;
      }
      if (names.length > 1) source = setEditedPart(source, 'P1');
    } catch (failure) { return (failure as Error).message; }
    setNewScoreOpen(false);
    openTab({ kind: 'created', source, title });
    return null;
  }
  function openCreatedScore(source: string, title: string) {
    try {
      const created = withPreviewTitle(readMusicXml(source, `${title.slice(0, 148)}.musicxml`, 'musicxml'), title);
      loadPreview(created, [], null, null, source);
      setEditMode(true);
      setSelection(selectionAtPosition({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 1, kind: 'empty', noteId: null, fret: null,
        graceIndex: null, graceGroupId: null }, demo, created, {}));
      setMessage(`New score “${title}” created. It is not saved until you choose Save to library.`);
    } catch (failure) { setError((failure as Error).message); }
  }
  // Any measure can be shortened (an irregular measure); the first one is the pickup.
  const openPickupDialog = whenSelected((selection, opener: HTMLElement) => {
    if (pendingFret) { setError('Apply the pending fret before changing the measure length.'); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      pickupOpener.current = opener;
      setPickupTarget({ originalKey: documentKey(currentDocument), base, measure: selection.measure });
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  function confirmPickupChange(nextSource: string): string | null {
    if (pickupTarget!.originalKey !== documentKey(currentDocument)) {
      setPickupTarget(null); setError('The score changed since this pickup preview. Open it again.'); return null;
    }
    try {
      const { base, measure } = pickupTarget!;
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: null,
        sourceIdentity: nextPreview.sourceIdentity }, 'Change measure length');
      setPreview(nextPreview); setSelection(null); setPickupTarget(null); setPassage(null);
      setMessage(`${measure === 1 ? 'Pickup length' : `Measure ${measure} length`} changed. Edit and playback selections cleared.`); setError('');
      return null;
    } catch (failure) { return (failure as Error).message; }
  }
  function beginTransition(kind: TransitionKind) {
    const name = TRANSITION_NAMES[kind];
    if (!selection || selection.kind !== 'note' || selection.string === null || selection.fret === null) {
      setError(`Select a pitched note as the ${name} origin.`); return;
    }
    if (pendingFret) { setError(`Apply the pending fret before starting a ${name}.`); return; }
    try {
      const base = preview ?? withPreviewTitle(readMusicXml(promoteNativeScore(score), `${score.title.slice(0, 148)}.musicxml`), score.title);
      if (kind === 'tie' && inspectMusicXmlTie(base.source, base.score, tiePosition(selection)).canRemove) {
        throw new Error('This note already has a tie. Remove it before starting another.');
      }
      if (kind !== 'tie' && inspectMusicXmlTransitions(base.source, base.score, tiePosition(selection)).some(item => item.direction === 'outgoing')) {
        throw new Error(`This note already starts a tie or transition. Remove it before starting a ${name}.`);
      }
      setPendingTie({ originalKey: documentKey(currentDocument), base, origin: selection, kind });
      setMessage(kind === 'tie' ? 'Choose the following same-string, same-pitch note, or navigate and use selected note.'
        : `Choose the next note on string ${selection.string}, or navigate and use selected note.`); setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  function completeTransition(destination: ScoreSelection) {
    const name = TRANSITION_NAMES[pendingTie!.kind];
    if (destination.kind !== 'note' || destination.string === null || destination.fret === null) {
      setError(`${capitalized(name)} destination must be a pitched note. Choose another note or cancel.`); return;
    }
    if (pendingTie!.originalKey !== documentKey(currentDocument)) {
      setPendingTie(null); setError(`The score changed since the ${name} origin was selected. Start again.`); return;
    }
    try {
      const { base, origin, kind } = pendingTie!;
      const nextSource = connectMusicXmlTransition(base.source, base.score, kind, tiePosition(origin), tiePosition(destination));
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, base.filename, base.sourceFormat,
        base.sourceIdentity ? { source: base.source, map: base.sourceIdentity } : undefined), base.score.title);
      const after = selectionAtPosition(destination, score, nextPreview, {});
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, `Add ${name}`);
      setPreview(nextPreview); setSelection(after); setPendingTie(null); setPassage(null);
      setMessage(`${capitalized(name)} added between the selected notes.`); setError('');
    } catch (failure) { setError((failure as Error).message); }
  }
  // Only rendered while a transition is pending, and its Cancel button is the only caller.
  function cancelPendingTransition() {
    const name = TRANSITION_NAMES[pendingTie!.kind];
    setPendingTie(null);
    setError('');
    setMessage(`${capitalized(name)} cancelled.`);
  }
  const removeTransition = whenSelected((selection, transition: NoteTransition) => {
    const name = TRANSITION_NAMES[transition.kind];
    if (pendingFret) { setError(`Apply the pending fret before removing a ${name}.`); return; }
    try {
      const nextSource = removeMusicXmlTransition(preview!.source, preview!.score, tiePosition(selection), transition.kind, transition.direction);
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview!.filename, preview!.sourceFormat,
        preview!.sourceIdentity ? { source: preview!.source, map: preview!.sourceIdentity } : undefined), preview!.score.title);
      const after = selectionAtPosition(selection, score, nextPreview, {});
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, `Remove ${name}`);
      setPreview(nextPreview); setSelection(after); setPassage(null); setMessage(`${capitalized(name)} removed.`); setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  const removeSelectedTie = whenSelected((selection) => {
    if (pendingFret) { setError('Apply the pending fret before removing a tie.'); return; }
    try {
      const nextSource = removeMusicXmlTie(preview!.source, preview!.score, tiePosition(selection));
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview!.filename, preview!.sourceFormat,
        preview!.sourceIdentity ? { source: preview!.source, map: preview!.sourceIdentity } : undefined), preview!.score.title);
      const after = selectionAtPosition(selection, score, nextPreview, {});
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after,
        sourceIdentity: nextPreview.sourceIdentity }, 'Remove tie');
      setPreview(nextPreview); setSelection(after); setPassage(null); setMessage('Tie removed.'); setError('');
    } catch (failure) { setError((failure as Error).message); }
  });
  // A right-click move chooses both its destination and whether to preserve
  // the written fret or sounding pitch.
  const moveSelectedString = whenSelected((selection, destination: number, mode: 'fret' | 'pitch') => {
    // The String commands are disabled unless the move has a fret and no reason against it, so this is never refused.
    const fret = inspectSelection(selection, preview, score, String(destination), mode).moveOutcome!.fret;
    const after = { ...selection, string: destination, fret };
    if (!updateSelectedScore(selection, notes => {
      // A move is only offered for a note on the selected string (moveOutcome is null otherwise).
      const existing = notes.find(note => note.string === selection.string)!;
      existing.string = destination;
      existing.fret = fret;
      notes.sort((left, right) => left.string - right.string);
    }, note => { note.string = destination; note.fret = fret; }, after,
    `Move note to string ${destination}${mode === 'pitch' ? ` keeping pitch (fret ${fret})` : ''}`, undefined, destination)) return;
    setSelection(after);
  });
  function commitImportedRemoval(nextSource: string, selectionToDelete: ScoreSelection, mode: RemovalMode, actionLabel = removalActionLabel(selectionToDelete, mode)) {
    if (selectionToDelete.graceIndex !== null) { commitGraceRemoval(nextSource, selectionToDelete, mode); return; }
    try {
      const beat = tabStaffOf(preview!.score.tracks[0])?.bars[selectionToDelete.measure - 1]?.voices[selectionToDelete.voice - 1]?.beats[selectionToDelete.beat - 1];
      const lastMember = mode === 'rest' || beat?.notes.length === 1;
      const carryBeat = sourceBeatCount(preview!.source, selectionToDelete.measure - 1, selectionToDelete.voice)
        === sourceBeatCount(nextSource, selectionToDelete.measure - 1, selectionToDelete.voice);
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview!.filename, preview!.sourceFormat,
        preview!.sourceIdentity ? { source: preview!.source, map: preview!.sourceIdentity,
          carries: structuralCarries(preview!, selectionToDelete, carryBeat) } : undefined), preview!.score.title);
      const nextBeats = tabStaffOf(nextPreview.score.tracks[0])?.bars[selectionToDelete.measure - 1]?.voices[selectionToDelete.voice - 1]?.beats ?? [];
      const matchingBeat = beat ? nextBeats.findIndex(candidate => !candidate.graceType && candidate.playbackStart === beat.playbackStart) : -1;
      const after: ScoreSelection = { ...selectionToDelete, beat: matchingBeat < 0 ? selectionToDelete.beat : matchingBeat + 1,
        kind: lastMember ? 'rest' : 'empty', noteId: null, fret: null, sourceId: undefined };
      refreshStructuralSelection(after, nextPreview);
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity }, actionLabel);
      setPreview(nextPreview);
      setSelection(after);
      setError('');
      documentRefocus();
    } catch (failure) { setError((failure as Error).message); }
  }
  function commitGraceRemoval(nextSource: string, selectionToDelete: ScoreSelection, mode: RemovalMode) {
    try {
      const carryBeat = sourceBeatCount(preview!.source, selectionToDelete.measure - 1, selectionToDelete.voice)
        === sourceBeatCount(nextSource, selectionToDelete.measure - 1, selectionToDelete.voice);
      const nextPreview = withPreviewTitle(readMusicXml(nextSource, preview!.filename, preview!.sourceFormat,
        preview!.sourceIdentity ? { source: preview!.source, map: preview!.sourceIdentity,
          carries: structuralCarries(preview!, selectionToDelete, carryBeat) } : undefined), preview!.score.title);
      // A removed grace note hands its index to the next grace note or to
      // the ordinary destination, so the selection stays beside the edit.
      const after = selectionAtPosition(selectionToDelete, score, nextPreview, {});
      remember({ document: toImportedScoreDocument(nextPreview, warnings), selection: after, sourceIdentity: nextPreview.sourceIdentity },
        mode === 'grace' ? 'Remove grace' : 'Remove grace note');
      setPreview(nextPreview); setSelection(after); setError('');
      setMessage(mode === 'grace' ? 'Grace note removed.' : 'Grace note removed.');
      documentRefocus();
    } catch (failure) { setError((failure as Error).message); }
  }
  function requestRemoval(selectionToDelete: ScoreSelection, mode: RemovalMode = 'note') {
    if (selectionToDelete.kind !== 'note' || selectionToDelete.string === null) return;
    const beatNoteCount = preview
      ? tabStaffOf(preview.score.tracks?.[0])?.bars?.[selectionToDelete.measure - 1]?.voices?.[selectionToDelete.voice - 1]?.beats?.[selectionToDelete.beat - 1]?.notes.length ?? 0
      // A note selection is on a beat of the native score, so that beat exists.
      : score.measures[selectionToDelete.measure - 1]!.beats[selectionToDelete.beat - 1]!.notes.length;
    const actionLabel = removalActionLabel(selectionToDelete, mode, beatNoteCount);
    if (preview && selectionToDelete.graceIndex !== null) {
      try {
        const result = removeMusicXmlGrace(preview.source, preview.score, {
          measure: selectionToDelete.measure - 1, beat: selectionToDelete.beat - 1,
          voice: selectionToDelete.voice - 1, string: mode === 'grace' ? undefined : selectionToDelete.string,
        });
        if (result.dependencies.length) {
          removalOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setPendingRemoval({ beforeSource: preview.source, afterSource: result.source, selection: selectionToDelete, mode, actionLabel, dependencies: result.dependencies });
        } else commitGraceRemoval(result.source, selectionToDelete, mode);
      } catch (failure) { setError((failure as Error).message); }
      return;
    }
    // A grace note is only ever in an imported score, which the branch above handled.
    if (preview) {
      try {
        const result = removeMusicXmlNotes(preview.source, preview.score, {
          measure: selectionToDelete.measure - 1, beat: selectionToDelete.beat - 1,
          voice: selectionToDelete.voice - 1, string: mode === 'note' ? selectionToDelete.string : undefined,
        });
        if (!result) return;
        if (result.dependencies.length) {
          removalOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setPendingRemoval({ beforeSource: preview.source, afterSource: result.source, selection: selectionToDelete, mode, actionLabel, dependencies: result.dependencies });
        } else commitImportedRemoval(result.source, selectionToDelete, mode, actionLabel);
      } catch (failure) { setError((failure as Error).message); }
      return;
    }
    const beat = score.measures[selectionToDelete.measure - 1]?.beats[selectionToDelete.beat - 1];
    if (!beat?.notes.some(note => note.string === selectionToDelete.string)) return;
    const lastMember = mode === 'rest' || beat.notes.length === 1;
    const after: ScoreSelection = { ...selectionToDelete, kind: lastMember ? 'rest' : 'empty', noteId: null, fret: null };
    // Taking a note out of a valid native score cannot make it invalid, so this always applies.
    updateSelectedScore(selectionToDelete, notes => {
      if (mode === 'rest') notes.splice(0);
      else {
        const index = notes.findIndex(note => note.string === selectionToDelete.string);
        // The earlier membership check and synchronous clone guarantee this index exists.
        notes.splice(index, 1);
      }
    }, undefined, after, actionLabel);
    setSelection(after);
    documentRefocus();
  }
  function confirmRemoval() {
    const pending = pendingRemoval;
    setPendingRemoval(null);
    if (!preview || preview.source !== pending!.beforeSource) {
      setError('The score changed while removal was pending. Select the beat again.');
      return;
    }
    commitImportedRemoval(pending!.afterSource, pending!.selection, pending!.mode, pending!.actionLabel);
  }
  // The score's own typeface and text size take effect with the score.
  function applyDisplay(display: ScoreDisplay) {
    setAppearance(current => ({ ...current, scoreFace: display.scoreFace, scoreScale: display.scoreScale }));
  }
  function restoreSnapshot(snapshot: SessionSnapshot) {
    applyDisplay(scoreDisplayOf(snapshot.document));
    if (isImportedScoreDocument(snapshot.document)) loadPreview(readImportedDocument(snapshot.document), snapshot.diagnostics, snapshot.id, snapshot.revision, snapshot.original);
    else load(snapshot.document, snapshot.original, snapshot.diagnostics, snapshot.id, snapshot.revision);
  }
  function commitPendingFret() {
    const pending = pendingFretRef.current;
    if (!pending) return true;
    if (!/^\d+$/.test(pending.value)) {
      setError('Enter a whole-number fret before saving or leaving.');
      return false;
    }
    if (Number(pending.value) === pending.selection.fret) {
      flushSync(() => setFretEdit(null));
      return true;
    }
    const before = documentKey(currentDocumentRef.current);
    flushSync(() => updateSelectionFret(pending.selection, Number(pending.value)));
    if (documentKey(currentDocumentRef.current) === before) {
      queryShown<HTMLInputElement>('[aria-label="Fret"]')?.focus({ preventScroll: true });
      return false;
    }
    return true;
  }
  function navigateInspector(changes: Partial<Pick<ScoreSelection, 'measure' | 'beat' | 'voice' | 'string'>>) {
    if (!commitPendingFret()) return;
    setSelection(current => current ? selectionAtPosition(current, score, preview, changes) : current);
  }
  async function readFile(file?: File) {
    if (!file) return;
    setError('');
    // Splitting any filename returns at least one segment, including an empty filename.
    const extension = file.name.split('.').pop()!.toLowerCase();
    const isXml = extension === 'xml' || extension === 'musicxml';
    const isTef = extension === 'tef';
    const isPdf = extension === 'pdf';
    const isGuitarPro = GUITAR_PRO_EXTENSIONS.includes(extension);
    if (!['txt', 'json', 'xml', 'musicxml', 'tef', 'pdf', ...GUITAR_PRO_EXTENSIONS].includes(extension)) { setError('Choose a .tef, .txt, Playtab .json, .musicxml, .pdf, or Guitar Pro (.gp3, .gp4, .gp5, .gpx, .gp, .gtp) file.'); return; }
    const limit = isXml ? MAX_MUSICXML_BYTES : isPdf ? 10_000_000 : isGuitarPro ? GUITAR_PRO_MAX_BYTES : 100_000;
    if (file.size > limit) { setError(isXml ? 'Choose MusicXML smaller than 8 MB.' : isPdf ? 'Choose a PDF smaller than 10 MB.' : isGuitarPro ? 'Choose a Guitar Pro file smaller than 2 MB.' : 'Choose a file smaller than 100 KB.'); return; }
    setReading(true);
    try {
      let contents: string;
      let conversionWarnings: string[] = [];
      if (isTef || isPdf) {
        const form = new FormData();
        form.append('file', file);
        const converted = await apiRequest(isPdf ? '/api/pdf_imports' : '/api/tef_imports', { method: 'POST', body: form, signal: AbortSignal.timeout(isPdf ? 120000 : 25000) });
        contents = converted.musicxml;
        conversionWarnings = converted.warnings;
      } else if (isGuitarPro) {
        // Guitar Pro is converted in the browser, so the file never leaves it. Guitar Pro 1 and 2 files (.gtp) have their own reader.
        const bytes = new Uint8Array(await file.arrayBuffer());
        const converted = extension === 'gtp' && isGuitarProLegacy(bytes) ? readGuitarProLegacy(bytes) : readGuitarPro(bytes);
        contents = converted.musicxml;
        conversionWarnings = converted.warnings;
      } else contents = await file.text();
      if (isXml || isTef || isPdf || isGuitarPro) {
        const filename = isTef || isPdf || isGuitarPro ? file.name.replace(/\.(tef|pdf|gp3|gp4|gp5|gpx|gp|gtp)$/i, '.musicxml') : file.name;
        const candidate = readMusicXml(contents, filename, isTef ? 'tef' : isPdf ? 'pdf' : isGuitarPro ? 'gp' : 'musicxml');
        const diagnostics = isTef || isPdf || isGuitarPro ? conversionWarnings : ['MusicXML preview: tuning and rhythm come from the file. Save this score to preserve the imported document in your library.'];
        openTab({ kind: 'preview', preview: candidate, diagnostics });
      } else if (extension === 'json') {
        const document: unknown = JSON.parse(contents); validateScore(document);
        openTab({ kind: 'score', score: normalizeScore(document) });
      } else {
        // Plain-text tablature: assume eighth notes, titled after the file.
        const result = parseAscii(contents, file.name.replace(/\.txt$/i, '').slice(0, 160), 8);
        openTab({ kind: 'score', score: result.score, original: contents, diagnostics: result.warnings });
      }
    } catch (e) { setError((e as Error).message); } finally { setReading(false); }
  }
  // Read-only facts about the selected location, plus state exposed in the
  // hover card and selection-specific context-menu actions.
  const { selectedDetails, selectedNoteCount, selectedRhythm, selectedTriplet, selectedTupletLocked,
    selectedTransitions, selectedTie, selectedTechniques, selectedPedal, selectedTrillLine, selectedTwoNoteTremolo, selectedMeasureRepeat, selectedBarline, selectedSystemBreak, selectedMarks, selectedDynamics, selectedSpanners, selectedNavigation, selectedClef, selectedKey, selectedNoteStyle, selectedSpelling, selectedHasGrace, selectedHasAfterGrace } = inspectSelection(selection, preview, score, null, 'fret');
  const tabNoteHoverInfo = tabNoteHover && editMode && (editingSurface === 'tab' || showBoth)
    ? inspectSelection(tabNoteHover.selection, preview, score, null, 'fret') : null;
  const selectedFingerboardNotes = (() => {
    if (!selection) return [];
    if (preview) {
      const notes = tabStaffOf(preview.score.tracks?.[0])?.bars?.[selection.measure - 1]?.voices?.[selection.voice - 1]?.beats?.[selection.beat - 1]?.notes ?? [];
      return notes.flatMap(note => {
        const string = playerString(note);
        return string === null ? [] : [{ string, fret: note.fret }];
      });
    }
    return score.measures[selection.measure - 1]?.beats[selection.beat - 1]?.notes ?? [];
  })();
  const measureCount = preview?.score.masterBars.length ?? score.measures.length;
  const onSelection = (run: (current: ScoreSelection) => void) => (_opener: HTMLElement) => { if (selection) run(selection); };
  const noteSelected = selection?.kind === 'note';
  // A scanned fret flagged for review (drawn in red).
  // alphaTab initializes every bar's voices, voice's beats and beat's notes as arrays.
  const selectedModelNote = noteSelected && preview ? tabStaffOf(preview.score.tracks?.[0])?.bars?.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes)))
    .find(note => note.id === selection?.noteId) : undefined;
  const checkFret = Boolean((selectedModelNote as { playtabCheckFret?: boolean } | undefined)?.playtabCheckFret);
  const secondVoice = Boolean(preview && selection && measureTabVoices(preview.source, selection.measure - 1).length > 1);
  const graceReason = selection?.graceIndex !== null && selection ? 'Not available on a grace note' : undefined;
  const tupletReason = !selectedRhythm ? 'Select a beat first' : selectedTupletLocked ? selectedRhythm.reason ?? selectedTriplet?.reason ?? 'Change the tuplet as a whole' : undefined;
  const wholeRange = wholeMeasurePassage();
  const rangeReason = !passage ? 'Select a range first' : !wholeRange ? 'Select whole measures first' : undefined;
  const playReason = playerControls.current?.canPlay ? undefined : 'Playback is not ready yet';
  // Keep the selected location and pitch available in the bottom status bar;
  // the tablature hover card carries the fuller note details.
  const durationText = selectedRhythm?.denominator
    ? `${selectedRhythm.denominator === 1 ? 'whole' : `1/${selectedRhythm.denominator}`}${'.'.repeat(selectedRhythm.dots)}${selectedRhythm.rest ? ' rest' : ''}` : null;
  const selectionStatus = passage ? rangeDescription(passage, wholeRange, preview?.source) : selection
    ? [`Measure ${selection.measure}`, `Beat ${selection.beat}`,
      selection.string !== null ? `${selectedDetails?.drums ? 'Lane' : 'String'} ${selection.string}` : null,
      selection.fret !== null ? `Fret ${selection.fret}` : null, selectedDetails?.pitchValue != null ? selectedDetails.pitch : null, durationText]
      .filter(Boolean).join(' · ')
    : 'Nothing selected';
  // A band score names the part being edited.
  const editedName = (preview?.score.tracks?.length ?? 0) > 1 ? preview!.score.tracks[0].name.replaceAll('\u00a0', ' ').trim() : '';
  const statusSelection = editedName ? `${editedName}: ${selectionStatus}` : selectionStatus;
  const clipboardStatus = clipboard
    ? `Clipboard: ${clipboard.measures.length} measure${clipboard.measures.length === 1 ? '' : 's'} from “${clipboard.title}”.`
    : null;
  // The sticking over the selected drum hit's beat (drum parts only).
  const selectedSticking: Sticking | null = (() => {
    if (!selection || !preview || preview.score.tracks?.[0]?.playbackInfo?.primaryChannel !== 9) return null;
    try { return inspectSticking(preview.source, preview.score, selection.graceIndex === null ? anchorPosition(selection) : principalPosition(preview, selection)); }
    catch { return null; }
  })();
  const staffNote = selection?.staffPitch === undefined ? null : staffSuggestion(selection.staffPitch, preview, score);
  const staffAlternatives = (selection?.staffAlternatives ?? []).flatMap(pitch => {
    const suggestion = staffSuggestion(pitch, preview, score);
    return suggestion ? [{ ...suggestion, pitch: preview?.score.tracks?.[0]?.playbackInfo?.primaryChannel === 9 ? drumName(pitch) : midiName(pitch) }] : [];
  });
  const typingHere = typedFret !== null && selection !== null && typedFret.key === positionKey(selection);
  const commands = buildEditorCommands({
    beginTransition, removeTransition, changeSelectedDuration, changeSelectedTriplet, checkFret, clipboard, confirmSelectedFret, copyPassage, openFretDialog, fretDraft, graceReason, history,
    insertSelectedMeasure, measureCount, moveHistory, noteSelected, onSelection, openAnchorDialog, openBendDialog,
    openClearRange, openCutDialog, openFeelDialog, openGraceDialog, openInsertBeat, openLyricDialog, openMeterDialog, openPasteDialog,
    openPickupDialog, openRepeatDialog, openSettingsDialog, openPartsDialog, openStandaloneDialog, openTempoDialog, passage, pendingTie, playReason, playerControls,
    previewDeleteMeasure, previewDuplicateMeasure, rangeReason, removeSelectedTie, requestRemoval, secondVoice, selectWholeMeasure,
    selectedHasAfterGrace, selectedHasGrace, selectedMarks, selectedDynamics, changeDynamic, changeHairpin, selectedSpanners, changeSpanner, changeOttava, selectedNavigation, changeNavigation, selectedClef, selectedKey, changeClef, changeKey, selectedNoteStyle, changeStem, changeStemShift, changeNotehead, changeBeam, changeCue, changeColor, changeGhost, changeCourtesy, changeSticking, selectedSticking, changePedal, selectedPedal, changeTrillLine, selectedTrillLine, changeTwoNoteTremolo, selectedTwoNoteTremolo, changeMeasureRepeat, selectedMeasureRepeat, changeBarline, selectedBarline, changeSystemBreak, selectedSystemBreak, drumPart: preview?.score.tracks?.[0]?.playbackInfo?.primaryChannel === 9, selectedSpelling, changeSpelling, changeQuarterTone, movePitch, selectedRhythm, selectedTechniques, selectedTransitions, selectedTie, selectedTriplet, selectedTupletLocked, selection, selectedNoteCount,
    setHelpOpen, setPassage, toggleMark, toggleSecondVoice, toggleEntryPanel, entryPanel, tupletReason, updateSelectionFret
  });
  for (const voice of [1, 2, 3, 4]) {
    commands[`voice-${voice}`] = {
      label: `Voice ${voice}`, disabled: selection?.voice === voice, hidden: !selection || contextMenu?.scope === 'range',
      run: () => navigateInspector({ voice }),
    };
  }
  const selectedForMove = Boolean(editMode && selection?.kind === 'note' && selection.string !== null && selection.fret !== null
    && selectedDetails?.pitchValue != null && editedStrings > 0 && !selectedDetails?.drums && !preview?.readOnlyReason
    && (editingSurface === 'tab' || (showBoth && selection.clickedSurface === 'tab')));
  for (const mode of ['fret', 'pitch'] as const) {
    for (let destination = 1; destination <= 12; destination++) {
      const id = `move-${mode}-string-${destination}`;
      const outcome = selectedForMove && destination <= editedStrings
        ? inspectSelection(selection, preview, score, String(destination), mode).moveOutcome : null;
      const onCurrentString = Boolean(selectedForMove && destination === selection?.string);
      commands[id] = {
        label: `String ${destination}`, hidden: !selectedForMove || destination > editedStrings || (!outcome && !onCurrentString),
        disabled: Boolean(onCurrentString || outcome?.reason || !outcome),
        reason: onCurrentString ? `Already on string ${destination}.` : outcome?.reason ?? undefined,
        pressed: onCurrentString,
        run: () => moveSelectedString(destination, mode),
      };
    }
  }
  const writtenPitchCommands: string[] = [];
  if (selection && selection.kind !== 'note' && staffNote) {
    const id = 'add-staff-note';
    const pitchName = preview?.score.tracks?.[0]?.playbackInfo?.primaryChannel === 9 ? drumName(selection.staffPitch!) : midiName(selection.staffPitch!);
    commands[id] = { label: `Add ${pitchName} · fret ${staffNote.fret}`, hidden: false,
      run: () => updateSelectionFret(selection!, staffNote.fret) };
    writtenPitchCommands.push(id);
  }
  if (selection && selection.kind !== 'note') {
    staffAlternatives.forEach((alternative, index) => {
      const id = `add-staff-alternative-${index}`;
      commands[id] = { label: `Add ${alternative.pitch} · fret ${alternative.fret}`, hidden: false,
        run: () => updateSelectionFret({ ...selection!, string: alternative.string }, alternative.fret) };
      writtenPitchCommands.push(id);
    });
  }
  const target = contextTarget(contextMenu?.scope, selection);
  const contextEntries = target === 'position' && writtenPitchCommands.length
    ? [{ label: 'Add written pitch', items: writtenPitchCommands }, ...CONTEXT_ENTRIES[target]]
    : CONTEXT_ENTRIES[target];
  // A band score's parts stay in a column beside the score while editing
  // (in the playback settings on a narrow screen).
  // A band's parts are listed in a column left of the score, in practice (to choose what is shown) and in the editor.
  const bandColumn = !narrow && (preview?.score.tracks?.length ?? 1) > 1;
  const editedTrack = preview?.score.tracks?.[0];
  const partName = editedTrack?.name?.replaceAll('\u00a0', ' ') ?? '';
  const instrumentProgram = editedTrack?.playbackInfo?.program;
  const instrument: ToolboxInstrumentCapability = {
    hasTabStaff: !preview || Boolean(!preview.readOnlyReason && tabStaffOf(editedTrack)?.tuning?.length),
    kind: toolboxInstrumentKind(instrumentProgram, partName, editedTrack?.playbackInfo?.primaryChannel === 9),
  };
  const selectEditingSurface = (surface: EditingSurface) => {
    if (pendingFretRef.current && !commitPendingFret()) return;
    setTabNoteHover(null);
    if (!tabSurfaceAvailable) {
      // Without a tablature staff the editing surface is always notation (the effect that picks it runs on this change).
      if (surface !== 'notation') return;
      setShowBoth(false);
      return;
    }
    if (showBoth) {
      const remainingSurface = surface === editingSurface ? (surface === 'notation' ? 'tab' : 'notation') : editingSurface;
      setShowBoth(false);
      partSurfaces.current[editedPartId] = remainingSurface;
      setEditingSurface(remainingSurface);
      return;
    }
    // Keep at least one editing surface visible. Turning on the other surface
    // shows both and makes it the active editing context.
    if (surface === editingSurface) return;
    partSurfaces.current[editedPartId] = surface;
    setEditingSurface(surface);
    setShowBoth(true);
  };
  const signOutFromProfile = () => guardAll(() => signOut().catch(e => setError(e.message)));
  const openAppearance = () => appearancePanel.current?.open();
  const accountActions = <div className="account-actions"><ProfileMenu onSignOut={signOutFromProfile} onOpenAppearance={openAppearance} /></div>;
  return <div className={`shell workbench${editMode ? ' edit-mode' : ''}`}
    style={{ '--edit-titlebar': `${titlebarHeight}px`, '--edit-ribbon': '0px', '--edit-dock-bottom': `${bottombarHeight}px` } as CSSProperties}>
    <div className="score-error-toast-stack" aria-live="polite">
      {saveError && <ErrorToast key={`save:${saveError}`} message={saveError} onDismiss={() => setSaveError('')}>
        <button type="button" className="score-error-toast-action" disabled={saving}
          onClick={() => conflicted ? setConflictOpen(true) : void (failedCopyName ? save(failedCopyName) : saveCurrent())}>
          {conflicted ? 'Resolve…' : 'Retry save'}
        </button>
      </ErrorToast>}
      {errorToast && <ErrorToast key={`app:${errorToast}`} message={errorToast} onDismiss={() => setErrorToast('')} />}
      {playerErrorToast && <ErrorToast key={`player:${playerErrorToast}`} message={playerErrorToast} onDismiss={() => setPlayerErrorToast('')} />}
    </div>
    <main>
      {narrow && !editMode && <div className="phone-account">{accountActions}</div>}
      <div className="edit-chrome"><div ref={titlebarRef} className="edit-titlebar">
        <a className="brand" href="/" aria-label="Playtab home" onClick={event => { event.preventDefault(); guardAll(() => window.location.assign('/')); }}><span className="brand-mark">♮</span>playtab<span className="brand-dot">.</span></a>
        <div className="edit-titlebar-menus">
          <details ref={fileMenu} className="wb-file-menu" onToggle={event => setFileMenuOpen(event.currentTarget.open)}>
            <summary>File<Icon name="chevron" size={12} /></summary>
            <div className="wb-file-items" onClick={event => { (event.currentTarget.parentElement as HTMLDetailsElement).open = false; }}>
              <button type="button" onClick={event => openNewScoreDialog(event.currentTarget)}><Icon name="plus" size={16} />New score…</button>
              <button type="button" onClick={() => importInput.current?.click()}><Icon name="file-in" size={16} />Import a tab…</button>
              <button type="button" disabled={saving} onClick={openCopyDialog}><Icon name="copy" size={16} />Save a copy…</button>
              <button type="button" onClick={() => playerControls.current?.openExport()}><Icon name="export" size={16} />Export…</button>
              {(dirty || pendingFret || hasDocumentEdits) && <>
                <span className="wb-file-separator" />
                <button type="button" className="wb-file-primary" disabled={saving} onClick={() => void saveCurrent()}><Icon name={savedId ? 'apply' : 'plus'} size={16} />{savedId ? 'Save changes' : '＋ Save to library'}</button>
                <button type="button" disabled={saving} onClick={() => askDiscard(() => restoreSnapshot(savedSnapshot.current ?? initialSnapshot.current))}><Icon name="clear" size={16} />Discard changes</button>
              </>}
              <span className="wb-file-heading">Open</span>
              {library.length === 0
                ? <button type="button" onClick={() => openTab({ kind: 'score', score: demo })}><Icon name="file" size={16} />Practice demo</button>
                : library.map(item => <button key={item.id} type="button" aria-current={savedId === item.id ? 'true' : undefined}
                  onClick={() => void openSong(item.id)}>{item.title}</button>)}
            </div>
          </details>
          <span ref={setViewHost} className="edit-titlebar-view" />
        </div>
        {editMode && <div className="edit-titlebar-commandbar"><EditorToolbar commands={commands} compact fileMenuOpen={fileMenuOpen}
          onOpenMenu={() => { const menu = fileMenu.current; if (menu?.open) { menu.open = false; setFileMenuOpen(false); } }} /></div>}
        {editMode && <button ref={partsMixerOpener} type="button" className="wb-titlebar-parts" aria-haspopup="dialog" aria-expanded={partsMixerOpen}
          onClick={() => setPartsMixerOpen(true)}><Icon name="parts" size={15} />Parts &amp; mixer</button>}
        <h1 className="visually-hidden">{scoreTitle}</h1>
        {narrow && editMode && <button type="button" className="edit-tools-toggle" aria-expanded={toolboxOpen} aria-controls="contextual-tools" onClick={() => setToolboxOpen(open => !open)}>Tools</button>}
        <div className="edit-titlebar-account-controls">
          <div className="wb-mode" role="group" aria-label="Mode">
            <button type="button" aria-pressed={!editMode} aria-disabled={!editMode || undefined}
              tabIndex={!editMode ? -1 : undefined} onClick={editMode ? toggleEditMode : undefined}>Practice</button>
            <button type="button" aria-pressed={editMode} aria-disabled={!editMode && preview?.readOnlyReason ? true : undefined}
              disabled={!editMode && Boolean(preview?.readOnlyReason)} tabIndex={editMode ? -1 : undefined} title={preview?.readOnlyReason}
              aria-describedby={preview?.readOnlyReason ? 'read-only-reason' : undefined} onClick={editMode ? undefined : toggleEditMode}>Edit</button>
          </div>
          <ProfileMenu onSignOut={signOutFromProfile} onOpenAppearance={openAppearance} />
        </div>
      </div>
      {tabBar}
      </div>
      <div className="workspace">
        {editMode && <div ref={setPartsHost} />}
        {preview?.readOnlyReason && <p id="read-only-reason" className="read-only-reason">{preview.readOnlyReason}</p>}
        {reading && <p role="status">Reading and converting your file…</p>}
        {message && !editMode && <p className="success" role="status">{message}</p>}
        {warnings.length > 0 && showWarnings && (editMode
          ? <aside className="import-notice wb-notice" role="note" aria-label="Import warnings"><details><summary><strong>Check your import</strong> · {warnings.length === 1 ? warnings[0] : `${warnings.length} notes`}</summary>{warnings.length > 1 && warnings.map(warning => <p key={warning}>{warning}</p>)}</details><button type="button" className="notice-dismiss" aria-label="Dismiss import warnings" onClick={() => setShowWarnings(false)}>×</button></aside>
          : <aside className="import-notice" role="note" aria-label="Import warnings"><div className="notice-heading"><strong>Check your import</strong><button type="button" className="notice-dismiss" aria-label="Dismiss import warnings" onClick={() => setShowWarnings(false)}>×</button></div>{warnings.map(warning => <p key={warning}>{warning}</p>)}</aside>)}
        <Player
          key="score"
          score={score}
          preview={preview}
          preferences={playerPreferences}
          appearance={appearance}
          colorModeRevision={colorModeRevision}
          onEditPart={editPart}
          onAddPart={openAddPartDialog}
          onMovePart={movePart}
          onRemovePart={requestPartRemoval}
          onPartChange={changePart}
          onPreferencesChange={changes => setPlayerPreferences(current => ({ ...current, ...changes }))}
          onTabNoteHover={editMode ? setTabNoteHover : undefined}
          tabNoteHoverDescriptionId={tabNoteHoverInfo?.selectedDetails ? 'tab-note-hover-card' : undefined}
          editing={editMode}
          editingSurface={editingSurface}
          showBoth={showBoth}
          onEditingSurfaceChange={selectEditingSurface}
          active={showing}
          selection={selection}
          passage={passage}
          onSelectionChange={next => {
            const addressed = next ? { ...next,
              sourceId: next.noteId === null ? undefined : preview?.sourceIdByModelNoteId?.get(next.noteId),
              sourceMeasureId: preview?.sourceIdentity?.measureIds[next.measure - 1],
              sourceBeatId: preview?.sourceBeatIdByAddress?.get(`${next.measure - 1}:${next.voice}:${next.beat - 1}`),
            } : null;
            // Moving to another location commits a valid buffered fret once;
            // an invalid one keeps the current selection and its error.
            if (addressed && pendingFretRef.current && !commitPendingFret()) return;
            if (addressed?.clickedSurface && showBoth && addressed.clickedSurface !== editingSurface) {
              partSurfaces.current[editedPartId] = addressed.clickedSurface;
              setEditingSurface(addressed.clickedSurface);
            }
            // A click on the notation staff names a pitch: the selection takes the string that plays it.
            const played = addressed && addressed.staffPitch !== undefined && addressed.kind !== 'note' ? staffSuggestion(addressed.staffPitch, preview, score) : null;
            setSelection(played && addressed ? { ...addressed, string: played.string } : addressed);
            if (pendingTie && addressed) completeTransition(addressed);
          }}
          onPassageChange={setPassage}
          onFretKey={handleFretKey}
          onPitchDrag={dragNoteToPitch}
          onNoteMove={moveNoteToBeat}
          onStemLength={changeStemLength}
          onNotationKey={code => { const id = altCommandFor(code); const command = id ? commands[id] : undefined; if (!command || command.disabled || command.hidden) return false; command.run(document.body); return true; }}
          onBeforeNavigate={commitPendingFret}
          onContextMenu={request => setContextMenu(request)} controlsRef={playerControls}
          onSelectionDelete={current => { if (passage) openClearRange(document.activeElement instanceof HTMLElement ? document.activeElement : null); else requestRemoval(current); }}
          exportBlockedReason={pendingFret ? 'Apply or clear the pending fret before exporting.' : null}
          editChrome={{ transport: transportHost, view: viewHost, parts: editMode ? partsHost : bandColumn ? partsHost : null, partsWorkspace: editMode,
            partsSettingsOpen: partsMixerOpen, onClosePartsSettings: () => setPartsMixerOpen(false), partsSettingsReturnFocus: partsMixerOpener }}
          onRenderResult={handleRenderResult}
          onPlayerError={message => setPlayerErrorToast(message ?? '')}
          sessionKey={session.current}
        />
        {tabNoteHover && tabNoteHoverInfo?.selectedDetails && <TabNoteHoverCard target={tabNoteHover}
          pitch={tabNoteHoverInfo.selectedDetails.pitch}
          duration={formatRhythmDuration(tabNoteHoverInfo.selectedRhythm!, tabNoteHoverInfo.selectedTriplet)}
          techniques={tabNoteHoverInfo.selectedTechniques}
          transitions={tabNoteHoverInfo.selectedTransitions} tied={tabNoteHoverInfo.selectedTie}
          marks={tabNoteHoverInfo.selectedMarks!.marks} />}
        <div className="wb-bottombar">
          {editMode && entryPanel === 'piano' && <div className="entry-dock">
            <PianoKeyboard pitches={keyboardPitches()}
              playable={pitch => placementFor(pitch, entryTuning, entryNeck, selection?.string ?? null, entryNut) !== null} onPress={enterPitch} />
          </div>}
          <span ref={setTransportHost} className="edit-titlebar-transport wb-transport" />
          {!editMode && <p className="wb-hint">Click a note to play from it · drag across notes to loop them</p>}
          {editMode && <div className="editor-status-bar" role="status" aria-label="Editor status">
            <span className="editor-status-selection" aria-label="Selection inspector">
              {statusSelection.split(' · ').flatMap((item, index) => index > 0
                ? [<span key={`separator-${index}`} aria-hidden="true"> · </span>, <span key={`selection-${index}`}>{item}</span>]
                : [<span key="selection-0">{item}</span>])}
            </span>
            {typingHere && <span className="editor-status-buffer">Fret {typedFret!.text} — type another digit for a two-digit fret</span>}
            {message && <span className="editor-status-message">{message}</span>}
            {clipboardStatus && <span className="editor-status-clipboard">{clipboardStatus}</span>}
            {pendingTie && <div className="editor-status-pending-connection" role="status">
              <span>{pendingTie.kind === 'tie' ? 'Origin' : `${capitalized(TRANSITION_NAMES[pendingTie.kind])} origin`}: measure {pendingTie.origin.measure}, beat {pendingTie.origin.beat}, string {pendingTie.origin.string}, fret {pendingTie.origin.fret}. Select the destination note.</span>
              <button type="button" disabled={selection?.kind !== 'note'} onClick={() => completeTransition(selection!)}>Use selected note</button>
              <button type="button" onClick={cancelPendingTransition}>Cancel {TRANSITION_NAMES[pendingTie.kind]}</button>
            </div>}
          </div>}
        </div>
      </div>
      <ContextMenu at={editMode ? contextMenu : null} entries={contextEntries} commands={commands} label="Score actions"
        onClose={() => { setContextMenu(null); documentRefocus(); }} />
    </main>
    {bandColumn && !editMode && <div className="edit-parts" ref={setPartsHost} />}
    {editMode && (!narrow || toolboxOpen) && <div id="contextual-tools" className={narrow ? 'contextual-tools-sheet' : 'contextual-tools-column'}>
      {narrow && <button type="button" className="contextual-tools-close" onClick={() => { setToolboxOpen(false); queryShown<HTMLElement>('.edit-tools-toggle[aria-controls="contextual-tools"]')?.focus(); }}>Close tools</button>}
      <ContextualToolbox surface={editingSurface} commands={commands} instrument={instrument} techniques={selectedTechniques} onHand={changeHand} />
    </div>}
    {editMode && entryPanel === 'fingerboard' && <aside className="entry-column" aria-label="Fingerboard">
      <Fingerboard tuning={entryTuning} neck={entryNeck} nut={entryNut} selectedString={selection?.string ?? null}
        selectedNotes={selectedFingerboardNotes} onPress={enterPosition} />
    </aside>}
    <FretDialog open={fretDialogOpen} value={fretDraft} error={error} onChange={value => { setFretDraft(value); setError(''); }}
      onApply={applyFretDialog} onClose={() => { setFretDialogOpen(false); setFretEdit(null); setError(''); }}
      returnFocus={fretDialogOpener as React.RefObject<HTMLElement | null>} />
    <DeleteMeasureDialog pending={pendingMeasureDeletion} onConfirm={confirmDeleteMeasure} onClose={() => setPendingMeasureDeletion(null)} returnFocus={deleteMeasureOpener} />
    <MeterDialog target={meterTarget} onApply={confirmMeterChange} onClose={() => setMeterTarget(null)} returnFocus={meterOpener} />
    <RepeatDialog target={repeatTarget} onAdd={confirmRepeat} onAddEndings={addRepeatEndings} onRequestRemoval={previewRepeatRemoval}
      onClose={() => setRepeatTarget(null)} returnFocus={repeatOpener} />
    <MeasureRepeatChoiceDialog target={measureRepeatChoiceTarget} onApply={applyMeasureRepeatChoice}
      onClose={() => setMeasureRepeatChoiceTarget(null)} returnFocus={measureRepeatChoiceOpener} />
    <RepeatRemovalDialog removal={repeatRemoval} error={repeatRemovalError} onConfirm={confirmRepeatRemoval} onClose={() => setRepeatRemoval(null)} />
    <GraceDialog strings={editedStrings} target={graceTarget} onApply={confirmGrace} onRemove={removeGraceGroup} onClose={() => setGraceTarget(null)} returnFocus={graceOpener} />
    <AnchorDialog target={anchorTarget} onApply={applyAnchor} onClose={() => setAnchorTarget(null)} returnFocus={anchorOpener} />
    <LyricDialog target={lyricTarget} onApply={applyLyric} onClose={() => setLyricTarget(null)} returnFocus={textOpener} />
    <StandaloneTextDialog target={standaloneTarget && { initialText: standaloneTarget.base.lyricsSection ?? '' }} onApply={applyStandalone}
      onClose={() => setStandaloneTarget(null)} returnFocus={textOpener} />
    <PasteDialog target={pasteTarget} clipboard={clipboard} onApply={applyPaste} onClose={() => setPasteTarget(null)} returnFocus={textOpener} />
    <CutDialog target={cutTarget} onConfirm={confirmCut} onClose={() => setCutTarget(null)} returnFocus={textOpener} />
    <NewScoreDialog open={newScoreOpen} onCreate={createNewScore} onClose={() => setNewScoreOpen(false)} returnFocus={newScoreOpener} />
    <KeyboardHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    <AddPartDialog open={addPartOpen} partNames={(preview?.score.tracks ?? []).map(track => (track.name ?? '').replaceAll('\u00a0', ' '))} onAdd={addPart}
      onClose={() => setAddPartOpen(false)} returnFocus={textOpener} />
    <RemovePartDialog pending={partRemoval} onConfirm={removePart} onClose={() => setPartRemoval(null)} returnFocus={textOpener} />
    <SettingsDialog target={settingsTarget} display={appearance} onApply={applySettings} onClose={() => setSettingsTarget(null)} returnFocus={textOpener} />
    <PartsDialog target={partsTarget} names={partsListing.names} order={partsListing.order} notice={partsNotice}
      onSelect={index => { setPartsNotice(''); editPart(index); }} onAdd={openAddPartDialog}
      onRemove={opener => { setPartsNotice(''); requestPartRemoval(0, opener); }}
      onApply={applyPartSettings} onClose={() => setPartsOpen(false)} returnFocus={textOpener} />
    <TempoDialog target={tempoTarget} onApply={applyTempo} onClose={() => setTempoTarget(null)} returnFocus={textOpener} />
    <FeelDialog target={feelTarget} onApply={applyFeel} onClose={() => setFeelTarget(null)} returnFocus={textOpener} />
    <BendDialog target={bendTarget} onApply={applyBend} onClose={() => setBendTarget(null)} returnFocus={bendOpener} />
    <PickupDialog target={pickupTarget} onApply={confirmPickupChange} onClose={() => setPickupTarget(null)} returnFocus={pickupOpener} />
    <DuplicateMeasureDialog pending={pendingDuplication} onConfirm={confirmDuplicateMeasure} onClose={() => setPendingDuplication(null)} returnFocus={duplicateOpener} />

    <InsertBeatDialog strings={editedStrings} open={insertOpen} initialString={selection?.string ?? 1} error={error} onInsert={confirmInsertBeat}
      onClose={() => setInsertOpen(false)} returnFocus={insertOpener} />
    <RemovalDialog pending={pendingRemoval} onConfirm={confirmRemoval} onClose={() => setPendingRemoval(null)} returnFocus={removalOpener} onFocusFallback={documentRefocus} />
    <SaveCopyDialog open={copyOpen} initialTitle={copyTitle} saving={saving} onClose={() => setCopyOpen(false)} onSave={title => {
      setCopyOpen(false);
      if (!commitPendingFret()) {
        requestAnimationFrame(() => queryShown<HTMLInputElement>('[aria-label="Fret"]')?.focus({ preventScroll: true }));
        return;
      }
      void save(title);
    }} />
    <LeaveDialog open={leaveOpen} error={guardError} saving={saving} onCancel={cancelLeave}
      onDiscard={discardAndLeave}
      onSaveAndContinue={() => void saveAndContinue()} />
    <DiscardDialog open={discardOpen} onCancel={() => setDiscardOpen(false)} onDiscard={() => void confirmDiscard()} />
    <ConflictDialog open={conflictOpen} onKeep={() => setConflictOpen(false)}
      onSaveCopy={() => { setConflictOpen(false); requestAnimationFrame(openCopyDialog); }}
      onReload={() => { setConflictOpen(false); askDiscard(() => reloadSavedVersion()); }} />
    <AppearancePanel ref={appearancePanel} appearance={appearance}
      onChange={settings => { setAppearance(settings); writeColourMode(settings.colorMode); }} />
    <input ref={importInput} className="visually-hidden" aria-hidden="true" aria-label="Choose tablature file" type="file" tabIndex={-1} accept=".txt,.json,.xml,.musicxml,.tef,.pdf,.gp3,.gp4,.gp5,.gpx,.gp,.gtp" disabled={reading}
      onChange={e => { void readFile(e.target.files?.[0]); e.target.value = ''; }} />
  </div>;
}
