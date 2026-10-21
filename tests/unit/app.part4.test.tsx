// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/frontend/App';
import { fretApply, openContextSubmenu, runContextCommand, withRibbonCommand, fretInput, captureMockPlayerSelection, selectMockPlayerPosition, mockTabNote } from './support/ribbon-command';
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
    <button type="button" data-testid="edit-first-part" onClick={() => onEditPart?.(0, selection)}>Edit part 1</button>
    <button type="button" data-testid="change-part-sound" onClick={() => onPartChange?.(1, { program: 25 })}>Change sound</button>
    <button type="button" data-testid="blank-part-name" onClick={() => onPartChange?.(1, { name: ' ' })}>Blank name</button>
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
    <button type="button" data-testid="prefer-notation" onClick={() => onPreferencesChange?.({ showNotation: true })}>Prefer notation</button>
    <span data-testid="export-blocked">{exportBlockedReason ?? ''}</span>
    {editing && <>
      <div role="group" aria-label="Editing surface">
        <button type="button" aria-pressed={editingSurface === 'notation' || showBoth} onClick={() => onEditingSurfaceChange?.('notation')}>Notation</button>
        <button type="button" aria-pressed={editingSurface === 'tab' || showBoth} onClick={() => onEditingSurfaceChange?.('tab')}>Tablature</button>
      </div>
      <button type="button" data-testid="clear-note-selection" onClick={() => onSelectionChange?.(null)}>Clear note selection</button>
      <button type="button" data-testid="choose-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null })}>Choose note</button>
      <button type="button" data-testid="choose-notation-surface" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: null, fret: null, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null, clickedSurface: 'notation' })}>Choose notation surface</button>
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
    const value = `${element.textContent ?? ''} ${element.getAttribute('title') ?? ''} ${element.getAttribute('data-tooltip') ?? ''}`;
    close();
    return value;
  });
}

// A ribbon command's pressed state: clefs, keys and marks report the one in force.
function commandPressed(name: string) {
  return withRibbonCommand(name, (element, close) => {
    const pressed = element.getAttribute('aria-pressed');
    close();
    return pressed;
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

  it('opens edit dialogs from the title bar, uses profile appearance, and switches between open scores', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise><cut/></score-partwise>', notes: 1, labels: 0, lyrics: 0, spans: [],
      clipboard: { measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x' } });
    copyMusicXmlMeasures.mockReturnValue({ measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x', excluded: ['clef changes'], parts: [{ id: 'P2', name: 'Guitar', measures: ['<measure/>'] }] });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const titlebar = document.querySelector('.edit-titlebar')!;
    const titlebarChildren = Array.from(titlebar.querySelector('.edit-titlebar-menus')!.children);
    const fileMenu = titlebar.querySelector('.wb-file-menu')!;
    const viewHost = titlebar.querySelector('.edit-titlebar-view')!;
    expect(titlebarChildren.indexOf(viewHost)).toBe(titlebarChildren.indexOf(fileMenu) + 1);
    const commandbar = titlebar.querySelector('.edit-titlebar-commandbar')!;
    const historyGroup = commandbar.querySelector('[aria-label="Undo"]')!.closest('.editor-toolbar-group')!;
    expect(historyGroup.nextElementSibling).toBeNull();
    expect(commandbar.querySelector('[aria-label="Keyboard shortcuts"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Score', exact: true }));
    const keyboardHelpItem = screen.getByRole('menuitem', { name: /Keyboard help/ });
    expect(keyboardHelpItem).toBeTruthy();
    fireEvent.keyDown(keyboardHelpItem, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Edit a part' })).toBeNull();
    const partsButton = screen.getByRole('button', { name: 'Parts & mixer' });
    fireEvent.click(partsButton);
    expect(partsButton.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Select measure');
    screen.getByRole('button', { name: 'Practice', exact: true }).focus();
    fireEvent.keyDown(document.body, { key: 'x', ctrlKey: true });
    expect(screen.getByRole('dialog', { name: 'Cut passage', hidden: true })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Cut passage', hidden: true })).getByRole('button', { name: 'Cancel', hidden: true }));
    runCommand('Select measure');
    fireEvent.keyDown(document.body, { key: 'c', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'v', ctrlKey: true });
    const paste = screen.getByRole('dialog', { name: 'Paste passage', hidden: true });
    expect(within(paste).getByText(/Not pasted: clef changes/)).toBeTruthy();
    // The placement and what is kept can be chosen.
    fireEvent.click(within(paste).getByLabelText(/Keep pitches/, { selector: 'input' }));
    fireEvent.click(within(paste).getByLabelText(/Keep frets/, { selector: 'input' }));
    fireEvent.click(within(paste).getByLabelText(/Replace/, { selector: 'input' }));
    fireEvent.click(within(paste).getByLabelText(/Insert measures before/, { selector: 'input' }));
    fireEvent.click(within(paste).getByRole('button', { name: 'Cancel', hidden: true }));
    // Export remains in File; Appearance is in the profile menu.
    fireEvent.click(screen.getByRole('button', { name: 'Export…' }));
    expect((window as any).__exported).toBe(true);
    fireEvent.click(screen.getByLabelText('Profile menu'));
    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
    expect(screen.getByLabelText('Profile menu').closest('details')?.open).toBe(false);
    // Two scores open (the first has changes, so it stays): each can be switched to by its tab.
    runCommand('Staccato');
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockReturnValue({ ...preview, source: '<score-partwise blank="yes"/>', score: { title: 'Untitled', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    fireEvent.click(document.querySelectorAll('.doc-tab-title')[0]);
    const tabs = screen.getAllByRole('navigation', { name: 'Open scores' })[0];
    fireEvent.click(within(tabs).getAllByRole('button', { name: /^Close / })[1]);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(score.title);
    expect(screen.queryByRole('navigation', { name: 'Open scores' })).toBeNull();
    delete (window as any).__exported;
  });

  it('offers a complete Insert beat dialog and records a successful insert as one history step', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    insertMusicXmlBeat.mockReturnValue('<score-partwise><inserted/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Insert beat…');
    const dialog = screen.getByRole('dialog', { name: 'Insert beat' });
    fireEvent.change(screen.getByLabelText('Position'), { target: { value: 'before' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'note' } });
    fireEvent.change(within(dialog).getByLabelText('Duration'), { target: { value: '8' } });
    fireEvent.click(within(dialog).getByLabelText('Dotted'));
    fireEvent.change(within(dialog).getByLabelText('String'), { target: { value: '2' } });
    fireEvent.change(within(dialog).getByLabelText('Fret'), { target: { value: '3' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Insert', exact: true }));
    expect(insertMusicXmlBeat).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), {
      measure: 0, beat: 0, voice: 0, placement: 'before', kind: 'note', denominator: 8,
      dotted: true, string: 2, fret: 3,
    });
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    insertMusicXmlBeat.mockImplementation(() => { throw new Error('Not enough rest space in this measure.'); });
    runCommand('Insert beat…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Insert', exact: true }));
    expect(within(dialog).getByRole('alert').textContent).toContain('Not enough rest space');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  });

  it.each(['before', 'after'] as const)('inserts a rest %s a beat while preserving that beat’s identity', async placement => {
    const source = '<score-partwise><part><measure><note><rest/></note></measure></part></score-partwise>';
    const inserted = `${source}<!--rest-->`;
    const identity = { nextId: 1, noteIds: [], nextMeasureId: 2, measureIds: ['m1'], nextBeatId: 3, beatIds: ['e1', 'e2'] };
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity,
      sourceBeatIdByAddress: new Map([['0:1:0', 'e1'], ['0:1:1', 'e2']]),
      score: { title: 'Imported tune', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    insertMusicXmlBeat.mockReturnValue(inserted);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Insert beat…');
    const dialog = screen.getByRole('dialog', { name: 'Insert beat' });
    fireEvent.change(within(dialog).getByLabelText('Position'), { target: { value: placement } });
    fireEvent.change(within(dialog).getByLabelText('Type'), { target: { value: 'rest' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Insert', exact: true }));
    const options = readMusicXml.mock.calls.at(-1)?.[3];
    expect(options).toEqual({ source, map: identity, carries: [
      { kind: 'measure', id: 'm1', address: '0' },
      { kind: 'beat', id: 'e1', address: `0:1:${placement === 'before' ? 1 : 0}` },
    ] });
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain(`Insert rest ${placement} beat`);
  });

  it.each([0, undefined])('removes a triplet using its first beat (%s) without carrying an unrelated beat ID', async start => {
    const source = '<score-partwise><part><measure><note><rest/></note></measure></part></score-partwise>';
    const identity = { nextId: 1, noteIds: [], nextMeasureId: 2, measureIds: ['m1'], nextBeatId: 1, beatIds: [] };
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity,
      score: { title: 'Imported tune', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    inspectMusicXmlTriplet.mockReturnValue({ triplet: true, canRemove: true, start } as any);
    removeMusicXmlTriplet.mockReturnValue(`${source}<!--no-tuplet-->`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    runCommand('Remove triplet');
    expect(removeMusicXmlTriplet).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, voice: 0, beat: 1 });
    expect(readMusicXml.mock.calls.at(-1)?.[3]?.carries).toEqual([{ kind: 'measure', id: 'm1', address: '0' }]);
    expect(screen.getByLabelText('Selection inspector').textContent).toContain(start === 0 ? 'Beat 1' : 'Beat 2');
  });

  it('adds a grace chord with a supported display duration as one history step', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    inspectMusicXmlGraceGroup.mockReturnValue({ destination: 0, graceBeats: [], readOnly: [], connections: [] });
    applyMusicXmlGraceGroup.mockReturnValue('<score-partwise><grace/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{
        graceType: source.includes('<grace/>') ? 1 : 0, graceIndex: 0,
        notes: [{ string: 3, fret: source.includes('<grace/>') ? 2 : 0, id: 11 }],
      }] }] }] }] }] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Add grace…');
    const dialog = screen.getByRole('dialog', { name: 'Add grace group' });
    fireEvent(screen.getByRole('dialog', { name: 'Add grace group' }), new Event('cancel', { cancelable: true }));
    runCommand('Add grace…');
    expect(within(dialog).queryByRole('button', { name: 'Remove grace group' })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Grace note 1 fret 1'), { target: { value: '2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add string to grace note 1' }));
    fireEvent.change(within(dialog).getByLabelText('Grace note 1 string 2'), { target: { value: '4' } });
    fireEvent.change(within(dialog).getByLabelText('Grace note 1 transition 2'), { target: { value: 'hammer-on' } });
    fireEvent.change(within(dialog).getByLabelText('Grace note 1 display duration'), { target: { value: '8' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add grace note' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove grace note 2' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add string to grace note 1' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove grace note 1 string 3' }));
    expect(applyMusicXmlGraceGroup).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), { measure: 0, beat: 0, voice: 0 },
      [{ denominator: 8, notes: [{ string: 3, fret: 2, transition: 'none' }, { string: 4, fret: 0, transition: 'hammer-on' }] }], 'before');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply grace group' }));
    expect(screen.getByText('Grace group added before the selected beat.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    applyMusicXmlGraceGroup.mockImplementation(() => { throw new Error('Grace note 1, string 4: a hammer-on needs a higher fret.'); });
    // Undo keeps the selection where the user has it: re-choose the beat the command needs.
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Add grace…');
    expect(within(dialog).getByRole('alert').textContent).toContain('needs a higher fret');
    expect(within(dialog).getByRole('button', { name: 'Apply grace group' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    applyMusicXmlGraceGroup.mockReturnValue('<score-partwise><grace/></score-partwise>');
    runCommand('Add grace…');
    readMusicXml.mockImplementationOnce(() => { throw new Error('Grace preview could not be rendered.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply grace group' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('could not be rendered');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlGraceGroup.mockImplementationOnce(() => { throw new Error('The paired grace group cannot be matched safely.'); });
    runCommand('Add grace…');
    expect(screen.getByRole('alert', { hidden: false }).textContent).toContain('cannot be matched safely');
    fireEvent.change(fretInput(), { target: { value: '3' } });
    runCommand('Add grace…');
    expect(screen.getByRole('alert', { hidden: false }).textContent).toContain('Apply the pending fret');
  });

  it.each([false, true])('adds a part with an active selection only in editing mode (%s)', async editing => {
    const source = '<score-partwise version="4.0"><part id="P1"/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, partIds: ['P1'],
      score: { ...preview.score, tracks: [{ name: 'Banjo', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('band.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    if (editing) {
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      fireEvent.click(screen.getByTestId('choose-note'));
    }
    partMocks.setEditedPart.mockClear();
    fireEvent.click(screen.getByTestId('add-part'));
    const dialog = screen.getByRole('dialog', { name: 'Add part' });
    fireEvent.change(within(dialog).getByLabelText('Instrument'), { target: { value: 'mandolin' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add part' }));
    if (editing) {
      expect(partMocks.setEditedPart).toHaveBeenLastCalledWith(`${source}<!--added-->`, 'P3');
      expect(screen.getByRole('status', { name: 'Editor status' }).textContent).toContain('Mandolin added. Editing Mandolin.');
      expect(screen.getByLabelText('Selection inspector').textContent).toContain('Beat 1');
    } else {
      expect(partMocks.setEditedPart).not.toHaveBeenCalled();
      expect(screen.getByText('Mandolin added.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('false');
    }
  });

  it('explains a read-only imported preview and prevents entering editing mode', async () => {
    const reason = 'This preview contains notation that cannot be edited safely.';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, readOnlyReason: reason }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', '<score-partwise/>');
    await screen.findByRole('heading', { name: 'Imported tune' });
    const edit = screen.getByRole('button', { name: 'Edit' });
    expect(edit.hasAttribute('disabled')).toBe(true);
    expect(edit.getAttribute('aria-disabled')).toBe('true');
    expect(edit.getAttribute('aria-describedby')).toBe('read-only-reason');
    expect(screen.getByText(reason).id).toBe('read-only-reason');
    fireEvent.click(edit);
    expect(edit.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('toolbar', { name: 'Editing toolbar' })).toBeNull();
  });

  it('edits the first part directly and carries identities when changing the sound of an unnamed part', async () => {
    const source = '<score-partwise version="4.0"><part id="P1"/><part id="P2"/></score-partwise>';
    const identity = { nextId: 1, noteIds: [], nextMeasureId: 2, measureIds: ['m1'], nextBeatId: 1, beatIds: [] };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity, partIds: ['P1', 'P2'],
      score: { ...preview.score, tracks: [{ name: 'Banjo', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [] }] }, { name: '', staves: [{ tuning: [64, 59, 55, 50, 45, 40], bars: [] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('band.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    partMocks.setEditedPart.mockClear();
    fireEvent.click(screen.getByTestId('edit-first-part'));
    expect(partMocks.setEditedPart).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('change-part-sound'));
    expect(partMocks.setPartInstrument).toHaveBeenLastCalledWith(source, 'P2', { program: 25 });
    expect(readMusicXml).toHaveBeenLastCalledWith(expect.any(String), preview.filename, preview.sourceFormat, { source, map: identity });
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Change the sound of part');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByTestId('blank-part-name'));
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Rename part');
    readMusicXml.mockReturnValueOnce({ ...preview, source: `${source}<!--unnamed-->`, partIds: ['P1', 'P2'],
      score: { ...preview.score, tracks: [{ name: '', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [] }] }] } });
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('edit-part'));
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Edit another part');
    expect(screen.getByText('Editing another part.')).toBeTruthy();

  });

  it('leaves the score alone when a part change changes nothing, clears the range with the part it was in, and reports a refusal', async () => {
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
    const undoTitle = () => screen.getByRole('button', { name: 'Undo' }).getAttribute('title');
    const before = undoTitle();
    // Naming a part what it is already called makes no new step.
    partMocks.setPartInstrument.mockImplementationOnce((value: string) => value);
    fireEvent.click(screen.getByTestId('rename-part'));
    expect(undoTitle()).toBe(before);
    // Adding or removing a part waits for a fret being typed.
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '7' } });
    fireEvent.click(screen.getByTestId('remove-part'));
    expect(screen.getByText('Apply the pending fret before removing a part.')).toBeTruthy();
    fireEvent.change(fretInput(), { target: { value: '0' } });
    // Removing the part being edited clears the range that was in it.
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-range'));
    fireEvent.click(screen.getByTestId('remove-edited-part'));
    const removal = screen.getByRole('dialog', { name: 'Remove part' });
    fireEvent.click(within(removal).getByRole('button', { name: 'Remove part' }));
    expect(screen.queryAllByText('M1 B1 – M1 B2 selected')).toHaveLength(0);
    // A refusal is reported, not applied.
    partMocks.removeMusicXmlPart.mockImplementationOnce(() => { throw new Error('A score keeps at least one part.'); });
    fireEvent.click(screen.getByTestId('remove-part'));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove part' })).getByRole('button', { name: 'Remove part' }));
    expect(screen.getByRole('alert').textContent).toContain('A score keeps at least one part.');
  });

  it('asks for a beat when a piano key or fingerboard fret is pressed with nothing selected', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    runCommand('Piano keyboard');
    fireEvent.click(screen.getByRole('button', { name: 'Enter C4' }));
    expect(screen.getByRole('alert').textContent).toContain('Select a beat to enter a note.');
  });

  it('keeps the strings of a native chord in order when one of its notes moves', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // Beat 1 gets a second note from the piano keyboard, so it is a chord.
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Piano keyboard');
    fireEvent.click(screen.getByRole('button', { name: 'Enter C4' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runContextCommand('Move note', 'Keep fret', 'String 4');
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toMatch(/Move note to string 4/);
  });

  it('moves a note to another string of a native score, keeping its fret or its pitch, as one Undo step each', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const undo = () => screen.getByRole('button', { name: 'Undo' });
    runContextCommand('Move note', 'Keep fret', 'String 4');
    expect(undo().hasAttribute('disabled')).toBe(false);
    expect(undo().getAttribute('title')).toMatch(/Move note to string 4/);
    fireEvent.click(undo());
    fireEvent.click(screen.getByTestId('choose-note'));
    // The pitch cannot be played on a higher string, so that destination is disabled with its reason.
    const pitchMoves = openContextSubmenu('Move note', 'Keep pitch');
    const impossible = within(pitchMoves).getByRole('menuitem', { name: /^String 2/ });
    expect(impossible.getAttribute('aria-disabled')).toBe('true');
    expect(impossible.getAttribute('title')).toContain('fret -4 on string 2');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(undo().hasAttribute('disabled')).toBe(true);
    runContextCommand('Move note', 'Keep pitch', 'String 4');
    expect(undo().getAttribute('title')).toMatch(/Move note to string 4 keeping pitch/);
    fireEvent.click(undo());
    const beforeRefusedMove = undo().getAttribute('title');
    fireEvent.click(screen.getByTestId('choose-note'));
    const tooHigh = openContextSubmenu('Move note', 'Keep pitch');
    const currentString = within(tooHigh).getByRole('menuitem', { name: /^String 3/ });
    expect(currentString.getAttribute('aria-disabled')).toBe('true');
    expect(currentString.getAttribute('title')).toContain('Already on string 3');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(undo().getAttribute('title')).toBe(beforeRefusedMove);
    // Note identity and the refused move are already covered by the context
    // menu state; the old Properties inspector no longer exists.

  });

  it.each([undefined, 4])('preserves an imported note’s identity while editing it or moving it to string %s', async destination => {
    const source = '<score-partwise><part id="P1"><measure><note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration></note></measure></part></score-partwise>';
    const edited = `${source}<!--edited-->`;
    const identity = { nextId: 2, noteIds: ['n1'], nextMeasureId: 2, measureIds: ['m1'], nextBeatId: 2, beatIds: ['e1'] };
    const note = { index: 0, measure: 0, beat: 0, voice: 0, string: 3, fret: 0,
      sourceIdentity: { id: 'n1', address: '0:1:0:main:main:3' } };
    const state = { notes: [note] };
    musicXmlEditorState.mockReturnValue(state);
    applyMusicXmlEdits.mockReturnValue(edited);
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity,
      sourceIdByModelNoteId: new Map([[1, 'n1']]), sourceBeatIdByAddress: new Map([['0:1:0', 'e1']]),
      sourceLocationById: new Map([['n1', { measure: 1, beat: 1, voice: 1, string: value === source ? 3 : destination ?? 3, fret: value === source ? 0 : destination ? 0 : 5 }]]),
      score: { ...preview.score, masterBars: [{}], tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], capo: 0, bars: [{ voices: [{ beats: [{
        notes: [{ string: value === source ? 3 : destination ?? 3, fret: value === source ? 0 : destination ? 0 : 5, realValue: 55, id: 1 }], playbackStart: 0, graceType: 0, isRest: false,
      }] }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tablature' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    if (destination) runContextCommand('Move note', 'Keep fret', `String ${destination}`);
    else {
      fireEvent.change(fretInput(), { target: { value: '5' } });
      fireEvent.click(fretApply());
    }
    expect(applyMusicXmlEdits).toHaveBeenLastCalledWith(source, state, [0]);
    expect(note.string).toBe(destination ?? 3);
    expect(note.fret).toBe(destination ? 0 : 5);
    expect(readMusicXml.mock.calls.at(-1)?.[3]).toEqual({ source, map: identity, carries: [
      { kind: 'measure', id: 'm1', address: '0' }, { kind: 'beat', id: 'e1', address: '0:1:0' },
      { id: 'n1', address: `0:1:0:main:main:${destination ?? 3}` },
    ] });
    expect((fretInput() as HTMLInputElement).value).toBe(destination ? '0' : '5');
  });

  it('writes nothing for a fret that is already the note’s, or for a position on no string', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // A letter that names no command is left alone.
    fireEvent.click(screen.getByTestId('key-q'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    cleanup();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const undo = () => screen.getByRole('button', { name: 'Undo' });
    // Applying the current fret in the modal does not add an undo step.
    fireEvent.change(fretInput(), { target: { value: '0' } });
    fireEvent.click(fretApply());
    expect(undo().hasAttribute('disabled')).toBe(true);
    // A staff position that no string plays has no fret to write.
    fireEvent.click(screen.getByTestId('choose-staff-nowhere'));
    fireEvent.click(screen.getByTestId('key-1'));
    fireEvent.click(screen.getByTestId('key-Enter'));
    expect(undo().hasAttribute('disabled')).toBe(true);
  });

  it('offers the other notes written on a clicked staff line and enters the one chosen', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-staff-alternatives'));
    const pitches = openContextSubmenu('Add written pitch');
    const offered = within(pitches).getAllByRole('menuitem', { name: /^Add .* · fret \d+$/ });
    expect(offered.length).toBeGreaterThan(1);
    fireEvent.click(offered[1]);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
  });

  it('promotes a native score to add a note above fret 22, and reports an add the engine refuses on an imported one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    const identity = { nextId: 1, noteIds: [], nextMeasureId: 3, measureIds: ['m1', 'm2'], nextBeatId: 1, beatIds: [] };
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, sourceIdentity: identity, score: { title: score.title, masterBars: [{}, {}] } }));
    addMusicXmlNote.mockReturnValue('<score-partwise><added/></score-partwise>');
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(fretInput(), { target: { value: '25' } });
    fireEvent.click(fretApply());
    expect(readMusicXml).toHaveBeenLastCalledWith('<score-partwise><added/></score-partwise>', expect.any(String), 'musicxml', { source: '<score-partwise/>', map: identity });
    expect(addMusicXmlNote).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), expect.objectContaining({ fret: 25 }));
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toMatch(/Promote score and change fret to 25/);
    // Now imported: an add the engine refuses is reported.
    addMusicXmlNote.mockImplementation(() => { throw new Error('That beat has no room for another note.'); });
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(fretInput(), { target: { value: '3' } });
    fireEvent.click(fretApply());
    expect(screen.getByRole('alert').textContent).toContain('no room for another note');
  });

  it('explains why a note that is on no string cannot take a grace group or a tie', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-notation-note'));
    runCommand('Add grace…');
    expect(screen.getByRole('alert').textContent).toContain('Select a note to add or edit its grace group.');
    runCommand('Hammer-on');
    expect(screen.getByRole('alert').textContent).toContain('Select a pitched note as the hammer-on origin.');
  });

  it('commits a typed fret that equals the note before moving on, and stays put when a typed fret is refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const undo = () => screen.getByRole('button', { name: 'Undo' });
    // "00" is the fret the note already has: nothing is written and the selection moves.
    fireEvent.change(fretInput(), { target: { value: '00' } });
    selectMockPlayerPosition(mockTabNote({ measure: 2 }));
    expect(undo().hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Measure 2');
    // A fret out of range is refused, so the selection stays and the field keeps focus.
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '99' } });
    selectMockPlayerPosition(mockTabNote({ beat: 2 }));
    expect(screen.getByRole('alert').textContent).toContain('Frets must be whole numbers from 0 to 36');
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Beat 1');
    // Text that is not a number is refused first.
    fireEvent.change(fretInput(), { target: { value: '1a' } });
    selectMockPlayerPosition(mockTabNote({ beat: 2 }));
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
    // Clicking another place on the score is refused the same way, and keeps the note selected.
    fireEvent.click(screen.getByTestId('choose-empty'));
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
    expect((fretInput() as HTMLInputElement).value).toBe('1a');
  });

  it('refuses each structural change while a fret is still being typed, and says to apply it first', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // The notation commands live on the notation surface, and switching surfaces
    // commits a pending fret; enter it here so the fret stays pending.
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '7' } });
    const attempts: [() => void, string][] = [
      [() => fireEvent.click(screen.getByRole('button', { name: 'Whole note duration' })), 'Apply the pending fret before changing this beat.'],
      [() => runCommand('Triplet'), 'Apply the pending fret before changing this beat.'],
      [() => runCommand('Insert beat…'), 'Apply the pending fret before inserting a beat.'],
      [() => runCommand('Insert measure before'), 'Apply the pending fret before inserting a measure.'],
      [() => runCommand('Add second voice'), 'Apply the pending fret before changing voices.'],
      [() => runCommand('Duplicate measure…'), 'Apply the pending fret before duplicating a measure.'],
      [() => runCommand('Delete measure…'), 'Apply the pending fret before deleting a measure.'],
      [() => runCommand('Feel…'), 'Apply the pending fret before changing the feel.'],
      [() => runCommand('Parts…'), 'Apply the pending fret before changing the parts.'],
      [() => runCommand('Staccato'), 'Apply the pending fret before changing the notation.'],
      [() => fireEvent.click(screen.getByTestId('add-part')), 'Apply the pending fret before adding a part.'],
    ];
    for (const [attempt, message] of attempts) {
      attempt();
      expect(screen.getByRole('alert').textContent ?? '', message).toContain(message);
    }
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('keeps pending tie mode after an invalid endpoint and allows cancellation without history', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}] } }));
    connectMusicXmlTie.mockImplementation(() => { throw new Error('Tie endpoints must have the same pitch.'); });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Tie');
    fireEvent.click(screen.getByTestId('choose-empty'));
    expect(screen.getByText('Tie destination must be a pitched note. Choose another note or cancel.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use selected note' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(screen.getByText('Tie endpoints must have the same pitch.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel tie' }));
    expect(screen.getByText('Tie cancelled.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '7' } });
    runCommand('Tie');
    expect(screen.getByText('Apply the pending fret before starting a tie.')).toBeTruthy();
  });

  it('opens stored native and imported scores and reports load failures', async () => {
    const native = { id: 1, title: 'Native', score, source_text: 'D' };
    const imported = { id: 2, title: 'Imported', score: { version: 2, kind: 'musicxml', title: 'Imported', sourceName: 'i.xml', sourceFormat: 'musicxml', source: preview.source, warnings: ['warning'] }, source_text: null };
    readMusicXml.mockReturnValue(preview);
    const list = [{ id: 1, title: 'Native' }, { id: 2, title: 'Imported' }, { id: 3, title: 'Broken' }];
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(list))
      .mockResolvedValueOnce(response(native))
      .mockResolvedValueOnce(response(list))
      .mockResolvedValueOnce(response(imported))
      .mockResolvedValueOnce(response(list))
      .mockRejectedValueOnce(new Error('library unavailable'));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Native' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Native' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Imported' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported' })).toBeTruthy());
    expect(screen.getByText('warning')).toBeTruthy();
    expect(screen.queryByLabelText('Score editor')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Broken', hidden: false }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('library unavailable'));
  });

  it('reports invalid JSON, import parsing and save failures', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('library load failed'));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    openImport();
    fireEvent.change(screen.getByLabelText('Choose tablature file'), { target: { files: [] } });
    selectFile('bad.json', '{}');
    await waitFor(() => expect(screen.getAllByRole('alert').map(alert => alert.textContent).some(text => /Unsupported|version/.test(text ?? ''))).toBe(true));
    selectFile('bad.txt', 'bad');
    await waitFor(() => expect(screen.getAllByRole('alert').map(alert => alert.textContent).some(text => text?.includes('five tablature lines'))).toBe(true));
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => { throw new Error('not json'); } });
    fireEvent.click(screen.getByRole('button', { name: /Save to library/ }));
    await waitFor(() => expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('Request failed (500).'))).toBe(true));
  });

  it('removes one member of a native chord while keeping the remaining note playable', async () => {
    const chordScore = structuredClone(score);
    chordScore.measures[0].beats[0].notes = [{ string: 2, fret: 4 }, { string: 3, fret: 0 }];
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('chord.json', JSON.stringify(chordScore));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Import a tab' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Remove note');
    fetchMock.mockResolvedValueOnce(response({ id: 7, title: chordScore.title, revision: 0 }));
    fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
    await waitFor(() => expect(fetchMock.mock.calls.some(call => call[1]?.method === 'POST')).toBe(true));
    const saved = JSON.parse(fetchMock.mock.calls.find(call => call[1]?.method === 'POST')![1].body);
    expect(saved.score.measures[0].beats[0].notes).toEqual([{ string: 2, fret: 4 }]);
    expect(readMusicXml).not.toHaveBeenCalled();
  });

  it('removing the only note leaves a rest, and Delete does nothing on an empty selection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('delete-empty'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('choose-note'));
    const status = screen.getByLabelText('Selection inspector');
    runCommand('Remove note');
    expect(status.textContent).not.toContain('Fret');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo', exact: true }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByTestId('choose-note'));
    const more = openContextSubmenu('More');
    expect(within(more).queryByRole('menuitem', { name: 'Replace chord with rest' })).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  });

  it('offers Replace chord with rest only for chords and removes all chord tones', async () => {
    const chordScore = structuredClone(score);
    chordScore.measures[0].beats[0].notes = [{ string: 2, fret: 4 }, { string: 3, fret: 0 }];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('chord.json', JSON.stringify(chordScore));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Import a tab' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const more = openContextSubmenu('More');
    expect(within(more).getByRole('menuitem', { name: 'Replace chord with rest' })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    runContextCommand('More', 'Replace chord with rest');
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Replace chord with rest');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo', exact: true }).hasAttribute('disabled')).toBe(false);
  });

  it('refuses to remove a note when the score changed while the confirmation was open', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ fret: 0, string: 3, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    removeMusicXmlNotes.mockReturnValue({ source: '<score-partwise removed="true"/>', dependencies: ['hammer-on'] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    runCommand('Staccato');
    fireEvent.click(screen.getByRole('dialog', { name: 'Confirm note removal', hidden: true }).querySelector('button:last-child')!);
    expect(screen.getByRole('alert').textContent).toContain('score changed while removal was pending');
  });

  it('changes the clef and the key signature from the selected measure on', async () => {
    const mocks = notationMocks;
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    try {
      // The opening measure keeps its key for Score settings, but takes a clef.
      expect(commandDisabled('G major (1 sharp)')).toBe(true);
      expect(commandText('G major (1 sharp)')).toContain('Score settings');
      expect(commandPressed('Automatic clef (the instrument\'s)')).toBe('true');
      runCommand('Bass clef');
      expect(mocks.setMusicXmlClef).toHaveBeenLastCalledWith(source, 0, 'bass');
      expect(screen.getByText('Bass clef from measure 1.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

      // A later measure takes a key change, shows the one in force, and can drop it.
      fireEvent.click(screen.getByTestId('choose-next-note'));
      expect(commandDisabled('G major (1 sharp)')).toBe(false);
      expect(screen.queryByRole('button', { name: 'Remove key change' })).toBeNull();
      runCommand('G major (1 sharp)');
      expect(mocks.setMusicXmlKey).toHaveBeenLastCalledWith(source, 1, 1);
      expect(screen.getByText('G major (1 sharp) from measure 2.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      mocks.inspectMusicXmlKey.mockReturnValue({ here: -2, effective: -2 });
      mocks.inspectMusicXmlClef.mockReturnValue({ here: 'alto', effective: 'alto' });
      fireEvent.click(screen.getByTestId('choose-next-note'));
      expect(commandPressed('B♭ major (2 flats)')).toBe('true');
      expect(commandPressed('Alto clef')).toBe('true');
      runCommand('Remove key change');
      expect(mocks.setMusicXmlKey).toHaveBeenLastCalledWith(source, 1, null);
      expect(screen.getByText('Key change removed.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      // Undo keeps the selection the user has: the measure with the key change, not the one restored.
      fireEvent.click(screen.getByTestId('choose-next-note'));
      runCommand('Automatic clef (the instrument\'s)');
      expect(mocks.setMusicXmlClef).toHaveBeenLastCalledWith(source, 1, 'auto');

      // Navigation marks go on the selected measure and come off again.
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      fireEvent.click(screen.getByTestId('choose-next-note'));
      runCommand('Segno sign');
      expect(mocks.setMusicXmlNavigation).toHaveBeenLastCalledWith(source, 1, 'segno', true);
      expect(screen.getByText('Segno sign added to measure 2.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      mocks.inspectMusicXmlNavigation.mockReturnValue(['fine']);
      fireEvent.click(screen.getByTestId('choose-next-note'));
      expect(commandPressed('Fine')).toBe('true');
      runCommand('Fine');
      expect(mocks.setMusicXmlNavigation).toHaveBeenLastCalledWith(source, 1, 'fine', false);
      expect(screen.getByText('Fine removed from measure 2.')).toBeTruthy();
      // An imported measure the inspectors cannot interpret keeps these
      // commands disabled and explains the boundary instead of authoring data.
      mocks.inspectMusicXmlClef.mockImplementation(() => { throw new Error('Unfamiliar clef'); });
      mocks.inspectMusicXmlKey.mockImplementation(() => { throw new Error('Unfamiliar key'); });
      mocks.inspectMusicXmlNavigation.mockImplementation(() => { throw new Error('Unfamiliar navigation'); });
      fireEvent.click(screen.getByTestId('choose-next-note'));
      for (const [name, reason] of [
        ['Bass clef', 'This measure cannot take a clef here'],
        ['G major (1 sharp)', 'This measure cannot take a key change here'],
        ['Segno sign', 'This measure cannot take it'],
      ]) {
        expect(commandDisabled(name)).toBe(true);
        expect(commandText(name)).toContain(reason);
      }
    } finally {
      mocks.inspectMusicXmlNavigation.mockReturnValue([]);
      for (const mock of Object.values(mocks)) mock.mockClear();
      mocks.inspectMusicXmlKey.mockReturnValue({ here: null, effective: 0 });
      mocks.inspectMusicXmlClef.mockReturnValue({ here: null, effective: null });
    }
  });

  it('keeps the score when moving a part would change nothing', async () => {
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
    partMocks.moveMusicXmlPart.mockImplementationOnce((value: string) => value);
    const before = screen.getByRole('button', { name: 'Undo' }).getAttribute('title');
    fireEvent.click(screen.getByTestId('move-part'));
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toBe(before);
  });

  it.each(['chord', 'unmatched', 'missing-after', 'missing-before'])('keeps imported note removal undoable when the preview is %s', async (variant) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const removed = '<score-partwise removed="true"><part/></score-partwise>';
    const chord = { notes: [{ string: 3, fret: 0, id: 1 }, { string: 2, fret: 4, id: 2 }], playbackStart: 480, graceType: 0, isRest: false };
    const remaining = { ...chord, notes: [chord.notes[1]], playbackStart: variant === 'unmatched' ? 960 : 480 };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: value === source && variant === 'missing-before' || value === removed && variant === 'missing-after'
        ? [] : [{ voices: [{ beats: [value === source ? chord : remaining] }] }] }] }] } }));
    removeMusicXmlNotes.mockReturnValue({ source: removed, dependencies: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    expect(removeMusicXmlNotes).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0, string: 3 });
    expect(readMusicXml).toHaveBeenLastCalledWith(removed, 'import.musicxml', 'musicxml', undefined);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Remove note');
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Beat 1');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Redo', exact: true }).hasAttribute('disabled')).toBe(false);
  });

  it('cuts two whole measures and pastes them after the note selection is cleared', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}, {}],
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }, { voices: [{ beats: [beat] }] }] }] }] } }));
    const clipboard = { title: 'Imported tune', measures: ['<measure/>', '<measure/>'], meters: ['4/4', '4/4'], staves: [1], tabStaff: 1,
      tuning: [62, 59, 55, 50, 67], excluded: [] };
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise cut="yes"/>', clipboard, notes: 2, labels: 0, lyrics: 0, spans: [] });
    pasteMusicXmlMeasures.mockReturnValue('<score-partwise pasted="yes"/>');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note')); runCommand('Set range start');
    fireEvent.click(screen.getByTestId('choose-next-note')); runCommand('Set range end');
    runCommand('Cut passage…');
    const cut = screen.getByRole('dialog', { name: 'Cut passage' });
    expect(cut.textContent).toContain('Cut measures 1–2?');
    fireEvent.click(within(cut).getByRole('button', { name: 'Cut' }));
    expect(cutMusicXmlMeasures).toHaveBeenLastCalledWith(source, expect.anything(), 0, 1);
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Cut measures 1–2');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByTestId('choose-note')); runCommand('Set range start');
    fireEvent.click(screen.getByTestId('choose-next-note')); runCommand('Set range end');
    runCommand('Paste passage…');
    const paste = screen.getByRole('dialog', { name: 'Paste passage' });
    fireEvent.click(within(paste).getByLabelText('Replace selected measures'));
    fireEvent.click(screen.getByTestId('clear-note-selection'));
    fireEvent.click(within(paste).getByRole('button', { name: 'Paste' }));
    expect(readMusicXml).toHaveBeenLastCalledWith('<score-partwise pasted="yes"/>', 'import.musicxml', 'musicxml', undefined);
    expect(screen.getByText('Replaced measures 1–2 with the copied 2 measures.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Paste 2 measures over measure 1');
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Measure 1');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('copies whole measures without history and pastes them as one undoable insertion', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false },
      { notes: [{ string: 3, fret: 2, id: 2 }], playbackStart: 960, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}, {}],
      tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }, { voices: [{ beats }] }] }] }] } }));
    copyMusicXmlMeasures.mockReturnValue({ title: 'ignored', measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, tuning: [62, 59, 55, 50, 67],
      excluded: ['a tie that crosses the passage edge'] });
    pasteMusicXmlMeasures.mockImplementation((_source: string, _score: unknown, _clip: unknown, _measure: number, _mode: string, pitch: string) => `<score-partwise pasted="${pitch}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(commandDisabled('Paste passage…')).toBe(true);
    runCommand('Set range start');
    runCommand('Set range end');
    expect(screen.getByRole('button', { name: 'Copy', exact: true }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Copy', exact: true }).getAttribute('title')).toBe('Copy passage — Select whole measures first');
    expect(copyMusicXmlMeasures).not.toHaveBeenCalled();
    runCommand('Select measure');
    expect(screen.getByText('Measure 1 selected as a passage.')).toBeTruthy();
    runCommand('Copy passage');
    expect(copyMusicXmlMeasures).toHaveBeenLastCalledWith(source, expect.anything(), 0, 0);
    expect(screen.getByText('Copied 1 measure (1).')).toBeTruthy();
    expect(screen.getByText('Clipboard: 1 measure from “Imported tune”.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);

    runCommand('Paste passage…');
    const dialog = screen.getByRole('dialog', { name: 'Paste passage' });
    expect(dialog.textContent).toContain('Destination: before measure 1. Source: 1 measure from “Imported tune” (4/4). The score will grow by 1 measure.');
    expect(within(dialog).getByRole('note').textContent).toContain('Not pasted: a tie that crosses the passage edge.');
    fireEvent.click(within(dialog).getByLabelText('Keep pitches (frets change)'));
    expect(pasteMusicXmlMeasures).toHaveBeenLastCalledWith(source, expect.anything(), expect.objectContaining({ title: 'Imported tune' }), 0, 'insert', 'pitches', false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Paste passage…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste' }));
    expect(screen.getByText('Pasted 1 measure before measure 1; they are now measures 1–1.')).toBeTruthy();
    expect(readMusicXml).toHaveBeenLastCalledWith(expect.any(String), 'import.musicxml', 'musicxml',
      expect.objectContaining({ source, map: sessionIdentity, carries: expect.any(Array) }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    pasteMusicXmlMeasures.mockImplementation(() => { throw new Error('The copied measures use staves 1, 2 with tablature on staff 2.'); });
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Paste passage…');
    expect(within(dialog).getByRole('alert').textContent).toContain('staves 1, 2');
    expect(within(dialog).getByRole('button', { name: 'Paste' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    copyMusicXmlMeasures.mockImplementationOnce(() => { throw new Error('Cannot safely inherit unsupported transpose attributes.'); });
    runCommand('Select measure');
    runCommand('Copy passage');
    expect(screen.getByRole('alert').textContent).toContain('transpose');
    pasteMusicXmlMeasures.mockReturnValue('<score-partwise pasted="yes"/>');
    runCommand('Paste passage…');
    readMusicXml.mockImplementationOnce(() => { throw new Error('Paste preview could not be rendered.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste' }));
    expect(within(dialog).getAllByRole('alert').at(-1)!.textContent).toContain('could not be rendered');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.change(fretInput(), { target: { value: '3' } });
    runCommand('Paste passage…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret before pasting');
  });

  it('toggles the notation and tab staves, keeps one visible, and commits a pending fret first', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const notation = screen.getByRole('button', { name: 'Notation', exact: true });
    const tablature = screen.getByRole('button', { name: 'Tablature', exact: true });
    fireEvent.change(fretInput(), { target: { value: 'not a fret' } });
    fireEvent.click(notation);
    expect(notation.getAttribute('aria-pressed')).toBe('false');
    expect(tablature.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(fretInput(), { target: { value: '7' } });
    fireEvent.click(notation);
    expect(notation.getAttribute('aria-pressed')).toBe('true');
    expect(tablature.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(tablature);
    expect(notation.getAttribute('aria-pressed')).toBe('true');
    expect(tablature.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(notation);
    expect(notation.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('choose-notation-surface'));
    expect(notation.getAttribute('aria-pressed')).toBe('true');
  });

  it('starts on notation when sheet music was already shown in practice', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByTestId('prefer-notation'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Notation', exact: true }).getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the chosen surface when the first edit assigns a stable part id', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise><part id="P1"/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      partIds: ['P1'], score: { ...preview.score, tracks: [] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Notation', exact: true }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Staccato');
    expect(promoteNativeScore).toHaveBeenCalled();
    expect(screen.getByText('Staccato added.')).toBeTruthy();
    expect(readMusicXml).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Notation', exact: true }).getAttribute('aria-pressed')).toBe('true');
  });

  it('observes the edit transport so dock clearance follows its height', async () => {
    const previous = globalThis.ResizeObserver;
    const observe = vi.fn(), disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      observe = observe;
      disconnect = disconnect;
      constructor(_callback: ResizeObserverCallback) {}
    });
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
      render(<App />);
      await screen.findByRole('button', { name: /Practice demo/ });
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      expect(observe).toHaveBeenCalledWith(expect.objectContaining({ className: 'wb-bottombar' }));
      cleanup();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      vi.stubGlobal('ResizeObserver', previous);
    }
  });

  it('measures the edit transport when ResizeObserver is unavailable', async () => {
    const previous = globalThis.ResizeObserver;
    vi.stubGlobal('ResizeObserver', undefined);
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
      render(<App />);
      await screen.findByRole('button', { name: /Practice demo/ });
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      expect(document.querySelector('.wb-bottombar')).toBeTruthy();
    } finally {
      vi.stubGlobal('ResizeObserver', previous);
    }
  });

  it('ignores a part command for a score that has no parts to change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    for (const id of ['edit-part', 'rename-part', 'move-part', 'remove-part']) fireEvent.click(screen.getByTestId(id));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Remove part' })).toBeNull();
  });
});
