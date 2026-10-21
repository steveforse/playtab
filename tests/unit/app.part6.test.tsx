// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/frontend/App';
import { fretApply, withRibbonCommand, fretInput, captureMockPlayerSelection, selectMockPlayerPosition, mockTabNote } from './support/ribbon-command';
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
    inspectMusicXmlNoteStyle: vi.fn(() => ({ stem: 'auto', notehead: 'normal', cue: false, rest: false })), setMusicXmlStems: edit('stems'), setMusicXmlNoteheads: edit('noteheads'), setMusicXmlBeams: edit('beams'), setMusicXmlCues: edit('cues'), setMusicXmlColors: edit('colors'), setMusicXmlCourtesy: edit('courtesy'), inspectSticking: vi.fn(() => null), inspectMusicXmlPedal: vi.fn(() => false), addMusicXmlPedal: edit('pedal'), removeMusicXmlPedal: edit('no-pedal'), toggleSticking: edit('sticking'), setMusicXmlGhost: edit('ghost'),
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
      <button type="button" data-testid="choose-notation-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: null, fret: null, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null })}>Choose notation note</button>
      <button type="button" data-testid="choose-staff-alternatives" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 3, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 55, staffAlternatives: [62, 59] })}>Choose staff alternatives</button>
      <button type="button" data-testid="choose-staff-pitch" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: null, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 55 })}>Choose staff pitch</button>
      <button type="button" data-testid="choose-staff-nowhere" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: null, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 10 })}>Choose staff nowhere</button>
      {['KeyS', 'KeyQ'].map(code => <button key={code} type="button" data-testid={`alt-${code}`} onClick={() => onNotationKey?.(code)}>Alt {code}</button>)}
      <button type="button" data-testid="note-move" onClick={() => onNoteMove?.(selection, { ...selection, measure: 2, noteId: 2 })}>Move note</button>
      <button type="button" data-testid="note-move-voice" onClick={() => onNoteMove?.(selection, { ...selection, measure: 2, voice: 2, noteId: 2 })}>Move note voice</button>
      <button type="button" data-testid="note-move-grace" onClick={() => onNoteMove?.(selection, { ...selection, graceIndex: 0 })}>Move note grace</button>
      <button type="button" data-testid="pitch-drag" onClick={() => onPitchDrag?.(selection, 57)}>Drag pitch</button>
      {([['pitch-drag-same-drum', 42], ['pitch-drag-same-lane', 44], ['pitch-drag-none', 20]] as [string, number][]).map(([testId, key]) => <button key={testId} type="button" data-testid={testId} onClick={() => onPitchDrag?.(selection, key)}>Drag {testId}</button>)}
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

function selectSurface(name: 'Notation' | 'Tablature') {
  const group = within(screen.getByRole('group', { name: 'Editing surface' }));
  const target = group.getByRole('button', { name });
  const other = group.getByRole('button', { name: name === 'Notation' ? 'Tablature' : 'Notation' });
  if (target.getAttribute('aria-pressed') === 'true' && other.getAttribute('aria-pressed') === 'true') fireEvent.click(other);
  else if (target.getAttribute('aria-pressed') !== 'true') { fireEvent.click(target); fireEvent.click(other); }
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

  it('sets and clears keyboard-accessible passage endpoints without editing the document', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Set range start');
    fireEvent.click(screen.getByTestId('choose-empty'));
    runCommand('Set range end');
    expect(commandDisabled('Clear selection')).toBe(false);
    runCommand('Clear selection');
    expect(commandDisabled('Clear selection')).toBe(true);
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('sets the beat duration from the digits and the dot on the notation surface', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    changeMusicXmlDuration.mockReturnValue('<score-partwise><rhythm/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    selectSurface('Notation');
    fireEvent.click(screen.getByTestId('choose-note'));
    // The active surface gives the digit its input meaning.
    fireEvent.click(screen.getByTestId('key-3'));
    expect(changeMusicXmlDuration).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), { measure: 0, beat: 0, voice: 0 }, 16, false);
    fireEvent.click(screen.getByTestId('key-.'));
    expect(changeMusicXmlDuration).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), { measure: 0, beat: 0, voice: 0 }, 4, true);
  });

  it.each([false, true])('promotes Triplet and removes a supported group as separate undoable commands [session identities: %s]', async (withIdentity) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    createMusicXmlTriplet.mockReturnValue('<score-partwise><triplet/></score-partwise>');
    removeMusicXmlTriplet.mockReturnValue('<score-partwise><restored/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}] } }));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Triplet', exact: true }));
    expect(createMusicXmlTriplet).toHaveBeenCalledWith('<score-partwise/>', expect.anything(),
      { measure: 0, beat: 0, voice: 0 });
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    inspectMusicXmlTriplet.mockReturnValue({ triplet: true, canRemove: true, start: 0 });
    selectMockPlayerPosition(mockTabNote({ string: 2 }));
    runCommand('Remove triplet');
    expect(removeMusicXmlTriplet).toHaveBeenCalledWith('<score-partwise><triplet/></score-partwise>', expect.anything(),
      { measure: 0, beat: 0, voice: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo' }).hasAttribute('disabled')).toBe(false);
    if (sessionIdentity) {
      expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    } else {
      expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
    }
  });

  it('adds endings and confirms removal of their repeat dependency', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    inspectMusicXmlRepeats.mockReturnValue([{ start: 1, end: 3, count: 2 }]);
    inspectMusicXmlRepeatEndings.mockReturnValue(null);
    addMusicXmlEndings.mockReturnValue('<score-partwise><endings/></score-partwise>');
    removeMusicXmlRepeat.mockReturnValue('<score-partwise><cleared/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}, {}, {}, {}, {}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Repeat / endings…');
    const dialog = screen.getByRole('dialog', { name: 'Repeat / endings' });
    expect(within(dialog).getByLabelText('Repeat region')).toBeTruthy();
    expect(within(dialog).getByLabelText('First ending start').getAttribute('value')).toBe('4');
    fireEvent.change(within(dialog).getByLabelText('First ending start'), { target: { value: '3' } });
    expect(addMusicXmlEndings).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 1, 3, 2, 4);
    fireEvent.change(within(dialog).getByLabelText('First ending start'), { target: { value: '4' } });
    fireEvent.change(within(dialog).getByLabelText('Second ending end'), { target: { value: '6' } });
    expect(addMusicXmlEndings).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 1, 3, 3, 5);
    fireEvent.change(within(dialog).getByLabelText('Second ending end'), { target: { value: '5' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add first/second endings' }));
    expect(addMusicXmlEndings).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), 1, 3, 3, 4);
    expect(screen.getByText(/First and second endings added/)).toBeTruthy();
    const endings = { firstStart: 3, firstEnd: 3, secondStart: 4, secondEnd: 4 };
    inspectMusicXmlRepeatEndings.mockReturnValue(endings);
    runCommand('Repeat / endings…');
    expect(within(dialog).getByText(/First ending: measures 4–4/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear selected repeat/ending…' }));
    const confirmation = screen.getByRole('dialog', { name: 'Clear repeat and endings' });
    expect(within(confirmation).getByText(/dependent first ending/)).toBeTruthy();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel' }));
    expect(removeMusicXmlRepeat).toHaveBeenCalledOnce();
    runCommand('Repeat / endings…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear selected repeat/ending…' }));
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Clear repeat and endings' }));
    expect(removeMusicXmlRepeat).toHaveBeenCalledTimes(3);
    expect(screen.getByText(/removed with its dependent endings/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo' }).hasAttribute('disabled')).toBe(false);
    // A removal that previews fine but is refused when confirmed is reported in the confirmation.
    runCommand('Repeat / endings…');
    removeMusicXmlRepeat.mockReturnValueOnce('<score-partwise><cleared/></score-partwise>').mockImplementationOnce(() => { throw new Error('The repeat changed while you looked.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear selected repeat/ending…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Clear repeat and endings' })).getByRole('button', { name: 'Clear repeat and endings' }));
    expect(within(screen.getByRole('dialog', { name: 'Clear repeat and endings' })).getByRole('alert').textContent).toContain('changed while you looked');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Clear repeat and endings' })).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlRepeatEndings.mockImplementation(() => { throw new Error('Unsupported imported endings.'); });
    runCommand('Repeat / endings…');
    expect(within(dialog).getByRole('alert').textContent).toContain('Unsupported imported endings');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear selected repeat/ending…' }));
    expect(within(dialog).getAllByRole('alert').at(-1)?.textContent).toContain('Unsupported imported endings');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  });

  it.each([false, true])('adds, switches, renames, moves and removes parts, each as one undo step [session identities: %s]', async (withIdentity) => {
    const source = '<score-partwise version="4.0"><part id="P1"/><part id="P2"/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, partIds: ['P1', 'P2'],
      score: { ...preview.score, tracks: [{ name: 'Banjo', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [] }] }, { name: 'Guitar', staves: [{ tuning: [64, 59, 55, 50, 45, 40], bars: [] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('band.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());

    // Editing another part from viewing opens the editor on it.
    fireEvent.click(screen.getByTestId('edit-part'));
    expect(partMocks.setEditedPart).toHaveBeenLastCalledWith(source, 'P2');
    expect(screen.getByRole('button', { name: 'Practice', exact: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toMatch(/^Undo: Edit /);

    fireEvent.click(screen.getByTestId('rename-part'));
    expect(partMocks.setPartInstrument).toHaveBeenLastCalledWith(expect.stringContaining('edited'), 'P2', { name: 'Lead' });
    fireEvent.click(screen.getByTestId('move-part'));
    expect(partMocks.moveMusicXmlPart).toHaveBeenLastCalledWith(expect.stringContaining('renamed'), 'P2', 'up');

    fireEvent.click(screen.getByTestId('add-part'));
    const add = screen.getByRole('dialog', { name: 'Add part' });
    fireEvent.change(within(add).getByLabelText('Instrument'), { target: { value: 'mandolin' } });
    fireEvent.click(within(add).getByRole('button', { name: 'Add part' }));
    expect(partMocks.addMusicXmlPart).toHaveBeenLastCalledWith(expect.stringContaining('moved'), expect.anything(), expect.objectContaining({ name: 'Mandolin', tuning: [76, 69, 62, 55] }));
    // In the editor the new part is edited at once.
    expect(partMocks.setEditedPart).toHaveBeenLastCalledWith(expect.stringContaining('added'), 'P3');
    expect(screen.getByRole('status', { name: 'Editor status' }).textContent).toContain('Mandolin added. Editing Mandolin.');

    fireEvent.click(screen.getByTestId('remove-part'));
    const removal = screen.getByRole('dialog', { name: 'Remove part' });
    expect(removal.textContent).toContain('its 8 notes');
    fireEvent.click(within(removal).getByRole('button', { name: 'Remove part' }));
    expect(partMocks.removeMusicXmlPart).toHaveBeenLastCalledWith(expect.stringContaining('edited'), 'P2');
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toMatch(/Remove Guitar/);

    // A refused change is reported.
    partMocks.moveMusicXmlPart.mockImplementationOnce(() => { throw new Error('That part is no longer in the score.'); });
    fireEvent.click(screen.getByTestId('move-part'));
    expect(screen.getByRole('alert').textContent).toContain('no longer in the score');
    if (sessionIdentity) {
      expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    } else {
      expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
    }
  });

  it('asks for a range when a pedal mark would span a single beat', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ name: 'Piano', staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Pedal mark');
    expect(screen.getByRole('alert').textContent).toContain('A pedal mark needs at least two beats');
  });

  it('keeps the current draft and says why when an undone step cannot be restored', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    let broken = false;
    readMusicXml.mockImplementation((value: string) => {
      if (broken) throw new Error('That earlier version could not be read.');
      return { ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } };
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Staccato');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    broken = true;
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toContain('could not be read');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
  });

  it('adds, switches and removes parts from the Parts dialog, and cancels the dialogs it opens', async () => {
    const source = '<score-partwise version="4.0"><part id="P1"/><part id="P2"/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, partIds: ['P1', 'P2'],
      score: { ...preview.score, masterBars: [{}], tracks: [{ name: 'Banjo', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [] }] }, { name: 'Guitar', staves: [{ tuning: [64, 59, 55, 50, 45, 40], bars: [] }] }] } }));
    inspectMusicXmlScoreSettings.mockReturnValue({ title: 'Imported tune', tempo: 96, tuning: [62, 59, 55, 50, 67], tuningRange: { first: 1, last: 1 },
      capo: 0, fifthCapo: null, fifthNut: 5, subtitle: '', composer: '', arranger: '', keyFifths: 0, feel: 'straight' });
    applyMusicXmlScoreSettings.mockImplementation((value: string) => ({ source: value, tuningRange: { first: 1, last: 1 } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('band.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    partMocks.removeMusicXmlPart.mockClear();
    partMocks.setEditedPart.mockClear();
    runCommand('Parts…');
    const parts = screen.getByRole('dialog', { name: 'Parts', hidden: true });
    fireEvent.click(within(parts).getByRole('button', { name: /Add part/, hidden: true }));
    const add = screen.getByRole('dialog', { name: 'Add part', hidden: true });
    fireEvent.click(within(add).getByRole('button', { name: 'Cancel', hidden: true }));
    fireEvent.change(within(parts).getByLabelText('Part', { selector: 'select' }), { target: { value: '1' } });
    expect(partMocks.setEditedPart).toHaveBeenCalled();
    fireEvent.click(within(parts).getByRole('button', { name: /Remove part/, hidden: true }));
    const removal = screen.getByRole('dialog', { name: 'Remove part', hidden: true });
    fireEvent.click(within(removal).getByRole('button', { name: 'Cancel', hidden: true }));
    expect(partMocks.removeMusicXmlPart).not.toHaveBeenCalled();
    fireEvent(parts, new Event('cancel', { cancelable: true }));
  });

  it('says why the other side of a note cannot take a grace group, instead of offering it', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const main = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [main] }] }] }] }] } }));
    inspectMusicXmlGraceGroup.mockImplementation((_source: string, _score: unknown, _position: unknown, placement: string) => {
      if (placement === 'after') throw new Error('Nothing follows this note to carry a grace group.');
      return { destination: 0, graceBeats: [], readOnly: [], connections: [] };
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Add grace…');
    const dialog = screen.getByRole('dialog', { name: /grace group/i, hidden: true });
    fireEvent.change(within(dialog).getByLabelText('Grace position'), { target: { value: 'after' } });
    expect(within(dialog).getByRole('alert').textContent).toContain('Nothing follows this note');
    expect(within(dialog).queryByRole('button', { name: /Apply grace group|Add grace group/ })).toBeNull();
  });

  it('starts, completes and removes hammer-ons, pull-offs and slides, and refuses what cannot start or finish', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    connectMusicXmlTransition.mockReturnValue('<score-partwise><hammer/></score-partwise>');
    removeMusicXmlTransition.mockReturnValue('<score-partwise><unhammered/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}], tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], bars: [1, 2].map(id => ({
        voices: [{ beats: [{ notes: [{ id, string: 3, fret: 0 }] }] }],
      })) }] }] } }));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // A note that already has a tie, or starts a transition, cannot start another.
    inspectMusicXmlTie.mockReturnValue({ canRemove: true });
    runCommand('Tie');
    expect(screen.getByText('This note already has a tie. Remove it before starting another.')).toBeTruthy();
    inspectMusicXmlTie.mockReturnValue({ canRemove: false });
    inspectMusicXmlTransitions.mockReturnValue([{ kind: 'slide', direction: 'outgoing', other: { measure: 1, beat: 0, fret: 2 } }]);
    runCommand('Hammer-on');
    expect(screen.getByText('This note already starts a tie or transition. Remove it before starting a hammer-on.')).toBeTruthy();
    // The origin is chosen, then the score changes before the destination is: start again.
    inspectMusicXmlTransitions.mockReturnValue([]);
    runCommand('Pull-off');
    expect(screen.getByText(/Choose the next note on string 3/)).toBeTruthy();
    runCommand('Staccato');
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(screen.getByText('The score changed since the pull-off origin was selected. Start again.')).toBeTruthy();
    // A hammer-on completes on the next note and can be toggled off from the toolbox.
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Hammer-on');
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(screen.getByText('Hammer-on added between the selected notes.')).toBeTruthy();
    inspectMusicXmlTransitions.mockReturnValue([{ kind: 'hammer-on', direction: 'incoming', other: { measure: 0, beat: 0, fret: 0 } }]);
    fireEvent.click(screen.getByTestId('choose-next-note'));
    runCommand('Hammer-on');
    expect(removeMusicXmlTransition).toHaveBeenCalled();
    expect(screen.getByText('Hammer-on removed.')).toBeTruthy();
    // A removal the engine refuses is reported.
    removeMusicXmlTransition.mockImplementation(() => { throw new Error('Remove the slide first.'); });
    runCommand('Hammer-on');
    expect(screen.getByText('Remove the slide first.')).toBeTruthy();
    // A tie that cannot be removed is reported too.
    inspectMusicXmlTie.mockReturnValue({ canRemove: true });
    removeMusicXmlTie.mockImplementation(() => { throw new Error('Tie is shared.'); });
    fireEvent.click(screen.getByTestId('choose-next-note'));
    runCommand('Tie');
    expect(screen.getByText('Tie is shared.')).toBeTruthy();
    // With a fret still being typed the removal waits.
    fireEvent.change(fretInput(), { target: { value: '7' } });
    runCommand('Tie');
    expect(screen.getByText('Apply the pending fret before removing a tie.')).toBeTruthy();
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  }, 30000);

  it('finishes or cancels a pending connection from its status line', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    connectMusicXmlTransition.mockReturnValue('<score-partwise><hammer/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}], tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], bars: [1, 2].map(id => ({
        voices: [{ beats: [{ notes: [{ id, string: 3, fret: 0 }] }] }],
      })) }] }] } }));
    retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Pull-off');
    // The origin itself is the selected note, so the status line can complete the connection on it.
    fireEvent.click(screen.getByRole('button', { name: 'Use selected note' }));
    expect(screen.getByText('Pull-off added between the selected notes.')).toBeTruthy();

    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Pull-off');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel pull-off' }));
    expect(screen.getByText('Pull-off cancelled.')).toBeTruthy();
  });

  it('does not continue when a second edit lands during the guarded save', async () => {
    let finish!: (value: ReturnType<typeof response>) => void;
    const pendingSave = new Promise<ReturnType<typeof response>>(resolve => { finish = resolve; });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 1, title: score.title, score, source_text: null, revision: 0 }))
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }]))
      .mockReturnValueOnce(pendingSave)
      .mockResolvedValueOnce(response({ id: 1, title: score.title, revision: 2 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockReturnValue({ ...preview, source: '<score-partwise blank="yes"/>', score: { title: 'Untitled', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    fireEvent.click(screen.getByRole('button', { name: `Close ${score.title}`, hidden: false }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    const toolbar = screen.getAllByRole('toolbar', { name: 'Editing toolbar' })[0];
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Undo' }));
    finish(response({ id: 1, title: score.title, revision: 1 }));
    await waitFor(() => expect(screen.getByText('More changes were made while saving. Save and continue again.')).toBeTruthy());
    expect(within(toolbar).getByRole('button', { name: 'Redo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('ignores a second save while the first is still on its way', async () => {
    let finish!: (value: ReturnType<typeof response>) => void;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 1, title: score.title, score, source_text: null, revision: 0 }))
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    const save = screen.getByRole('button', { name: 'Save changes' });
    fireEvent.click(save);
    fireEvent.click(save);
    fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    finish(response({ id: 1, title: score.title, revision: 1 }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
  });

  it.each([false, true])('reports a failed sign out request on a narrow screen: %s', async (narrow) => {
    if (narrow) vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: query.includes('max-width: 800px'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const root = document.createElement('div');
    root.id = 'playtab-root';
    root.dataset.userEmail = 'user@example.com';
    root.dataset.userAvatar = '/avatars/user.png';
    document.body.append(root);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ error: 'no' }, false, 500));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    const account = narrow ? document.querySelector<HTMLElement>('.phone-account')! : document.body;
    const profile = await within(account).findByLabelText('Profile menu');
    expect(document.querySelector('.wb-profile-avatar img')?.getAttribute('src')).toBe('/avatars/user.png');
    fireEvent.click(profile);
    await waitFor(() => expect(within(account).getByText('user@example.com')).toBeTruthy());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(profile.closest('details')?.open).toBe(false);
    fireEvent.click(profile);
    fireEvent.click(within(account).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Could not sign out.'));
    root.remove();
    if (narrow) vi.unstubAllGlobals();
  });

  it('hides the profile picture when its image fails to load, and closes the profile menu from its own buttons', async () => {
    const root = document.createElement('div');
    root.id = 'playtab-root';
    root.dataset.userEmail = 'user@example.com';
    root.dataset.userAvatar = '/avatars/broken.png';
    document.body.append(root);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);

    const profile = await screen.findByLabelText('Profile menu');
    const picture = document.querySelector<HTMLImageElement>('.wb-profile-avatar img')!;
    fireEvent.error(picture);
    expect(picture.hidden).toBe(true);
    fireEvent.click(profile);
    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
    expect(profile.closest('details')?.open).toBe(false);
    fireEvent.click(profile);
    fireEvent.pointerDown(screen.getByText('user@example.com'));
    expect(profile.closest('details')?.open).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(profile.closest('details')?.open).toBe(false);
    root.remove();
  });

  it('leaves an imported note alone when the engine finds nothing to remove', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ fret: 0, string: 3, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    removeMusicXmlNotes.mockReturnValue(null);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    expect(screen.queryByRole('dialog', { name: 'Confirm note removal', hidden: true })).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('reports a confirmed removal whose result cannot be read back, and keeps the note', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ fret: 0 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => {
      if (value.includes('unreadable')) throw new Error('The edited score could not be rendered.');
      return { ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } };
    });
    removeMusicXmlNotes.mockReturnValue({ source: '<score-partwise unreadable="true"/>', dependencies: ['hammer-on'] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    fireEvent.click(screen.getByRole('dialog', { name: 'Confirm note removal' }).querySelector('button:last-child')!);
    expect(screen.getByRole('alert').textContent).toContain('could not be rendered');
    expect(screen.getByText('Fret 0')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it.each([{ withIdentity: false, native: false }, { withIdentity: true, native: false }, { withIdentity: false, native: true }])('adds, edits and removes anchored chords, sections and annotations as single history steps [session identities: %s]', async ({ withIdentity, native }) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    promoteNativeScore.mockReturnValue(source);
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: {
      ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    inspectMusicXmlAnchor.mockReturnValue({ chords: [], words: [{ text: 'Section A' }, { text: 'Play softly' }], sections: [] });
    changeMusicXmlAnchor.mockImplementation((_source: string, _score: unknown, _position: unknown, kind: string, index: number | null) => `<score-partwise ${kind}="${index}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    if (!native) {
      openImport();
      selectFile('import.musicxml', source);
      await screen.findByRole('heading', { name: 'Imported tune' });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));

    runCommand('Chord name…');
    let dialog = screen.getByRole('dialog', { name: 'Chord name' });
    fireEvent(screen.getByRole('dialog', { name: 'Chord name' }), new Event('cancel', { cancelable: true }));
    runCommand('Chord name…');
    expect(within(dialog).queryByLabelText('Existing item')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Remove chord' })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Root'), { target: { value: 'B' } });
    fireEvent.change(within(dialog).getByLabelText('Root accidental'), { target: { value: '-1' } });
    fireEvent.change(within(dialog).getByLabelText('Quality'), { target: { value: 'minor' } });
    fireEvent.change(within(dialog).getByLabelText('Bass'), { target: { value: 'F' } });
    fireEvent.change(within(dialog).getByLabelText('Bass accidental'), { target: { value: '1' } });
    expect(dialog.textContent).toContain('Shows as B♭m/F');
    fireEvent.change(within(dialog).getByLabelText('Bass'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(changeMusicXmlAnchor).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Chord name…');
    fireEvent.change(within(dialog).getByLabelText('Quality'), { target: { value: 'minor' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply chord' }));
    expect(changeMusicXmlAnchor).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0 }, 'chord', null,
      { step: 'C', alter: 0, quality: 'minor', bass: null });
    expect(screen.getByText('Chord “Cm” added at measure 1, beat 1.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    runCommand('Annotation…');
    dialog = screen.getByRole('dialog', { name: 'Annotation' });
    expect(within(dialog).getByLabelText<HTMLInputElement>('Text').value).toBe('Section A');
    fireEvent.change(within(dialog).getByLabelText('Existing item'), { target: { value: '1' } });
    fireEvent.change(within(dialog).getByLabelText('Text'), { target: { value: 'Play loudly' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply annotation' }));
    expect(changeMusicXmlAnchor).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 'words', 1, 'Play loudly', 'below');
    expect(screen.getByText('Annotation “Play loudly” updated at measure 1, beat 1.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    runCommand('Annotation…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove annotation' }));
    expect(changeMusicXmlAnchor).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 'words', 0, null, 'below');
    expect(screen.getByText('Annotation “Section A” removed from measure 1, beat 1.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    runCommand('Annotation…');
    fireEvent.change(within(dialog).getByLabelText('Existing item'), { target: { value: 'new' } });
    expect(within(dialog).getByRole('button', { name: 'Apply annotation' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Text'), { target: { value: 'Swing' } });
    changeMusicXmlAnchor.mockImplementationOnce(() => { throw new Error('Text must be 1–160 characters.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply annotation' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('1–160');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    inspectMusicXmlAnchor.mockReturnValue({ chords: [{ text: 'C♭m7b5', reason: 'The imported chord “C♭m7b5” … kept until you replace it.' }], words: [], sections: [{ text: 'Verse' }] });
    runCommand('Chord name…');
    dialog = screen.getByRole('dialog', { name: 'Chord name' });
    expect(within(dialog).getByRole('note').textContent).toContain('kept until you replace it');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace chord' }));
    expect(changeMusicXmlAnchor).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 'chord', 0, { step: 'C', alter: 0, quality: 'major', bass: null });
    runCommand('Section label…');
    dialog = screen.getByRole('dialog', { name: 'Section label' });
    expect(dialog.textContent).toContain('Anchored at the start of measure 1.');
    fireEvent.change(within(dialog).getByLabelText('Text'), { target: { value: 'Chorus' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply section' }));
    expect(screen.getByText('Section “Chorus” updated at measure 1.')).toBeTruthy();
    inspectMusicXmlAnchor.mockImplementationOnce(() => { throw new Error('Select an ordinary beat to anchor text to it.'); });
    runCommand('Annotation…');
    expect(screen.getByRole('alert').textContent).toContain('Select an ordinary beat');
    fireEvent.change(fretInput(), { target: { value: '3' } });
    runCommand('Annotation…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
    if (sessionIdentity) {
      expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    } else {
      expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
    }
  });

  it('explains why a shortest or dotted rest cannot be split', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }] }] }] }] }] } }));
    inspectMusicXmlDuration.mockReturnValue({ denominator: 64, dots: 0, rest: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(commandDisabled('Split rest')).toBe(true);
    expect(commandText('Split rest')).toContain('A 1/64 rest is the shortest rest; it cannot be split further.');
    inspectMusicXmlDuration.mockReturnValue({ denominator: 4, dots: 1, rest: true });
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(commandText('Split rest')).toContain('A dotted rest cannot be split; choose an undotted duration first.');
  });

  it('clears part of a bar beat by beat, skipping rests, and says so when there is nothing to clear', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1 }], graceType: 0, isRest: false }, { notes: [], graceType: 0, isRest: true }, { notes: [{ string: 3, fret: 2, id: 3 }], graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }, { voices: [{ beats }] }] }] }] } }));
    removeMusicXmlNotes.mockReturnValue({ source: '<score-partwise cleared="true"/>', dependencies: ['slide'] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-range'));
    runCommand('Clear to rests…');
    const dialog = screen.getByRole('dialog', { name: 'Clear range', hidden: true });
    expect(dialog.textContent).toContain('slide');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel', hidden: true }));
    // The engine finds nothing at those beats: the range already holds only rests.
    removeMusicXmlNotes.mockReturnValue(null);
    runCommand('Clear to rests…');
    expect(screen.getByText('The selected range already holds only rests.')).toBeTruthy();
  });

  it('changes the fret when a hit is dragged to another drum on its own lane, and says when no lane plays the drum', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    // Lane 3 is tuned to key 42, so key 44 is its fret 2 and key 42 is its fret 0 (the hit's own drum).
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: 0, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}],
      tracks: [{ playbackInfo: { primaryChannel: 9 }, staves: [{ tuning: [36, 38, 42, 46, 49], capo: 0, bars: [{ voices: [{ beats }] }] }] }] } }));
    const note = { index: 0, measure: 0, beat: 0, voice: 0, string: 3, fret: 0 };
    musicXmlEditorState.mockReturnValue({ notes: [note] });
    applyMusicXmlEdits.mockReturnValue('<fretted/>');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('drums.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // The same drum: nothing changes.
    fireEvent.click(screen.getByTestId('pitch-drag-same-drum'));
    expect(applyMusicXmlEdits).not.toHaveBeenCalled();
    // Another drum on the same lane: its fret is changed, as one undo step.
    fireEvent.click(screen.getByTestId('pitch-drag-same-lane'));
    expect(applyMusicXmlEdits).toHaveBeenLastCalledWith(source, expect.anything(), [0]);
    expect(note.fret).toBe(2);
    expect(screen.getByText('Hit moved.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    // A drum no lane plays is named as such.
    fireEvent.click(screen.getByTestId('pitch-drag-none'));
    expect(screen.getByRole('alert').textContent).toContain('No lane of this drum part plays that drum.');
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it.each([false, true])('moves a dragged drum hit to the lane that plays its new drum, and says why it cannot [session identities: %s]', async (withIdentity) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    // A drum part: lanes tuned to General MIDI keys, the selected hit on lane 3 (key 42).
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: 0, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}],
      tracks: [{ playbackInfo: { primaryChannel: 9 }, staves: [{ tuning: [36, 38, 42, 46, 49], capo: 0, bars: [{ voices: [{ beats }] }] }] }] } }));
    addMusicXmlNote.mockReturnValue('<added/>');
    removeMusicXmlNotes.mockReturnValue({ source: '<moved/>', dependencies: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('drums.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // Dragged to key 57's line, the hit goes to the lane with the lowest fret that plays it.
    fireEvent.click(screen.getByTestId('pitch-drag'));
    expect(readMusicXml).toHaveBeenCalledWith('<added/>', 'import.musicxml', 'musicxml', sessionIdentity ? { source, map: sessionIdentity } : undefined);
    expect(addMusicXmlNote).toHaveBeenLastCalledWith(source, expect.anything(), expect.objectContaining({ measure: 0, beat: 0, voice: 0, string: 5, fret: 8 }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    // A hit that cannot be found, or that something is attached to, stays where it is.
    fireEvent.click(screen.getByTestId('choose-note'));
    removeMusicXmlNotes.mockReturnValueOnce(null);
    fireEvent.click(screen.getByTestId('pitch-drag'));
    expect(screen.getByRole('alert').textContent).toContain('The hit to move could not be found.');
    removeMusicXmlNotes.mockReturnValueOnce({ source: '<moved/>', dependencies: ['a flam'] });
    fireEvent.click(screen.getByTestId('pitch-drag'));
    expect(screen.getByRole('alert').textContent).toContain('remove that before moving it');
    // A drum hit whose sticking the engine cannot read is shown without one.
    notationMocks.inspectSticking.mockImplementation(() => { throw new Error('unreadable'); });
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(withRibbonCommand('Sticking: right hand (R)', element => element.getAttribute('aria-pressed'))).not.toBe('true');
    notationMocks.inspectSticking.mockImplementation(() => null);
    // Sticking is written over the hit; a source the engine cannot read is refused.
    runCommand('Sticking: right hand (R)');
    expect(withRibbonCommand('Sticking: right hand (R)', element => element)).toBeTruthy();
    // A ghost note draws the selected hit in parentheses, and the same command on a ghost note clears it.
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Ghost note (in parentheses)');
    expect(notationMocks.setMusicXmlGhost).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.anything(), true);
    notationMocks.inspectMusicXmlNoteStyle.mockReturnValue({ stem: 'auto', notehead: 'normal', cue: false, rest: false, ghost: true });
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Ghost note (in parentheses)');
    expect(notationMocks.setMusicXmlGhost).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.anything(), false);
    notationMocks.inspectMusicXmlNoteStyle.mockReturnValue({ stem: 'auto', notehead: 'normal', cue: false, rest: false });
    // Changing a fret in the context dialog is guarded by the selected hit's MusicXML identity.
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '3' } });
    fireEvent.click(fretApply());
    expect(screen.getByRole('alert').textContent).toContain('no unique source identity');
  }, 60000);

  it('reports a new score that cannot be opened, and a cut or paste whose score cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise><cut/></score-partwise>', notes: 1, labels: 0, lyrics: 0, spans: [], clipboard: { measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x', excluded: [] } });
    copyMusicXmlMeasures.mockReturnValue({ measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x', excluded: [] });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // A cut whose result cannot be shown.
    runCommand('Select measure');
    runCommand('Cut passage…');
    readMusicXml.mockImplementationOnce(() => { throw new Error('The cut cannot be shown.'); });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Cut passage', hidden: true })).getByRole('button', { name: /^Cut/, hidden: true }));
    expect(screen.getByRole('alert').textContent).toContain('The cut cannot be shown.');
    // A paste dialog that cannot read the score it would paste into.
    runCommand('Copy passage');
    promoteNativeScore.mockImplementationOnce(() => { throw new Error('This score cannot be read for pasting.'); });
    runCommand('Paste passage…');
    expect(screen.getByRole('alert').textContent).toContain('cannot be read for pasting');
    // A new score that cannot be opened.
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockImplementationOnce(() => { throw new Error('The new score cannot be opened.'); });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    await waitFor(() => expect(screen.getAllByRole('alert').map(item => item.textContent).join(' ')).toContain('cannot be opened'));
  }, 60000);

  it('shows how many warnings an import carries, each one when there are several', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>' };
    readMusicXml.mockReturnValue(imported);
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    fetchMock.mockResolvedValueOnce(response({ musicxml: imported.source, warnings: ['First thing to check.', 'Second thing to check.'] }));
    selectFile('notes.tef', 'raw tef');
    await waitFor(() => expect(screen.getByText('Second thing to check.')).toBeTruthy());
    // In the editor the notice folds to a count, with every warning inside.
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const notice = screen.getByRole('note', { name: 'Import warnings' });
    expect(notice.textContent).toContain('2 notes');
    expect(within(notice).getByText('First thing to check.')).toBeTruthy();
  });
});
