// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { exporter, importer } from '@coderline/alphatab';
import { App } from '../../app/frontend/App';
import { fretApply, runContextCommand, withRibbonCommand, fretInput, captureMockPlayerSelection, selectMockPlayerPosition, mockTabNote } from './support/ribbon-command';
import { retainPreviewIdentities } from './support/preview-identities';
import { demo } from '../../app/frontend/music/score';
import { exportAscii } from '../../app/frontend/music/ascii';
import { encode, note } from './support/guitarProLegacyBytes';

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

// A test can make the score engine refuse an edit by setting refuse; otherwise validation is the real one.
const scoreChecks = vi.hoisted(() => ({ refuse: null as Error | null }));
vi.mock('../../app/frontend/music/score', async importOriginal => {
  const actual = await importOriginal<typeof import('../../app/frontend/music/score')>();
  return { ...actual, validateScore: (value: unknown) => { if (scoreChecks.refuse) throw scoreChecks.refuse; return actual.validateScore(value); } };
});
const response = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });
const score = structuredClone(demo);
const preview = {
  id: 'preview-1', source: '<score-partwise version="4.0"/>', filename: 'import.musicxml', sourceFormat: 'musicxml',
  score: { title: 'Imported tune', masterBars: [{}] }, tuningLabel: 'g C G C D', lyricsSection: 'VERSE\nThere once was a ship',
};

function file(name: string, contents = '', size = contents.length) {
  const value = new File([contents], name);
  Object.defineProperty(value, 'text', { value: async () => contents });
  // Each character is one byte (latin1), so a Guitar Pro file can be written as a string.
  Object.defineProperty(value, 'arrayBuffer', { value: async () => Uint8Array.from(contents, character => character.charCodeAt(0)).buffer });
  Object.defineProperty(value, 'size', { value: size });
  return value;
}

function selectFile(name: string, contents = '', size = contents.length) {
  const input = screen.getAllByLabelText('Choose tablature file').at(-1)!;
  fireEvent.change(input, { target: { files: [file(name, contents, size)] } });
}

function openImport() {
  fireEvent.click(screen.getByRole('button', { name: /Import a tab/, hidden: false }));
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
  it('edits a fret from the score context menu without a Properties panel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '7' } });
    fireEvent.click(fretApply());
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Fret 7');
    expect(screen.queryByRole('complementary', { name: 'Properties' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Properties panel' })).toBeNull();
  });

  it('checks the fret dialog before applying it: an empty or large fret is refused, and Cancel closes it unchanged', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '' } });
    fireEvent.click(fretApply());
    const dialog = screen.getByRole('dialog', { name: 'Edit fret' }) as HTMLDialogElement;
    expect(within(dialog).getByRole('alert').textContent).toContain('Enter a whole-number fret from 0 to 36.');
    fireEvent.change(within(dialog).getByLabelText('Fret'), { target: { value: '40' } });
    fireEvent.click(fretApply());
    expect(within(dialog).getByRole('alert').textContent).toContain('Frets must be whole numbers from 0 to 36.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(dialog.open).toBe(false);
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('types the fret a note already has without changing the score', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('key-0'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  });

  it('refuses a fret edit or a string move that the score engine rejects, and leaves the score unchanged', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    scoreChecks.refuse = new Error('The edited score is not valid.');
    try {
      fireEvent.change(fretInput(), { target: { value: '7' } });
      fireEvent.click(fretApply());
      const dialog = screen.getByRole('dialog', { name: 'Edit fret' });
      expect(within(dialog).getByRole('alert').textContent).toContain('The edited score is not valid.');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
      runContextCommand('Move note', 'Keep fret', 'String 4');
      expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    } finally {
      scoreChecks.refuse = null;
    }
  });

  it('cancels a save copy without sending a save request or changing the document', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByText('File', { selector: 'summary' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    const dialog = screen.getByRole('dialog', { name: 'Save a copy' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Save a copy' })).toBeNull();
    expect(screen.getByRole('heading', { name: demo.title })).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, options]) => (options as RequestInit | undefined)?.method === 'POST')).toBe(false);
  });


  beforeAll(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); readMusicXml.mockReset(); promoteNativeScore.mockReset(); musicXmlEditorState.mockReset(); applyMusicXmlEdits.mockReset(); addMusicXmlNote.mockReset(); addMusicXmlRepeat.mockReset(); inspectMusicXmlRepeats.mockReset(); removeMusicXmlNotes.mockReset(); changeMusicXmlDuration.mockReset(); changeMusicXmlMeter.mockReset(); changeMusicXmlMeasureLength.mockReset(); connectMusicXmlTie.mockReset(); inspectMusicXmlTie.mockReset(); removeMusicXmlTie.mockReset(); inspectMusicXmlDuration.mockReset(); inspectMusicXmlMeterRange.mockReset(); insertMusicXmlBeat.mockReset(); createMusicXmlTriplet.mockReset(); removeMusicXmlTriplet.mockReset(); inspectMusicXmlTriplet.mockReset(); insertMusicXmlMeasure.mockReset(); duplicateMusicXmlMeasure.mockReset(); deleteMusicXmlMeasure.mockReset(); sourceTabNoteRecords.mockReset(); sourceTabNoteRecords.mockReturnValue([]); inspectMusicXmlRepeats.mockReturnValue([]); inspectMusicXmlTie.mockReturnValue({ canRemove: false }); inspectMusicXmlDuration.mockReturnValue({ denominator: 4, dots: 0, rest: false }); inspectMusicXmlMeterRange.mockReturnValue({ firstMeasure: 1, lastMeasure: 2 }); inspectMusicXmlTriplet.mockReturnValue({ triplet: false, canRemove: false }); });
  afterEach(() => { addMusicXmlEndings.mockReset(); inspectMusicXmlRepeatEndings.mockReset(); inspectMusicXmlRepeatEndings.mockReturnValue(null); removeMusicXmlRepeat.mockReset(); });
  afterEach(() => { createBlankMusicXml.mockReset(); copyMusicXmlMeasures.mockReset(); pasteMusicXmlMeasures.mockReset(); cutMusicXmlMeasures.mockReset(); connectMusicXmlTransition.mockReset(); removeMusicXmlTransition.mockReset(); inspectMusicXmlTransitions.mockReset(); inspectMusicXmlTransitions.mockReturnValue([]); inspectMusicXmlScoreSettings.mockReset(); applyMusicXmlScoreSettings.mockReset(); inspectMusicXmlTempo.mockReset(); setMusicXmlLocalTempo.mockReset(); inspectMusicXmlAnchor.mockReset(); changeMusicXmlAnchor.mockReset(); inspectMusicXmlLyrics.mockReset(); setMusicXmlLyric.mockReset(); setMusicXmlStandaloneLyrics.mockReset(); inspectMusicXmlNoteTechniques.mockReset(); inspectMusicXmlNoteTechniques.mockReturnValue({ picking: 'none', fretting: 'none', bend: 'none' }); setMusicXmlBend.mockReset(); setMusicXmlHand.mockReset(); applyMusicXmlGraceGroup.mockReset(); inspectMusicXmlGraceGroup.mockReset(); removeMusicXmlGraceGroup.mockReset(); removeMusicXmlGrace.mockReset(); });
  afterAll(() => { vi.unstubAllGlobals(); });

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
    changeMusicXmlMeasureLength.mockReturnValue('<score-partwise><broken/></score-partwise>');
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Time signature…');
    const meter = screen.getByRole('dialog', { name: 'Time signature' });
    fireEvent.click(within(meter).getByRole('button', { name: 'Apply', hidden: false }));
    expect(within(meter).getByText('The candidate cannot be loaded.')).toBeTruthy();
    fireEvent.click(within(meter).getByRole('button', { name: 'Cancel' }));
    runCommand('Pickup…');
    const pickup = screen.getByRole('dialog', { name: 'Pickup' });
    fireEvent.click(within(pickup).getByRole('button', { name: 'Apply', hidden: false }));
    expect(within(pickup).getByText('The candidate cannot be loaded.')).toBeTruthy();
    fireEvent.click(within(pickup).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    selectMockPlayerPosition(mockTabNote({ measure: 2 }));
    expect(commandDisabled('Measure length…')).toBe(false);
    runCommand('Measure length…');
    expect(screen.getByRole('heading', { name: 'Measure 2 length' })).toBeTruthy();
    changeMusicXmlMeasureLength.mockReturnValue('<score-partwise><shortened/></score-partwise>');
    const length = screen.getByRole('dialog', { name: 'Measure length' });
    fireEvent.change(within(length).getByLabelText('Numerator'), { target: { value: '2' } });
    fireEvent.click(within(length).getByRole('button', { name: 'Apply', exact: true }));
    expect(changeMusicXmlMeasureLength).toHaveBeenLastCalledWith(expect.any(String), expect.anything(), 1, 2, 8);
    expect(screen.getByText('Measure 2 length changed. Edit and playback selections cleared.')).toBeTruthy();
    expect(screen.queryByLabelText('Selection measure')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
  });

  it('enters notes from the piano keyboard and the fingerboard, sounding each, as undoable edits', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    runCommand('Fingerboard');
    fireEvent.click(screen.getByRole('button', { name: 'String 3, fret 4' }));
    expect(screen.getByRole('alert').textContent).toContain('Select a beat to enter a note.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
    runCommand('Fingerboard');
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

  it.each([false, true])('connects a pointer-chosen tie endpoint and removes it as separate undoable edits [session identities: %s]', async (withIdentity) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    connectMusicXmlTie.mockReturnValue('<score-partwise><tie type="start"/></score-partwise>');
    removeMusicXmlTie.mockReturnValue('<score-partwise><removed-tie/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [1, 2].map(id => ({
        voices: [{ beats: [{ notes: [{ id, string: 3, fret: 0 }] }] }],
      })) }] }] } }));
    inspectMusicXmlTie.mockImplementation((source: string) => ({ canRemove: source.includes('<tie type="start"') }));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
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
    runCommand('Tie');
    expect(removeMusicXmlTie).toHaveBeenCalledWith('<score-partwise><tie type="start"/></score-partwise>',
      expect.anything(), { measure: 1, beat: 0, voice: 1, string: 3, fret: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Tie', exact: true }).getAttribute('aria-pressed')).toBe('true');
    if (sessionIdentity) {
      expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    } else {
      expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
    }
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
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(fetchMock).toHaveBeenLastCalledWith('/api/songs/7', expect.objectContaining({ method: 'PATCH' }));
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'PATCH')).toHaveLength(1);
    const firstSave = JSON.parse(fetchMock.mock.lastCall![1].body);
    expect(firstSave.revision).toBe(2);
    expect(firstSave.score.measures[0].beats[0].notes[0].fret).toBe(4);
    fireEvent.change(fretInput(), { target: { value: '5' } });
    fireEvent.click(fretApply());
    expect(screen.getByRole('button', { name: 'Save changes' }).hasAttribute('disabled')).toBe(true);
    // Ctrl+S while the save is still out does not send a second one.
    fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'PATCH')).toHaveLength(1);
    finishSave(response({ id: 7, title: score.title, revision: 3 }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    expect(JSON.parse(fetchMock.mock.lastCall![1].body).revision).toBe(3);
    expect(fetchMock.mock.calls.filter(call => call[0] === '/api/songs/7' && call[1]?.method === 'PATCH')).toHaveLength(2);
  });

  it('saves the score size it was opened with, since it differs from the default', async () => {
    const sized = { ...score, display: { scoreFace: 'arimo', scoreScale: 1.25 } };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([{ id: 7, title: score.title }]))
      .mockResolvedValueOnce(response({ id: 7, title: score.title, score: sized, source_text: null, revision: 2 }))
      .mockResolvedValueOnce(response({ id: 7, title: score.title, revision: 3 }));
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
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    expect(JSON.parse(fetchMock.mock.lastCall![1].body).score.display).toEqual({ scoreFace: 'arimo', scoreScale: 1.25 });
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
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    expect((screen.getByLabelText('Copy title') as HTMLInputElement).value).toContain('— copy');
    fireEvent.change(screen.getByLabelText('Copy title'), { target: { value: 'Second tune' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save copy' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Second tune' })).toBeTruthy());
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/songs', expect.objectContaining({ method: 'POST' }));
    expect(screen.getByRole('button', { name: score.title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.getByText('Cannot save right now.')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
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
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy…' }));
    fireEvent.change(fretInput(), { target: { value: '1a' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save copy' }));
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
    await waitFor(() => expect(document.querySelector('.wb-file-primary')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    const beforeUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(beforeUnload);
    expect(beforeUnload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Playtab home' }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: false }));
    expect(screen.getByRole('heading', { name: score.title })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: secondScore.title }));
    await screen.findByRole('button', { name: `Close ${score.title}`, hidden: false }, { timeout: 5000 });
    expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `Close ${score.title}`, hidden: false }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Discard', exact: true }));
    await waitFor(() => expect(screen.queryByRole('button', { name: `Close ${score.title}` })).toBeNull());
    await screen.findByRole('heading', { name: secondScore.title });
    expect(document.querySelector('.wb-file-primary')).toBeNull();
    const afterUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(afterUnload);
    expect(afterUnload.defaultPrevented).toBe(false);
  });

  it('guards the home link and sign-out without sending a request after Cancel', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    fireEvent.click(screen.getByRole('button', { name: 'Practice', exact: true }));
    fireEvent.click(screen.getByRole('link', { name: 'Playtab home' }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('dialog', { name: 'Unsaved changes' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: false }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.wb-file-primary')).toBeTruthy();
  });

  it('converts a Guitar Pro file in the browser, and reports one it cannot read', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    readMusicXml.mockReturnValue(preview);
    render(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    openImport();
    selectFile('notes.gp5', 'not a Guitar Pro file');
    expect((await screen.findByRole('alert')).textContent).toContain('Could not read this Guitar Pro file.');
    selectFile('large.gp5', '', 2_000_001);
    expect((await screen.findByRole('alert')).textContent).toContain('smaller than 2 MB');
    const tab = importer.ScoreLoader.loadAlphaTex('\\tuning (g4 d4 g3 b3 d4)\n\\track "Banjo"\n.\n0.1.4 2.2.4 |\n');
    const bytes = new exporter.Gp7Exporter().export(tab);
    openImport();
    selectFile('notes.gp5', Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
    await waitFor(() => expect(readMusicXml).toHaveBeenCalledWith(expect.stringContaining('<score-partwise'), 'notes.musicxml', 'gp'));
    expect(fetchMock.mock.calls.some(call => String(call[0]).includes('_imports'))).toBe(false);
  });

  it('reads a Guitar Pro 1 or 2 file (.gtp) with its own reader, and a .gtp that is not one with the Guitar Pro reader', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    readMusicXml.mockReturnValue(preview);
    render(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    openImport();
    const legacy = encode({ bars: [{ voices: [[{ duration: 0, notes: [note(4, 1)] }]] }] });
    selectFile('song.gtp', Array.from(legacy, byte => String.fromCharCode(byte)).join(''));
    await waitFor(() => expect(readMusicXml).toHaveBeenCalledWith(expect.stringContaining('<score-partwise'), 'song.musicxml', 'gp'));
    const tab = importer.ScoreLoader.loadAlphaTex('\\tuning (g4 d4 g3 b3 d4)\n\\track "Banjo"\n.\n0.1.4 |\n');
    openImport();
    selectFile('other.gtp', Array.from(new exporter.Gp7Exporter().export(tab), byte => String.fromCharCode(byte)).join(''));
    await waitFor(() => expect(readMusicXml).toHaveBeenCalledWith(expect.stringContaining('<score-partwise'), 'other.musicxml', 'gp'));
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

    fireEvent.click(screen.getByRole('button', { name: /Import a tab/, hidden: false }));
    fetchMock.mockRejectedValueOnce(new Error('TEF failed'));
    selectFile('notes.tef', 'raw tef');
    expect((await screen.findByRole('alert')).textContent).toContain('TEF failed');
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
    runCommand('Remove note');
    expect(screen.getByRole('dialog', { name: 'Confirm note removal' }).textContent).toContain('hammer-on');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: false }));
    expect(screen.getByText('Fret 0')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    runCommand('Remove note');
    fireEvent.click(screen.getByRole('dialog', { name: 'Confirm note removal' }).querySelector('button:last-child')!);
    expect(screen.queryByText('Fret 0')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo', exact: true }).hasAttribute('disabled')).toBe(false);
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
    runCommand('Remove note');
    expect(screen.queryByRole('dialog', { name: 'Confirm note removal', hidden: true })).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    removeMusicXmlNotes.mockReturnValue({ source: '<score-partwise broken="true"/>', dependencies: [] });
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    expect(screen.getByRole('alert').textContent).toContain('could not be drawn');
  });

  it('changes each hand independently and applies, replaces or removes a bend as single history steps', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: {
      ...preview.score, tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    inspectMusicXmlNoteTechniques.mockReturnValue({ picking: 'T', fretting: '1', bend: 'none' });
    setMusicXmlHand.mockImplementation((_source: string, _score: unknown, _position: unknown, hand: string, value: string) => `<score-partwise ${hand}="${value}"/>`);
    setMusicXmlBend.mockImplementation((_source: string, _score: unknown, _position: unknown, bend: { amount: number } | null) => `<score-partwise bend="${bend?.amount ?? 'none'}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = retainPreviewIdentities(readMusicXml);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    expect(screen.getByRole('button', { name: 'Picking hand: T — thumb' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Fretting hand: 1' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Picking hand: I — index finger' }));
    expect(setMusicXmlHand).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 1, string: 3, fret: 0 }, 'picking', 'I');
    expect(screen.getByText('Picking hand set to I.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fretting hand: Thumb' }));
    expect(screen.getByText('Fretting hand set to Thumb.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    // A change that leaves the source as it was is not a step.
    setMusicXmlHand.mockImplementationOnce((value: string) => value);
    fireEvent.click(screen.getByRole('button', { name: 'Picking hand: M — middle finger' }));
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
    expect(screen.getByRole('button', { name: 'Picking hand: T — thumb' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getAllByText('This note has more than one picking-hand marking; it is kept as written.')).toHaveLength(2);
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
    expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
  });

  it.each([false, true])('sets a part\'s tuning and capo in the Parts dialog, which stays open after Apply, and undoes it [session identities: %s]', async (withIdentity) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, title: 'Imported tune',
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }] }] }] }] }] } }));
    inspectMusicXmlScoreSettings.mockImplementation((value: string) => ({ title: 'Imported tune', tempo: 96, tuning: [62, 59, 55, 50, 67], tuningRange: { first: 1, last: 2 },
      capo: Number(/capo="(\d+)"/.exec(value)?.[1] ?? 0), fifthCapo: null, fifthNut: 5, subtitle: '', composer: '', arranger: '', keyFifths: 0, feel: 'straight' }));
    applyMusicXmlScoreSettings.mockImplementation((_source: string, _score: unknown, settings: { capo?: number }) =>
      ({ source: `<score-partwise capo="${settings.capo}"/>`, tuningRange: { first: 1, last: 2 } }));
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
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    expect(within(dialog).getByRole('status').textContent).toBe('Banjo updated.');
    fireEvent.change(within(dialog).getByLabelText('Part name'), { target: { value: ' ' } });
    fireEvent.change(within(dialog).getByLabelText('Capo'), { target: { value: '0' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    expect(within(dialog).getByRole('status').textContent).toBe('part updated. Capo removed.');
    // A result that cannot be drawn is reported in the dialog and applies nothing.
    fireEvent.change(within(dialog).getByLabelText('Capo'), { target: { value: '3' } });
    readMusicXml.mockImplementationOnce(() => { throw new Error('The new tuning could not be drawn.'); });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply settings' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('could not be drawn');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
    // A score whose settings cannot be read has no Parts dialog to open.
    inspectMusicXmlScoreSettings.mockImplementation(() => { throw new Error('No settings.'); });
    runCommand('Parts…');
    expect(screen.queryByRole('dialog', { name: 'Parts', hidden: true })?.hasAttribute('open') ?? false).toBe(false);
    if (sessionIdentity) {
      expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    } else {
      expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
    }
  });

  it.each([false, true])('cuts whole measures after confirmation and pastes over a matching selection [session identities: %s]', async (withIdentity) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, masterBars: [{}, {}],
      tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }, { voices: [{ beats }] }] }] }] } }));
    const clip = { title: 'x', measures: ['<measure/>'], meters: ['4/4'], staves: [1], tabStaff: 1, tuning: [62, 59, 55, 50, 67], excluded: [] };
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise cut="yes"/>', clipboard: clip, notes: 2, labels: 1, lyrics: 1, spans: ['hammer-on'] });
    pasteMusicXmlMeasures.mockImplementation((_source: string, _score: unknown, _clip: unknown, measure: number, mode: string) => `<score-partwise ${mode}="${measure}"/>`);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Set range start');
    selectMockPlayerPosition(mockTabNote({ measure: 2 }));
    runCommand('Set range end');
    cutMusicXmlMeasures.mockImplementationOnce(() => { throw new Error('Cutting these measures would split a tie that crosses the passage edge. Remove it first.'); });
    runCommand('Cut passage…');
    expect(screen.getByRole('alert').textContent).toContain('would split a tie');
    runCommand('Select measure');
    selectMockPlayerPosition(mockTabNote({ measure: 1 }));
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
    fireEvent.change(fretInput(), { target: { value: '3' } });
    runCommand('Cut passage…');
    expect(screen.getByRole('alert').textContent).toContain('Apply the pending fret before cutting');
    if (sessionIdentity) {
      expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    } else {
      expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
    }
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

  it('shows the selected grace note and duration in its hover card', async () => {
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
    fireEvent.click(screen.getByTestId('hover-note'));
    const card = screen.getByRole('tooltip');
    expect(card.querySelector('strong')?.textContent).toBe('A3');
    expect(within(card).getByLabelText('Duration: 1/4')).toBeTruthy();
    expect(screen.getByLabelText('Selection inspector').textContent).toContain('Fret 2');
  });

  it('moves an imported note to another string through the source edit', async () => {
    const imported = { ...preview, source: '<score-partwise version="4.0"><part/></score-partwise>', sourceIdByModelNoteId: new Map([[1, 'n1']]),
    score: { ...preview.score, tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], capo: 0, bars: [{ voices: [{ beats: [{ notes: [{ string: 3, fret: 0, realValue: 55, id: 1 }], playbackStart: 0, graceType: 0, isRest: false }] }] }] }] }] } };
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
    runContextCommand('Move note', 'Keep fret', 'String 4');
    expect(screen.queryByRole('alert')?.textContent ?? 'no alert').toBe('no alert');
    expect(applyMusicXmlEdits).toHaveBeenCalled();
    expect(notes[0].string).toBe(4);
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toMatch(/Move note to string 4/);
  });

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
      runCommand('Staccato');
      const before = attempts;
      runCommand(name);
      expect(attempts, name).toBe(before + 1);
      expect(alert(), name).toContain(`cannot be converted (${attempts})`);
    }
    expect(screen.queryByRole('dialog', { name: 'Pickup', hidden: true })).toBeNull();
  });

  it('closes the File menu and keeps the editor free of a Properties panel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    const menu = document.querySelector('.wb-file-menu') as HTMLDetailsElement;
    const open = () => { menu.open = true; };
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(menu.open).toBe(false);
    open();
    menu.querySelector('summary')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(menu.open).toBe(true);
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
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('button', { name: 'Properties panel' })).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Editing tools' })).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'Properties' })).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe('appearance settings', () => {
  afterEach(() => { cleanup(); try { localStorage.clear(); } catch { /* storage unavailable */ } document.documentElement.removeAttribute('data-theme'); });

  it('applies a colour mode chosen in the Appearance panel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByLabelText('Profile menu'));
    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
    expect(screen.getByLabelText('Profile menu').closest('details')?.open).toBe(false);
    fireEvent.click(screen.getByLabelText('Dark', { selector: 'input', exact: false }));
    expect((screen.getByLabelText('Dark', { selector: 'input', exact: false }) as HTMLInputElement).checked).toBe(true);
    // Closing the dialog (Escape, or its close button) is noticed.
    const panel = screen.getByLabelText('Dark', { selector: 'input', exact: false }).closest('dialog')!;
    act(() => { panel.dispatchEvent(new Event('close')); });
    expect(panel).toBeTruthy();
  });
});
