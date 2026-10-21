// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/frontend/App';
import { fretApply, openContextSubmenu, runContextCommand, selectedContextVoice, withRibbonCommand, fretInput, captureMockPlayerSelection, selectMockPlayerPosition, mockTabNote } from './support/ribbon-command';
import { retainPreviewIdentities } from './support/preview-identities';
import { demo } from '../../app/frontend/music/score';
import { exportAscii } from '../../app/frontend/music/ascii';
import { displayShortcut } from '../../app/frontend/editor/keymap';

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
    inspectMusicXmlNoteStyle: vi.fn(() => ({ stem: 'auto', notehead: 'normal', cue: false, rest: false })), setMusicXmlStems: edit('stems'), setMusicXmlStemLength: edit('stem length'), setMusicXmlNoteheads: edit('noteheads'), setMusicXmlBeams: edit('beams'), setMusicXmlCues: edit('cues'), setMusicXmlColors: edit('colors'), setMusicXmlCourtesy: edit('courtesy'), inspectSticking: vi.fn(() => null), inspectMusicXmlPedal: vi.fn(() => false), addMusicXmlPedal: edit('pedal'), removeMusicXmlPedal: edit('no-pedal'), toggleSticking: edit('sticking'),
    inspectMusicXmlClef: vi.fn(() => ({ here: null as string | null, effective: null as string | null })), setMusicXmlClef: edit('clef'),
    inspectMusicXmlKey: vi.fn(() => ({ here: null as number | null, effective: 0 })), setMusicXmlKey: edit('key'),
    inspectMusicXmlNavigation: vi.fn(() => [] as string[]), setMusicXmlNavigation: edit('navigation'),
  };
});
vi.mock('../../app/frontend/Player', () => ({
  Player: ({ onPreferencesChange, onSelectionChange, onPassageChange, onFretKey, onBeforeNavigate, onEditingSurfaceChange, onTabNoteHover, editingSurface, showBoth, selection, onSelectionDelete, editing, exportBlockedReason, onRenderResult, onContextMenu, controlsRef,
    onEditPart, onAddPart, onMovePart, onRemovePart, onPartChange, onPitchDrag, onNoteMove, onNotationKey, onStemLength }: any) => <>
    <button type="button" data-testid="stem-length" onClick={() => onStemLength?.(selection, 15, true)}>Stem length</button>
    <button type="button" data-testid="stem-length-reset" onClick={() => onStemLength?.(selection, 0, false)}>Stem length reset</button>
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
    {['1', '2', '3', '4', '5', '9', '0', 'Enter', 'Escape', 'Backspace', 'Tab', 'c', 'd', 'r', 'h', '+', '-', ',', "'", '.', 'q'].map(key => <button key={key} type="button" data-testid={`key-${key}`} onClick={() => { if (!onFretKey?.(selection, key) && key === 'Backspace') onSelectionDelete?.(selection); }}>{`Key ${key}`}</button>)}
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
      {/* Stale selections: a native string the demo beat lacks, a measure that does not exist, and an imported position with no source note. */}
      <button type="button" data-testid="choose-stale-string" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 2, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null })}>Choose stale string</button>
      <button type="button" data-testid="choose-missing-measure" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 9, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null })}>Choose missing measure</button>
      <button type="button" data-testid="choose-unlisted-position" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: null, graceIndex: null, graceGroupId: null })}>Choose unlisted position</button>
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
vi.mock('../../app/frontend/music/musicxml-editor', async () => ({
  ...await vi.importActual<typeof import('../../app/frontend/music/editor/systemBreaks')>('../../app/frontend/music/editor/systemBreaks'),
  musicXmlEditorState, applyMusicXmlEdits, addMusicXmlNote, copyMusicXmlMeasures, pasteMusicXmlMeasures, cutMusicXmlMeasures, inspectMusicXmlTransitions, removeMusicXmlTransition,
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

  it('promotes a high native fret in one undoable command before saving', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response([])).mockResolvedValueOnce(response({ id: 9, title: score.title, revision: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}] } }));
    musicXmlEditorState.mockReturnValue({ notes: [{ index: 0, measure: 0, beat: 0, string: 3, fret: 0, technique: 'none' }] });
    applyMusicXmlEdits.mockReturnValue('<score-partwise><edited/></score-partwise>');
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '28' } });
    fireEvent.click(fretApply());
    expect(promoteNativeScore).toHaveBeenCalledOnce();
    expect(screen.getByText('Fret 28')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo', exact: true }));
    expect(screen.getByRole('button', { name: 'Redo', exact: true }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Redo', exact: true }));
    expect(screen.getByText('Fret 28')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '＋ Save to library' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    const sent = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(sent.score).toMatchObject({ version: 2, kind: 'musicxml', source: '<score-partwise><edited/></score-partwise>' });
  });

  it('sets a dragged stem length as one undoable edit, and resets it to the staff’s own length', async () => {
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}] } }));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('stem-length'));
    expect(screen.getByText('Stem length set.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo', exact: true }).getAttribute('title')).toContain('Stem length set at measure 1');
    fireEvent.click(screen.getByTestId('stem-length-reset'));
    expect(screen.getByText('Stem length reset.')).toBeTruthy();
    expect(sessionIdentity).toBeDefined();
  });

  it('undo changes the score, not the view: the surface stays after an edit on it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}] } }));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // Notation alone: Notation on, then Tablature on and Notation off.
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tablature' }));
    expect(screen.getByRole('button', { name: 'Notation' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Tablature' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Stem up');
    expect(screen.getByRole('button', { name: 'Undo', exact: true }).hasAttribute('disabled')).toBe(false);
    // Then tablature alone; undo must not bring the notation back.
    fireEvent.click(screen.getByRole('button', { name: 'Tablature' }));
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    const surfaces = () => [screen.getByRole('button', { name: 'Notation' }), screen.getByRole('button', { name: 'Tablature' })].map(button => button.getAttribute('aria-pressed'));
    const before = surfaces();
    fireEvent.click(screen.getByRole('button', { name: 'Undo', exact: true }));
    expect(surfaces()).toEqual(before);
    expect(sessionIdentity).toBeDefined();
  });

  it('undo keeps the notation surface when the score goes back to its native source', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}] } }));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Stem up');
    fireEvent.click(screen.getByRole('button', { name: 'Undo', exact: true }));
    expect(screen.getByRole('button', { name: 'Notation' }).getAttribute('aria-pressed')).toBe('true');
    expect(sessionIdentity).toBeDefined();
  });

  it('previews and adds a repeat as one undoable MusicXML change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    addMusicXmlRepeat.mockReturnValue('<score-partwise><repeat/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}] } }));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Repeat / endings…');
    const dialog = screen.getByRole('dialog', { name: 'Repeat / endings' });
    fireEvent(screen.getByRole('dialog', { name: 'Repeat / endings' }), new Event('cancel', { cancelable: true }));
    runCommand('Repeat / endings…');
    expect(within(dialog).getByText(/Existing repeats: none/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Play count'), { target: { value: '3' } });
    expect(addMusicXmlRepeat).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 0, 1, 3);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add repeat' }));
    expect(screen.getByText('Repeat added: measures 1–2, 3 plays.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    addMusicXmlRepeat.mockImplementation(() => { throw new Error('Nested or overlapping repeat regions cannot be authored.'); });
    runCommand('Repeat / endings…');
    expect(within(dialog).getByRole('alert').textContent).toContain('overlapping repeat');
    expect(within(dialog).getByRole('button', { name: 'Add repeat' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlRepeats.mockReturnValue([{ start: 0, end: 1, count: 2 }]);
    addMusicXmlRepeat.mockReturnValue('<score-partwise><repeat/></score-partwise>');
    runCommand('Repeat / endings…');
    expect(within(dialog).getByText(/measures 1–2 ×2/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlRepeats.mockImplementation(() => { throw new Error('Imported repeat map cannot be read.'); });
    runCommand('Repeat / endings…');
    expect(within(dialog).getByRole('alert').textContent).toContain('Imported repeat map cannot be read');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlRepeats.mockReturnValue([]);
    addMusicXmlRepeat.mockReturnValue('<score-partwise><repeat/></score-partwise>');
    runCommand('Repeat / endings…');
    readMusicXml.mockImplementationOnce(() => { throw new Error('The updated repeat could not be rendered.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add repeat' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('could not be rendered');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.change(fretInput(), { target: { value: '2' } });
    runCommand('Repeat / endings…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it('previews exclusions, cancels safely, and confirms duplication as one history step', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    duplicateMusicXmlMeasure.mockReturnValue({ source: '<score-partwise><copied/></score-partwise>',
      excluded: ['cross-measure tie', 'repeat marker'] });
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Duplicate measure…');
    const dialog = screen.getByRole('dialog', { name: 'Duplicate measure' });
    expect(within(dialog).getByText('cross-measure tie')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Duplicate measure…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duplicate measure', exact: true }));
    expect(duplicateMusicXmlMeasure).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), 0);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('shows why a time signature dialog cannot give its range, ignores clipboard keys typed in a dialog, and applies a typed fret with Enter', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    inspectMusicXmlMeterRange.mockImplementation(() => { throw new Error('This measure has no meter to change.'); });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Time signature…');
    const meter = screen.getByRole('dialog', { name: 'Time signature' });
    expect(within(meter).getByText('This measure has no meter to change.')).toBeTruthy();
    // Ctrl+C typed in the dialog is the dialog's, not the score's.
    expect(fireEvent.keyDown(meter, { key: 'c', ctrlKey: true })).toBe(true);
    fireEvent.click(within(meter).getByRole('button', { name: 'Cancel' }));
    // Enter in the fret field applies it.
    fireEvent.change(fretInput(), { target: { value: '5' } });
    fireEvent.keyDown(fretInput(), { key: 'Enter' });
    expect(screen.getByText('Fret 5')).toBeTruthy();
  });

  it('requires a pending fret to be applied before opening structural timing dialogs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '7' } });
    runCommand('Time signature…');
    expect(screen.getByText('Apply the pending fret before changing the time signature.')).toBeTruthy();
    runCommand('Pickup…');
    expect(screen.getByText('Apply the pending fret before changing the measure length.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('refuses to apply a dialog that was opened on a score that has since changed', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 }, { timeSignatureNumerator: 4, timeSignatureDenominator: 4 }], tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], bars: [{ voices: [{ beats }] }] }] }] } }));
    changeMusicXmlMeasureLength.mockReturnValue({ source: '<score-partwise><pickup/></score-partwise>' });
    duplicateMusicXmlMeasure.mockReturnValue({ source: '<score-partwise><copied/></score-partwise>', excluded: [] });
    deleteMusicXmlMeasure.mockReturnValue({ source: '<score-partwise><deleted/></score-partwise>', noteCount: 1, restCount: 0, labelCount: 0 });
    changeMusicXmlMeter.mockReturnValue({ source: '<score-partwise><meter/></score-partwise>', firstMeasure: 1, lastMeasure: 1 });
    addMusicXmlRepeat.mockReturnValue('<score-partwise><repeat/></score-partwise>');
    inspectMusicXmlAnchor.mockReturnValue({ chords: [], sections: [], words: [] });
    changeMusicXmlAnchor.mockReturnValue('<score-partwise><chord/></score-partwise>');
    inspectMusicXmlGraceGroup.mockReturnValue({ destination: 0, graceBeats: [], readOnly: [], connections: [] });
    applyMusicXmlGraceGroup.mockReturnValue('<score-partwise><grace/></score-partwise>');
    inspectMusicXmlTempo.mockReturnValue({ local: null, inherited: 108, opening: false, duration: 0 });
    applyMusicXmlScoreSettings.mockReturnValue({ source: '<score-partwise><settings/></score-partwise>', tuningRange: { first: 1, last: 1 } });
    inspectMusicXmlLyrics.mockReturnValue([{ verse: 1, text: 'Low', syllabic: 'single' }]);
    inspectMusicXmlScoreSettings.mockReturnValue({ title: 'Imported tune', tempo: 96, tuning: [62, 59, 55, 50, 67], tuningRange: { first: 1, last: 1 },
      capo: 0, fifthCapo: null, fifthNut: 5, subtitle: '', composer: '', arranger: '', keyFifths: 0, feel: 'straight' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const cases: [string, string, string, string][] = [
      ['Time signature…', 'Time signature', 'Apply', 'meter preview'],
      ['Feel…', 'Change feel', 'Apply feel', 'this feel was opened'],
      ['Set tempo here…', 'Set tempo here', 'Apply tempo', 'this tempo was opened'],
      ['Lyric syllable…', 'Lyric syllable', 'Apply lyric', 'this lyric was opened'],
      ['Lyrics & chords…', 'Lyrics and chords text', 'Apply text', 'this text was opened'],
      ['Score settings…', 'Score settings', 'Apply settings', 'settings were opened'],
      ['Pickup…', 'Pickup', 'Apply', 'pickup preview'],
      ['Duplicate measure…', 'Duplicate measure', 'Duplicate measure', 'duplication preview'],
      ['Delete measure…', 'Delete measure', 'Delete measure', 'deletion preview'],
      ['Repeat / endings…', 'Repeat / endings', 'Add repeat', 'repeat preview'],
      ['Add grace…', 'Add grace group', 'Apply grace group', 'grace preview'],
      ['Bend…', 'Bend', 'Apply bend', 'bend was opened'],
      ['Chord name…', 'Chord name', 'Apply chord', 'this text was opened'],
    ];
    const reached: string[] = [];
    for (const [command, dialogName, confirm, fragment] of cases) {
      try {
        runCommand(command);
        // Escape asks the dialog to cancel; it closes through its own handler and can be opened again.
        fireEvent(screen.getByRole('dialog', { name: dialogName }), new Event('cancel', { cancelable: true }));
        runCommand(command);
        const dialog = screen.getByRole('dialog', { name: dialogName });
        // The score changes underneath the open dialog.
      runCommand('Staccato');
        if (dialogName === 'Score settings') fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Another title' } });
        fireEvent.click(within(dialog).getByRole('button', { name: confirm }));
        expect(screen.getByRole('alert').textContent).toContain('The score changed since');
        expect(screen.getByRole('alert').textContent).toContain(fragment);
        reached.push(command);
      } catch (failure) {
        reached.push(`${command} FAILED: ${(failure as Error).message.slice(0, 120)}`);
      }
      document.querySelectorAll('dialog[open]').forEach(item => { (item as HTMLDialogElement).open = false; });
      const choose = screen.queryByTestId('choose-note');
      if (!choose) { reached.push('no choose-note after ' + command); break; }
      fireEvent.click(choose);
    }
    expect(reached).toEqual(cases.map(item => item[0]));
  }, 60000);

  it('enters and leaves explicit score edit mode without changing the score', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/songs', expect.anything()));
    expect(screen.queryByLabelText('Editing tools')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('player')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // The mode switch shows Edit chosen; Practice goes back.
    expect(within(screen.getByRole('group', { name: 'Mode' })).getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Practice', exact: true }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByLabelText('Editing tools')).toBeTruthy();
    expect(screen.getByLabelText('Selection inspector').textContent).toBe('Nothing selected');
    expect(screen.getByTestId('player')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
    expect(screen.queryByLabelText('Editing tools')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('player')).toBeTruthy();
  });

  it('applies, moves, deletes, undoes and redoes a native selected note', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    expect(screen.getByText('Fret 4')).toBeTruthy();
    runContextCommand('Move note', 'Keep fret', 'String 2');
    expect(screen.getByText('String 2')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Redo', exact: true }));
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(document, { key: 'Delete' });
    expect(screen.getByText('String 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo', exact: true }));
    expect(screen.getByText('Fret 4')).toBeTruthy();
  });

  it('uses pitch letters on the notation surface and fret digits on tablature', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    // Pitch letters are reserved for Music Notation.
    fireEvent.click(screen.getByTestId('key-c'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    selectSurface('Notation');
    fireEvent.click(screen.getByTestId('key-h'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('key-c'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    // A beat that has a note is not overwritten.
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-c'));
    expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('already has a note'))).toBe(true);
    // + and ' shift the next note by a semitone and an octave, and say so.
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-+'));
    expect(screen.getByText('Next note up 1 semitone.')).toBeTruthy();
    fireEvent.click(screen.getByTestId("key-'"));
    expect(screen.getByText('Next note up 13 semitones.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('key-,'));
    expect(screen.getByText('Next note up 1 semitone.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('key--'));
    fireEvent.click(screen.getByTestId('key--'));
    expect(screen.getByText('Next note down 1 semitone.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('key-+'));
    expect(screen.getByText('Next note down 0 semitones.')).toBeTruthy();
    fireEvent.click(screen.getByTestId("key-'"));
    fireEvent.click(screen.getByTestId('key-c'));
    // R on an empty beat moves on.
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-r'));
    selectSurface('Tablature');
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-4'));
    expect(screen.getByText('Fret 4')).toBeTruthy();
  });

  it('removes a grace note after span confirmation and a grace string directly, each as one Undo step', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const grace = { notes: [{ string: 3, fret: 2, id: 5 }], playbackStart: 0, graceType: 1, graceIndex: 0, graceGroup: { id: 'g1' }, isRest: false };
    const main = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: {
      ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: value.includes('removed') ? [main] : [grace, main] }] }] }] }],
    } }));
    removeMusicXmlGrace.mockReturnValue({ source: '<score-partwise removed="true"/>', dependencies: ['slide'], groupRemoved: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-grace'));
    expect(screen.queryByRole('button', { name: 'Replace chord with rest' })).toBeNull();
    expect(commandDisabled('Edit grace…')).toBe(false);
    runCommand('Remove grace');
    expect(removeMusicXmlGrace).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0, string: undefined });
    const dialog = screen.getByRole('dialog', { name: 'Confirm note removal' });
    expect(dialog.textContent).toContain('slide');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove grace' }));
    expect(screen.getByText('Grace note removed.')).toBeTruthy();
    expect(screen.getByText('Fret 0')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo', exact: true }).hasAttribute('disabled')).toBe(false);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    removeMusicXmlGrace.mockReturnValue({ source: '<score-partwise removed="true"/>', dependencies: [], groupRemoved: false });
    fireEvent.click(screen.getByTestId('choose-grace'));
    runCommand('Remove note');
    expect(removeMusicXmlGrace).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0, string: 3 });
    expect(screen.getByText('Grace note removed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    removeMusicXmlGrace.mockImplementation(() => { throw new Error('This grace note has a protected notehead attachment.'); });
    fireEvent.click(screen.getByTestId('choose-grace'));
    runCommand('Remove grace');
    expect(screen.getByRole('alert').textContent).toContain('protected notehead');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it('promotes a native score before its first hand annotation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((value: string, filename: string) => ({ ...preview, source: value, filename, score: { title: score.title, masterBars: [{}],
      tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], bars: [{ voices: [{ beats: [{ graceType: 0, notes: [{ string: 3, fret: 0, id: 11 }] }] }] }] }] }] } }));
    setMusicXmlHand.mockReturnValue('<score-partwise fretting="2"/>');
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(screen.queryByRole('button', { name: 'Fretting hand: None' })).toBeNull();
    for (const finger of ['1', '2', '3', '4', 'Thumb']) {
      expect(screen.getByRole('button', { name: `Fretting hand: ${finger}` }).getAttribute('aria-pressed')).toBe('false');
    }
    fireEvent.click(screen.getByRole('button', { name: 'Fretting hand: 2' }));
    expect(setMusicXmlHand).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), expect.anything(), 'fretting', '2');
    expect(screen.getByText('Fretting hand set to 2.')).toBeTruthy();
    inspectMusicXmlNoteTechniques.mockReturnValue({ picking: 'none', fretting: '2', bend: 'none' });
    fireEvent.click(screen.getByTestId('choose-note'));
    setMusicXmlHand.mockReturnValueOnce('<score-partwise fretting="none"/>');
    fireEvent.click(screen.getByRole('button', { name: 'Fretting hand: 2' }));
    expect(setMusicXmlHand).toHaveBeenLastCalledWith('<score-partwise fretting="2"/>', expect.anything(), expect.anything(), 'fretting', 'none');
    expect(screen.getByText('Fretting hand set to None.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    setMusicXmlBend.mockReturnValue('<score-partwise bent="true"/>');
    runCommand('Bend…');
    const bendDialog = screen.getByRole('dialog', { name: 'Bend' });
    fireEvent.change(within(bendDialog).getByLabelText('Amount'), { target: { value: '1' } });
    fireEvent.change(within(bendDialog).getByLabelText('Shape'), { target: { value: 'bend' } });
    fireEvent.click(within(bendDialog).getByRole('button', { name: 'Apply bend' }));
    expect(setMusicXmlBend).toHaveBeenLastCalledWith('<score-partwise fretting="2"/>', expect.anything(), expect.anything(), { amount: 1, shape: 'bend' });
    expect(screen.getByText('Bend 1/2 step applied.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    fireEvent.change(fretInput(), { target: { value: '3' } });
    runCommand('Bend…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
    fireEvent.click(screen.getByRole('button', { name: 'Fretting hand: 3' }));
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
  });

  it('promotes a native score when adding its second voice and selects the new rests', async () => {
    const source = '<score-partwise><part><measure><note><rest/></note></measure></part></score-partwise>';
    const identity = { nextId: 1, noteIds: [], nextMeasureId: 2, measureIds: ['m1'], nextBeatId: 1, beatIds: [] };
    promoteNativeScore.mockReturnValue(source);
    readMusicXml.mockImplementation((value: string, filename: string) => ({ ...preview, source: value, filename, sourceIdentity: identity,
      score: { title: score.title, masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [
        { beats: [{ notes: [{ string: 3, fret: 0, id: 1 }], graceType: 0, isRest: false }] },
        { beats: [{ notes: [], graceType: 0, isRest: true }] },
      ] }] }] }] } }));
    feelMocks.measureTabVoices.mockReturnValue(['1']);
    feelMocks.addMusicXmlVoice.mockImplementationOnce((value: string) => ({ source: `${value}<!--voice-->`, voice: '2' }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Add second voice');
    expect(promoteNativeScore).toHaveBeenCalledWith(score);
    expect(readMusicXml).toHaveBeenLastCalledWith(`${source}<!--voice-->`, expect.any(String), 'musicxml', { source, map: identity });
    expect(screen.getByText('Measure 1 has a second voice; its rests are selected.')).toBeTruthy();
    expect(selectedContextVoice()).toBe(2);
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Add second voice to measure 1');
  });

  it('changes the feel from a measure and adds or removes a second voice', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }] }] }] }] }] } }));
    feelMocks.setMusicXmlFeel.mockImplementation((_source: string, _measure: number, feel: string | null) => `<score-partwise feel="${feel}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Feel…');
    const dialog = screen.getByRole('dialog', { name: 'Change feel' });
    fireEvent.change(within(dialog).getByLabelText('Feel from this measure'), { target: { value: 'swing' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply feel' }));
    expect(feelMocks.setMusicXmlFeel).toHaveBeenLastCalledWith(source, 0, 'swing');
    expect(screen.getByText('Swung eighths from measure 1.')).toBeTruthy();
    feelMocks.inspectMusicXmlFeel.mockReturnValue({ feel: 'swing', inherited: 'straight', local: true, opening: false });
    runCommand('Feel…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove feel change' }));
    expect(screen.getByText('Feel change removed at measure 1; straight eighths continue.')).toBeTruthy();
    feelMocks.setMusicXmlFeel.mockImplementationOnce(() => { throw new Error('Set the opening feel in Score settings.'); });
    runCommand('Feel…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply feel' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('Score settings');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    feelMocks.inspectMusicXmlFeel.mockImplementationOnce(() => { throw new Error('The selected measure cannot be identified safely.'); });
    runCommand('Feel…');
    expect(screen.getByRole('alert').textContent).toContain('cannot be identified');

    feelMocks.addMusicXmlVoice.mockImplementationOnce((value: string) => ({ source: `${value}<!--voice-->`, voice: '2' }));
    runCommand('Add second voice');
    expect(screen.getByText('Measure 1 has a second voice; its rests are selected.')).toBeTruthy();
    feelMocks.measureTabVoices.mockReturnValue(['1', '2']);
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove second voice');
    expect(feelMocks.removeMusicXmlVoice).toHaveBeenCalled();
    expect(screen.getByText('Removed the second voice from measure 1.')).toBeTruthy();
    feelMocks.measureTabVoices.mockReturnValue(['1']);
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Add second voice');
    expect(screen.getByRole('alert').textContent).toContain('other voices');
  });

  it('saves with Ctrl/Cmd+S from anywhere in the workspace instead of the browser save dialog', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response([])).mockResolvedValueOnce(response({ id: 7, title: score.title, revision: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '2' } });
    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => { fretInput().dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(fetchMock.mock.calls.some(([, options]) => (options as RequestInit | undefined)?.method === 'POST')).toBe(true));
    const body = JSON.parse(fetchMock.mock.calls.find(([, options]) => (options as RequestInit | undefined)?.method === 'POST')![1].body);
    expect(body.score.measures[0].beats[0].notes[0].fret).toBe(2);
    const other = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
    act(() => { document.body.dispatchEvent(other); });
    expect(other.defaultPrevented).toBe(false);
  });

  it('undoes a committed edit that fails to render and keeps the last renderable draft', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByTestId('render-fail'));
    expect(screen.getByRole('alert').textContent).toContain('Layout failed.');
    fireEvent.click(screen.getByTestId('render-ok'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '5' } });
    fireEvent.click(fretApply());
    expect(screen.getByText('Fret 5')).toBeTruthy();
    fireEvent.click(screen.getByTestId('render-fail'));
    expect(screen.getByRole('alert').textContent).toContain('“Change fret to 5” could not be displayed, so it was undone: Layout failed.');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('render-ok'));
    fireEvent.click(screen.getByTestId('render-fail'));
    expect(screen.getByRole('alert').textContent).toContain('Layout failed.');
  });

  it('shows compact selection details, moves notes keeping fret or pitch, and lists keyboard shortcuts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const summary = () => screen.getByLabelText('Selection inspector').textContent;
    expect(summary()).toContain('Measure 1');
    expect(summary()).toContain('Beat 1');
    expect(summary()).toContain('G3');
    // String choices live under the score's right-click menu; an impossible
    // pitch-preserving move is disabled with its reason.
    const pitchMoves = openContextSubmenu('Move note', 'Keep pitch');
    const impossible = within(pitchMoves).getByRole('menuitem', { name: /^String 1/ });
    expect(impossible.getAttribute('aria-disabled')).toBe('true');
    expect(impossible.getAttribute('title')).toContain('fret -7 on string 1');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    runContextCommand('Move note', 'Keep pitch', 'String 4');
    expect(summary()).toContain('String 4');
    expect(summary()).toContain('Fret 5');
    expect(summary()).toContain('G3');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Score', exact: true }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Keyboard help/ }));
    const help = screen.getByRole('dialog', { name: 'Keyboard help' });
    expect(within(help).getByText('Right-click, Shift+F10 or the Menu key')).toBeTruthy();
    expect(help.textContent).toContain(displayShortcut('Ctrl+S'));
    fireEvent.click(within(help).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Keyboard help' })).toBeNull();
  });

  it('handles imported note corrections, empty selections, and failed restores', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>', sourceIdByModelNoteId: new Map([[1, 'n1']]) };
    readMusicXml.mockReturnValue(imported);
    musicXmlEditorState.mockReturnValue({ notes: [{ index: 0, measure: 0, beat: 0, voice: 0, string: 3, fret: 0, technique: 'none', sourceIdentity: { id: 'n1', address: '0:1:0:main:main:3' } }] });
    applyMusicXmlEdits.mockReturnValue('<edited/>');
    addMusicXmlNote.mockReturnValue('<added/>');
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    openImport();
    selectFile('import.musicxml', imported.source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(fretInput(), { target: { value: '1' } });
    fireEvent.click(fretApply());
    expect(addMusicXmlNote).toHaveBeenCalledWith(imported.source, imported.score, expect.objectContaining({ measure: 0, beat: 1, string: 2, fret: 1 }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '23' } });
    fireEvent.click(fretApply());
    await waitFor(() => expect(screen.getByText('Fret 23')).toBeTruthy());
    fireEvent.keyDown(document, { key: 'Delete' });
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
    expect(applyMusicXmlEdits).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
  });

  it('reports an engine that refuses a measure, repeat, tuplet or pickup edit, instead of changing the score', async () => {
    const refuse = (message: string) => () => { throw new Error(message); };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 }, { timeSignatureNumerator: 4, timeSignatureDenominator: 4 }] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const alert = () => screen.queryAllByRole('alert').map(item => item.textContent).join('|');
    const cases: [string, () => void, string, () => void][] = [
      ['Duplicate measure…', () => duplicateMusicXmlMeasure.mockImplementationOnce(refuse('Cannot duplicate.')), 'Cannot duplicate.', () => undefined],
      ['Delete measure…', () => deleteMusicXmlMeasure.mockImplementationOnce(refuse('Cannot delete.')), 'Cannot delete.', () => undefined],
      ['Insert measure before', () => insertMusicXmlMeasure.mockImplementationOnce(refuse('Cannot insert.')), 'Cannot insert.', () => undefined],
      ['Triplet', () => createMusicXmlTriplet.mockImplementationOnce(refuse('Cannot make a triplet.')), 'Cannot make a triplet.', () => undefined],
    ];
    for (const [command, arrange, message] of cases.map(item => [item[0], item[1], item[2]] as const)) {
      arrange();
      runCommand(command);
      expect(alert(), command).toContain(message);
    }
    // A confirmed duplicate or delete whose result cannot be shown is reported.
    duplicateMusicXmlMeasure.mockReturnValue({ source: '<score-partwise><copied/></score-partwise>', excluded: [] });
    deleteMusicXmlMeasure.mockReturnValue({ source: '<score-partwise><deleted/></score-partwise>', noteCount: 1, restCount: 0, labelCount: 0 });
    runCommand('Duplicate measure…');
    readMusicXml.mockImplementationOnce(() => { throw new Error('The copy cannot be shown.'); });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Duplicate measure', hidden: true })).getByRole('button', { name: 'Duplicate measure', hidden: true }));
    expect(alert()).toContain('The copy cannot be shown.');
    runCommand('Delete measure…');
    readMusicXml.mockImplementationOnce(() => { throw new Error('The deletion cannot be shown.'); });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete measure', hidden: true })).getByRole('button', { name: 'Delete measure', hidden: true }));
    expect(alert()).toContain('The deletion cannot be shown.');
    // Time signature on a score with no such measure.
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [] } }));
    runCommand('Staccato');
    runCommand('Time signature…');
    expect(alert()).toContain('selected measure cannot be identified safely');
    // The pickup, on the first measure of a score that has one again.
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 }] } }));
    runCommand('Staccato');
    changeMusicXmlMeasureLength.mockImplementation(refuse('Cannot change the pickup.'));
    runCommand('Pickup…');
    expect(screen.getByRole('dialog', { name: 'Pickup', hidden: true })).toBeTruthy();
  }, 60000);

  it('runs the remaining ribbon commands: another tuplet, a split rest and a system break', async () => {
    const source = '<score-partwise version="4.0"><part id="P1"><measure number="1"/><measure number="2"/></part></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }, { voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    // Another tuplet than the triplet, on an undotted beat.
    createMusicXmlTriplet.mockReturnValue('<score-partwise><tuplet/></score-partwise>');
    runCommand('Quintuplet');
    // A rest can be split into two of half its length.
    inspectMusicXmlDuration.mockReturnValue({ denominator: 4, dots: 0, rest: true });
    changeMusicXmlDuration.mockReturnValue('<score-partwise><split/></score-partwise>');
    fireEvent.click(screen.getByTestId('choose-next-note'));
    runCommand('Split rest');
    expect(changeMusicXmlDuration).toHaveBeenLastCalledWith(expect.any(String), expect.anything(), expect.anything(), 8, false);
    undo();
    // A system break at a measure after the first, and the hairpin the beat is under taken out.
    withRibbonCommand('System break', item => fireEvent.click(item));
    expect(screen.getByText('System break added.')).toBeTruthy();
    expect(withRibbonCommand('System break', item => item.getAttribute('aria-pressed'))).toBe('true');
    withRibbonCommand('System break', item => fireEvent.click(item));
    expect(screen.getByText('System break removed.')).toBeTruthy();
    expect(withRibbonCommand('System break', item => item.getAttribute('aria-pressed'))).toBe('false');
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Join the system at measure 2');
  }, 60000);

  it('says why a very high fret cannot be entered when the note is not found after promotion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}] } }));
    musicXmlEditorState.mockReturnValue({ notes: [] });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // Above fret 22 the score is promoted to MusicXML first; the note must be found there.
    fireEvent.change(fretInput(), { target: { value: '30' } });
    fireEvent.click(fretApply());
    expect(screen.getByRole('alert').textContent).toContain('could not be matched after promotion');
  }, 60000);

  it('advances note input on the string chosen for the newly entered pitch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    selectSurface('Notation');
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-d'));
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('String 1');
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Beat 3');
  });

  // Defensive checks in App.tsx: each stale selection is forced into the guard and must change nothing.
  it('leaves the score alone when a stale native selection is moved, fretted or deleted', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // The demo's first beat has no note on string 2, so the selection is stale.
    fireEvent.click(screen.getByTestId('choose-stale-string'));
    expect(screen.queryByRole('button', { name: 'String 4' })).toBeNull();
    fireEvent.click(screen.getByTestId('key-Backspace'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('leaves the score alone when a selection names a measure that does not exist', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-missing-measure'));
    runCommand('Select measure');
    expect(screen.getByText('Measure 9 selected as a passage.')).toBeTruthy();
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('says an imported position with no source note cannot be edited yet', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } }));
    // One listed note on string 1 at another position, so the lookup runs and finds nothing for string 3.
    musicXmlEditorState.mockReturnValue({ notes: [{ index: 0, measure: 0, beat: 0, voice: 0, string: 1, fret: 0, technique: 'none' }] });
    applyMusicXmlEdits.mockReturnValue('<moved/>');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-unlisted-position'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    expect(screen.getByRole('alert').textContent).toContain('This imported position has no source note to edit yet.');
    expect(applyMusicXmlEdits).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });
});
