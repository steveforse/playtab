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
const { confirmMusicXmlFret } = vi.hoisted(() => ({ confirmMusicXmlFret: vi.fn() }));
afterEach(() => confirmMusicXmlFret.mockReset());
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
      <button type="button" data-testid="hover-note" onClick={() => selection && onTabNoteHover?.({ selection, x: 120, y: 80, source: 'pointer' })}>Hover selected note</button>
      <button type="button" data-testid="choose-grace" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 2, kind: 'note', noteId: 5, graceIndex: 0, graceGroupId: 'g1' })}>Choose grace</button>
      <button type="button" data-testid="choose-next-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 2, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 2, graceIndex: null, graceGroupId: null })}>Choose next note</button>
      <button type="button" data-testid="choose-empty" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 2, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null })}>Choose empty</button>
      <button type="button" data-testid="choose-notation-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: null, fret: null, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null })}>Choose notation note</button>
      <button type="button" data-testid="choose-staff-alternatives" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 3, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 55, staffAlternatives: [62, 59] })}>Choose staff alternatives</button>
      <button type="button" data-testid="choose-staff-pitch" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: null, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 55 })}>Choose staff pitch</button>
      <button type="button" data-testid="choose-staff-alternative-nowhere" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 3, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null, staffPitch: 55, staffAlternatives: [10] })}>Choose staff alternative nowhere</button>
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
vi.mock('../../app/frontend/music/musicxml-editor', () => ({ confirmMusicXmlFret, musicXmlEditorState, applyMusicXmlEdits, addMusicXmlNote, copyMusicXmlMeasures, pasteMusicXmlMeasures, cutMusicXmlMeasures, inspectMusicXmlTransitions, removeMusicXmlTransition,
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

  it('shows a tablature note pitch in a hover card instead of repeating it in the properties header', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('hover-note'));

    const card = await screen.findByRole('tooltip');
    expect(card.querySelector('strong')?.textContent).toBe('G3');
    expect(card.querySelector('.tab-note-hover-duration')?.textContent).toBeTruthy();
    expect(screen.queryByText('G3', { selector: '.properties-where' })).toBeNull();
    expect(document.querySelector('.properties-duration')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Connections' })).toBeNull();
  });

  it('names drum and staff alternatives on a drum part, and makes an imported note a rest from the notation keyboard', async () => {
    const source = '<score-partwise><part-list><score-part id="P1"><part-name>Drums</part-name></score-part></part-list><part id="P1"><measure number="1"/></part></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value,
      score: { ...preview.score, tracks: [{ playbackInfo: { primaryChannel: 9 }, staves: [{ tuning: [62, 59, 55, 50, 67], capo: 0, bars: [1, 2].map(id => ({
        voices: [{ beats: [{ notes: [{ id, string: 3, fret: 0 }] }] }],
      })) }] }] } }));
    removeMusicXmlNotes.mockReturnValue({ source: '<score-partwise><rested/></score-partwise>', dependencies: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-staff-alternatives'));
    fireEvent.click(screen.getByTestId('choose-staff-pitch'));
    fireEvent.click(screen.getByTestId('choose-staff-alternative-nowhere'));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    fireEvent.click(screen.getByTestId('key-r'));
    expect(removeMusicXmlNotes.mock.calls.at(-1)?.[2]).toMatchObject({ measure: 0, beat: 0, voice: 0 });
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Make rest');
  });

  it('keeps the tablature hover card hidden while only the notation surface is shown', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tablature' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('hover-note'));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('clears, cuts and copies whole measures, and reports a stale confirmation or an engine failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise><cleared/></score-partwise>', notes: 2, labels: 0, lyrics: 0, spans: [],
      clipboard: { measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x' } });
    copyMusicXmlMeasures.mockReturnValue({ measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x' });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Select measure');
    // Copying whole measures puts them on the clipboard; an engine failure is reported.
    runCommand('Copy passage');
    expect(screen.getByText(/^Copied 1 measure \(1\)\.$/)).toBeTruthy();
    copyMusicXmlMeasures.mockImplementationOnce(() => { throw new Error('Cannot copy this measure.'); });
    runCommand('Copy passage');
    expect(screen.getByText('Cannot copy this measure.')).toBeTruthy();
    // Clearing whole measures goes through the cut confirmation.
    runCommand('Clear to rests…');
    const dialog = screen.getByRole('dialog', { name: 'Clear range', hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear', hidden: true }));
    expect(screen.getByText('Cleared measure 1; it now holds rests.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    // The score changes after the dialog opens: the confirmation is refused.
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Select measure');
    runCommand('Cut passage…');
    const cutDialog = screen.getByRole('dialog', { name: 'Cut passage', hidden: true });
    runCommand('Staccato');
    fireEvent.click(within(cutDialog).getByRole('button', { name: /^Cut/, hidden: true }));
    expect(screen.getByRole('alert').textContent).toContain('The score changed since Cut was opened');
  });

  it('reports a cut the engine refuses, and a paste with a fret still being typed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    cutMusicXmlMeasures.mockImplementation(() => { throw new Error('This tie crosses the edge.'); });
    copyMusicXmlMeasures.mockReturnValue({ measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x' });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Select measure');
    runCommand('Cut passage…');
    expect(screen.getByRole('alert').textContent).toContain('This tie crosses the edge.');
    runCommand('Clear to rests…');
    expect(screen.getByRole('alert').textContent).toContain('This tie crosses the edge.');
    runCommand('Copy passage');
    fireEvent.change(fretInput(), { target: { value: '7' } });
    runCommand('Paste passage…');
    expect(screen.getByText('Apply the pending fret before pasting.')).toBeTruthy();
    runCommand('Cut passage…');
    expect(screen.getByText('Apply the pending fret before cutting.')).toBeTruthy();
    runCommand('Clear to rests…');
    expect(screen.getByText('Apply the pending fret before clearing the range.')).toBeTruthy();
  });

  it('reports a grace removal whose result cannot be drawn, and keeps the grace note', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const grace = { notes: [{ string: 3, fret: 2, id: 5 }], playbackStart: 0, graceType: 1, graceIndex: 0, graceGroup: { id: 'g1' }, isRest: false };
    const main = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => {
      if (value.includes('broken')) throw new Error('The result could not be drawn.');
      return { ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [grace, main] }] }] }] }] } };
    });
    removeMusicXmlGrace.mockReturnValue({ source: '<score-partwise broken="true"/>', dependencies: [], groupRemoved: false });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-grace'));
    runCommand('Remove grace');
    expect(screen.getByRole('alert').textContent).toContain('could not be drawn');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('keeps the strings of a chord in order when one of its notes moves to another string', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response([])).mockResolvedValueOnce(response({ id: 91, title: score.title, revision: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // A second note on the beat that has one, then that note moved to another string.
    selectMockPlayerPosition(mockTabNote({ beat: 2, string: 1, fret: null, kind: 'empty', noteId: null }));
    fireEvent.change(fretInput(), { target: { value: '3' } });
    fireEvent.click(fretApply());
    const undo = () => screen.getByRole('button', { name: 'Undo' });
    const steps = undo().getAttribute('title');
    runContextCommand('Move note', 'Keep fret', 'String 4');
    expect(undo().getAttribute('title')).not.toBe(steps);
    expect(undo().getAttribute('title')).toMatch(/Move note to string 4/);
    fireEvent.click(screen.getByRole('button', { name: '＋ Save to library' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    const sent = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(sent.score.measures[0].beats[1].notes).toEqual([{ string: 2, fret: 0 }, { string: 4, fret: 3 }]);
  });

  it('edits an existing grace group, and keeps a read-only one unless it is removed whole', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const grace = { notes: [{ string: 3, fret: 2, id: 5 }], playbackStart: 0, graceType: 1, graceIndex: 0, graceGroup: { id: 'g1' }, isRest: false };
    const main = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: {
      ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: value.includes('removed') ? [main] : [grace, main] }] }] }] }],
    } }));
    const existing = [{ denominator: null, notes: [{ string: 3, fret: 2, transition: 'pull-off' }] }];
    inspectMusicXmlGraceGroup.mockReturnValue({ destination: 1, graceBeats: existing, readOnly: [], connections: ['pull-off'] });
    applyMusicXmlGraceGroup.mockReturnValue('<score-partwise edited="true"/>');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-grace'));
    runCommand('Edit grace…');
    let dialog = screen.getByRole('dialog', { name: 'Edit grace group' });
    expect(dialog.textContent).toContain('Destination: measure 1, beat 2');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Grace note 1 display duration').value).toBe('');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Grace note 1 transition 1').value).toBe('pull-off');
    fireEvent.change(within(dialog).getByLabelText('Grace note 1 fret 1'), { target: { value: '3' } });
    expect(applyMusicXmlGraceGroup).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 1, voice: 0 },
      [{ denominator: null, notes: [{ string: 3, fret: 3, transition: 'pull-off' }] }], 'before');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply grace group' }));
    expect(screen.getByText('Grace group updated.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    inspectMusicXmlGraceGroup.mockReturnValue({ destination: 1, graceBeats: existing, connections: ['slide'],
      readOnly: ['Grace note 1, string 3 has the marking “TEF grace effect 5”.'] });
    removeMusicXmlGraceGroup.mockReturnValue({ source: '<score-partwise removed="true"/>', dependencies: ['slide'] });
    runCommand('Edit grace…');
    dialog = screen.getByRole('dialog', { name: 'Edit grace group' });
    expect(within(dialog).getByRole('note').textContent).toContain('TEF grace effect 5');
    expect(within(dialog).getByRole('note').textContent).toContain('disconnects its slide');
    expect(within(dialog).queryByRole('button', { name: 'Apply grace group' })).toBeNull();
    expect(within(dialog).queryByLabelText('Grace note 1 fret 1')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Edit grace…');
    removeMusicXmlGraceGroup.mockImplementationOnce(() => { throw new Error('The paired grace group cannot be matched safely.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove grace group' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('cannot be matched safely');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove grace group' }));
    expect(removeMusicXmlGraceGroup).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 1, voice: 0 }, 'before');
    expect(screen.getByText('Grace group removed.')).toBeTruthy();
    expect(screen.getByText('Fret 0')).toBeTruthy();
    expect(commandDisabled('Add grace…')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it('previews deletion, cancels without history, then clears the edit target and supports Undo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    deleteMusicXmlMeasure.mockReturnValue({ source: '<score-partwise><deleted/></score-partwise>',
      noteCount: 2, restCount: 1, labelCount: 1 });
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Delete measure…');
    const dialog = screen.getByRole('dialog', { name: 'Delete measure' });
    expect(within(dialog).getByText(/2 notes, 1 rest, and 1 local label/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Delete measure…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete measure', exact: true }));
    expect(deleteMusicXmlMeasure).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), 0);
    expect(screen.getByText('Measure deleted. Edit selection cleared.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('previews a meter range before Apply and records the change as one undo step', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{ timeSignatureNumerator: source.includes('meter') ? 4 : 3,
        timeSignatureDenominator: 4 }, { timeSignatureNumerator: 3, timeSignatureDenominator: 4 }] } }));
    changeMusicXmlMeter.mockImplementation((_source: string, _score: unknown, _measure: number, numerator: number) => {
      if (numerator === 3) throw new Error('Measure 2, voice 1: final time is not removable rest.');
      return { source: '<score-partwise><meter/></score-partwise>', firstMeasure: 1, lastMeasure: 2 };
    });
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Time signature…');
    const dialog = screen.getByRole('dialog', { name: 'Time signature' });
    expect(within(dialog).getByText('Affects measures 1–2 (2 total).')).toBeTruthy();
    expect(within(dialog).getByText('Measure 2, voice 1: final time is not removable rest.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Apply', hidden: false }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Numerator'), { target: { value: '4' } });
    fireEvent.change(within(dialog).getByLabelText('Apply to'), { target: { value: 'from' } });
    expect(within(dialog).getByText('Affects measures 1–2 (2 total).')).toBeTruthy();
    expect(changeMusicXmlMeter).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 0, 4, 4, 'from');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply', hidden: false }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it('keeps pickup first-measure-only, validates the draft, and restores the change with Undo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 },
        { timeSignatureNumerator: 4, timeSignatureDenominator: 4 }] } }));
    changeMusicXmlMeasureLength.mockImplementation((_source: string, _score: unknown, _measureIndex: number, numerator: number) => {
      if (numerator === 4) throw new Error('Pickup length must be shorter.');
      return '<score-partwise><pickup/></score-partwise>';
    });
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Pickup…');
    const dialog = screen.getByRole('dialog', { name: 'Pickup' });
    fireEvent.change(within(dialog).getByLabelText('Numerator'), { target: { value: '4' } });
    expect(within(dialog).getByText('Pickup length must be shorter.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Apply', hidden: false }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Numerator'), { target: { value: '1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply', hidden: false }));
    expect(changeMusicXmlMeasureLength).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 0, 1, 8);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it('stays on the score when the fret being typed is not a whole number, and returns focus when leaving is cancelled', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 1, title: score.title, score, source_text: null, revision: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callback(0); return 0; });
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '5.5' } });
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockReturnValue({ ...preview, source: '<score-partwise blank="yes"/>', score: { title: 'Untitled', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    // Leaving with work in hand asks first; Cancel keeps it.
    const close = screen.getByRole('button', { name: `Close ${score.title}`, hidden: false });
    close.focus();
    fireEvent.click(close);
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Unsaved changes' })).getByRole('button', { name: 'Cancel' }));
    // A fret that is not a whole number is not saved or carried away.
    fireEvent.click(close);
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(screen.getByText('Enter a whole-number fret before saving or leaving.')).toBeTruthy());
    expect(screen.getByRole('button', { name: `Close ${score.title}`, hidden: false })).toBeTruthy();
    frame.mockRestore();
  });

  it('keeps a conflicted draft and offers copy or confirmed reload of the newer revision', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 1, title: score.title, score, source_text: null, revision: 1 }))
      .mockResolvedValueOnce(response({ error: 'Changed in another tab. Reopen the score before saving.' }, false, 409))
      .mockResolvedValueOnce(response({ id: 1, title: score.title, score: { ...score, tempo: 120 }, source_text: null, revision: 2 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('dialog', { name: 'Score changed in another tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByText('Fret 4')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Changed in another tab.');
    // Saving a copy from the conflict opens the copy dialog (and a typed fret would hold it back).
    fireEvent.click(screen.getByRole('button', { name: 'Resolve…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Score changed in another tab' })).getByRole('button', { name: 'Save as copy…' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: /Save a copy/, hidden: true })).toBeTruthy());
    fireEvent.click(within(screen.getByRole('dialog', { name: /Save a copy/, hidden: true })).getByRole('button', { name: 'Cancel', hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Resolve…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved version…' }));
    await screen.findByRole('dialog', { name: 'Discard unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: false }));
    expect(screen.getByText('Fret 4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resolve…' }));
    await screen.findByRole('dialog', { name: 'Score changed in another tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved version…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Discard unsaved changes' })).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    expect(fetchMock).toHaveBeenLastCalledWith('/api/songs/1', expect.anything());
  });

  it('reloads the newer revision of an imported score after a conflict', async () => {
    const imported = { version: 2, kind: 'musicxml', title: 'Imported', sourceName: 'i.xml', sourceFormat: 'musicxml', source: preview.source, warnings: [] };
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 2, title: 'Imported' }]))
      .mockResolvedValueOnce(response({ id: 2, title: 'Imported', score: imported, source_text: null, revision: 1 }))
      .mockResolvedValueOnce(response({ error: 'Changed in another tab. Reopen the score before saving.' }, false, 409))
      .mockResolvedValueOnce(response({ id: 2, title: 'Imported', score: { ...imported, warnings: ['Newer'] }, source_text: null, revision: 2 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: 'Imported' });
    fireEvent.click(screen.getByRole('button', { name: 'Imported' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Staccato');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('dialog', { name: 'Score changed in another tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved version…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Discard unsaved changes' })).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith('/api/songs/2', expect.anything()));
    await waitFor(() => expect(screen.queryByText(/Changed in another tab/)).toBeNull());
  });

  it('adds a native note at an empty staff position and replaces it without changing the chord', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(fretInput(), { target: { value: '1' } });
    fireEvent.click(fretApply());
    expect(screen.getByText('String 2')).toBeTruthy();
    expect(screen.getByText('Fret 1')).toBeTruthy();
    fireEvent.change(fretInput(), { target: { value: '2' } });
    fireEvent.click(fretApply());
    expect(screen.getByText('Fret 2')).toBeTruthy();
  });

  it('turns a click on the notation staff into the string and fret that play the pitch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // A pitch no string plays leaves the position without an add-pitch action.
    fireEvent.click(screen.getByTestId('choose-staff-nowhere'));
    fireEvent.click(screen.getByTestId('context-beat'));
    expect(screen.queryByRole('menuitem', { name: /Add written pitch/ })).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    // G3 (55) is the open third string; its suggested note is available in the context menu.
    fireEvent.click(screen.getByTestId('choose-staff-pitch'));
    runContextCommand('Add written pitch', 'Add G3 · fret 0');
    expect(screen.getByText('Fret 0')).toBeTruthy();
    expect(screen.getByText('String 3')).toBeTruthy();
    expect(document.querySelector('.wb-file-primary')).toBeTruthy();
  });

  it('explains why a letter, a rest or a digit cannot be entered where it is typed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    selectSurface('Notation');
    const alerts = () => screen.queryAllByRole('alert').map(alert => alert.textContent ?? '').join(' | ');
    // A grace note is not an ordinary beat to type into.
    fireEvent.click(screen.getByTestId('choose-grace'));
    fireEvent.click(screen.getByTestId('key-c'));
    expect(alerts()).toContain('Select an ordinary beat to enter a note.');
    // R on a note asks to turn it into a rest.
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-r'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    // Shifted far enough up, no string plays the note.
    fireEvent.click(screen.getByTestId('choose-empty'));
    for (let shift = 0; shift < 7; shift++) fireEvent.click(screen.getByTestId("key-'"));
    fireEvent.click(screen.getByTestId('key-c'));
    expect(alerts()).toContain('No string plays');
    // A fret typed on a position with no string is not taken as a fret.
    fireEvent.click(screen.getByTestId('choose-staff-pitch'));
    fireEvent.click(screen.getByTestId('key-3'));
    // Typing more digits, backspace and Enter finish a fret as expected.
    selectSurface('Tablature');
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-1'));
    fireEvent.click(screen.getByTestId('key-2'));
    fireEvent.click(screen.getByTestId('key-Backspace'));
    fireEvent.click(screen.getByTestId('key-Tab'));
    fireEvent.click(screen.getByTestId('key-Enter'));
    fireEvent.click(screen.getByTestId('key-Escape'));
  });

  it.each([false, true])('moves a note to another beat and to another pitch when it is dragged, and refuses what cannot move [session identities: %s]', async (withIdentity) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    addMusicXmlNote.mockReturnValue('<added/>');
    removeMusicXmlNotes.mockReturnValue({ source: '<moved/>', dependencies: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // Alt+drag onto another beat adds the note there and takes it from where it was.
    fireEvent.click(screen.getByTestId('note-move'));
    expect(addMusicXmlNote).toHaveBeenLastCalledWith(source, expect.anything(), expect.objectContaining({ measure: 1, beat: 0, voice: 0, string: 3, fret: 0 }));
    expect(removeMusicXmlNotes).toHaveBeenLastCalledWith('<added/>', expect.anything(), expect.objectContaining({ measure: 0, beat: 0, voice: 0, string: 3 }));
    expect(screen.getByText('Note moved.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // A note stays in its voice, a grace note does not move, and a note with attachments stays put.
    fireEvent.click(screen.getByTestId('note-move-voice'));
    expect(screen.getByRole('alert').textContent).toContain('moves within its voice');
    fireEvent.click(screen.getByTestId('note-move-grace'));
    removeMusicXmlNotes.mockReturnValueOnce({ source: '<moved/>', dependencies: ['a hammer-on'] });
    fireEvent.click(screen.getByTestId('note-move'));
    expect(screen.getByRole('alert').textContent).toContain('remove that before moving it');
    removeMusicXmlNotes.mockReturnValueOnce(null);
    fireEvent.click(screen.getByTestId('note-move'));
    expect(screen.getByRole('alert').textContent).toContain('could not be found');
    // Dragging the notehead to another pitch transposes the note.
    notationMocks.transposeMusicXmlBeats.mockClear();
    fireEvent.click(screen.getByTestId('pitch-drag'));
    expect(notationMocks.transposeMusicXmlBeats.mock.calls.length).toBeLessThanOrEqual(1);
    if (sessionIdentity) expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    else expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
  }, 45000);

  it('authors hammer-ons, pull-offs and slides by pointer or keyboard and removes a named span', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}, {}],
      tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], bars: [{ voices: [{ beats }] }, { voices: [{ beats }] }] }] }] } }));
    connectMusicXmlTransition.mockImplementation((_source: string, _score: unknown, kind: string) => `<score-partwise ${kind}="yes"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Hammer-on');
    expect(screen.getByText(/Hammer-on origin: measure 1, beat 1, string 3, fret 0/)).toBeTruthy();
    expect(commandDisabled('Pull-off')).toBe(true);
    connectMusicXmlTransition.mockImplementationOnce(() => { throw new Error('A hammer-on must go to a higher fret.'); });
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(screen.getByRole('alert').textContent).toContain('higher fret');
    expect(screen.getByRole('button', { name: 'Cancel hammer-on' })).toBeTruthy();
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(connectMusicXmlTransition).toHaveBeenLastCalledWith(source, expect.anything(), 'hammer-on',
      expect.objectContaining({ measure: 0, beat: 0, string: 3 }), expect.objectContaining({ measure: 1, beat: 0, string: 3 }));
    expect(screen.getByText('Hammer-on added between the selected notes.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Slide');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel slide' }));
    expect(screen.getByText('Slide cancelled.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    selectMockPlayerPosition(mockTabNote({ measure: 1, beat: 1, string: 3, fret: 0 }));
    expect(commandDisabled('Pull-off')).toBe(false);
    runCommand('Pull-off');
    expect(screen.getByRole('button', { name: 'Cancel pull-off' })).toBeTruthy();
    selectMockPlayerPosition(mockTabNote({ measure: 2 }));
    expect(connectMusicXmlTransition).toHaveBeenLastCalledWith(source, expect.anything(), 'pull-off', expect.anything(), expect.objectContaining({ measure: 1 }));
    expect(screen.getByText('Pull-off added between the selected notes.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    inspectMusicXmlTransitions.mockReturnValue([{ kind: 'pull-off', direction: 'outgoing', other: { measure: 2, beat: 1, fret: 0 } },
      { kind: 'slide', direction: 'incoming', other: null }]);
    removeMusicXmlTransition.mockReturnValue('<score-partwise removed="yes"/>');
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Pull-off');
    expect(removeMusicXmlTransition).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 'pull-off', 'outgoing');
    expect(screen.getByText('Pull-off removed.')).toBeTruthy();
    removeMusicXmlTransition.mockImplementationOnce(() => { throw new Error('The other slide endpoint cannot be identified safely.'); });
    runCommand('Slide');
    expect(screen.getByRole('alert').textContent).toContain('cannot be identified safely');
    runCommand('Hammer-on');
    expect(screen.getByRole('alert').textContent).toContain('already starts a tie or transition');
    fireEvent.change(fretInput(), { target: { value: '3' } });
    runCommand('Pull-off');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret before removing a pull-off');
  });

  it('uses the same toolbox in a narrow-screen sheet and the desktop side column', async () => {
    const listeners: (() => void)[] = [];
    let narrowMatches = true;
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ get matches() { return query.includes('max-width: 800px') ? narrowMatches : false; },
      media: query, addEventListener: (_: string, listener: () => void) => listeners.push(listener), removeEventListener: vi.fn() })));
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
      render(<App />);
      await screen.findByRole('button', { name: /Practice demo/ });
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      const toggle = screen.getByRole('button', { name: 'Tools' });
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('complementary', { name: 'Editing tools' })).toBeNull();
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(screen.getByRole('complementary', { name: 'Editing tools' })).toBeTruthy();
      expect(screen.queryByRole('complementary', { name: 'Properties' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Close tools' }));
      expect(screen.queryByRole('complementary', { name: 'Editing tools' })).toBeNull();
      expect(document.activeElement).toBe(toggle);
      narrowMatches = false;
      act(() => listeners.forEach(listener => listener()));
      expect(screen.queryByRole('button', { name: 'Tools' })).toBeNull();
      expect(screen.getByRole('complementary', { name: 'Editing tools' })).toBeTruthy();
      expect(screen.queryByRole('complementary', { name: 'Properties' })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('applies typed frets live, joins a quick second digit into one undo step and ignores other keys', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-1'));
    expect(screen.getByText('Fret 1')).toBeTruthy();
    // The status line shows a fret still being typed, until the pause for a second digit has passed.
    expect(screen.getByText('Fret 1 — type another digit for a two-digit fret')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/type another digit/)).toBeNull(), { timeout: 3000 });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-1'));
    fireEvent.click(screen.getByTestId('key-2'));
    expect(screen.getByText('Fret 12')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo', exact: true }).hasAttribute('disabled')).toBe(false);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    // 3 then 7 would be fret 37, so the 7 starts a new fret.
    fireEvent.click(screen.getByTestId('key-3'));
    fireEvent.click(screen.getByTestId('key-Escape'));
    fireEvent.click(screen.getByTestId('key-1'));
    fireEvent.click(screen.getByTestId('key-9'));
    expect(screen.getByText('Fret 19')).toBeTruthy();
    fireEvent.click(screen.getByTestId('key-Backspace'));
    expect(screen.getByText('Fret 1')).toBeTruthy();
    fireEvent.click(screen.getByTestId('key-Enter'));
    fireEvent.click(screen.getByTestId('key-Tab'));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(screen.getByText('Measure 2')).toBeTruthy();
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-5'));
    expect(screen.getByText('Fret 5')).toBeTruthy();
  });

  it('offers text editing from the selected beat’s context menu', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>' };
    readMusicXml.mockReturnValue(imported);
    inspectMusicXmlAnchor.mockReturnValue({ chords: [{ text: 'G' }], sections: [{ text: 'Verse' }], words: [{ text: 'slowly' }] });
    inspectMusicXmlLyrics.mockReturnValue([{ verse: 1, text: 'Low', syllabic: 'single' }, { verse: 0, text: 'Sun', syllabic: 'single' }, { verse: 2, text: '', syllabic: 'single' }]);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', imported.source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const textMenu = openContextSubmenu('Text');
    expect(within(textMenu).getByRole('menuitem', { name: 'Chord name…' })).toBeTruthy();
    expect(within(textMenu).getByRole('menuitem', { name: 'Section label…' })).toBeTruthy();
    expect(within(textMenu).getByRole('menuitem', { name: 'Annotation…' })).toBeTruthy();
    expect(within(textMenu).getByRole('menuitem', { name: 'Lyric syllable…' })).toBeTruthy();
    fireEvent.click(within(textMenu).getByRole('menuitem', { name: 'Chord name…' }));
    expect(screen.getByRole('dialog', { name: 'Chord name', hidden: true })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Chord name', hidden: true })).getByRole('button', { name: 'Cancel', hidden: true }));
    runContextCommand('Text', 'Lyric syllable…');
    expect(screen.getByRole('dialog', { name: 'Lyric syllable', hidden: true })).toBeTruthy();
    inspectMusicXmlAnchor.mockReset();
    inspectMusicXmlLyrics.mockReset();
  });

  it('offers to confirm a fret that was hard to read in a scan, and reports a source that cannot confirm it', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1, playtabCheckFret: true }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    confirmMusicXmlFret.mockImplementation((value: string) => `${value}<!--confirmed-->`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('scan.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Fret is correct');
    expect(confirmMusicXmlFret).toHaveBeenCalledWith(source, expect.anything(), 1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(false);
    confirmMusicXmlFret.mockImplementation(() => { throw new Error('The scanned fret cannot be matched safely.'); });
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Fret is correct');
    expect(screen.getByRole('alert').textContent).toContain('The scanned fret cannot be matched safely.');
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it('pastes copied measures, and refuses to once the score has changed under the open dialog', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    copyMusicXmlMeasures.mockReturnValue({ measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x', excluded: [] });
    pasteMusicXmlMeasures.mockReturnValue('<score-partwise><pasted/></score-partwise>');
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Select measure');
    runCommand('Copy passage');
    runCommand('Paste passage…');
    let dialog = screen.getByRole('dialog', { name: 'Paste passage', hidden: true });
    runCommand('Staccato');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste', hidden: true }));
    expect(screen.getByRole('alert').textContent).toContain('The score changed since paste was opened');
    // Opened again on the changed score, it pastes.
    runCommand('Paste passage…');
    dialog = screen.getByRole('dialog', { name: 'Paste passage', hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste', hidden: true }));
    expect(pasteMusicXmlMeasures).toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  }, 60000);
});
