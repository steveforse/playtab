// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/frontend/App';
import { fretApply, openContextSubmenu, runContextCommand, selectedContextVoice, withRibbonCommand, fretInput, captureMockPlayerSelection, selectMockPlayerPosition, mockTabNote } from './support/ribbon-command';
import { retainPreviewIdentities } from './support/preview-identities';
import { demo } from '../../app/frontend/music/score';
import { exportAscii } from '../../app/frontend/music/ascii';

// Full App renders take about five seconds each under a loaded coverage run.
vi.setConfig({ testTimeout: 15000 });

const { readMusicXml, promoteNativeScore, musicXmlEditorState, applyMusicXmlEdits, addMusicXmlNote, addMusicXmlRepeat, addMusicXmlEndings, inspectMusicXmlRepeats, inspectMusicXmlRepeatEndings, removeMusicXmlRepeat, removeMusicXmlNotes, changeMusicXmlDuration, changeMusicXmlMeter, changeMusicXmlMeasureLength, restoreMusicXmlMeasureLength, connectMusicXmlTie, inspectMusicXmlTie, removeMusicXmlTie, inspectMusicXmlDuration, inspectMusicXmlMeterRange, insertMusicXmlBeat, createMusicXmlTriplet, removeMusicXmlTriplet, inspectMusicXmlTriplet, insertMusicXmlMeasure, duplicateMusicXmlMeasure, deleteMusicXmlMeasure, sourceTabNoteRecords } = vi.hoisted(() => ({ readMusicXml: vi.fn(), promoteNativeScore: vi.fn(), musicXmlEditorState: vi.fn(), applyMusicXmlEdits: vi.fn(), addMusicXmlNote: vi.fn(), addMusicXmlRepeat: vi.fn(), addMusicXmlEndings: vi.fn(), inspectMusicXmlRepeats: vi.fn(() => []), inspectMusicXmlRepeatEndings: vi.fn(() => null), removeMusicXmlRepeat: vi.fn(), removeMusicXmlNotes: vi.fn(), changeMusicXmlDuration: vi.fn(), changeMusicXmlMeter: vi.fn(), changeMusicXmlMeasureLength: vi.fn(), restoreMusicXmlMeasureLength: vi.fn(), connectMusicXmlTie: vi.fn(), inspectMusicXmlTie: vi.fn(() => ({ canRemove: false })), removeMusicXmlTie: vi.fn(), inspectMusicXmlDuration: vi.fn(() => ({ denominator: 4, dots: 0, rest: false })), inspectMusicXmlMeterRange: vi.fn(() => ({ firstMeasure: 1, lastMeasure: 2 })), insertMusicXmlBeat: vi.fn(), createMusicXmlTriplet: vi.fn(), removeMusicXmlTriplet: vi.fn(), inspectMusicXmlTriplet: vi.fn(() => ({ triplet: false, canRemove: false })), insertMusicXmlMeasure: vi.fn(), duplicateMusicXmlMeasure: vi.fn(), deleteMusicXmlMeasure: vi.fn(), sourceTabNoteRecords: vi.fn(() => []) }));
const { createBlankMusicXml } = vi.hoisted(() => ({ createBlankMusicXml: vi.fn() }));
const { copyMusicXmlMeasures, pasteMusicXmlMeasures, cutMusicXmlMeasures } = vi.hoisted(() => ({ copyMusicXmlMeasures: vi.fn(), pasteMusicXmlMeasures: vi.fn(), cutMusicXmlMeasures: vi.fn() }));
const { connectMusicXmlTransition, inspectMusicXmlTransitions, removeMusicXmlTransition } = vi.hoisted(() => ({
  connectMusicXmlTransition: vi.fn(), inspectMusicXmlTransitions: vi.fn(() => []), removeMusicXmlTransition: vi.fn() }));
const { inspectMusicXmlScoreSettings, applyMusicXmlScoreSettings, inspectMusicXmlTempo, setMusicXmlLocalTempo } = vi.hoisted(() => ({
  inspectMusicXmlScoreSettings: vi.fn(), applyMusicXmlScoreSettings: vi.fn(), inspectMusicXmlTempo: vi.fn(), setMusicXmlLocalTempo: vi.fn() }));
const { inspectMusicXmlAnchor, changeMusicXmlAnchor, inspectMusicXmlLyrics, setMusicXmlLyric, setMusicXmlStandaloneLyrics } = vi.hoisted(() => ({
  inspectMusicXmlAnchor: vi.fn(), changeMusicXmlAnchor: vi.fn(), inspectMusicXmlLyrics: vi.fn(), setMusicXmlLyric: vi.fn(), setMusicXmlStandaloneLyrics: vi.fn() }));
const { inspectMusicXmlNoteTechniques, setMusicXmlBend, setMusicXmlHand } = vi.hoisted(() => ({
  inspectMusicXmlNoteTechniques: vi.fn(() => ({ picking: 'none', fretting: 'none', bend: 'none' })), setMusicXmlBend: vi.fn(), setMusicXmlHand: vi.fn() }));
const { applyMusicXmlGraceGroup, inspectMusicXmlGraceGroup, removeMusicXmlGraceGroup, removeMusicXmlGrace } = vi.hoisted(() => ({
  applyMusicXmlGraceGroup: vi.fn(), inspectMusicXmlGraceGroup: vi.fn(), removeMusicXmlGraceGroup: vi.fn(), removeMusicXmlGrace: vi.fn() }));
// Each notation edit returns the source with a mark of its own so the score changes.
const notationMocks = vi.hoisted(() => {
  const edit = (name: string) => vi.fn((source: string) => `${source}<!--${name}-->`);
  return {
    inspectMusicXmlMarks: vi.fn(() => ({ rest: false, marks: [] as string[] })), setMusicXmlMarks: edit('marks'),
    inspectMusicXmlDynamics: vi.fn(() => ({ dynamic: null as string | null, hairpin: null as string | null })), setMusicXmlDynamic: edit('dynamic'),
    addMusicXmlHairpin: edit('hairpin'), removeMusicXmlHairpin: edit('no-hairpin'),
    inspectMusicXmlSpanners: vi.fn(() => ({ slur: false, glissando: false, ottava: null as string | null })),
    addMusicXmlSlur: edit('slur'), removeMusicXmlSlur: edit('no-slur'), addMusicXmlGraceSlur: edit('grace-slur'), removeMusicXmlGraceSlur: edit('no-grace-slur'), addMusicXmlGlissando: edit('glissando'), removeMusicXmlGlissando: edit('no-glissando'),
    addMusicXmlOttava: edit('ottava'), removeMusicXmlOttava: edit('no-ottava'), addMusicXmlSlurRange: edit('slur-range'), removeMusicXmlSlurRange: edit('no-slur-range'), addMusicXmlOttavaRange: edit('ottava-range'), removeMusicXmlOttavaRange: edit('no-ottava-range'),
    inspectMusicXmlSpelling: vi.fn(() => ({ spelling: 'auto', available: ['auto', 'sharp', 'flat'] })), setMusicXmlSpelling: edit('spelling'), transposeMusicXmlBeats: edit('moved'),
    inspectMusicXmlNoteStyle: vi.fn(() => ({ stem: 'auto', notehead: 'normal', cue: false, rest: false })), setMusicXmlStems: edit('stems'), setMusicXmlNoteheads: edit('noteheads'), setMusicXmlBeams: edit('beams'), setMusicXmlCues: edit('cues'), setMusicXmlColors: edit('colors'), setMusicXmlCourtesy: edit('courtesy'), inspectSticking: vi.fn(() => null), inspectMusicXmlPedal: vi.fn(() => false), addMusicXmlPedal: edit('pedal'), removeMusicXmlPedal: edit('no-pedal'), toggleSticking: edit('sticking'),
    inspectMusicXmlClef: vi.fn(() => ({ here: null as string | null, effective: null as string | null })), setMusicXmlClef: edit('clef'),
    inspectMusicXmlKey: vi.fn(() => ({ here: null as number | null, effective: 0 })), setMusicXmlKey: edit('key'),
    inspectMusicXmlNavigation: vi.fn(() => [] as string[]), setMusicXmlNavigation: edit('navigation'),
  };
});
vi.mock('../../app/frontend/Player', () => ({
  Player: ({ onPreferencesChange, onSelectionChange, onPassageChange, onFretKey, onBeforeNavigate, onEditingSurfaceChange, onTabNoteHover, editingSurface, showBoth, selection, onSelectionDelete, editing, exportBlockedReason, onRenderResult, onContextMenu, controlsRef,
    onEditPart, onAddPart, onMovePart, onRemovePart, onPartChange, onPitchDrag, onNoteMove, onNotationKey }: any) => <>
    {captureMockPlayerSelection(onSelectionChange)}
    {onTabNoteHover && selection && <button type="button" data-testid="hover-note" onClick={() => onTabNoteHover({ selection, x: 5, y: 5, source: 'pointer' })}>Hover note</button>}
    <button type="button" data-testid="edit-part" onClick={() => onEditPart?.(1, selection)}>Edit part 2</button>
    <button type="button" data-testid="add-part" onClick={event => onAddPart?.(event.currentTarget)}>Add part here</button>
    <button type="button" data-testid="move-part" onClick={() => onMovePart?.(1, 'up')}>Move part 2</button>
    <button type="button" data-testid="remove-part" onClick={event => onRemovePart?.(1, event.currentTarget)}>Remove part 2</button>
    <button type="button" data-testid="remove-edited-part" onClick={event => onRemovePart?.(0, event.currentTarget)}>Remove part 1</button>
    <button type="button" data-testid="rename-part" onClick={() => onPartChange?.(1, { name: 'Lead' })}>Rename part 2</button>
    {controlsRef && (controlsRef.current = { canPlay: true, playFrom: () => { (window as any).__played = 'from'; }, playSelection: () => { (window as any).__played = 'selection'; }, playPitch: (pitch: number) => { (window as any).__pitchPlayed = pitch; }, openExport: () => { (window as any).__exported = true; } }) && null}
    <button type="button" data-testid="context-beat" onClick={() => onContextMenu?.({ x: 5, y: 5, scope: 'beat' })}>Context beat</button>
    <button type="button" data-testid="context-range" onClick={() => onContextMenu?.({ x: 5, y: 5, scope: 'range' })}>Context range</button>
    <button type="button" data-testid="choose-range" onClick={() => onPassageChange?.({
      start: { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null },
      end: { track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 2, graceIndex: null, graceGroupId: null } })}>Choose range</button>
    {['1', '2', '3', '4', '5', '9', '0', 'Enter', 'Escape', 'Backspace', 'Tab', 'c', 'r', 'h', '+', "'", '.', 'q'].map(key => <button key={key} type="button" data-testid={`key-${key}`} onClick={() => { if (!onFretKey?.(selection, key) && key === 'Backspace') onSelectionDelete?.(selection); }}>{`Key ${key}`}</button>)}
    <button type="button" data-testid="navigate" onClick={() => onBeforeNavigate?.()}>Navigate</button>
    <button type="button" data-testid="render-ok" onClick={() => onRenderResult?.({ ok: true })}>Rendered</button>
    <button type="button" data-testid="render-fail" onClick={() => onRenderResult?.({ ok: false, message: 'Layout failed.' })}>Render failed</button>
    <button type="button" data-testid="player" onClick={() => onPreferencesChange?.({ speed: 1.1 })}>Player</button>
    <span data-testid="export-blocked">{exportBlockedReason ?? ''}</span>
    {editing && <>
      <div role="group" aria-label="Editing surface">
        <button type="button" aria-pressed={editingSurface === 'notation' || showBoth} onClick={() => onEditingSurfaceChange?.('notation')}>Notation</button>
        <button type="button" aria-pressed={editingSurface === 'tab' || showBoth} onClick={() => onEditingSurfaceChange?.('tab')}>Tablature</button>
      </div>
      <button type="button" data-testid="choose-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null })}>Choose note</button>
      <button type="button" data-testid="choose-grace" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 2, kind: 'note', noteId: 5, graceIndex: 0, graceGroupId: 'g1' })}>Choose grace</button>
      <button type="button" data-testid="choose-next-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 2, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 2, graceIndex: null, graceGroupId: null })}>Choose next note</button>
      <button type="button" data-testid="choose-empty" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 2, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null })}>Choose empty</button>
      <button type="button" data-testid="choose-empty-string4" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 4, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null })}>Choose empty string 4</button>
      <button type="button" data-testid="choose-notation-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: null, fret: null, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null })}>Choose notation note</button>
      <button type="button" data-testid="choose-staff-alternatives" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 3, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 55, staffAlternatives: [62, 59] })}>Choose staff alternatives</button>
      <button type="button" data-testid="choose-staff-pitch" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: null, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 55 })}>Choose staff pitch</button>
      <button type="button" data-testid="choose-staff-nowhere" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: null, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 10 })}>Choose staff nowhere</button>
      {['KeyS', 'KeyQ'].map(code => <button key={code} type="button" data-testid={`alt-${code}`} onClick={() => onNotationKey?.(code)}>Alt {code}</button>)}
      <button type="button" data-testid="note-move" onClick={() => onNoteMove?.(selection, { ...selection, measure: 2, noteId: 2 })}>Move note</button>
      <button type="button" data-testid="note-move-voice" onClick={() => onNoteMove?.(selection, { ...selection, measure: 2, voice: 2, noteId: 2 })}>Move note voice</button>
      <button type="button" data-testid="note-move-grace" onClick={() => onNoteMove?.(selection, { ...selection, graceIndex: 0 })}>Move note grace</button>
      <button type="button" data-testid="pitch-drag" onClick={() => onPitchDrag?.(selection, 57)}>Drag pitch</button>
      <button type="button" data-testid="delete-empty" onClick={() => onSelectionDelete?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 2, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null })}>Delete empty</button>
    </>}
  </>,
  defaultPlayerPreferences: () => ({
    speed: 1, volume: 1, loop: false, metronome: false, barsPerRow: 4, lyricsColumns: 2,
    scoreView: 'continuous', scrollDirection: 'vertical', showChordDiagrams: false,
    hideTabClef: false, soundFontId: 'musescore-general-lite',
  }),
}));
const partMocks = vi.hoisted(() => ({
  setEditedPart: vi.fn((source: string) => `${source}<!--edited-->`),
  addMusicXmlPart: vi.fn((source: string) => ({ source: `${source}<!--added-->`, partId: 'P3' })),
  moveMusicXmlPart: vi.fn((source: string) => `${source}<!--moved-->`),
  removeMusicXmlPart: vi.fn((source: string) => `${source}<!--removed-->`),
  partNoteCount: vi.fn(() => 8),
  setPartInstrument: vi.fn((source: string) => `${source}<!--renamed-->`),
}));
vi.mock('../../app/frontend/music/editor/parts', async importOriginal => ({ ...(await importOriginal<object>()), ...partMocks }));
vi.mock('../../app/frontend/music/musicxml', () => ({
  readMusicXml, promoteNativeScore, createBlankMusicXml, OPEN_G_TUNING: [62, 59, 55, 50, 67],
  toImportedScoreDocument: (preview: any, warnings: string[]) => ({
    version: 2, kind: 'musicxml', title: preview.score.title, sourceName: preview.filename,
    sourceFormat: preview.sourceFormat, source: preview.source, warnings,
  }),
}));
const feelMocks = vi.hoisted(() => ({
  inspectMusicXmlFeel: vi.fn(() => ({ feel: 'straight', inherited: 'straight', local: false, opening: false })),
  setMusicXmlFeel: vi.fn((source: string) => source),
  measureTabVoices: vi.fn(() => ['1']),
  addMusicXmlVoice: vi.fn((): { source: string; voice: string } => { throw new Error('This measure uses other voices, which Playtab does not edit.'); }),
  removeMusicXmlVoice: vi.fn((source: string) => source),
}));
vi.mock('../../app/frontend/music/musicxml-editor', () => ({ musicXmlEditorState, applyMusicXmlEdits, addMusicXmlNote, copyMusicXmlMeasures, pasteMusicXmlMeasures, cutMusicXmlMeasures, inspectMusicXmlTransitions, removeMusicXmlTransition,
  connectMusicXmlTransition: (source: string, score: unknown, kind: string, origin: unknown, destination: unknown) =>
    kind === 'tie' ? connectMusicXmlTie(source, score, origin, destination) : connectMusicXmlTransition(source, score, kind, origin, destination),
  inspectMusicXmlScoreSettings, applyMusicXmlScoreSettings, inspectMusicXmlTempo, setMusicXmlLocalTempo,
  TEMPO_LIMITS: { min: 30, max: 240 }, TEMPO_DURATION_LIMIT: 64, TUNING_LIMITS: { min: 36, max: 96 }, CAPO_LIMIT: 12, graceBeatPlacement: () => null, defaultFifthCapo: (capo: number) => capo > 0 ? capo + 5 : null, inspectMusicXmlAnchor, changeMusicXmlAnchor, ANCHOR_TEXT_LIMIT: 160, LYRIC_VERSES: 8, STANDALONE_LYRICS_LIMIT: 20000,
  inspectMusicXmlLyrics, setMusicXmlLyric, setMusicXmlStandaloneLyrics,
  inspectMusicXmlFeel: feelMocks.inspectMusicXmlFeel, setMusicXmlFeel: feelMocks.setMusicXmlFeel,
  measureTabVoices: feelMocks.measureTabVoices, addMusicXmlVoice: feelMocks.addMusicXmlVoice, removeMusicXmlVoice: feelMocks.removeMusicXmlVoice,
  chordSpellingName: (chord: { step: string; alter: number; quality: string; bass: { step: string } | null }) => `${chord.step}${chord.alter === -1 ? '♭' : chord.alter === 1 ? '♯' : ''}${chord.quality === 'minor' ? 'm' : chord.quality === 'major' ? '' : chord.quality}${chord.bass ? `/${chord.bass.step}` : ''}`,
  inspectMusicXmlNoteTechniques, setMusicXmlBend, setMusicXmlHand, applyMusicXmlGraceGroup, inspectMusicXmlGraceGroup, removeMusicXmlGraceGroup, removeMusicXmlGrace, addMusicXmlRepeat, addMusicXmlEndings, inspectMusicXmlRepeats, inspectMusicXmlRepeatEndings, removeMusicXmlRepeat, removeMusicXmlNotes, changeMusicXmlDuration, changeMusicXmlMeter, changeMusicXmlMeasureLength, restoreMusicXmlMeasureLength, connectMusicXmlTie, inspectMusicXmlTie, removeMusicXmlTie, inspectMusicXmlDuration, inspectMusicXmlMeterRange, insertMusicXmlBeat, createMusicXmlTriplet, removeMusicXmlTriplet, inspectMusicXmlTriplet, insertMusicXmlMeasure, duplicateMusicXmlMeasure, deleteMusicXmlMeasure, sourceTabNoteRecords, ...notationMocks }));

const response = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });
const score = structuredClone(demo);
const preview = {
  id: 'preview-1', source: '<score-partwise version="4.0"/>', filename: 'import.musicxml', sourceFormat: 'musicxml',
  score: { title: 'Imported tune', masterBars: [{}] }, tuningLabel: 'g C G C D', lyricsSection: 'VERSE\nThere once was a ship',
};

function file(name: string, contents = '', size = contents.length) {
  const value = new File([contents], name);
  Object.defineProperty(value, 'text', { value: async () => contents });
  Object.defineProperty(value, 'size', { value: size });
  return value;
}

function selectFile(name: string, contents = '', size = contents.length) {
  const input = screen.getAllByLabelText('Choose tablature file').at(-1)!;
  fireEvent.change(input, { target: { files: [file(name, contents, size)] } });
}

function openImport() {
  fireEvent.click(screen.getByRole('button', { name: /Import a tab/ }));
}


// Finds an editor command in the ribbon: its own button, or the item in
// the ribbon menu that lists it (the Properties panel no longer offers
// commands). A menu left open is closed with its button again.

function runCommand(name: string) {
  withRibbonCommand(name, element => fireEvent.click(element));
}

// Whether a ribbon command is unavailable; its menu is closed again.
function commandDisabled(name: string) {
  return withRibbonCommand(name, (element, close) => {
    const disabled = element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true';
    close();
    return disabled;
  });
}

// A ribbon command's text, with the reason shown when it is unavailable.
function commandText(name: string) {
  return withRibbonCommand(name, (element, close) => {
    const value = `${element.textContent ?? ''} ${element.getAttribute('title') ?? ''}`;
    close();
    return value;
  });
}

describe('workspace application', () => {
  beforeAll(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); readMusicXml.mockReset(); promoteNativeScore.mockReset(); musicXmlEditorState.mockReset(); applyMusicXmlEdits.mockReset(); addMusicXmlNote.mockReset(); addMusicXmlRepeat.mockReset(); inspectMusicXmlRepeats.mockReset(); removeMusicXmlNotes.mockReset(); changeMusicXmlDuration.mockReset(); changeMusicXmlMeter.mockReset(); changeMusicXmlMeasureLength.mockReset(); connectMusicXmlTie.mockReset(); inspectMusicXmlTie.mockReset(); removeMusicXmlTie.mockReset(); inspectMusicXmlDuration.mockReset(); inspectMusicXmlMeterRange.mockReset(); insertMusicXmlBeat.mockReset(); createMusicXmlTriplet.mockReset(); removeMusicXmlTriplet.mockReset(); inspectMusicXmlTriplet.mockReset(); insertMusicXmlMeasure.mockReset(); duplicateMusicXmlMeasure.mockReset(); deleteMusicXmlMeasure.mockReset(); sourceTabNoteRecords.mockReset(); sourceTabNoteRecords.mockReturnValue([]); inspectMusicXmlRepeats.mockReturnValue([]); inspectMusicXmlTie.mockReturnValue({ canRemove: false }); inspectMusicXmlDuration.mockReturnValue({ denominator: 4, dots: 0, rest: false }); inspectMusicXmlMeterRange.mockReturnValue({ firstMeasure: 1, lastMeasure: 2 }); inspectMusicXmlTriplet.mockReturnValue({ triplet: false, canRemove: false }); });
  afterEach(() => { addMusicXmlEndings.mockReset(); inspectMusicXmlRepeatEndings.mockReset(); inspectMusicXmlRepeatEndings.mockReturnValue(null); removeMusicXmlRepeat.mockReset(); });
  afterEach(() => { createBlankMusicXml.mockReset(); copyMusicXmlMeasures.mockReset(); pasteMusicXmlMeasures.mockReset(); cutMusicXmlMeasures.mockReset(); connectMusicXmlTransition.mockReset(); removeMusicXmlTransition.mockReset(); inspectMusicXmlTransitions.mockReset(); inspectMusicXmlTransitions.mockReturnValue([]); inspectMusicXmlScoreSettings.mockReset(); applyMusicXmlScoreSettings.mockReset(); inspectMusicXmlTempo.mockReset(); setMusicXmlLocalTempo.mockReset(); inspectMusicXmlAnchor.mockReset(); changeMusicXmlAnchor.mockReset(); inspectMusicXmlLyrics.mockReset(); setMusicXmlLyric.mockReset(); setMusicXmlStandaloneLyrics.mockReset(); inspectMusicXmlNoteTechniques.mockReset(); inspectMusicXmlNoteTechniques.mockReturnValue({ picking: 'none', fretting: 'none', bend: 'none' }); setMusicXmlBend.mockReset(); setMusicXmlHand.mockReset(); applyMusicXmlGraceGroup.mockReset(); inspectMusicXmlGraceGroup.mockReset(); removeMusicXmlGraceGroup.mockReset(); removeMusicXmlGrace.mockReset(); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it('clears a partial range to rests and routes range clipboard shortcuts', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    const beat = () => ({ isRest: false, graceType: 0, notes: [{}] });
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat(), beat()] }] }] }] }] } }));
    removeMusicXmlNotes.mockImplementation((source: string) => ({ source: `${source}<rest/>`, dependencies: ['hammer-on to m1 e3'] }));
    render(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.keyDown(document.body, { key: 'c', ctrlKey: true });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByTestId('choose-range'));
    expect(screen.getAllByText('M1 B1 – M1 B2 selected')).toHaveLength(1);
    fireEvent.keyDown(document.body, { key: 'c', ctrlKey: true });
    expect(screen.getByRole('alert').textContent).toContain('Select whole measures to copy');
    fireEvent.keyDown(document.body, { key: 'x', metaKey: true });
    expect(screen.getByRole('alert').textContent).toContain('Select whole measures to cut');
    fireEvent.click(screen.getByTestId('key-Backspace'));
    const dialog = screen.getByRole('dialog', { name: 'Clear range', hidden: true });
    expect(dialog.textContent).toContain('Clear M1 B1 – M1 B2?');
    expect(dialog.textContent).toContain('Also removes or disconnects: hammer-on to m1 e3');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear', hidden: true }));
    expect(screen.getByText('Cleared M1 B1 – M1 B2; it now holds rests.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Undo: Clear M1 B1 – M1 B2');
  });

  it('promotes a native rhythm edit as one undoable MusicXML change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    changeMusicXmlDuration.mockReturnValue('<score-partwise><rhythm/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}] } }));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: '1/16 duration' }));
    expect(changeMusicXmlDuration).toHaveBeenCalledWith('<score-partwise/>', expect.anything(),
      { measure: 0, beat: 0, voice: 0 }, 16, false);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo', exact: true }).hasAttribute('disabled')).toBe(false);
    inspectMusicXmlDuration.mockReturnValue({ denominator: 1, dots: 0, rest: false });
    fireEvent.click(screen.getByRole('button', { name: 'Whole note duration' }));
    expect(changeMusicXmlDuration).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), { measure: 0, beat: 0, voice: 0 }, 1, false);
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('whole duration');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    inspectMusicXmlDuration.mockReturnValue({ denominator: 8, dots: 1, rest: false });
    runCommand('Dotted');
    expect(changeMusicXmlDuration).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), { measure: 0, beat: 0, voice: 0 }, 8, true);
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Dotted 1/8 duration');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    changeMusicXmlDuration.mockImplementation(() => { throw new Error('Not enough rest space in this measure.'); });
    fireEvent.click(screen.getByRole('button', { name: '1/2 duration' }));
    expect(screen.getByRole('alert').textContent).toContain('Not enough rest space');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it.each([false, true])('promotes a native measure insertion and restores it with Undo [session identities: %s]', async (withIdentity) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    insertMusicXmlMeasure.mockReturnValue('<score-partwise><new-measure/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}] } }));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Insert measure after');
    expect(insertMusicXmlMeasure).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), 0, 'after');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Set range start');
    runCommand('Insert measure before');
    expect(insertMusicXmlMeasure).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 0, 'before');
    expect(screen.getByText('Playback selection cleared after inserting a measure.')).toBeTruthy();
    if (sessionIdentity) {
      expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    } else {
      expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
    }
  });

  it('does nothing when Delete is pressed on a native position that holds no note', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-Backspace'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not switch to another part while a typed fret is not a number', async () => {
    const source = '<score-partwise version="4.0"><part id="P1"/><part id="P2"/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, partIds: ['P1', 'P2'],
      score: { ...preview.score, tracks: [{ name: 'Banjo', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [] }] }, { name: 'Guitar', staves: [{ tuning: [64, 59, 55, 50, 45, 40], bars: [] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('band.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByTestId('edit-part'));
    partMocks.setEditedPart.mockClear();
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '1a' } });
    fireEvent.click(screen.getByTestId('edit-part'));
    expect(partMocks.setEditedPart).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
  });

  it('clears a playback range when its bar is duplicated, and refuses a duplication of a score that changed meanwhile', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    duplicateMusicXmlMeasure.mockReturnValue({ source: '<score-partwise><copied/></score-partwise>', excluded: [] });
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-range'));
    runCommand('Duplicate measure…');
    const dialog = screen.getByRole('dialog', { name: 'Duplicate measure' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duplicate measure', exact: true }));
    expect(screen.getByText(/Playback selection cleared after duplicating/)).toBeTruthy();
    // A second preview, then the score changes under it.
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Duplicate measure…');
    runCommand('Staccato');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Duplicate measure', hidden: true })).getByRole('button', { name: 'Duplicate measure', exact: true, hidden: true }));
    expect(screen.getByRole('alert').textContent).toContain('score changed since this duplication preview');
  });

  it('retains playback endpoints when a different measure is deleted', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    deleteMusicXmlMeasure.mockReturnValue({ source: '<score-partwise><deleted/></score-partwise>',
      noteCount: 0, restCount: 1, labelCount: 0 });
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: Array(source.includes('deleted') ? 2 : 3).fill({}) } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Set range start');
    selectMockPlayerPosition(mockTabNote({ measure: 2 }));
    runCommand('Delete measure…');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete measure' }))
      .getByRole('button', { name: 'Delete measure', exact: true }));
    expect(screen.getByText('Measure deleted. Playback selection moved with surviving measures.')).toBeTruthy();
  });

  it('edits a fret, dots the beat, sets and clears the range, and opens the help, each from its own command', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    const undoEnabled = () => !screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled');
    // Fret correction is available from the score context menu.
    fireEvent.change(fretInput(), { target: { value: '1' } });
    fireEvent.click(fretApply());
    expect(undoEnabled()).toBe(true);
    undo();
    // A dotted value, and a range set from its two ends and cleared again.
    runCommand('Dotted');
    undo();
    runCommand('Set range start');
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Set range end');
    expect(commandDisabled('Clear selection')).toBe(false);
    runCommand('Clear selection');
    expect(commandDisabled('Clear selection')).toBe(true);
    fireEvent.click(screen.getByTestId('choose-empty-string4'));
    const addFret = fretInput();
    fireEvent.change(addFret, { target: { value: '1' } });
    fireEvent.click(fretApply());
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Fret 1');
    expect(undoEnabled()).toBe(true);
    undo();
    runCommand('Keyboard help…');
    expect(screen.getByRole('dialog', { name: 'Keyboard help', hidden: true })).toBeTruthy();
  });

  it.each([
    { warnings: ['Only one thing to check.'], mode: 'Practice' },
    { warnings: ['Only one thing to check.', 'Review the imported rhythm.'], mode: 'Edit' },
  ])('shows and dismisses import warnings in $mode', async ({ warnings, mode }) => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>' };
    readMusicXml.mockReturnValue(imported);
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    fetchMock.mockResolvedValueOnce(response({ musicxml: imported.source, warnings }));
    selectFile('notes.tef', 'raw tef');
    await waitFor(() => expect(screen.getByText('Only one thing to check.')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(within(screen.getByRole('note', { name: 'Import warnings' })).getByText(/Only one thing to check\./)).toBeTruthy();
    if (mode === 'Practice') fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
    expect(within(screen.getByRole('note', { name: 'Import warnings' })).getByText('Only one thing to check.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss import warnings' }));
    expect(screen.queryByRole('note', { name: 'Import warnings' })).toBeNull();
  });

  it('dismisses a failed save from its toast without retrying it', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 7, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 7, title: score.title, score, source_text: null, revision: 1 }))
      .mockResolvedValueOnce(response({ error: 'Temporary failure.' }, false, 500));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    fireEvent.change(screen.getByLabelText('Copy title'), { target: { value: 'Copy after retry' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save copy' }));
    await waitFor(() => expect(screen.getByText('Temporary failure.')).toBeTruthy());
    fireEvent.click(document.querySelector<HTMLButtonElement>('.score-error-toast-stack .score-error-toast-dismiss')!);
    expect(screen.queryByText('Temporary failure.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry save' })).toBeNull();
  });

  it('retries a failed copy as a new record without updating the original', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 7, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 7, title: score.title, score, source_text: null, revision: 1 }))
      .mockResolvedValueOnce(response({ error: 'Temporary failure.' }, false, 500))
      .mockResolvedValueOnce(response({ id: 8, title: 'Copy after retry', revision: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    fireEvent.change(screen.getByLabelText('Copy title'), { target: { value: 'Copy after retry' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save copy' }));
    await waitFor(() => expect(screen.getByText('Temporary failure.')).toBeTruthy());
    expect(screen.getByRole('heading', { name: score.title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Copy after retry' })).toBeTruthy());
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(2);
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'PATCH')).toHaveLength(0);
  });

  it('commits a pending fret before Save and continue and stays put when that save fails', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 1, title: score.title, score, source_text: null, revision: 0 }))
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }]))
      .mockResolvedValueOnce(response({ error: 'Temporary failure.' }, false, 500))
      .mockResolvedValueOnce(response({ id: 1, title: score.title, revision: 1 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockReturnValue({ ...preview, source: '<score-partwise blank="yes"/>', score: { title: 'Untitled', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    fireEvent.click(screen.getByRole('button', { name: `Close ${score.title}`, hidden: false }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(screen.getByText('Save failed. Your work is still here; retry or cancel.')).toBeTruthy());
    expect(screen.getByText('Fret 4')).toBeTruthy();
    expect(JSON.parse(fetchMock.mock.calls[3][1].body).score.measures[0].beats[0].notes[0].fret).toBe(4);
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeTruthy());
    await waitFor(() => expect(screen.queryByRole('button', { name: `Close ${score.title}` })).toBeNull());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).toBeNull());
  });

  it('saves a copy of an imported score under its new title, and reports a saved version that cannot be reloaded', async () => {
    const imported = { version: 2, kind: 'musicxml', title: 'Imported', sourceName: 'i.xml', sourceFormat: 'musicxml', source: preview.source, warnings: [] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 2, title: 'Imported' }]))
      .mockResolvedValueOnce(response({ id: 2, title: 'Imported', score: imported, source_text: null, revision: 1 }))
      .mockResolvedValueOnce(response({ id: 3, title: 'Imported copy', revision: 0 }))
      .mockResolvedValueOnce(response({ error: 'Changed in another tab. Reopen the score before saving.' }, false, 409))
      .mockResolvedValueOnce(response({ error: 'No such score.' }, false, 404));
    vi.stubGlobal('fetch', fetchMock);
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value }));
    render(<App />);
    await screen.findByRole('button', { name: 'Imported' });
    fireEvent.click(screen.getByRole('button', { name: 'Imported' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    fireEvent.change(screen.getByLabelText('Copy title'), { target: { value: 'Imported copy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save copy' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported copy' })).toBeTruthy());
    // A save answered with a conflict, and the newer version then gone: the reload says so.
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Staccato');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('dialog', { name: 'Score changed in another tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved version…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Discard unsaved changes' })).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.getAllByRole('alert').map(item => item.textContent).join(' ')).toContain('No such score.'));
  });

  it('discards an unsaved draft back to its opened version and leaves failed imports untouched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    expect(document.querySelector('.wb-file-primary')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
    openImport();
    selectFile('broken.json', '{}');
    await waitFor(() => expect(screen.getAllByRole('alert').some(node => node.textContent?.includes('Unsupported score version'))).toBe(true));
    expect(document.querySelector('.wb-file-primary')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await screen.findByRole('dialog', { name: 'Discard unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: false }));
    expect(document.querySelector('.wb-file-primary')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Discard unsaved changes' })).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('edits one lyric verse and the standalone Lyrics & chords text as separate single history steps', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, lyricsSection: value.includes('standalone') ? 'VERSE\nNew words' : preview.lyricsSection,
      score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    inspectMusicXmlLyrics.mockReturnValue([{ verse: 1, text: 'Low', syllabic: 'single' },
      { verse: 2, text: 'High', syllabic: 'begin', reason: 'Verse 2 has an extension line; it is kept as written.' },
      { verse: 0, text: 'x', syllabic: 'single', reason: 'The lyric verse “chorus” is kept as written.' }]);
    setMusicXmlLyric.mockImplementation((_source: string, _score: unknown, _position: unknown, verse: number) => `<score-partwise verse="${verse}"/>`);
    setMusicXmlStandaloneLyrics.mockImplementation((_source: string, value: string) => value === preview.lyricsSection ? _source : `<score-partwise standalone="${value.length}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Lyric syllable…');
    const dialog = screen.getByRole('dialog', { name: 'Lyric syllable' });
    expect(within(dialog).getByLabelText<HTMLInputElement>('Lyric text').value).toBe('Low');
    expect(within(dialog).getByText('The lyric verse “chorus” is kept as written.')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Lyric text'), { target: { value: '' } });
    expect(within(dialog).getByText('To clear verse 1, use Remove lyric.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Apply lyric' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Verse'), { target: { value: '2' } });
    expect(within(dialog).getByText('Verse 2 has an extension line; it is kept as written.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Apply lyric' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Verse'), { target: { value: '3' } });
    expect(within(dialog).queryByRole('button', { name: 'Remove lyric' })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Lyric text'), { target: { value: 'ship' } });
    fireEvent.change(within(dialog).getByLabelText('Syllabic'), { target: { value: 'end' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Lyric syllable…');
    fireEvent.change(within(dialog).getByLabelText('Verse'), { target: { value: '3' } });
    fireEvent.change(within(dialog).getByLabelText('Lyric text'), { target: { value: 'ship' } });
    fireEvent.change(within(dialog).getByLabelText('Syllabic'), { target: { value: 'end' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply lyric' }));
    expect(setMusicXmlLyric).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0 }, 3, { text: 'ship', syllabic: 'end', placement: 'above' });
    expect(screen.getByText('Verse 3 lyric “ship” applied at measure 1, beat 1.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    runCommand('Lyric syllable…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove lyric' }));
    expect(setMusicXmlLyric).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 1, null);
    expect(screen.getByText('Verse 1 lyric removed from measure 1, beat 1.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    setMusicXmlLyric.mockImplementationOnce(() => { throw new Error('Lyric text must be 1–160 characters.'); });
    runCommand('Lyric syllable…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply lyric' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('1–160');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    runCommand('Lyrics & chords…');
    const standalone = screen.getByRole('dialog', { name: 'Lyrics and chords text' });
    const area = within(standalone).getByLabelText<HTMLTextAreaElement>('Lyrics and chords text');
    expect(area.value).toBe(preview.lyricsSection);
    fireEvent.click(within(standalone).getByRole('button', { name: 'Apply text' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Lyrics & chords…');
    // Closed dialogs unmount their contents, so re-query after reopening.
    const reopened = screen.getByRole('dialog', { name: 'Lyrics and chords text' });
    fireEvent.change(within(reopened).getByLabelText<HTMLTextAreaElement>('Lyrics and chords text'), { target: { value: 'VERSE\nNew words' } });
    expect(within(reopened).getByText('15 / 20,000 characters')).toBeTruthy();
    fireEvent.click(within(reopened).getByRole('button', { name: 'Apply text' }));
    expect(screen.getByText('Lyrics & chords text updated.')).toBeTruthy();
    runCommand('Lyrics & chords…');
    const cleared = screen.getByRole('dialog', { name: 'Lyrics and chords text' });
    fireEvent.change(within(cleared).getByLabelText<HTMLTextAreaElement>('Lyrics and chords text'), { target: { value: '' } });
    fireEvent.click(within(cleared).getByRole('button', { name: 'Apply text' }));
    expect(screen.getByText('Lyrics & chords text removed.')).toBeTruthy();
    setMusicXmlStandaloneLyrics.mockImplementationOnce(() => { throw new Error('Lyrics & chords text is limited to 20,000 characters.'); });
    runCommand('Lyrics & chords…');
    const limited = screen.getByRole('dialog', { name: 'Lyrics and chords text' });
    fireEvent.click(within(limited).getByRole('button', { name: 'Apply text' }));
    expect(within(limited).getByRole('alert').textContent).toContain('20,000');
    fireEvent.click(within(limited).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlLyrics.mockImplementationOnce(() => { throw new Error('Select an ordinary beat to edit its lyric.'); });
    runCommand('Lyric syllable…');
    expect(screen.getByRole('alert').textContent).toContain('Select an ordinary beat');
    fireEvent.change(fretInput(), { target: { value: '3' } });
    runCommand('Lyrics & chords…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
    runCommand('Lyric syllable…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
  });

  it.each([false, true])('applies title, opening tempo, feel, key and credits together and undoes them together [session identities: %s]', async (withIdentity) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, title: 'Imported tune',
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }] }] }] }] }] } }));
    inspectMusicXmlScoreSettings.mockReturnValue({ title: 'Imported tune', tempo: 96, tuning: [62, 59, 55, 50, 67], tuningRange: { first: 1, last: 2 },
      capo: 0, fifthCapo: null, fifthNut: 5, subtitle: '', composer: '', arranger: '', keyFifths: 0, feel: 'straight' });
    applyMusicXmlScoreSettings.mockImplementation((_source: string, _score: unknown, settings: { tempo: number }) => {
      if (settings.tempo < 30) throw new Error('Opening tempo must be a whole number from 30 to 240 BPM.');
      return { source: `<score-partwise tempo="${settings.tempo}"/>`, tuningRange: { first: 1, last: 2 } };
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('player'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    if (withIdentity) fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Score settings…');
    const dialog = screen.getByRole('dialog', { name: 'Score settings' });
    expect(within(dialog).getByLabelText<HTMLInputElement>('Title').value).toBe('Imported tune');
    expect(within(dialog).getByLabelText<HTMLInputElement>('Opening tempo').value).toBe('96');
    // The parts' tuning and capo are in the Parts dialog.
    expect(within(dialog).queryByLabelText('String 5 note')).toBeNull();
    expect(within(dialog).queryByLabelText('Capo')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Opening tempo'), { target: { value: '29' } });
    expect(within(dialog).getByRole('alert').textContent).toContain('30 to 240 BPM');
    expect(within(dialog).getByRole('button', { name: 'Apply settings' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Opening tempo'), { target: { value: '120' } });
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: '  New name ' } });
    fireEvent.change(within(dialog).getByLabelText('Feel'), { target: { value: 'swing' } });
    fireEvent.change(within(dialog).getByLabelText('Key signature'), { target: { value: '1' } });
    fireEvent.change(within(dialog).getByLabelText('Composer'), { target: { value: 'Traditional' } });
    expect(applyMusicXmlScoreSettings).toHaveBeenLastCalledWith(source, expect.anything(), { title: '  New name ', tempo: 120, tuning: [62, 59, 55, 50, 67], mode: 'frets',
      subtitle: '', composer: 'Traditional', arranger: '', feel: 'swing', keyFifths: 1 });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    expect(screen.getByText('Score settings applied.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'New name' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Score settings…');
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Other' } });
    readMusicXml.mockImplementationOnce(() => { throw new Error('Settings preview could not be rendered.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    expect(within(dialog).getAllByRole('alert').at(-1)!.textContent).toContain('could not be rendered');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    runCommand('Score settings…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    expect(screen.getByText('Score settings applied.')).toBeTruthy();
    inspectMusicXmlScoreSettings.mockImplementationOnce(() => { throw new Error('This score has no part to configure.'); });
    runCommand('Score settings…');
    expect(screen.getByRole('alert').textContent).toContain('no part to configure');
    if (sessionIdentity) {
      expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    } else {
      expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
    }
  });

  it('sets and removes a local tempo, and points the first beat at Score settings', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }] }] }] }] }] } }));
    inspectMusicXmlTempo.mockReturnValue({ local: null, inherited: 108, opening: false });
    setMusicXmlLocalTempo.mockImplementation((_source: string, _score: unknown, _position: unknown, tempo: number | null) => `<score-partwise local="${tempo}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Set tempo here…');
    const dialog = screen.getByRole('dialog', { name: 'Set tempo here' });
    expect(dialog.textContent).toContain('108 BPM continues here from earlier in the score.');
    expect(within(dialog).queryByRole('button', { name: 'Remove local tempo' })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Tempo'), { target: { value: '80' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply tempo' }));
    expect(setMusicXmlLocalTempo).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0 }, 80, 0);
    expect(screen.getByText('Tempo 80 BPM set at measure 1, beat 1.')).toBeTruthy();
    runCommand('Set tempo here…');
    fireEvent.change(within(dialog).getByLabelText('Gradual change over'), { target: { value: '4' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply tempo' }));
    expect(setMusicXmlLocalTempo).toHaveBeenLastCalledWith(expect.any(String), expect.anything(), { measure: 0, beat: 0, voice: 0 }, 108, 4);
    expect(screen.getByText('Tempo 108 BPM set at measure 1, beat 1, reached over 4 quarter notes.')).toBeTruthy();
    inspectMusicXmlTempo.mockReturnValue({ local: 80, inherited: 108, opening: false });
    runCommand('Set tempo here…');
    expect(dialog.textContent).toContain('A local tempo of 80 BPM starts here; without it, 108 BPM continues.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove local tempo' }));
    expect(screen.getByText('Local tempo removed at measure 1, beat 1; 108 BPM continues.')).toBeTruthy();
    setMusicXmlLocalTempo.mockImplementationOnce(() => { throw new Error('Tempo must be a whole number from 30 to 240 BPM.'); });
    runCommand('Set tempo here…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply tempo' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('30 to 240');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlTempo.mockReturnValue({ local: 96, inherited: 120, opening: true });
    runCommand('Set tempo here…');
    expect(dialog.textContent).toContain('The first beat uses the opening tempo (96 BPM). Change it in Score settings.');
    expect(within(dialog).queryByRole('button', { name: 'Apply tempo' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlTempo.mockImplementationOnce(() => { throw new Error('Select an ordinary beat to anchor text to it.'); });
    runCommand('Set tempo here…');
    expect(screen.getByRole('alert').textContent).toContain('Select an ordinary beat');
    fireEvent.change(fretInput(), { target: { value: '3' } });
    runCommand('Set tempo here…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
    runCommand('Score settings…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
  });

  it('blocks export while a typed fret is still pending', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    expect(screen.getByTestId('export-blocked').textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '7' } });
    expect(screen.getByTestId('export-blocked').textContent).toBe('Apply or clear the pending fret before exporting.');
    fireEvent.change(fretInput(), { target: { value: '0' } });
    expect(screen.getByTestId('export-blocked').textContent).toBe('');
  });

  it('blocks an imported deletion with a protected attachment', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>' };
    readMusicXml.mockReturnValue(imported);
    removeMusicXmlNotes.mockImplementation(() => { throw new Error('This note has a protected tap attachment.'); });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', imported.source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    expect(screen.getByRole('alert').textContent).toContain('protected tap attachment');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('lets every field of the new-score, time signature and pickup dialogs be changed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 }, { timeSignatureNumerator: 4, timeSignatureDenominator: 4 }] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // A new score: title, tempo, length, meter, instrument and the other parts.
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    const created = screen.getByRole('dialog', { name: 'New score', hidden: true });
    fireEvent.change(within(created).getByLabelText('New score tempo', { selector: 'input' }), { target: { value: '120' } });
    fireEvent.change(within(created).getByLabelText('New score beat unit'), { target: { value: '8' } });
    const others = within(created).getByRole('group', { name: 'Other parts' });
    const firstOther = others.querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(firstOther);
    fireEvent.click(firstOther);
    fireEvent.click(within(created).getByRole('button', { name: 'Cancel', hidden: true }));
    // The time signature, then the pickup.
    runCommand('Time signature…');
    const meter = screen.getByRole('dialog', { name: 'Time signature', hidden: true });
    fireEvent.change(within(meter).getByLabelText('Denominator'), { target: { value: '8' } });
    fireEvent.click(within(meter).getByRole('button', { name: 'Cancel', hidden: true }));
    runCommand('Pickup…');
    const pickup = screen.getByRole('dialog', { name: 'Pickup', hidden: true });
    fireEvent.change(within(pickup).getByLabelText('Denominator'), { target: { value: '16' } });
    fireEvent.click(within(pickup).getByRole('button', { name: 'Cancel', hidden: true }));
  }, 60000);

  it('changes the grace position and uses the context menu for voice and string movement', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    inspectMusicXmlGraceGroup.mockReturnValue({ destination: 0, graceBeats: [{ denominator: 16, notes: [{ string: 3, fret: 2, transition: 'none' }] }], readOnly: [], connections: [] });
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise><cut/></score-partwise>', notes: 1, labels: 0, lyrics: 0, spans: [],
      clipboard: { measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x', excluded: [] } });
    copyMusicXmlMeasures.mockReturnValue({ measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x', excluded: [] });
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ notes: [{ id: 1, string: 3, fret: 0 }], graceType: 0 }] }] }, { voices: [{ beats: [{ notes: [{ id: 2, string: 3, fret: 0 }], graceType: 0 }] }] }] }] }] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // Voice selection and the move-preservation choice live in the context menu.
    runContextCommand('Voice', 'Voice 2');
    expect(selectedContextVoice()).toBe(2);
    fireEvent.click(screen.getByTestId('choose-note'));
    const pitchMoves = openContextSubmenu('Move note', 'Keep pitch');
    expect(within(pitchMoves).getByRole('menuitem', { name: 'String 4', exact: true }).getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    const fretMoves = openContextSubmenu('Move note', 'Keep fret');
    expect(within(fretMoves).getByRole('menuitem', { name: 'String 4', exact: true })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    // The grace dialog: where the group goes, and how its notes join the one before.
    runCommand('Add grace…');
    const grace = screen.getByRole('dialog', { name: /grace group/i, hidden: true });
    fireEvent.change(within(grace).getByLabelText('Grace position'), { target: { value: 'after' } });
    fireEvent.change(within(grace).getByLabelText('Grace position'), { target: { value: 'before' } });
    fireEvent.change(within(grace).getByLabelText('Grace note 1 from earlier note 1'), { target: { value: 'slide' } });
    fireEvent.click(within(grace).getByRole('button', { name: 'Cancel', hidden: true }));
    // Escape closes the cut, clear and paste dialogs through their own handlers.
    runCommand('Select measure');
    runCommand('Cut passage…');
    fireEvent(screen.getByRole('dialog', { name: 'Cut passage', hidden: true }), new Event('cancel', { cancelable: true }));
    runCommand('Clear to rests…');
    fireEvent(screen.getByRole('dialog', { name: 'Clear range', hidden: true }), new Event('cancel', { cancelable: true }));
    runCommand('Copy passage');
    runCommand('Paste passage…');
    fireEvent(screen.getByRole('dialog', { name: 'Paste passage', hidden: true }), new Event('cancel', { cancelable: true }));
  }, 60000);

  it('rejects a rendered imported note without a unique source identity', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>' };
    readMusicXml.mockReturnValue(imported);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', imported.source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true, hidden: false }));
    expect(screen.getByRole('alert').textContent).toContain('no unique source identity');
    expect(applyMusicXmlEdits).not.toHaveBeenCalled();
  });
});
