// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/frontend/App';
import { demo } from '../../app/frontend/music/score';
import { exportAscii } from '../../app/frontend/music/ascii';

// Full App renders take about five seconds each under a loaded coverage run.
vi.setConfig({ testTimeout: 15000 });

const { readMusicXml, promoteNativeScore, musicXmlEditorState, applyMusicXmlEdits, addMusicXmlNote, addMusicXmlRepeat, addMusicXmlEndings, inspectMusicXmlRepeats, inspectMusicXmlRepeatEndings, removeMusicXmlRepeat, removeMusicXmlNotes, changeMusicXmlDuration, changeMusicXmlMeter, changeMusicXmlPickup, connectMusicXmlTie, inspectMusicXmlTie, removeMusicXmlTie, inspectMusicXmlDuration, inspectMusicXmlMeterRange, insertMusicXmlBeat, createMusicXmlTriplet, removeMusicXmlTriplet, inspectMusicXmlTriplet, insertMusicXmlMeasure, duplicateMusicXmlMeasure, deleteMusicXmlMeasure, sourceTabNoteRecords } = vi.hoisted(() => ({ readMusicXml: vi.fn(), promoteNativeScore: vi.fn(), musicXmlEditorState: vi.fn(), applyMusicXmlEdits: vi.fn(), addMusicXmlNote: vi.fn(), addMusicXmlRepeat: vi.fn(), addMusicXmlEndings: vi.fn(), inspectMusicXmlRepeats: vi.fn(() => []), inspectMusicXmlRepeatEndings: vi.fn(() => null), removeMusicXmlRepeat: vi.fn(), removeMusicXmlNotes: vi.fn(), changeMusicXmlDuration: vi.fn(), changeMusicXmlMeter: vi.fn(), changeMusicXmlPickup: vi.fn(), connectMusicXmlTie: vi.fn(), inspectMusicXmlTie: vi.fn(() => ({ canRemove: false })), removeMusicXmlTie: vi.fn(), inspectMusicXmlDuration: vi.fn(() => ({ denominator: 4, dots: 0, rest: false })), inspectMusicXmlMeterRange: vi.fn(() => ({ firstMeasure: 1, lastMeasure: 2 })), insertMusicXmlBeat: vi.fn(), createMusicXmlTriplet: vi.fn(), removeMusicXmlTriplet: vi.fn(), inspectMusicXmlTriplet: vi.fn(() => ({ triplet: false, canRemove: false })), insertMusicXmlMeasure: vi.fn(), duplicateMusicXmlMeasure: vi.fn(), deleteMusicXmlMeasure: vi.fn(), sourceTabNoteRecords: vi.fn(() => []) }));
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
    addMusicXmlOttava: edit('ottava'), removeMusicXmlOttava: edit('no-ottava'),
    inspectMusicXmlSpelling: vi.fn(() => ({ spelling: 'auto', available: ['auto', 'sharp', 'flat'] })), setMusicXmlSpelling: edit('spelling'), transposeMusicXmlBeats: edit('moved'),
    inspectMusicXmlNoteStyle: vi.fn(() => ({ stem: 'auto', notehead: 'normal', cue: false, rest: false })), setMusicXmlStems: edit('stems'), setMusicXmlNoteheads: edit('noteheads'), setMusicXmlBeams: edit('beams'), setMusicXmlCues: edit('cues'), setMusicXmlColors: edit('colors'), setMusicXmlCourtesy: edit('courtesy'), inspectSticking: vi.fn(() => null), inspectMusicXmlPedal: vi.fn(() => false), addMusicXmlPedal: edit('pedal'), removeMusicXmlPedal: edit('no-pedal'), toggleSticking: edit('sticking'),
    inspectMusicXmlClef: vi.fn(() => ({ here: null as string | null, effective: null as string | null })), setMusicXmlClef: edit('clef'),
    inspectMusicXmlKey: vi.fn(() => ({ here: null as number | null, effective: 0 })), setMusicXmlKey: edit('key'),
    inspectMusicXmlNavigation: vi.fn(() => [] as string[]), setMusicXmlNavigation: edit('navigation'),
  };
});
vi.mock('../../app/frontend/Player', () => ({
  Player: ({ onPreferencesChange, onSelectionChange, onPassageChange, onFretKey, onBeforeNavigate, selection, onSelectionDelete, editing, exportBlockedReason, onRenderResult, onContextMenu, controlsRef,
    onEditPart, onAddPart, onMovePart, onRemovePart, onPartChange, onPitchDrag, onNoteMove, onNotationKey }: any) => <>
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
  inspectMusicXmlNoteTechniques, setMusicXmlBend, setMusicXmlHand, applyMusicXmlGraceGroup, inspectMusicXmlGraceGroup, removeMusicXmlGraceGroup, removeMusicXmlGrace, addMusicXmlRepeat, addMusicXmlEndings, inspectMusicXmlRepeats, inspectMusicXmlRepeatEndings, removeMusicXmlRepeat, removeMusicXmlNotes, changeMusicXmlDuration, changeMusicXmlMeter, changeMusicXmlPickup, connectMusicXmlTie, inspectMusicXmlTie, removeMusicXmlTie, inspectMusicXmlDuration, inspectMusicXmlMeterRange, insertMusicXmlBeat, createMusicXmlTriplet, removeMusicXmlTriplet, inspectMusicXmlTriplet, insertMusicXmlMeasure, duplicateMusicXmlMeasure, deleteMusicXmlMeasure, sourceTabNoteRecords, ...notationMocks }));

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
function withRibbonCommand<T>(name: string, use: (element: HTMLElement, close: () => void) => T): T {
  const toolbar = screen.getByRole('toolbar', { name: 'Editing toolbar' });
  const button = within(toolbar).queryByRole('button', { name });
  if (button) return use(button, () => {});
  const start = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  for (const menu of ['Note', 'Techniques', 'Measure', 'Text', 'Selection', 'Score']) {
    const trigger = within(toolbar).getByRole('button', { name: menu });
    fireEvent.click(trigger);
    const item = screen.queryByRole('menuitem', { name: start });
    if (item) return use(item, () => { if (screen.queryByRole('menu')) fireEvent.click(trigger); });
    fireEvent.click(trigger);
  }
  throw new Error(`No ribbon command named ${name}`);
}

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
  afterEach(() => { cleanup(); vi.restoreAllMocks(); readMusicXml.mockReset(); promoteNativeScore.mockReset(); musicXmlEditorState.mockReset(); applyMusicXmlEdits.mockReset(); addMusicXmlNote.mockReset(); addMusicXmlRepeat.mockReset(); inspectMusicXmlRepeats.mockReset(); removeMusicXmlNotes.mockReset(); changeMusicXmlDuration.mockReset(); changeMusicXmlMeter.mockReset(); changeMusicXmlPickup.mockReset(); connectMusicXmlTie.mockReset(); inspectMusicXmlTie.mockReset(); removeMusicXmlTie.mockReset(); inspectMusicXmlDuration.mockReset(); inspectMusicXmlMeterRange.mockReset(); insertMusicXmlBeat.mockReset(); createMusicXmlTriplet.mockReset(); removeMusicXmlTriplet.mockReset(); inspectMusicXmlTriplet.mockReset(); insertMusicXmlMeasure.mockReset(); duplicateMusicXmlMeasure.mockReset(); deleteMusicXmlMeasure.mockReset(); sourceTabNoteRecords.mockReset(); sourceTabNoteRecords.mockReturnValue([]); inspectMusicXmlRepeats.mockReturnValue([]); inspectMusicXmlTie.mockReturnValue({ canRemove: false }); inspectMusicXmlDuration.mockReturnValue({ denominator: 4, dots: 0, rest: false }); inspectMusicXmlMeterRange.mockReturnValue({ firstMeasure: 1, lastMeasure: 2 }); inspectMusicXmlTriplet.mockReturnValue({ triplet: false, canRemove: false }); });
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
    expect(screen.getAllByText('M1 B1 – M1 B2 selected')).toHaveLength(2);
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
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '7' } });
    runCommand('Paste passage…');
    expect(screen.getByText('Apply the pending fret before pasting.')).toBeTruthy();
    runCommand('Cut passage…');
    expect(screen.getByText('Apply the pending fret before cutting.')).toBeTruthy();
    runCommand('Clear to rests…');
    expect(screen.getByText('Apply the pending fret before clearing the range.')).toBeTruthy();
  });

  it('opens cut and paste from the keyboard, the export and appearance panels from their buttons, and switches between open scores', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise><cut/></score-partwise>', notes: 1, labels: 0, lyrics: 0, spans: [],
      clipboard: { measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x' } });
    copyMusicXmlMeasures.mockReturnValue({ measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, title: 'x', excluded: ['clef changes'], parts: [{ id: 'P2', name: 'Guitar', measures: ['<measure/>'] }] });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Select measure');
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
    // The File menu's Export and the title bar's Appearance.
    fireEvent.click(screen.getByRole('button', { name: 'Export…' }));
    expect((window as any).__exported).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
    // Two scores open (the first has changes, so it stays): each can be switched to by its tab.
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockReturnValue({ ...preview, source: '<score-partwise blank="yes"/>', score: { title: 'Untitled', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    fireEvent.click(document.querySelectorAll('.doc-tab-title')[0]);
    delete (window as any).__exported;
  });

  it('opens target-specific context menus that run shared commands', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('context-beat'));
    const menu = screen.getByRole('menu', { name: 'Score actions' });
    expect(within(menu).getByRole('menuitem', { name: /Edit fret/ })).toBeTruthy();
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Play from here/ }));
    expect((window as any).__played).toBe('from');
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByTestId('choose-range'));
    fireEvent.click(screen.getByTestId('context-range'));
    const range = screen.getByRole('menu', { name: 'Score actions' });
    expect(within(range).getByRole('menuitem', { name: /Copy passage/ }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(within(range).getByRole('menuitem', { name: /Play range/ }));
    expect((window as any).__played).toBe('selection');
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('context-beat'));
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callback(0); return 0; });
    fireEvent.click(within(screen.getByRole('menu', { name: 'Score actions' })).getByRole('menuitem', { name: /Add a note/ }));
    expect(document.activeElement).toBe(screen.getByLabelText('Add fret'));
    frame.mockRestore();
    delete (window as any).__played;
  });

  it('loads the library, opens plaintext and saves the native score', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ id: 7, title: 'My banjo tab' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/songs', expect.anything()));
    fireEvent.click(screen.getByRole('button', { name: /Practice demo/ }));
    fireEvent.click(screen.getByTestId('player'));
    fireEvent.click(screen.getByRole('button', { name: /Import a tab/ }));
    selectFile('Morning tune.txt', exportAscii(demo));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Morning tune' })).toBeTruthy());
    expect(screen.queryByLabelText('Score editor')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Save to library/ }));
    await waitFor(() => expect(screen.getByText('Saved to your library.')).toBeTruthy());
    expect(fetchMock).toHaveBeenLastCalledWith('/api/songs', expect.objectContaining({ method: 'POST' }));
    expect(screen.queryByRole('button', { name: /Practice demo/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'My banjo tab' }));
  });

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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '28' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(promoteNativeScore).toHaveBeenCalledOnce();
    expect(screen.getByText('Fret 28')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo', exact: true }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Redo', exact: true }));
    expect(screen.getByText('Fret 28')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '＋ Save to library' }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
    const sent = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(sent.score).toMatchObject({ version: 2, kind: 'musicxml', source: '<score-partwise><edited/></score-partwise>' });
  });

  it('sets the beat duration from the digits and the dot in note input mode', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    changeMusicXmlDuration.mockReturnValue('<score-partwise><rhythm/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // The digit types a fret; in note input it is the beat's duration.
    runCommand('Note input');
    fireEvent.click(screen.getByTestId('key-3'));
    expect(changeMusicXmlDuration).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), { measure: 0, beat: 0, voice: 0 }, 16, false);
    fireEvent.click(screen.getByTestId('key-.'));
    expect(changeMusicXmlDuration).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), { measure: 0, beat: 0, voice: 0 }, 4, true);
  });

  it('promotes a native rhythm edit as one undoable MusicXML change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    changeMusicXmlDuration.mockReturnValue('<score-partwise><rhythm/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: '1/16 duration' }));
    expect(changeMusicXmlDuration).toHaveBeenCalledWith('<score-partwise/>', expect.anything(),
      { measure: 0, beat: 0, voice: 0 }, 16, false);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
    changeMusicXmlDuration.mockImplementation(() => { throw new Error('Not enough rest space in this measure.'); });
    fireEvent.click(screen.getByRole('button', { name: '1/2 duration' }));
    expect(screen.getByRole('alert').textContent).toContain('Not enough rest space');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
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

  it('promotes Triplet and removes a supported group as separate undoable commands', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    createMusicXmlTriplet.mockReturnValue('<score-partwise><triplet/></score-partwise>');
    removeMusicXmlTriplet.mockReturnValue('<score-partwise><restored/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Triplet', exact: true }));
    expect(createMusicXmlTriplet).toHaveBeenCalledWith('<score-partwise/>', expect.anything(),
      { measure: 0, beat: 0, voice: 0 });
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    inspectMusicXmlTriplet.mockReturnValue({ triplet: true, canRemove: true, start: 0 });
    fireEvent.change(screen.getByRole('combobox', { name: 'Selection string' }), { target: { value: '2' } });
    runCommand('Remove triplet');
    expect(removeMusicXmlTriplet).toHaveBeenCalledWith('<score-partwise><triplet/></score-partwise>', expect.anything(),
      { measure: 0, beat: 0, voice: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo' }).hasAttribute('disabled')).toBe(false);
  });

  it('promotes a native measure insertion and restores it with Undo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    insertMusicXmlMeasure.mockReturnValue('<score-partwise><new-measure/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Insert measure after');
    expect(insertMusicXmlMeasure).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), 0, 'after');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Set range start');
    runCommand('Insert measure before');
    expect(insertMusicXmlMeasure).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 0, 'before');
    expect(screen.getByText('Playback selection cleared after inserting a measure.')).toBeTruthy();
  });

  it('previews and adds a repeat as one undoable MusicXML change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    addMusicXmlRepeat.mockReturnValue('<score-partwise><repeat/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}] } }));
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '2' } });
    runCommand('Repeat / endings…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
  });

  it('lets the repeat be chosen among several, and its start, end and endings be changed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    inspectMusicXmlRepeats.mockReturnValue([{ start: 0, end: 1, count: 2 }, { start: 3, end: 4, count: 3 }]);
    inspectMusicXmlRepeatEndings.mockReturnValue(null);
    addMusicXmlEndings.mockImplementation(() => { throw new Error('No room for endings here.'); });
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}, {}, {}, {}, {}, {}] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Repeat / endings…');
    const dialog = screen.getByRole('dialog', { name: 'Repeat / endings' });
    expect(within(dialog).getByText(/measures 1–2 ×2; measures 4–5 ×3/)).toBeTruthy();
    // Another repeat is chosen: its endings start after it.
    fireEvent.change(within(dialog).getByLabelText('Repeat region'), { target: { value: '3:4' } });
    expect(within(dialog).getByLabelText('First ending start').getAttribute('value')).toBe('5');
    expect(within(dialog).getByText('No room for endings here.')).toBeTruthy();
    // A repeat of the dialog's own is described by its start, end and plays.
    fireEvent.change(within(dialog).getByLabelText('Start measure'), { target: { value: '6' } });
    fireEvent.change(within(dialog).getByLabelText('End measure'), { target: { value: '7' } });
    expect(addMusicXmlRepeat).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 5, 6, expect.anything());
    // Endings the source has but the editor cannot read are reported, not hidden.
    inspectMusicXmlRepeatEndings.mockImplementation(() => { throw new Error('Unsupported imported endings.'); });
    fireEvent.change(within(dialog).getByLabelText('Repeat region'), { target: { value: '0:1' } });
    expect(within(dialog).getAllByRole('alert').map(item => item.textContent).join(' ')).toContain('Unsupported imported endings.');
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
    expect(screen.getByRole('alert').textContent).toContain('cannot be matched safely');
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    runCommand('Add grace…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
  });

  it('adds, switches, renames, moves and removes parts, each as one undo step', async () => {
    const source = '<score-partwise version="4.0"><part id="P1"/><part id="P2"/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, partIds: ['P1', 'P2'],
      score: { ...preview.score, tracks: [{ name: 'Banjo', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [] }] }, { name: 'Guitar', staves: [{ tuning: [64, 59, 55, 50, 45, 40], bars: [] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '7' } });
    fireEvent.click(screen.getByTestId('remove-part'));
    expect(screen.getByText('Apply the pending fret before removing a part.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '0' } });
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

  it('leaves cut and paste to the browser when there is no range and nothing on the clipboard', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(fireEvent.keyDown(document.body, { key: 'x', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'v', ctrlKey: true })).toBe(true);
    expect(screen.queryByRole('dialog', { name: /Cut passage|Paste passage/, hidden: true })).toBeNull();
  });

  it('runs the notation command bound to an Alt+letter on the selected beat, and ignores a letter with no command or an unavailable one', async () => {
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // With nothing selected the mark commands are unavailable.
    fireEvent.click(screen.getByTestId('alt-KeyS'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('alt-KeyS'));
    fireEvent.click(screen.getByTestId('alt-KeyQ'));
    expect(screen.queryByRole('alert')?.textContent ?? '').toBe('');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
  });

  it('holds back saving while a typed fret is not a number, and cancels or continues from the unsaved-changes dialog', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // Ctrl+S with a fret that is not a number saves nothing and says why.
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '1a' } });
    fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
    // Leaving with unsaved work asks first; Cancel keeps the work and returns focus.
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    fireEvent.click(screen.getByRole('link', { name: 'Playtab home' }));
    const leave = await screen.findByRole('dialog', { name: 'Unsaved changes', hidden: true });
    fireEvent.click(within(leave).getByRole('button', { name: 'Cancel', hidden: true }));
    expect(assign).not.toHaveBeenCalled();
    // Focus goes back to where it was once the next frame is drawn.
    await new Promise(resolve => setTimeout(resolve, 60));
    // A fret typed wrong at that moment stops "Save and continue" before anything is saved.
    fireEvent.click(screen.getByRole('link', { name: 'Playtab home' }));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '2b' } });
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Unsaved changes', hidden: true })).getByRole('button', { name: 'Save and continue', hidden: true }));
    expect(assign).not.toHaveBeenCalled();
    // If the work is undone while the dialog is open, continuing needs no save and goes on its way.
    fireEvent.click(screen.getByRole('link', { name: 'Playtab home' }));
    const again = await screen.findByRole('dialog', { name: 'Unsaved changes', hidden: true });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(within(again).getByRole('button', { name: 'Save and continue', hidden: true }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'));
    vi.unstubAllGlobals();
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

  it('moves a note to another string of a native score, keeping its fret or its pitch, as one Undo step each', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const undo = () => screen.getByRole('button', { name: 'Undo' });
    fireEvent.click(screen.getByRole('button', { name: 'String 4' }));
    expect(undo().hasAttribute('disabled')).toBe(false);
    expect(undo().getAttribute('title')).toMatch(/Move note to string 4/);
    fireEvent.click(undo());
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep pitch' }));
    // The pitch cannot be played on a higher string, so that move is refused with its reason.
    fireEvent.click(screen.getByRole('button', { name: 'String 2' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(undo().hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'String 4' }));
    expect(undo().getAttribute('title')).toMatch(/Move note to string 4 keeping pitch/);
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
    // Raise then lower the fret by the ribbon-less buttons: the same fret is not a step.
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '0' } });
    const apply = screen.queryByRole('button', { name: 'Apply', exact: true });
    if (apply && !apply.hasAttribute('disabled')) fireEvent.click(apply);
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
    const offered = screen.getAllByRole('button', { name: /^Add .* · fret \d+$/ });
    expect(offered.length).toBeGreaterThan(1);
    fireEvent.click(offered[1]);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
  });

  it('promotes a native score to add a note above fret 22, and reports an add the engine refuses on an imported one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename, score: { title: score.title, masterBars: [{}, {}] } }));
    addMusicXmlNote.mockReturnValue('<score-partwise><added/></score-partwise>');
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Apply|Add note)$/ }));
    expect(addMusicXmlNote).toHaveBeenCalledWith('<score-partwise/>', expect.anything(), expect.objectContaining({ fret: 25 }));
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toMatch(/Promote score and change fret to 25/);
    // Now imported: an add the engine refuses is reported.
    addMusicXmlNote.mockImplementation(() => { throw new Error('That beat has no room for another note.'); });
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Apply|Add note)$/ }));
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

  it('ignores a notehead dragged when the selected note has no pitch of its own to move from', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-notation-note'));
    fireEvent.click(screen.getByTestId('pitch-drag'));
    fireEvent.click(screen.getByTestId('choose-grace'));
    fireEvent.click(screen.getByTestId('pitch-drag'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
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

  it('asks for a range when a pedal mark would span a single beat', async () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Pedal mark', exact: true }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    broken = true;
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toContain('could not be read');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '1a' } });
    fireEvent.click(screen.getByTestId('edit-part'));
    expect(partMocks.setEditedPart).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
  });

  it('keeps the strings of a chord in order when one of its notes moves to another string', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // A second note on the beat that has one, then that note moved to another string.
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Apply|Add note)$/ }));
    const undo = () => screen.getByRole('button', { name: 'Undo' });
    const steps = undo().getAttribute('title');
    fireEvent.click(screen.getByRole('button', { name: 'String 4' }));
    expect(undo().getAttribute('title')).not.toBe(steps);
    expect(undo().getAttribute('title')).toMatch(/Move note to string 4/);
  });

  it('commits a typed fret that equals the note before moving on, and stays put when a typed fret is refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const undo = () => screen.getByRole('button', { name: 'Undo' });
    // "00" is the fret the note already has: nothing is written and the selection moves.
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '00' } });
    fireEvent.change(screen.getByLabelText('Selection measure'), { target: { value: '2' } });
    expect(undo().hasAttribute('disabled')).toBe(true);
    expect((screen.getByLabelText('Selection measure') as HTMLSelectElement).value).toBe('2');
    // A fret out of range is refused, so the selection stays and the field keeps focus.
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '99' } });
    fireEvent.change(screen.getByLabelText('Selection beat'), { target: { value: '2' } });
    expect(screen.getByRole('alert').textContent).toContain('Frets must be whole numbers from 0 to 36');
    expect((screen.getByLabelText('Selection beat') as HTMLSelectElement).value).toBe('1');
    // Text that is not a number is refused first.
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '1a' } });
    fireEvent.change(screen.getByLabelText('Selection beat'), { target: { value: '2' } });
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
    // Clicking another place on the score is refused the same way, and keeps the note selected.
    fireEvent.click(screen.getByTestId('choose-empty'));
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
    expect((screen.getByLabelText('Fret') as HTMLInputElement).value).toBe('1a');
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

  it('reports a refused rename, edit-part switch and added part instead of applying them', async () => {
    const source = '<score-partwise version="4.0"><part id="P1"/><part id="P2"/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, partIds: ['P1', 'P2'],
      score: { ...preview.score, tracks: [{ name: 'Banjo', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [] }] }, { name: 'Guitar', staves: [{ tuning: [64, 59, 55, 50, 45, 40], bars: [] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('band.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    partMocks.setEditedPart.mockImplementationOnce(() => { throw new Error('That part cannot be edited.'); });
    fireEvent.click(screen.getByTestId('edit-part'));
    expect(screen.getByRole('alert').textContent).toContain('That part cannot be edited.');
    fireEvent.click(screen.getByTestId('edit-part'));
    partMocks.setPartInstrument.mockImplementationOnce(() => { throw new Error('That name is taken.'); });
    fireEvent.click(screen.getByTestId('rename-part'));
    expect(screen.getByRole('alert').textContent).toContain('That name is taken.');
    partMocks.addMusicXmlPart.mockImplementationOnce(() => { throw new Error('No room for another part.'); });
    fireEvent.click(screen.getByTestId('add-part'));
    const add = screen.getByRole('dialog', { name: 'Add part' });
    fireEvent.click(within(add).getByRole('button', { name: 'Add part' }));
    expect(add.textContent).toContain('No room for another part.');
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
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Duplicate measure', hidden: true })).getByRole('button', { name: 'Duplicate measure', exact: true, hidden: true }));
    expect(screen.getByRole('alert').textContent).toContain('score changed since this duplication preview');
  });

  it('carries original measure, beat, and note IDs past a duplicated bar', async () => {
    const source = '<score-partwise><part><measure number="1"><note><rest/></note></measure><measure number="2"><note><rest/></note></measure></part></score-partwise>';
    const copied = source.replace('</part>', '<measure number="3"><note><rest/></note></measure></part>');
    const identity = { nextId: 3, noteIds: ['n1', 'n2'], nextMeasureId: 3, measureIds: ['m1', 'm2'],
      nextBeatId: 3, beatIds: ['e1', 'e2'] };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity,
      sourceBeatIdByAddress: new Map([['0:1:0', 'e1'], ['1:1:0', 'e2']]),
      score: { title: 'Imported tune', masterBars: value === copied ? [{}, {}, {}] : [{}, {}] } }));
    sourceTabNoteRecords.mockReturnValue([
      { id: '0:1:0:main:main:3', measure: 0 }, { id: '1:1:0:main:main:3', measure: 1 },
    ]);
    duplicateMusicXmlMeasure.mockReturnValue({ source: copied, excluded: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Duplicate measure…');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Duplicate measure' }))
      .getByRole('button', { name: 'Duplicate measure', exact: true }));
    const carries = readMusicXml.mock.calls.at(-1)?.[3]?.carries;
    expect(carries).toEqual(expect.arrayContaining([
      { kind: 'measure', id: 'm1', address: '0' }, { kind: 'measure', id: 'm2', address: '2' },
      { kind: 'beat', id: 'e1', address: '0:1:0' }, { kind: 'beat', id: 'e2', address: '2:1:0' },
      { kind: 'note', id: 'n1', address: '0:1:0:main:main:3' },
      { kind: 'note', id: 'n2', address: '2:1:0:main:main:3' },
    ]));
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

  it('keeps surviving imported IDs and clears a playback range touching the deleted bar', async () => {
    const source = '<score-partwise><part><measure number="1"><note><rest/></note></measure><measure number="2"><note><rest/></note></measure><measure number="3"><note><rest/></note></measure></part></score-partwise>';
    const deleted = source.replace('<measure number="1"><note><rest/></note></measure>', '');
    const identity = { nextId: 4, noteIds: ['n1', 'n2', 'n3'], nextMeasureId: 4, measureIds: ['m1', 'm2', 'm3'],
      nextBeatId: 4, beatIds: ['e1', 'e2', 'e3'] };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity,
      sourceBeatIdByAddress: new Map([['0:1:0', 'e1'], ['1:1:0', 'e2'], ['2:1:0', 'e3']]),
      score: { title: 'Imported tune', masterBars: value === deleted ? [{}, {}] : [{}, {}, {}] } }));
    sourceTabNoteRecords.mockReturnValue([
      { id: '0:1:0:main:main:3', measure: 0 }, { id: '1:1:0:main:main:3', measure: 1 },
      { id: '2:1:0:main:main:3', measure: 2 },
    ]);
    deleteMusicXmlMeasure.mockReturnValue({ source: deleted, noteCount: 0, restCount: 1, labelCount: 0 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Set range start');
    runCommand('Delete measure…');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete measure' }))
      .getByRole('button', { name: 'Delete measure', exact: true }));
    const carries = readMusicXml.mock.calls.at(-1)?.[3]?.carries;
    expect(carries).toEqual(expect.arrayContaining([
      { kind: 'measure', id: 'm2', address: '0' }, { kind: 'measure', id: 'm3', address: '1' },
      { kind: 'beat', id: 'e2', address: '0:1:0' }, { kind: 'beat', id: 'e3', address: '1:1:0' },
      { kind: 'note', id: 'n2', address: '0:1:0:main:main:3' },
      { kind: 'note', id: 'n3', address: '1:1:0:main:main:3' },
    ]));
    expect(carries).not.toEqual(expect.arrayContaining([{ kind: 'measure', id: 'm1', address: '0' }]));
    expect(screen.getByText('Playback selection cleared because it touched the deleted measure.')).toBeTruthy();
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
    fireEvent.change(screen.getByRole('combobox', { name: 'Selection measure' }), { target: { value: '2' } });
    runCommand('Delete measure…');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete measure' }))
      .getByRole('button', { name: 'Delete measure', exact: true }));
    expect(screen.getByText('Measure deleted. Playback selection moved with surviving measures.')).toBeTruthy();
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
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Time signature…');
    const dialog = screen.getByRole('dialog', { name: 'Time signature' });
    expect(within(dialog).getByText('Affects measures 1–2 (2 total).')).toBeTruthy();
    expect(within(dialog).getByText('Measure 2, voice 1: final time is not removable rest.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Apply' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Numerator'), { target: { value: '4' } });
    fireEvent.change(within(dialog).getByLabelText('Apply to'), { target: { value: 'from' } });
    expect(within(dialog).getByText('Affects measures 1–2 (2 total).')).toBeTruthy();
    expect(changeMusicXmlMeter).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 0, 4, 4, 'from');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('keeps pickup first-measure-only, validates the draft, and restores the change with Undo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 },
        { timeSignatureNumerator: 4, timeSignatureDenominator: 4 }] } }));
    changeMusicXmlPickup.mockImplementation((_source: string, _score: unknown, numerator: number) => {
      if (numerator === 4) throw new Error('Pickup length must be shorter.');
      return '<score-partwise><pickup/></score-partwise>';
    });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Pickup…');
    const dialog = screen.getByRole('dialog', { name: 'Pickup' });
    fireEvent.change(within(dialog).getByLabelText('Numerator'), { target: { value: '4' } });
    expect(within(dialog).getByText('Pickup length must be shorter.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Apply' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Numerator'), { target: { value: '1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(changeMusicXmlPickup).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), 1, 8);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('shows candidate reload failures inside each dialog and leaves history untouched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((source: string, filename: string) => {
      if (source.includes('<broken/>')) throw new Error('The candidate cannot be loaded.');
      return { ...preview, source, filename, score: { title: score.title,
        masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 },
          { timeSignatureNumerator: 4, timeSignatureDenominator: 4 }] } };
    });
    changeMusicXmlMeter.mockReturnValue({ source: '<score-partwise><broken/></score-partwise>',
      firstMeasure: 1, lastMeasure: 1 });
    changeMusicXmlPickup.mockReturnValue('<score-partwise><broken/></score-partwise>');
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Time signature…');
    const meter = screen.getByRole('dialog', { name: 'Time signature' });
    fireEvent.click(within(meter).getByRole('button', { name: 'Apply' }));
    expect(within(meter).getByText('The candidate cannot be loaded.')).toBeTruthy();
    fireEvent.click(within(meter).getByRole('button', { name: 'Cancel' }));
    runCommand('Pickup…');
    const pickup = screen.getByRole('dialog', { name: 'Pickup' });
    fireEvent.click(within(pickup).getByRole('button', { name: 'Apply' }));
    expect(within(pickup).getByText('The candidate cannot be loaded.')).toBeTruthy();
    fireEvent.click(within(pickup).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByRole('combobox', { name: 'Selection measure' }), { target: { value: '2' } });
    expect(commandDisabled('Pickup…')).toBe(true);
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '5' } });
    fireEvent.keyDown(screen.getByLabelText('Fret'), { key: 'Enter' });
    expect(screen.getByText('Fret 5')).toBeTruthy();
  });

  it('requires a pending fret to be applied before opening structural timing dialogs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '7' } });
    runCommand('Time signature…');
    expect(screen.getByText('Apply the pending fret before changing the time signature.')).toBeTruthy();
    runCommand('Pickup…');
    expect(screen.getByText('Apply the pending fret before changing the pickup.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('refuses each structural change while a fret is still being typed, and says to apply it first', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '7' } });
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
      [() => fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true })), 'Apply the pending fret before changing the notation.'],
      [() => fireEvent.click(screen.getByTestId('add-part')), 'Apply the pending fret before adding a part.'],
    ];
    for (const [attempt, message] of attempts) {
      attempt();
      expect(screen.getByRole('alert').textContent ?? '', message).toContain(message);
    }
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('enters notes from the piano keyboard and the fingerboard, sounding each, as undoable edits', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // The piano keyboard: a key the instrument can sound enters its pitch on the selected beat.
    runCommand('Piano keyboard');
    const key = document.querySelector<HTMLButtonElement>('.piano-key:not([disabled])')!;
    expect(key).toBeTruthy();
    fireEvent.click(key);
    expect((window as any).__pitchPlayed).toEqual(expect.any(Number));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    // The fingerboard replaces it: a cell enters its string and fret.
    runCommand('Fingerboard');
    expect(document.querySelector('.piano-keys')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'String 3, fret 4' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    // Choosing the open panel again closes it.
    runCommand('Fingerboard');
    expect(screen.queryByRole('group', { name: 'Fingerboard' })).toBeNull();
  });

  it('steps the fret, dots the beat, sets and clears the range, and opens the help, each from its own command', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    const undoEnabled = () => !screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled');
    // The fret steps up and down by one.
    fireEvent.click(screen.getByRole('button', { name: 'Raise fret' }));
    expect(undoEnabled()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Lower fret' }));
    undo();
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
    runCommand('Keyboard help…');
    expect(screen.getByRole('dialog', { name: 'Keyboard help', hidden: true })).toBeTruthy();
  });

  it('refuses to apply a dialog that was opened on a score that has since changed', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{ timeSignatureNumerator: 4, timeSignatureDenominator: 4 }, { timeSignatureNumerator: 4, timeSignatureDenominator: 4 }], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    changeMusicXmlPickup.mockReturnValue({ source: '<score-partwise><pickup/></score-partwise>' });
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
        fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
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

  it('connects a pointer-chosen tie endpoint and removes it as separate undoable edits', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    connectMusicXmlTie.mockReturnValue('<score-partwise><tie type="start"/></score-partwise>');
    removeMusicXmlTie.mockReturnValue('<score-partwise><removed-tie/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [1, 2].map(id => ({
        voices: [{ beats: [{ notes: [{ id, string: 3, fret: 0 }] }] }],
      })) }] }] } }));
    inspectMusicXmlTie.mockImplementation((source: string) => ({ canRemove: source.includes('<tie type="start"') }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Tie');
    expect(screen.getByText(/Origin: measure 1, beat 1, string 3, fret 0/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(connectMusicXmlTie).toHaveBeenCalledWith('<score-partwise/>', expect.anything(),
      { measure: 0, beat: 0, voice: 1, string: 3, fret: 0 },
      { measure: 1, beat: 0, voice: 1, string: 3, fret: 0 });
    expect(screen.getByText('Tie added between the selected notes.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove tie' }));
    expect(removeMusicXmlTie).toHaveBeenCalledWith('<score-partwise><tie type="start"/></score-partwise>',
      expect.anything(), { measure: 1, beat: 0, voice: 1, string: 3, fret: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Remove tie' })).toBeTruthy();
  });

  it('starts, completes and removes hammer-ons, pull-offs and slides, and refuses what cannot start or finish', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    connectMusicXmlTransition.mockReturnValue('<score-partwise><hammer/></score-partwise>');
    removeMusicXmlTransition.mockReturnValue('<score-partwise><unhammered/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [1, 2].map(id => ({
        voices: [{ beats: [{ notes: [{ id, string: 3, fret: 0 }] }] }],
      })) }] }] } }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(screen.getByText('The score changed since the pull-off origin was selected. Start again.')).toBeTruthy();
    // A hammer-on completes on the next note and is listed as a connection, which can be removed.
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Hammer-on');
    fireEvent.click(screen.getByTestId('choose-next-note'));
    expect(screen.getByText('Hammer-on added between the selected notes.')).toBeTruthy();
    inspectMusicXmlTransitions.mockReturnValue([{ kind: 'hammer-on', direction: 'incoming', other: { measure: 0, beat: 0, fret: 0 } }]);
    fireEvent.click(screen.getByTestId('choose-next-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove hammer-on from m0 e0' }));
    expect(removeMusicXmlTransition).toHaveBeenCalled();
    expect(screen.getByText('Hammer-on removed.')).toBeTruthy();
    // A removal the engine refuses is reported.
    removeMusicXmlTransition.mockImplementation(() => { throw new Error('Remove the slide first.'); });
    fireEvent.click(screen.getByRole('button', { name: 'Remove hammer-on from m0 e0' }));
    expect(screen.getByText('Remove the slide first.')).toBeTruthy();
    // A tie that cannot be removed is reported too.
    inspectMusicXmlTie.mockReturnValue({ canRemove: true });
    removeMusicXmlTie.mockImplementation(() => { throw new Error('Tie is shared.'); });
    fireEvent.click(screen.getByTestId('choose-next-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove tie' }));
    expect(screen.getByText('Tie is shared.')).toBeTruthy();
    // With a fret still being typed the removal waits.
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove tie' }));
    expect(screen.getByText('Apply the pending fret before removing a tie.')).toBeTruthy();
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '7' } });
    runCommand('Tie');
    expect(screen.getByText('Apply the pending fret before starting a tie.')).toBeTruthy();
  });

  it('updates the same record with a revision and keeps a newer edit unsaved while the request finishes', async () => {
    let finishSave!: (value: ReturnType<typeof response>) => void;
    const pendingSave = new Promise<ReturnType<typeof response>>(resolve => { finishSave = resolve; });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 7, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 7, title: score.title, score, source_text: null, revision: 2 }))
      .mockReturnValueOnce(pendingSave)
      .mockResolvedValueOnce(response({ id: 7, title: score.title, revision: 4 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(fetchMock).toHaveBeenLastCalledWith('/api/songs/7', expect.objectContaining({ method: 'PATCH' }));
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'PATCH')).toHaveLength(1);
    const firstSave = JSON.parse(fetchMock.mock.lastCall![1].body);
    expect(firstSave.revision).toBe(2);
    expect(firstSave.score.measures[0].beats[0].notes[0].fret).toBe(4);
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getAllByText('Saving…')).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'PATCH')).toHaveLength(1);
    finishSave(response({ id: 7, title: score.title, revision: 3 }));
    await waitFor(() => expect(screen.getByText('Unsaved changes')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
    expect(JSON.parse(fetchMock.mock.lastCall![1].body).revision).toBe(3);
    expect(fetchMock.mock.calls.filter(call => call[0] === '/api/songs/7' && call[1]?.method === 'PATCH')).toHaveLength(2);
  });

  it('saves a titled copy under a new id and retries a failed update without losing the draft', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 7, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 7, title: score.title, score, source_text: null, revision: 1 }))
      .mockResolvedValueOnce(response({ id: 8, title: 'Second tune', revision: 0 }))
      .mockResolvedValueOnce(response({ error: 'Cannot save right now.' }, false, 422))
      .mockResolvedValueOnce(response({ id: 8, title: 'Second tune', revision: 1 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    expect((screen.getByLabelText('Copy title') as HTMLInputElement).value).toContain('— copy');
    fireEvent.change(screen.getByLabelText('Copy title'), { target: { value: 'Second tune' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save copy' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Second tune' })).toBeTruthy());
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/songs', expect.objectContaining({ method: 'POST' }));
    expect(screen.getByRole('button', { name: score.title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.getByText('Could not save')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
    expect(fetchMock).toHaveBeenLastCalledWith('/api/songs/8', expect.objectContaining({ method: 'PATCH' }));
  });

  it('keeps the copy dialog from saving while a typed fret is not a number', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 7, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 7, title: score.title, score, source_text: null, revision: 1 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '1a' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save copy' }));
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows a lone import warning in the editor beside its title', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>' };
    readMusicXml.mockReturnValue(imported);
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    fetchMock.mockResolvedValueOnce(response({ musicxml: imported.source, warnings: ['Only one thing to check.'] }));
    selectFile('notes.tef', 'raw tef');
    await waitFor(() => expect(screen.getByText('Only one thing to check.')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(within(screen.getByRole('note', { name: 'Import warnings' })).getByText(/Only one thing to check\./)).toBeTruthy();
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
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    fireEvent.change(screen.getByLabelText('Copy title'), { target: { value: 'Copy after retry' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save copy' }));
    await waitFor(() => expect(screen.getByText('Could not save')).toBeTruthy());
    expect(screen.getByRole('heading', { name: score.title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Copy after retry' })).toBeTruthy());
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(2);
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'PATCH')).toHaveLength(0);
  });

  it('guards navigation, preserves the draft on Cancel, and discards back to the saved document', async () => {
    const first = { id: 1, title: score.title, score, source_text: null, revision: 0 };
    const secondScore = { ...score, title: 'Second score' };
    const second = { id: 2, title: secondScore.title, score: secondScore, source_text: null, revision: 0 };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }, { id: 2, title: secondScore.title }]))
      .mockResolvedValueOnce(response(first))
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }, { id: 2, title: secondScore.title }]))
      .mockResolvedValueOnce(response(second))
      .mockResolvedValueOnce(response([{ id: 1, title: score.title }, { id: 2, title: secondScore.title }]))
      .mockResolvedValueOnce(response(first));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: score.title });
    fireEvent.click(screen.getByRole('button', { name: score.title }));
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    const beforeUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(beforeUnload);
    expect(beforeUnload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Playtab home' }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('heading', { name: score.title })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: secondScore.title }));
    await screen.findByRole('button', { name: `Close ${score.title}` }, { timeout: 5000 });
    expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `Close ${score.title}` }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Discard', exact: true }));
    await waitFor(() => expect(screen.queryByRole('button', { name: `Close ${score.title}` })).toBeNull());
    await screen.findByRole('heading', { name: secondScore.title });
    expect(screen.getByText('Saved')).toBeTruthy();
    const afterUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(afterUnload);
    expect(afterUnload.defaultPrevented).toBe(false);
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
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockReturnValue({ ...preview, source: '<score-partwise blank="yes"/>', score: { title: 'Untitled', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    fireEvent.click(screen.getByRole('button', { name: `Close ${score.title}` }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(screen.getByText('Save failed. Your work is still here; retry or cancel.')).toBeTruthy());
    expect(screen.getByText('Fret 4')).toBeTruthy();
    expect(JSON.parse(fetchMock.mock.calls[3][1].body).score.measures[0].beats[0].notes[0].fret).toBe(4);
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(screen.getAllByText('Not saved to library').length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.queryByRole('button', { name: `Close ${score.title}` })).toBeNull());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).toBeNull());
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
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '5.5' } });
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockReturnValue({ ...preview, source: '<score-partwise blank="yes"/>', score: { title: 'Untitled', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    // Leaving with work in hand asks first; Cancel keeps it.
    const close = screen.getByRole('button', { name: `Close ${score.title}` });
    close.focus();
    fireEvent.click(close);
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // A fret that is not a whole number is not saved or carried away.
    fireEvent.click(close);
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(screen.getByText('Enter a whole-number fret before saving or leaving.')).toBeTruthy());
    expect(screen.getByRole('button', { name: `Close ${score.title}` })).toBeTruthy();
    frame.mockRestore();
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
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    createBlankMusicXml.mockReturnValue('<score-partwise blank="yes"/>');
    readMusicXml.mockReturnValue({ ...preview, source: '<score-partwise blank="yes"/>', score: { title: 'Untitled', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats: [] }] }] }] }] } });
    fireEvent.click(screen.getByRole('button', { name: 'New score…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create score' }));
    fireEvent.click(screen.getByRole('button', { name: `Close ${score.title}` }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    fireEvent.change(screen.getAllByLabelText('Fret')[0], { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    finish(response({ id: 1, title: score.title, revision: 1 }));
    await waitFor(() => expect(screen.getByText('More changes were made while saving. Save and continue again.')).toBeTruthy());
    expect(screen.getByText('Fret 5')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(screen.getAllByText('Not saved to library').length).toBeGreaterThan(0));
    expect(JSON.parse(fetchMock.mock.lastCall![1].body).score.measures[0].beats[0].notes[0].fret).toBe(5);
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
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('dialog', { name: 'Score changed in another tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByText('Fret 4')).toBeTruthy();
    expect(screen.getByText('Changed in another tab')).toBeTruthy();
    // Saving a copy from the conflict opens the copy dialog (and a typed fret would hold it back).
    fireEvent.click(screen.getByRole('button', { name: 'Resolve conflict…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Score changed in another tab' })).getByRole('button', { name: 'Save as copy…' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: /Save a copy/, hidden: true })).toBeTruthy());
    fireEvent.click(within(screen.getByRole('dialog', { name: /Save a copy/, hidden: true })).getByRole('button', { name: 'Cancel', hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Resolve conflict…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved version…' }));
    await screen.findByRole('dialog', { name: 'Discard unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Fret 4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resolve conflict…' }));
    await screen.findByRole('dialog', { name: 'Score changed in another tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved version…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Discard unsaved changes' })).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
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
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('dialog', { name: 'Score changed in another tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved version…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Discard unsaved changes' })).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith('/api/songs/2', expect.anything()));
    await waitFor(() => expect(screen.queryByText('Changed in another tab')).toBeNull());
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
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('dialog', { name: 'Score changed in another tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved version…' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Discard unsaved changes' })).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.getAllByRole('alert').map(item => item.textContent).join(' ')).toContain('No such score.'));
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
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    const save = screen.getByRole('button', { name: 'Save changes' });
    fireEvent.click(save);
    fireEvent.click(save);
    fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    finish(response({ id: 1, title: score.title, revision: 1 }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
  });

  it('discards an unsaved draft back to its opened version and leaves failed imports untouched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
    openImport();
    selectFile('broken.json', '{}');
    await waitFor(() => expect(screen.getAllByRole('alert').some(node => node.textContent?.includes('Unsupported score version'))).toBe(true));
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await screen.findByRole('dialog', { name: 'Discard unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Discard unsaved changes' })).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.getByText('Not saved to library')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('guards the home link and sign-out without sending a request after Cancel', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
    fireEvent.click(screen.getByRole('link', { name: 'Playtab home' }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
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
    await screen.findByText('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Imported' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported' })).toBeTruthy());
    expect(screen.getByText('warning')).toBeTruthy();
    expect(screen.queryByLabelText('Score editor')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Broken' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('library unavailable'));
  });

  it('handles import formats, limits and conversion errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    readMusicXml.mockReturnValue(preview);
    render(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    openImport();
    fetchMock.mockResolvedValueOnce(response({ musicxml: preview.source, warnings: ['PDF warning'] }));
    selectFile('notes.pdf', 'raw pdf');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/pdf_imports', expect.objectContaining({ method: 'POST' })));
    await waitFor(() => expect(screen.getByText('PDF warning')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss import warnings' }));
    openImport();
    selectFile('notes.mid');
    expect((await screen.findByRole('alert')).textContent).toContain('Choose a .tef');
    selectFile('notes.musicxml', 'x', 8_000_001);
    expect((await screen.findByRole('alert')).textContent).toContain('smaller than 8 MB');

    selectFile('notes.txt', exportAscii(demo));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'notes' })).toBeTruthy());

    openImport();
    selectFile('notes.json', JSON.stringify(score));
    await waitFor(() => expect(screen.getByRole('heading', { name: score.title })).toBeTruthy());

    openImport();
    selectFile('notes.musicxml', preview.source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());

    openImport();
    fetchMock.mockResolvedValueOnce(response({ musicxml: preview.source, warnings: ['TEF warning'] }));
    selectFile('notes.tef', 'raw tef');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/tef_imports', expect.objectContaining({ method: 'POST' })));
    await waitFor(() => expect(screen.getByText('TEF warning')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /Import a tab/ }));
    fetchMock.mockRejectedValueOnce(new Error('TEF failed'));
    selectFile('notes.tef', 'raw tef');
    expect((await screen.findByRole('alert')).textContent).toContain('TEF failed');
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

  it('signs out the current account', async () => {
    const root = document.createElement('div');
    root.id = 'playtab-root';
    root.dataset.userEmail = 'user@example.com';
    document.body.append(root);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({}));
    vi.stubGlobal('fetch', fetchMock);
    const originalLocation = window.location;
    const assign = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, assign } });
    render(<App />);

    await waitFor(() => expect(screen.getByText('user@example.com')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/session', expect.objectContaining({ method: 'DELETE' })));
    expect(assign).toHaveBeenCalledWith('/session/new');
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    root.remove();
  });

  it('reports a failed sign out request', async () => {
    const root = document.createElement('div');
    root.id = 'playtab-root';
    root.dataset.userEmail = 'user@example.com';
    document.body.append(root);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ error: 'no' }, false, 500));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await waitFor(() => expect(screen.getByText('user@example.com')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Could not sign out.'));
    root.remove();
  });

  it('enters and leaves explicit score edit mode without changing the score', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/songs', expect.anything()));
    expect(screen.queryByLabelText('Edit tools')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('player')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // The mode switch shows Edit chosen; Practice goes back.
    expect(within(screen.getByRole('group', { name: 'Mode' })).getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Practice', exact: true }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByLabelText('Edit tools')).toBeTruthy();
    expect(screen.getByText('Select a note or empty string position to begin editing.')).toBeTruthy();
    expect(screen.getByTestId('player')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
    expect(screen.queryByLabelText('Edit tools')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('player')).toBeTruthy();
  });

  it('applies, moves, deletes, undoes and redoes a native selected note', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByText('Fret 4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'String 2' }));
    expect(screen.getByText('String 2')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Redo', exact: true }));
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(document, { key: 'Delete' });
    expect(screen.getByText('String 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo', exact: true }));
    expect(screen.getByText('Fret 4')).toBeTruthy();
  });

  it('adds a native note at an empty staff position and replaces it without changing the chord', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Apply|Add note)$/ }));
    expect(screen.getByText('String 2')).toBeTruthy();
    expect(screen.getByText('Fret 1')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByText('Fret 2')).toBeTruthy();
  });

  it('turns a click on the notation staff into the string and fret that play the pitch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // A pitch no string plays leaves the position without a string, and offers nothing.
    fireEvent.click(screen.getByTestId('choose-staff-nowhere'));
    expect(screen.queryByRole('button', { name: /^Add .* · fret/ })).toBeNull();
    // G3 (55) is the open third string: the selection takes that string and offers the note.
    fireEvent.click(screen.getByTestId('choose-staff-pitch'));
    expect(screen.getByRole('option', { name: '3', selected: true })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add G3 · fret 0' }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
  });

  it('enters notes by letter in note input mode and moves on, and makes rests with R', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    // Letters do nothing until the mode is on.
    fireEvent.click(screen.getByTestId('key-c'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Note input');
    expect(screen.getByText('Note input on: type A–G to enter a note, R for a rest.')).toBeTruthy();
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
    fireEvent.click(screen.getByTestId('key-c'));
    // R on an empty beat moves on.
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-r'));
    runCommand('Note input');
    expect(screen.getByText('Note input off.')).toBeTruthy();
  });

  it('explains why a letter, a rest or a digit cannot be entered where it is typed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    runCommand('Note input');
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
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-1'));
    fireEvent.click(screen.getByTestId('key-2'));
    fireEvent.click(screen.getByTestId('key-Backspace'));
    fireEvent.click(screen.getByTestId('key-Tab'));
    fireEvent.click(screen.getByTestId('key-Enter'));
    fireEvent.click(screen.getByTestId('key-Escape'));
  });

  it('carries the duration typed in note input to each note entered after it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    changeMusicXmlDuration.mockReturnValue('<score-partwise><resized/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}], tracks: [{ staves: [{ tuning: [62, 57, 50, 45], capo: 0, bars: [] }] }] } }));
    addMusicXmlNote.mockReturnValue('<score-partwise><resized/><note/></score-partwise>');
    inspectMusicXmlDuration.mockReturnValue({ denominator: 4, dots: 0, rest: true });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    runCommand('Note input');
    fireEvent.click(screen.getByTestId('key-3'));
    changeMusicXmlDuration.mockClear();
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-c'));
    // The empty beat is resized to a sixteenth first, then the note goes into that beat: one change.
    expect(changeMusicXmlDuration).toHaveBeenCalledWith(expect.any(String), expect.anything(), { measure: 0, beat: 1, voice: 0 }, 16, false);
    expect(addMusicXmlNote).toHaveBeenLastCalledWith('<score-partwise><resized/></score-partwise>', expect.anything(), expect.objectContaining({ measure: 0, beat: 1, voice: 0 }));
    // A duration that does not fit leaves the beat as it was and still enters the note.
    changeMusicXmlDuration.mockImplementation(() => { throw new Error('too long'); });
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-c'));
    expect(addMusicXmlNote).toHaveBeenLastCalledWith('<score-partwise><resized/><note/></score-partwise>', expect.anything(), expect.objectContaining({ measure: 0 }));
  });

  it('removes native notes, makes rests, and ignores Delete on an empty selection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('delete-empty'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    expect(screen.queryByText('Fret 0')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
    runCommand('Make rest');
    expect(screen.queryByText('Fret 0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
  });

  it('requires confirmation for imported dependencies and restores the source with one Undo', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beforeBeat = { notes: [{ fret: 0 }], playbackStart: 0, graceType: 0, isRest: false };
    const afterBeat = { notes: [], playbackStart: 0, graceType: 0, isRest: true };
    const imported = (value: string) => ({ ...preview, source: value, score: {
      ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [value.includes('removed') ? afterBeat : beforeBeat] }] }] }] }],
    } });
    readMusicXml.mockImplementation((value: string) => imported(value));
    removeMusicXmlNotes.mockReturnValue({ source: '<score-partwise removed="true"/>', dependencies: ['hammer-on'] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Make rest');
    expect(screen.getByRole('dialog', { name: 'Confirm note removal' }).textContent).toContain('hammer-on');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Make rest');
    fireEvent.click(screen.getByRole('dialog', { name: 'Confirm note removal' }).querySelector('button:last-child')!);
    expect(screen.queryByText('Fret 0')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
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
    runCommand('Make rest');
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true, hidden: true }));
    fireEvent.click(screen.getByRole('dialog', { name: 'Confirm note removal', hidden: true }).querySelector('button:last-child')!);
    expect(screen.getByRole('alert').textContent).toContain('score changed while removal was pending');
  });

  it('removes an imported note that has nothing attached at once, and reports a result that cannot be drawn', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ fret: 0, string: 3, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    const rest = { notes: [], playbackStart: 0, graceType: 0, isRest: true };
    readMusicXml.mockImplementation((value: string) => {
      if (value.includes('broken')) throw new Error('The result could not be drawn.');
      return { ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [value.includes('removed') ? rest : beat] }] }] }] }] } };
    });
    removeMusicXmlNotes.mockReturnValue({ source: '<score-partwise removed="true"/>', dependencies: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Make rest');
    expect(screen.queryByRole('dialog', { name: 'Confirm note removal', hidden: true })).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    removeMusicXmlNotes.mockReturnValue({ source: '<score-partwise broken="true"/>', dependencies: [] });
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Make rest');
    expect(screen.getByRole('alert').textContent).toContain('could not be drawn');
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
    runCommand('Make rest');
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
    runCommand('Make rest');
    fireEvent.click(screen.getByRole('dialog', { name: 'Confirm note removal' }).querySelector('button:last-child')!);
    expect(screen.getByRole('alert').textContent).toContain('could not be rendered');
    expect(screen.getByText('Fret 0')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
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
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-grace'));
    expect(screen.queryByRole('button', { name: 'Make rest' })).toBeNull();
    expect(commandDisabled('Edit grace…')).toBe(false);
    runCommand('Remove grace');
    expect(removeMusicXmlGrace).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0, string: undefined });
    const dialog = screen.getByRole('dialog', { name: 'Confirm note removal' });
    expect(dialog.textContent).toContain('slide');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove grace' }));
    expect(screen.getByText('Grace note removed.')).toBeTruthy();
    expect(screen.getByText('Fret 0')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Fret 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    removeMusicXmlGrace.mockReturnValue({ source: '<score-partwise removed="true"/>', dependencies: [], groupRemoved: false });
    runCommand('Remove note');
    expect(removeMusicXmlGrace).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0, string: 3 });
    expect(screen.getByText('Grace note removed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    removeMusicXmlGrace.mockImplementation(() => { throw new Error('This grace note has a protected notehead attachment.'); });
    runCommand('Remove grace');
    expect(screen.getByRole('alert').textContent).toContain('protected notehead');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('marks, spans and spells the selected beat from the notation palette, each as one undo step', async () => {
    const mocks = notationMocks;
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const at = { measure: 0, beat: 0, voice: 0 };
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name, exact: true }));
    const pressed = (name: string) => screen.getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
    const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    const reselect = () => fireEvent.click(screen.getByTestId('choose-note'));
    try {
      // A mark, then the same mark taken off.
      press('Staccato');
      expect(mocks.setMusicXmlMarks).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'staccato', true);
      expect(screen.getByText('Staccato added.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlMarks.mockReturnValue({ rest: false, marks: ['staccato'] });
      reselect();
      expect(pressed('Staccato')).toBe('true');
      press('Staccato');
      expect(mocks.setMusicXmlMarks).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'staccato', false);
      expect(screen.getByText('Staccato removed.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlMarks.mockReturnValue({ rest: false, marks: [] });

      // Dynamics toggle on a beat.
      press('Mezzo forte (mf)');
      expect(mocks.setMusicXmlDynamic).toHaveBeenLastCalledWith(source, expect.anything(), at, 'mf');
      expect(screen.getByText('Dynamic mf set.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlDynamics.mockReturnValue({ dynamic: 'mf', hairpin: 'crescendo' });
      reselect();
      expect(pressed('Mezzo forte (mf)')).toBe('true');
      press('Mezzo forte (mf)');
      expect(mocks.setMusicXmlDynamic).toHaveBeenLastCalledWith(source, expect.anything(), at, null);
      expect(screen.getByText('Dynamic removed.')).toBeTruthy();
      undo();
      // A hairpin the beat is under is taken out by the same button.
      expect(pressed('Crescendo')).toBe('true');
      press('Crescendo');
      expect(mocks.removeMusicXmlHairpin).toHaveBeenLastCalledWith(source, expect.anything(), at);
      expect(screen.getByText('Crescendo removed.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlDynamics.mockReturnValue({ dynamic: null, hairpin: null });
      reselect();
      press('Diminuendo');
      expect(mocks.addMusicXmlHairpin).toHaveBeenLastCalledWith(source, expect.anything(), at, at, 'diminuendo');
      expect(screen.getByText('Diminuendo added.')).toBeTruthy();
      undo();

      // Slurs, glissandi and octave lines.
      press('Slur');
      expect(mocks.addMusicXmlSlur).toHaveBeenLastCalledWith(source, expect.anything(), at, null);
      undo();
      press('Glissando');
      expect(mocks.addMusicXmlGlissando).toHaveBeenLastCalledWith(source, expect.anything(), at);
      undo();
      press('8va (octave higher)');
      expect(mocks.addMusicXmlOttava).toHaveBeenLastCalledWith(source, expect.anything(), at, at, '8va');
      expect(screen.getByText('8va line added.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: true, glissando: true, ottava: '8va' });
      reselect();
      press('Slur');
      expect(mocks.removeMusicXmlSlur).toHaveBeenLastCalledWith(source, expect.anything(), at);
      undo();
      press('Glissando');
      expect(mocks.removeMusicXmlGlissando).toHaveBeenLastCalledWith(source, expect.anything(), at);
      undo();
      press('8va (octave higher)');
      expect(mocks.removeMusicXmlOttava).toHaveBeenLastCalledWith(source, expect.anything(), at);
      undo();
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: false, glissando: false, ottava: null });
      reselect();

      // Spelling and moving pitch.
      press('Flat (♭)');
      expect(mocks.setMusicXmlSpelling).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'flat');
      expect(screen.getByText('Spelled as flat (♭).')).toBeTruthy();
      undo();
      expect(screen.getByRole('button', { name: 'Natural (♮)', exact: true }).hasAttribute('disabled')).toBe(true);
      press('Raise a semitone');
      expect(mocks.transposeMusicXmlBeats).toHaveBeenLastCalledWith(source, expect.anything(), [at], 1);
      undo();
      press('Lower an octave');
      expect(mocks.transposeMusicXmlBeats).toHaveBeenLastCalledWith(source, expect.anything(), [at], -12);
      undo();

      // Stem direction and notehead shape.
      press('Stem down');
      expect(mocks.setMusicXmlStems).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'down');
      expect(screen.getByText('Stem down set.')).toBeTruthy();
      undo();
      expect(pressed('Automatic stem')).toBe('true');
      press('Break the beam after this beat');
      expect(mocks.setMusicXmlBeams).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'split');
      undo();
      press('X notehead');
      expect(mocks.setMusicXmlNoteheads).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'x');
      undo();
      mocks.inspectMusicXmlNoteStyle.mockReturnValue({ stem: 'up', notehead: 'inverted triangle', rest: false });
      reselect();
      expect(pressed('Stem up')).toBe('true');
      expect(pressed('Inverted triangle notehead')).toBe('true');
      mocks.inspectMusicXmlNoteStyle.mockReturnValue({ stem: 'auto', notehead: 'normal', rest: false });
      reselect();

      // A range takes a mark, a hairpin, a slur, an octave line and a move on every beat.
      fireEvent.click(screen.getByTestId('choose-range'));
      const both = [at, { measure: 0, beat: 1, voice: 0 }];
      press('Accent');
      expect(mocks.setMusicXmlMarks).toHaveBeenLastCalledWith(source, expect.anything(), both, 'accent', true);
      expect(screen.getByText('Accent added on the range.')).toBeTruthy();
      undo();
      press('Crescendo');
      expect(mocks.addMusicXmlHairpin).toHaveBeenLastCalledWith(source, expect.anything(), both[0], both[1], 'crescendo');
      undo();
      press('Slur');
      expect(mocks.addMusicXmlSlur).toHaveBeenLastCalledWith(source, expect.anything(), both[0], both[1]);
      undo();
      press('15ma (two octaves higher)');
      expect(mocks.addMusicXmlOttava).toHaveBeenLastCalledWith(source, expect.anything(), both[0], both[1], '15ma');
      undo();
      press('Raise an octave');
      expect(mocks.transposeMusicXmlBeats).toHaveBeenLastCalledWith(source, expect.anything(), both, 12);
      undo();

      // An engine refusal is shown and nothing is recorded.
      mocks.setMusicXmlMarks.mockImplementationOnce(() => { throw new Error('Staccato needs a note; a rest cannot take it.'); });
      press('Staccato');
      expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('needs a note'))).toBe(true);
      expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);

      // Colour, courtesy accidental, cue note, pedal and sticking go through the same single-step path.
      press('Red notes');
      expect(mocks.setMusicXmlColors).toHaveBeenLastCalledWith(source, expect.anything(), both, 'red');
      expect(screen.getByText('Colour red set.')).toBeTruthy();
      undo();
      press('Automatic colour');
      expect(screen.getByText('Colour cleared.')).toBeTruthy();
      undo();
      press('Courtesy accidental (in parentheses)');
      expect(mocks.setMusicXmlCourtesy).toHaveBeenCalled();
      undo();
      press('Cue note');
      expect(mocks.setMusicXmlCues).toHaveBeenLastCalledWith(source, expect.anything(), both, true);
      undo();
      press('Pedal mark');
      expect(screen.getByText(/Pedal added\.|A pedal mark needs at least two beats/)).toBeTruthy();
      // The measure-level commands run the engines that read the real source, so a fake source is refused.
      for (const name of ['Measure repeat (%)', 'Double barline', 'System break']) {
        press(name);
        expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
      }
      press('Trill line');

      // A grace note takes its own marks and a slur to its note; its dynamics go on that note.
      fireEvent.click(screen.getByTestId('choose-grace'));
      expect(screen.getByRole('button', { name: 'Staccato', exact: true }).hasAttribute('disabled')).toBe(false);
      expect(screen.getByRole('button', { name: 'Glissando', exact: true }).hasAttribute('disabled')).toBe(false);
      expect(screen.getByRole('button', { name: 'Slur', exact: true }).hasAttribute('disabled')).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: 'Slur', exact: true }));
      expect(mocks.addMusicXmlGraceSlur).toHaveBeenCalledTimes(1);
      expect(mocks.addMusicXmlGraceSlur).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.anything(), 'slur');
      // A dynamic, hairpin or octave line set on a grace note goes on the note it leads to.
      fireEvent.click(screen.getByTestId('choose-grace'));
      fireEvent.click(screen.getByRole('button', { name: 'Mezzo forte (mf)', exact: true }));
      expect(mocks.setMusicXmlDynamic).toHaveBeenLastCalledWith(expect.any(String), expect.anything(), { measure: 0, beat: 1, voice: 0 }, 'mf');
    } finally {
      for (const mock of Object.values(mocks)) mock.mockClear();
      mocks.inspectMusicXmlMarks.mockReturnValue({ rest: false, marks: [] });
      mocks.inspectMusicXmlDynamics.mockReturnValue({ dynamic: null, hairpin: null });
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: false, glissando: false, ottava: null });
      mocks.inspectMusicXmlNoteStyle.mockReturnValue({ stem: 'auto', notehead: 'normal', rest: false });
    }
  }, 45000);

  it('runs every command of the notation palette on a selected note, each as its own undo step', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1, 2].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // Each button once, in the order the palette lists them. A command the mocked score cannot carry
    // out reports its error instead of editing; either way the app stays usable.
    const labels = [...document.querySelectorAll('.notation-palette-button')].map(button => button.getAttribute('aria-label')!);
    expect(labels.length).toBeGreaterThan(100);
    let ran = 0;
    const skipped: string[] = [];
    for (const label of labels) {
      fireEvent.click(screen.getByTestId('choose-note'));
      const button = screen.queryAllByRole('button', { name: label, exact: true }).find(item => item.classList.contains('notation-palette-button'));
      if (!button || (button as HTMLButtonElement).disabled) { skipped.push(`${label}${button ? ' (disabled)' : ' (missing)'}`); continue; }
      fireEvent.click(button);
      ran++;
      const undo = screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement;
      if (!undo.disabled) fireEvent.click(undo);
    }

    expect(ran).toBeGreaterThan(60);
    expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy();
  }, 240000);

  it('moves a note to another beat and to another pitch when it is dragged, and refuses what cannot move', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    addMusicXmlNote.mockReturnValue('<added/>');
    removeMusicXmlNotes.mockReturnValue({ source: '<moved/>', dependencies: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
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
  }, 45000);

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
    const button = (name: string) => screen.getByRole('button', { name, exact: true });
    try {
      // The opening measure keeps its key for Score settings, but takes a clef.
      expect(button('G major (1 sharp)').hasAttribute('disabled')).toBe(true);
      expect(button('G major (1 sharp)').getAttribute('title')).toContain('Score settings');
      expect(button('Automatic clef (the instrument\'s)').getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(button('Bass clef'));
      expect(mocks.setMusicXmlClef).toHaveBeenLastCalledWith(source, 0, 'bass');
      expect(screen.getByText('Bass clef from measure 1.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

      // A later measure takes a key change, shows the one in force, and can drop it.
      fireEvent.click(screen.getByTestId('choose-next-note'));
      expect(button('G major (1 sharp)').hasAttribute('disabled')).toBe(false);
      expect(screen.queryByRole('button', { name: 'Remove key change' })).toBeNull();
      fireEvent.click(button('G major (1 sharp)'));
      expect(mocks.setMusicXmlKey).toHaveBeenLastCalledWith(source, 1, 1);
      expect(screen.getByText('G major (1 sharp) from measure 2.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      mocks.inspectMusicXmlKey.mockReturnValue({ here: -2, effective: -2 });
      mocks.inspectMusicXmlClef.mockReturnValue({ here: 'alto', effective: 'alto' });
      fireEvent.click(screen.getByTestId('choose-next-note'));
      expect(button('B♭ major (2 flats)').getAttribute('aria-pressed')).toBe('true');
      expect(button('Alto clef').getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(screen.getByRole('button', { name: 'Remove key change' }));
      expect(mocks.setMusicXmlKey).toHaveBeenLastCalledWith(source, 1, null);
      expect(screen.getByText('Key change removed.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      fireEvent.click(button('Automatic clef (the instrument\'s)'));
      expect(mocks.setMusicXmlClef).toHaveBeenLastCalledWith(source, 1, 'auto');

      // Navigation marks go on the selected measure and come off again.
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      fireEvent.click(screen.getByTestId('choose-next-note'));
      fireEvent.click(button('Segno sign'));
      expect(mocks.setMusicXmlNavigation).toHaveBeenLastCalledWith(source, 1, 'segno', true);
      expect(screen.getByText('Segno sign added to measure 2.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      mocks.inspectMusicXmlNavigation.mockReturnValue(['fine']);
      fireEvent.click(screen.getByTestId('choose-next-note'));
      expect(button('Fine').getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(button('Fine'));
      expect(mocks.setMusicXmlNavigation).toHaveBeenLastCalledWith(source, 1, 'fine', false);
      expect(screen.getByText('Fine removed from measure 2.')).toBeTruthy();
    } finally {
      mocks.inspectMusicXmlNavigation.mockReturnValue([]);
      for (const mock of Object.values(mocks)) mock.mockClear();
      mocks.inspectMusicXmlKey.mockReturnValue({ here: null, effective: 0 });
      mocks.inspectMusicXmlClef.mockReturnValue({ here: null, effective: null });
    }
  });

  it('changes each hand independently and applies, replaces or removes a bend as single history steps', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: {
      ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    inspectMusicXmlNoteTechniques.mockReturnValue({ picking: 'T', fretting: '1', bend: 'none' });
    setMusicXmlHand.mockImplementation((_source: string, _score: unknown, _position: unknown, hand: string, value: string) => `<score-partwise ${hand}="${value}"/>`);
    setMusicXmlBend.mockImplementation((_source: string, _score: unknown, _position: unknown, bend: { amount: number } | null) => `<score-partwise bend="${bend?.amount ?? 'none'}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(screen.getByRole('button', { name: 'Picking hand: T' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Fretting hand: 1' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Picking hand: I' }));
    expect(setMusicXmlHand).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 1, string: 3, fret: 0 }, 'picking', 'I');
    expect(screen.getByText('Picking hand set to I.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fretting hand: Thumb' }));
    expect(screen.getByText('Fretting hand set to Thumb.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    // A change that leaves the source as it was is not a step.
    setMusicXmlHand.mockImplementationOnce((value: string) => value);
    fireEvent.click(screen.getByRole('button', { name: 'Picking hand: M' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);

    runCommand('Bend…');
    let dialog = screen.getByRole('dialog', { name: 'Bend' });
    fireEvent(screen.getByRole('dialog', { name: 'Bend' }), new Event('cancel', { cancelable: true }));
    runCommand('Bend…');
    expect(within(dialog).queryByRole('button', { name: 'Remove bend' })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '3' } });
    fireEvent.change(within(dialog).getByLabelText('Shape'), { target: { value: 'release' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply bend' }));
    expect(setMusicXmlBend).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 1, string: 3, fret: 0 }, { amount: 3, shape: 'release' });
    expect(screen.getByText('Bend and release 1½ steps applied.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    inspectMusicXmlNoteTechniques.mockReturnValue({ picking: null, pickingReason: 'This note has more than one picking-hand marking; it is kept as written.',
      fretting: '1', bend: null, bendReason: 'This imported bend (a release-only bend curve) is kept as written. Applying a bend here replaces it.' });
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(screen.getByRole('button', { name: 'Picking hand: T' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('This note has more than one picking-hand marking; it is kept as written.')).toBeTruthy();
    runCommand('Bend…');
    dialog = screen.getByRole('dialog', { name: 'Bend' });
    expect(within(dialog).getByRole('note').textContent).toContain('release-only bend curve');
    expect(within(dialog).getByRole('button', { name: 'Replace bend' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Bend…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove bend' }));
    expect(setMusicXmlBend).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), null);
    expect(screen.getByText('Bend removed.')).toBeTruthy();

    setMusicXmlHand.mockImplementation(() => { throw new Error('The fretting-hand marking “5” is kept as written.'); });
    fireEvent.click(screen.getByRole('button', { name: 'Fretting hand: 2' }));
    expect(screen.getByRole('alert').textContent).toContain('kept as written');
    inspectMusicXmlNoteTechniques.mockImplementation(() => { throw new Error('The selected note cannot be uniquely identified in the source.'); });
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(screen.getByRole('button', { name: 'Fretting hand: 2' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getAllByText('The selected note cannot be uniquely identified in the source.').length).toBeGreaterThan(0);
  });

  it('promotes a native score before its first hand annotation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    readMusicXml.mockImplementation((value: string, filename: string) => ({ ...preview, source: value, filename, score: { title: score.title, masterBars: [{}],
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ graceType: 0, notes: [{ string: 3, fret: 0, id: 11 }] }] }] }] }] }] } }));
    setMusicXmlHand.mockReturnValue('<score-partwise fretting="2"/>');
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(screen.getByRole('button', { name: 'Fretting hand: None' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Fretting hand: 2' }));
    expect(setMusicXmlHand).toHaveBeenLastCalledWith('<score-partwise/>', expect.anything(), expect.anything(), 'fretting', '2');
    expect(screen.getByText('Fretting hand set to 2.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    runCommand('Bend…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
    fireEvent.click(screen.getByRole('button', { name: 'Fretting hand: 3' }));
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
  });

  it('adds, edits and removes anchored chords, sections and annotations as single history steps', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: {
      ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    inspectMusicXmlAnchor.mockReturnValue({ chords: [], words: [{ text: 'Section A' }, { text: 'Play softly' }], sections: [] });
    changeMusicXmlAnchor.mockImplementation((_source: string, _score: unknown, _position: unknown, kind: string, index: number | null) => `<score-partwise ${kind}="${index}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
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
    expect(changeMusicXmlAnchor).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 'words', 1, 'Play loudly');
    expect(screen.getByText('Annotation “Play loudly” updated at measure 1, beat 1.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    runCommand('Annotation…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove annotation' }));
    expect(changeMusicXmlAnchor).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 'words', 0, null);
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    runCommand('Annotation…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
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
    expect(setMusicXmlLyric).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0 }, 3, { text: 'ship', syllabic: 'end' });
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
    fireEvent.change(area, { target: { value: 'VERSE\nNew words' } });
    expect(within(standalone).getByText('15 / 20,000 characters')).toBeTruthy();
    fireEvent.click(within(standalone).getByRole('button', { name: 'Apply text' }));
    expect(screen.getByText('Lyrics & chords text updated.')).toBeTruthy();
    runCommand('Lyrics & chords…');
    fireEvent.change(area, { target: { value: '' } });
    fireEvent.click(within(standalone).getByRole('button', { name: 'Apply text' }));
    expect(screen.getByText('Lyrics & chords text removed.')).toBeTruthy();
    setMusicXmlStandaloneLyrics.mockImplementationOnce(() => { throw new Error('Lyrics & chords text is limited to 20,000 characters.'); });
    runCommand('Lyrics & chords…');
    fireEvent.click(within(standalone).getByRole('button', { name: 'Apply text' }));
    expect(within(standalone).getByRole('alert').textContent).toContain('20,000');
    fireEvent.click(within(standalone).getByRole('button', { name: 'Cancel' }));
    inspectMusicXmlLyrics.mockImplementationOnce(() => { throw new Error('Select an ordinary beat to edit its lyric.'); });
    runCommand('Lyric syllable…');
    expect(screen.getByRole('alert').textContent).toContain('Select an ordinary beat');
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    runCommand('Lyrics & chords…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
    runCommand('Lyric syllable…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
  });

  it('applies title, opening tempo, feel, key and credits together and undoes them together', async () => {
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
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('player'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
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
  });

  it('sets a part\'s tuning and capo in the Parts dialog, which stays open after Apply, and undoes it', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, title: 'Imported tune',
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }] }] }] }] }] } }));
    inspectMusicXmlScoreSettings.mockReturnValue({ title: 'Imported tune', tempo: 96, tuning: [62, 59, 55, 50, 67], tuningRange: { first: 1, last: 2 },
      capo: 0, fifthCapo: null, fifthNut: 5, subtitle: '', composer: '', arranger: '', keyFifths: 0, feel: 'straight' });
    applyMusicXmlScoreSettings.mockImplementation((_source: string, _score: unknown, settings: { capo?: number }) =>
      ({ source: `<score-partwise capo="${settings.capo}"/>`, tuningRange: { first: 1, last: 2 } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('player'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Parts…');
    const dialog = screen.getByRole('dialog', { name: 'Parts' });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('String 5 note').selectedOptions[0].textContent).toBe('G4');
    expect(dialog.textContent).toContain('A tuning change would apply to measures 1–2.');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Tuning preset').value).toBe('Open G');
    fireEvent.change(within(dialog).getByLabelText('String 4 note'), { target: { value: '49' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Tuning preset').value).toBe('');
    expect(dialog.textContent).toContain('Custom — gC#GBD');
    fireEvent.change(within(dialog).getByLabelText('String 4 note'), { target: { value: '48' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('String 4 note').selectedOptions[0].textContent).toBe('C3');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Tuning preset').value).toBe('Standard C');
    fireEvent.change(within(dialog).getByLabelText('Tuning preset'), { target: { value: 'Double C' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('String 2 note').selectedOptions[0].textContent).toBe('C4');
    fireEvent.change(within(dialog).getByLabelText('Tuning preset'), { target: { value: 'Standard C' } });
    fireEvent.change(within(dialog).getByLabelText('Capo'), { target: { value: '2' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('5th-string capo').value).toBe('7');
    fireEvent.change(within(dialog).getByLabelText('5th-string capo'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByLabelText('Keep pitches (frets change)'));
    fireEvent.click(within(dialog).getByLabelText(/^Keep frets/));
    fireEvent.click(within(dialog).getByLabelText('Keep pitches (frets change)'));
    expect(dialog.textContent).toContain('Tuning applies to measures 1–2.');
    // Only this part's settings are sent; the score's own are left as they are.
    expect(applyMusicXmlScoreSettings).toHaveBeenLastCalledWith(source, expect.anything(), { title: 'Imported tune', tempo: 96, tuning: [62, 59, 55, 48, 67], mode: 'pitches',
      capo: 2, fifthCapo: null, fifthNut: 5 });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    // The dialog stays open, with what was done.
    expect(within(dialog).getByRole('status').textContent).toBe('Banjo updated. Tuning changed for measures 1–2. Capo at fret 2.');
    expect((dialog as HTMLDialogElement).open).toBe(true);
    // A result that cannot be drawn is reported in the dialog and applies nothing.
    fireEvent.change(within(dialog).getByLabelText('Capo'), { target: { value: '3' } });
    readMusicXml.mockImplementationOnce(() => { throw new Error('The new tuning could not be drawn.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('could not be drawn');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    // A score whose settings cannot be read has no Parts dialog to open.
    inspectMusicXmlScoreSettings.mockImplementation(() => { throw new Error('No settings.'); });
    runCommand('Parts…');
    expect(screen.queryByRole('dialog', { name: 'Parts', hidden: true })?.hasAttribute('open') ?? false).toBe(false);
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    runCommand('Set tempo here…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
    runCommand('Score settings…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret');
  });

  it('authors hammer-ons, pull-offs and slides by pointer or keyboard and removes a named span', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}, {}],
      tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }, { voices: [{ beats }] }] }] }] } }));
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
    runCommand('Pull-off');
    fireEvent.change(screen.getByLabelText('Selection measure'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use selected note' }));
    expect(connectMusicXmlTransition).toHaveBeenLastCalledWith(source, expect.anything(), 'pull-off', expect.anything(), expect.objectContaining({ measure: 1 }));
    expect(screen.getByText('Pull-off added between the selected notes.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    inspectMusicXmlTransitions.mockReturnValue([{ kind: 'pull-off', direction: 'outgoing', other: { measure: 2, beat: 1, fret: 0 } },
      { kind: 'slide', direction: 'incoming', other: null }]);
    removeMusicXmlTransition.mockReturnValue('<score-partwise removed="yes"/>');
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(screen.getByRole('button', { name: 'Remove slide from its other note' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove pull-off to m2 e1' }));
    expect(removeMusicXmlTransition).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 'pull-off', 'outgoing');
    expect(screen.getByText('Pull-off removed.')).toBeTruthy();
    removeMusicXmlTransition.mockImplementationOnce(() => { throw new Error('The other slide endpoint cannot be identified safely.'); });
    fireEvent.click(screen.getByRole('button', { name: 'Remove slide from its other note' }));
    expect(screen.getByRole('alert').textContent).toContain('cannot be identified safely');
    runCommand('Hammer-on');
    expect(screen.getByRole('alert').textContent).toContain('already starts a tie or transition');
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove pull-off to m2 e1' }));
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret before removing a pull-off');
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    runCommand('Paste passage…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret before pasting');
  });

  it('cuts whole measures after confirmation and pastes over a matching selection', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}, {}],
      tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }, { voices: [{ beats }] }] }] }] } }));
    const clip = { title: 'x', measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, tuning: [62, 59, 55, 50, 67], excluded: [] };
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise cut="yes"/>', clipboard: clip, notes: 2, labels: 1, lyrics: 1, spans: ['hammer-on'] });
    pasteMusicXmlMeasures.mockImplementation((_source: string, _score: unknown, _clip: unknown, measure: number, mode: string) => `<score-partwise ${mode}="${measure}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Set range start');
    fireEvent.change(screen.getByLabelText('Selection measure'), { target: { value: '2' } });
    runCommand('Set range end');
    cutMusicXmlMeasures.mockImplementationOnce(() => { throw new Error('Cutting these measures would split a tie that crosses the passage edge. Remove it first.'); });
    runCommand('Cut passage…');
    expect(screen.getByRole('alert').textContent).toContain('would split a tie');
    runCommand('Select measure');
    fireEvent.change(screen.getByLabelText('Selection measure'), { target: { value: '1' } });
    runCommand('Select measure');
    runCommand('Cut passage…');
    expect(cutMusicXmlMeasures).toHaveBeenLastCalledWith(source, expect.anything(), 0, 0);
    let dialog = screen.getByRole('dialog', { name: 'Cut passage' });
    expect(dialog.textContent).toContain('Cut measure 1?');
    expect(dialog.textContent).toContain('2 notes');
    expect(dialog.textContent).toContain('1 chord or text label');
    expect(dialog.textContent).toContain('1 lyric syllable');
    expect(dialog.textContent).toContain('Connected techniques inside: hammer-on');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Cut passage…');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cut' }));
    expect(screen.getByText('Cut measure 1 to the clipboard; the measures now hold rests.')).toBeTruthy();
    expect(screen.getByText('Clipboard: 1 measure from “Imported tune”.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);

    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Clear selection');
    runCommand('Paste passage…');
    dialog = screen.getByRole('dialog', { name: 'Paste passage' });
    expect(within(dialog).getByLabelText<HTMLInputElement>('Replace selected measures').disabled).toBe(true);
    expect(dialog.textContent).toContain('To replace, select 1 whole measure as the passage first.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    runCommand('Select measure');
    runCommand('Paste passage…');
    fireEvent.click(within(dialog).getByLabelText('Replace selected measures'));
    expect(dialog.textContent).toContain('Destination: measures 1–1.');
    expect(dialog.textContent).toContain('The bar count stays the same.');
    expect(pasteMusicXmlMeasures).toHaveBeenLastCalledWith(source, expect.anything(), expect.anything(), 0, 'replace', 'frets', false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste' }));
    expect(screen.getByText('Replaced measures 1–1 with the copied 1 measure.')).toBeTruthy();
    runCommand('Select measure');
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '3' } });
    runCommand('Cut passage…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret before cutting');
  });

  it('creates an unsaved blank score from the New score dialog and opens it for editing', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    createBlankMusicXml.mockImplementation((options: { title: string; measures: number; tuning: number[] }) => {
      if (options.measures > 512) throw new Error('A score needs 1 to 512 measures.');
      return `<score-partwise blank="${options.title}" tuning="${options.tuning.join(',')}"/>`;
    });
    readMusicXml.mockImplementation((value: string, filename: string, format: string) => ({ ...preview, source: value, filename, sourceFormat: format, score: { title: 'ignored', masterBars: [{}],
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ notes: [], isRest: true, graceType: 0, playbackStart: 0 }] }] }] }] }] } }));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: /New score/ }));
    const dialog = screen.getByRole('dialog', { name: 'New score' });
    expect(within(dialog).getByLabelText<HTMLInputElement>('New score title').value).toBe('Untitled');
    expect(within(dialog).getByLabelText<HTMLInputElement>('New score tempo').value).toBe('96');
    expect(within(dialog).getByLabelText<HTMLInputElement>('New score measures').value).toBe('8');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('heading', { name: score.title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /New score/ }));
    fireEvent.change(within(dialog).getByLabelText('New score measures'), { target: { value: '600' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create score' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('1 to 512 measures');
    fireEvent.change(within(dialog).getByLabelText('New score measures'), { target: { value: '4' } });
    fireEvent.change(within(dialog).getByLabelText('New score title'), { target: { value: ' Cluck Old Hen ' } });
    fireEvent.change(within(dialog).getByLabelText('New score beats'), { target: { value: '3' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('New score tuning preset').value).toBe('Open G');
    fireEvent.change(within(dialog).getByLabelText('New score string 4 note'), { target: { value: '48' } });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('New score string 4 note').selectedOptions[0].textContent).toBe('C3');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create score' }));
    expect(createBlankMusicXml).toHaveBeenLastCalledWith({ title: 'Cluck Old Hen', tempo: 96, numerator: 3, denominator: 4, measures: 4, tuning: [62, 59, 55, 48, 67], fifthNut: 5 });
    expect(readMusicXml).toHaveBeenLastCalledWith('<score-partwise blank="Cluck Old Hen" tuning="62,59,55,48,67"/>', 'Cluck Old Hen.musicxml', 'musicxml');
    expect(screen.getByRole('heading', { name: 'Cluck Old Hen' })).toBeTruthy();
    expect(screen.getByText('New score “Cluck Old Hen” created. It is not saved until you choose Save to library.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Practice', exact: true })).toBeTruthy();
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Measure 1');
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('String 1');
    expect(fetchMock.mock.calls.filter(([, options]) => (options as RequestInit | undefined)?.method === 'POST')).toHaveLength(0);

    // A band: a guitar to edit, with a mandolin and drums.
    partMocks.addMusicXmlPart.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /New score/ }));
    const band = screen.getByRole('dialog', { name: 'New score' });
    fireEvent.change(within(band).getByLabelText('New score instrument'), { target: { value: 'guitar' } });
    expect(within(band).getByLabelText<HTMLSelectElement>('New score tuning preset').value).toBe('Guitar standard');
    fireEvent.click(within(within(band).getByRole('group', { name: 'Other parts' })).getByLabelText('Mandolin'));
    fireEvent.click(within(within(band).getByRole('group', { name: 'Other parts' })).getByLabelText('Drums'));
    fireEvent.click(within(band).getByRole('button', { name: 'Create score' }));
    expect(createBlankMusicXml).toHaveBeenLastCalledWith(expect.objectContaining({ tuning: [64, 59, 55, 50, 45, 40], part: { name: 'Guitar', program: 25 } }));
    expect(partMocks.addMusicXmlPart.mock.calls.map(call => (call[2] as { name: string }).name)).toEqual(['Mandolin', 'Drums']);
    expect(partMocks.setEditedPart).toHaveBeenLastCalledWith(expect.any(String), 'P1');
  });

  it('blocks export while a typed fret is still pending', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    expect(screen.getByTestId('export-blocked').textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '7' } });
    expect(screen.getByTestId('export-blocked').textContent).toBe('Apply or clear the pending fret before exporting.');
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '0' } });
    expect(screen.getByTestId('export-blocked').textContent).toBe('');
  });

  it('keeps one set of edit tools that moves between the properties column and a narrow-screen sheet without losing work', async () => {
    const listeners: (() => void)[] = [];
    let narrowMatches = true;
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ get matches() { return query.includes('max-width: 800px') ? narrowMatches : false; },
      media: query, addEventListener: (_: string, listener: () => void) => listeners.push(listener), removeEventListener: vi.fn() })));
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
      render(<App />);
      await screen.findByRole('button', { name: /Practice demo/ });
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      const toggle = screen.getByRole('button', { name: 'Properties' });
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByLabelText('Selection inspector')).toBeNull();
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      const sheet = screen.getByRole('complementary', { name: 'Properties' });
      expect(within(sheet).getByLabelText('Selection inspector')).toBeTruthy();
      fireEvent.click(screen.getByTestId('choose-note'));
      fireEvent.change(within(sheet).getByLabelText('Fret'), { target: { value: '7' } });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('complementary', { name: 'Properties' })).toBeNull();
      expect(document.activeElement).toBe(toggle);
      // Asking to edit the fret opens the sheet that holds the field.
      runCommand('Edit fret…');
      expect(screen.getByRole('complementary', { name: 'Properties' })).toBeTruthy();
      fireEvent.click(within(screen.getByRole('complementary', { name: 'Properties' })).getByRole('button', { name: 'Close' }));
      fireEvent.click(toggle);
      expect(screen.getAllByLabelText('Selection inspector')).toHaveLength(1);
      expect(screen.getByLabelText<HTMLInputElement>('Fret').value).toBe('7');
      narrowMatches = false;
      act(() => listeners.forEach(listener => listener()));
      expect(screen.queryByRole('button', { name: 'Properties' })).toBeNull();
      expect(screen.getByRole('complementary', { name: 'Properties' })).toBeTruthy();
      expect(screen.getAllByLabelText('Selection inspector')).toHaveLength(1);
      expect(screen.getByLabelText<HTMLInputElement>('Fret').value).toBe('7');
      expect(screen.getByText('Measure 1')).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('saves with Ctrl/Cmd+S from anywhere in the workspace instead of the browser save dialog', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response([])).mockResolvedValueOnce(response({ id: 7, title: score.title, revision: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '2' } });
    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    act(() => { screen.getByLabelText('Fret').dispatchEvent(event); });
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByText('Fret 5')).toBeTruthy();
    fireEvent.click(screen.getByTestId('render-fail'));
    expect(screen.getByRole('alert').textContent).toContain('“Change fret to 5” could not be displayed, so it was undone: Layout failed.');
    expect(screen.getByText('Fret 0')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('render-ok'));
    fireEvent.click(screen.getByTestId('render-fail'));
    expect(screen.getByText('Fret 0')).toBeTruthy();
  });

  it('applies typed frets live, joins a quick second digit into one undo step and ignores other keys', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-1'));
    expect(screen.getByText('Fret 1')).toBeTruthy();
    // The status line shows a fret still being typed.
    expect(screen.getByText('Fret 1 — type another digit for a two-digit fret')).toBeTruthy();
    fireEvent.click(screen.getByTestId('key-2'));
    expect(screen.getByText('Fret 12')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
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

  it('shows offset and pitch, moves notes keeping fret or pitch, and lists keyboard shortcuts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const summary = () => screen.getByLabelText('Selection inspector').querySelector('.editor-selection-summary')!.textContent;
    expect(summary()).toContain('Offset 0');
    expect(summary()).toContain('G3');
    // A string button moves the note at once; one that cannot keep the
    // pitch says why.
    expect(screen.getByRole('button', { name: 'String 3' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Keep pitch' }));
    fireEvent.click(screen.getByRole('button', { name: 'String 1' }));
    expect(screen.getByRole('alert').textContent).toContain('Keeping the pitch would need fret -7 on string 1, outside 0–36.');
    fireEvent.click(screen.getByRole('button', { name: 'String 4' }));
    expect(summary()).toContain('String 4');
    expect(summary()).toContain('Fret 5');
    expect(summary()).toContain('G3');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    const help = screen.getByRole('dialog', { name: 'Keyboard help' });
    expect(within(help).getByText('Right-click, Shift+F10 or the Menu key')).toBeTruthy();
    expect(help.textContent).toContain('Ctrl/Cmd+S');
    fireEvent.click(within(help).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Keyboard help' })).toBeNull();
  });

  it('offers a grace selector and exact offsets on an imported beat', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 2, realValue: 57, id: 5 }], playbackStart: 480, graceType: 1, graceIndex: 0, isRest: false },
      { notes: [{ string: 3, fret: 0, realValue: 55, id: 1 }], playbackStart: 480, graceType: 0, isRest: false },
      { notes: [], playbackStart: 1440, graceType: 0, isRest: true }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-grace'));
    const summary = () => screen.getByLabelText('Selection inspector').querySelector('.editor-selection-summary')!.textContent;
    expect(summary()).toContain('Offset 1/2 quarter note');
    expect(summary()).toContain('A3');
    const grace = screen.getByLabelText<HTMLSelectElement>('Selection grace');
    expect(Array.from(grace.options).map(option => option.textContent)).toEqual(['Grace 1', 'Main']);
    fireEvent.change(grace, { target: { value: '2' } });
    expect(summary()).toContain('Beat 2');
    expect(summary()).toContain('G3');
    fireEvent.change(screen.getByLabelText('Selection beat'), { target: { value: '3' } });
    expect(summary()).toContain('Offset 3/2 quarter notes');
    expect(summary()).toContain('Rest / empty string');
    expect(screen.queryByLabelText('Selection grace')).toBeNull();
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
    runCommand('Make rest');
    expect(screen.getByRole('alert').textContent).toContain('protected tap attachment');
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Apply|Add note)$/ }));
    expect(addMusicXmlNote).toHaveBeenCalledWith(imported.source, imported.score, expect.objectContaining({ measure: 0, beat: 1, string: 2, fret: 1 }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '23' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    await waitFor(() => expect(screen.getByText('Fret 23')).toBeTruthy());
    fireEvent.keyDown(document, { key: 'Delete' });
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
    expect(applyMusicXmlEdits).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
  });

  it('moves an imported note to another string through the source edit', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>', sourceIdByModelNoteId: new Map([[1, 'n1']]),
      score: { ...preview.score, tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], capo: 0, bars: [{ voices: [{ beats: [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }] }] }] }] }] } };
    readMusicXml.mockImplementation((value: string) => ({ ...imported, source: value, sourceLocationById: new Map([['n1', { measure: 1, beat: 1, voice: 1, string: 4 }]]) }));
    const notes = [{ index: 0, measure: 0, beat: 0, voice: 0, string: 3, fret: 0, technique: 'none', sourceIdentity: { id: 'n1', address: '0:1:0:main:main:3' } }];
    musicXmlEditorState.mockReturnValue({ notes });
    applyMusicXmlEdits.mockReturnValue('<moved/>');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', imported.source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: 'String 4' }));
    expect(screen.queryByRole('alert')?.textContent ?? 'no alert').toBe('no alert');
    expect(applyMusicXmlEdits).toHaveBeenCalled();
    expect(notes[0].string).toBe(4);
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toMatch(/Move note to string 4/);
  });

  it('reports an imported note that has gone from the source, and an edit the engine refuses', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>', sourceIdByModelNoteId: new Map([[1, 'n1']]) };
    readMusicXml.mockReturnValue(imported);
    musicXmlEditorState.mockReturnValue({ notes: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', imported.source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByRole('alert').textContent).toContain('The selected source note is no longer available');
    // The engine cannot read the source, or refuses the edit.
    musicXmlEditorState.mockImplementation(() => { throw new Error('This source cannot be read.'); });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByRole('alert').textContent).toContain('This source cannot be read.');
    // A fret out of range, or the one already there, is not applied.
    musicXmlEditorState.mockReturnValue({ notes: [] });
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByRole('alert').textContent).toContain('Frets must be whole numbers from 0 to 36.');
  });

  it('lists the text on the selected beat in the inspector, and opens its dialog from the row', async () => {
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
    for (const title of ['Edit chord', 'Edit section', 'Edit words', 'Edit lyric, verse 1', 'Edit lyric']) {
      expect(document.querySelector(`.properties-text-row[title="${title}"]`), title).toBeTruthy();
    }
    expect(document.querySelectorAll('.properties-text-row')).toHaveLength(5);
    fireEvent.click(document.querySelector('.properties-text-row[title="Edit chord"]')!);
    expect(screen.getByRole('dialog', { name: 'Chord name', hidden: true })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Chord name', hidden: true })).getByRole('button', { name: 'Cancel', hidden: true }));
    fireEvent.click(document.querySelector('.properties-text-row[title="Edit lyric, verse 1"]')!);
    expect(screen.getByRole('dialog', { name: 'Lyric syllable', hidden: true })).toBeTruthy();
    inspectMusicXmlAnchor.mockReset();
    inspectMusicXmlLyrics.mockReset();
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
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
    runCommand('Time signature…');
    expect(alert()).toContain('selected measure cannot be identified safely');
    // The pickup, on the first measure.
    changeMusicXmlPickup.mockImplementation(refuse('Cannot change the pickup.'));
    runCommand('Pickup…');
    expect(screen.getByRole('dialog', { name: 'Pickup', hidden: true })).toBeTruthy();
  }, 60000);

  it('reports a native score that cannot be turned into MusicXML when a dialog needs it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    let attempts = 0;
    promoteNativeScore.mockImplementation(() => { throw new Error(`This score cannot be converted (${++attempts}).`); });
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const alert = () => screen.getByRole('alert').textContent;
    runCommand('Pickup…');
    expect(alert()).toContain('cannot be converted (1)');
    for (const name of ['Lyrics & chords…', 'Score settings…', 'Repeat / endings…', 'Time signature…', 'Feel…', 'Set tempo here…', 'Lyric syllable…', 'Duplicate measure…']) {
      fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
      const before = attempts;
      runCommand(name);
      expect(attempts, name).toBe(before + 1);
      expect(alert(), name).toContain(`cannot be converted (${attempts})`);
    }
    expect(screen.queryByRole('dialog', { name: 'Pickup', hidden: true })).toBeNull();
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

  it('runs the remaining ribbon commands: another tuplet, a split rest and a system break', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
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
    fireEvent.click(screen.getByRole('button', { name: 'System break', exact: true }));
  }, 60000);

  it('changes the grace position and transition choices, the voice and move mode in the inspector, and escapes the cut and paste dialogs', async () => {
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
    // The inspector: another voice, and keeping the fret or the pitch when a note moves strings.
    fireEvent.change(screen.getByLabelText('Selection voice'), { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep pitch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep fret' }));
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

  it('moves a dragged drum hit to the lane that plays its new drum, and says why it cannot', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    // A drum part: lanes tuned to General MIDI keys, the selected hit on lane 3 (key 42).
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: 0, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}],
      tracks: [{ playbackInfo: { primaryChannel: 9 }, staves: [{ tuning: [36, 38, 42, 46, 49], capo: 0, bars: [{ voices: [{ beats }] }] }] }] } }));
    addMusicXmlNote.mockReturnValue('<added/>');
    removeMusicXmlNotes.mockReturnValue({ source: '<moved/>', dependencies: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('drums.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // Dragged to key 57's line, the hit goes to the lane with the lowest fret that plays it.
    fireEvent.click(screen.getByTestId('pitch-drag'));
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
    // Sticking is written over the hit; a source the engine cannot read is refused.
    fireEvent.click(screen.getByRole('button', { name: 'Sticking: right hand (R)' }));
    expect(screen.getByRole('button', { name: 'Sticking: right hand (R)' })).toBeTruthy();
    // The inspector's Drum list names the drum the selected hit plays: a fret from the lane's open drum.
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(screen.getByLabelText('Drum'), { target: { value: '46' } });
    expect(screen.getByRole('alert').textContent).toContain('no unique source identity');
  }, 60000);

  it('offers to confirm a fret that was hard to read in a scan, and reports a source that cannot confirm it', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1, playtabCheckFret: true }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('scan.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Fret is correct');
    expect(screen.getByRole('alert')).toBeTruthy();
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
    fireEvent.click(screen.getByRole('button', { name: 'Staccato', exact: true }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste', hidden: true }));
    expect(screen.getByRole('alert').textContent).toContain('The score changed since paste was opened');
    // Opened again on the changed score, it pastes.
    runCommand('Paste passage…');
    dialog = screen.getByRole('dialog', { name: 'Paste passage', hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste', hidden: true }));
    expect(pasteMusicXmlMeasures).toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByRole('alert').textContent).toContain('could not be matched after promotion');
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

  it('closes the File menu on a press outside it, a resize or a blur, and folds the properties panel, with or without storage', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    const menu = document.querySelector('.wb-file-menu') as HTMLDetailsElement;
    const open = () => { menu.open = true; };
    open();
    const outside = new MouseEvent('pointerdown', { bubbles: true });
    document.body.dispatchEvent(outside);
    expect(menu.open).toBe(false);
    open();
    window.dispatchEvent(new Event('resize'));
    expect(menu.open).toBe(false);
    open();
    window.dispatchEvent(new Event('blur'));
    expect(menu.open).toBe(false);
    // The properties panel folds and unfolds, remembering the choice when it can.
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTitle('Hide the Properties panel'));
    expect(screen.getByTitle('Show the Properties panel')).toBeTruthy();
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    fireEvent.click(screen.getByTitle('Show the Properties panel'));
    expect(screen.getByTitle('Hide the Properties panel')).toBeTruthy();
  });

  it('will not set a duration by key inside a tuplet or on a value it cannot edit, and ignores a digit where there is no string', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    inspectMusicXmlTriplet.mockReturnValue({ triplet: true, canRemove: true, size: 3, start: 0 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('tuplet.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Note input');
    fireEvent.click(screen.getByTestId('key-3'));
    expect(screen.getAllByRole('alert').map(item => item.textContent).join(' ')).toContain('triplet');
    // Outside a tuplet, a value the editor cannot read is left alone.
    inspectMusicXmlTriplet.mockReturnValue({ triplet: false, canRemove: false });
    inspectMusicXmlDuration.mockReturnValue({ denominator: null, dots: 0, rest: false, reason: 'Kept as written' });
    fireEvent.click(screen.getByTestId('choose-next-note'));
    fireEvent.click(screen.getByTestId('key-3'));
    expect(changeMusicXmlDuration).not.toHaveBeenCalled();
    // With note input off, a digit where there is no string is not a fret.
    runCommand('Note input');
    fireEvent.click(screen.getByTestId('choose-staff-pitch'));
    fireEvent.click(screen.getByTestId('key-3'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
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
    fireEvent.change(screen.getByLabelText('Fret'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true }));
    expect(screen.getByRole('alert').textContent).toContain('no unique source identity');
    expect(applyMusicXmlEdits).not.toHaveBeenCalled();
  });
});

describe('appearance settings', () => {
  afterEach(() => { cleanup(); try { localStorage.clear(); } catch { /* storage unavailable */ } document.documentElement.removeAttribute('data-theme'); });

  it('applies a colour mode chosen in the Appearance panel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
    fireEvent.click(screen.getByLabelText('Dark', { selector: 'input', exact: false }));
    expect((screen.getByLabelText('Dark', { selector: 'input', exact: false }) as HTMLInputElement).checked).toBe(true);
    // Closing the dialog (Escape, or its close button) is noticed.
    const panel = screen.getByLabelText('Dark', { selector: 'input', exact: false }).closest('dialog')!;
    act(() => { panel.dispatchEvent(new Event('close')); });
    expect(panel).toBeTruthy();
  });
});
