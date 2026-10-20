// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/frontend/App';
import { fretApply, openContextSubmenu, runContextCommand, withRibbonCommand, fretInput, captureMockPlayerSelection, selectMockPlayerPosition, mockTabNote } from './support/ribbon-command';
import { retainPreviewIdentities } from './support/preview-identities';
import { demo } from '../../app/frontend/music/score';
import { staffSuggestion } from '../../app/frontend/editor/selectionInfo';
import { exportAscii } from '../../app/frontend/music/ascii';
import { insertMusicXmlMeasure as insertMusicXmlMeasureImpl } from '../../app/frontend/music/editor/measures';

// Full App renders take about five seconds each under a loaded coverage run.
vi.setConfig({ testTimeout: 15000 });

const retainedControls = vi.hoisted(() => ({
  commands: null as Record<string, { run: (opener: HTMLElement) => void }> | null,
  create: null as React.ComponentProps<typeof import('../../app/frontend/editor/dialogs/NewScoreDialog').NewScoreDialog>['onCreate'] | null,
}));
vi.mock('../../app/frontend/editor/dialogs/NewScoreDialog', async importOriginal => {
  const actual = await importOriginal<typeof import('../../app/frontend/editor/dialogs/NewScoreDialog')>();
  return { ...actual, NewScoreDialog: (props: React.ComponentProps<typeof actual.NewScoreDialog>) => {
    retainedControls.create = props.onCreate;
    return <actual.NewScoreDialog {...props} />;
  } };
});
vi.mock('../../app/frontend/editor/EditorToolbar', async importOriginal => {
  const actual = await importOriginal<typeof import('../../app/frontend/editor/EditorToolbar')>();
  return { ...actual, EditorToolbar: (props: React.ComponentProps<typeof actual.EditorToolbar>) => {
    retainedControls.commands = props.commands;
    return <actual.EditorToolbar {...props} />;
  } };
});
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
    inspectMusicXmlSpelling: vi.fn(() => ({ spelling: 'auto', available: ['auto', 'sharp', 'flat'] })), setMusicXmlSpelling: edit('spelling'), setMusicXmlQuarterTone: edit('quarter-tone'), transposeMusicXmlBeats: edit('moved'),
    inspectMusicXmlNoteStyle: vi.fn(() => ({ stem: 'auto', notehead: 'normal', cue: false, rest: false })), setMusicXmlStems: edit('stems'), setMusicXmlNoteheads: edit('noteheads'), setMusicXmlBeams: edit('beams'), setMusicXmlCues: edit('cues'), setMusicXmlColors: edit('colors'), setMusicXmlCourtesy: edit('courtesy'), inspectSticking: vi.fn(() => null), inspectMusicXmlPedal: vi.fn(() => false), addMusicXmlPedal: edit('pedal'), removeMusicXmlPedal: edit('no-pedal'), toggleSticking: edit('sticking'),
    inspectMusicXmlClef: vi.fn(() => ({ here: null as string | null, effective: null as string | null })), setMusicXmlClef: edit('clef'),
    inspectMusicXmlKey: vi.fn(() => ({ here: null as number | null, effective: 0 })), setMusicXmlKey: edit('key'),
    inspectMusicXmlNavigation: vi.fn(() => [] as string[]), setMusicXmlNavigation: edit('navigation'),
  };
});
vi.mock('../../app/frontend/Player', () => ({
  Player: ({ onPreferencesChange, onSelectionChange, onPassageChange, onFretKey, onBeforeNavigate, onEditingSurfaceChange, onTabNoteHover, editingSurface, showBoth, selection, onSelectionDelete, editing, exportBlockedReason, onRenderResult, onContextMenu, controlsRef,
    onEditPart, onAddPart, onMovePart, onRemovePart, onPartChange, onPitchDrag, onNoteMove, onNotationKey, onPlayerError, editChrome }: any) => <>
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
    <button type="button" data-testid="clear-selection" onClick={() => onSelectionChange?.(null)}>Clear selection</button>
    <button type="button" data-testid="choose-partial-range" onClick={() => onPassageChange?.({
      start: { track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 2, graceIndex: null, graceGroupId: null },
      end: { track: 1, staff: 1, measure: 3, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 5, graceIndex: null, graceGroupId: null } })}>Choose partial range</button>
    <button type="button" data-testid="choose-repeat-range" onClick={() => onPassageChange?.({
      start: { track: 1, staff: 1, measure: 2, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 3, graceIndex: null, graceGroupId: null },
      end: { track: 1, staff: 1, measure: 3, beat: 2, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 6, graceIndex: null, graceGroupId: null } })}>Choose repeat range</button>
    <button type="button" data-testid="choose-two-measures" onClick={() => onPassageChange?.({
      start: { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null },
      end: { track: 1, staff: 1, measure: 2, beat: 2, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 4, graceIndex: null, graceGroupId: null } })}>Choose two measures</button>
    <button type="button" data-testid="choose-later-range" onClick={() => onPassageChange?.({
      start: { track: 1, staff: 1, measure: 3, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 3, graceIndex: null, graceGroupId: null },
      end: { track: 1, staff: 1, measure: 3, beat: 2, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 4, graceIndex: null, graceGroupId: null } })}>Choose later range</button>
    <button type="button" data-testid="clear-range" onClick={() => onPassageChange?.(null)}>Clear range</button>
    <button type="button" data-testid="choose-range" onClick={() => onPassageChange?.({
      start: { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null },
      end: { track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 2, graceIndex: null, graceGroupId: null } })}>Choose range</button>
    {['1', '2', '3', '4', '5', '9', '0', 'Enter', 'Escape', 'Backspace', 'Tab', 'c', 'r', 'h', '+', "'", '.', 'q'].map(key => <button key={key} type="button" data-testid={`key-${key}`} onClick={() => { if (!onFretKey?.(selection, key) && key === 'Backspace') onSelectionDelete?.(selection); }}>{`Key ${key}`}</button>)}
    <button type="button" data-testid="navigate" onClick={() => onBeforeNavigate?.()}>Navigate</button>
    <button type="button" data-testid="render-ok" onClick={() => onRenderResult?.({ ok: true })}>Rendered</button>
    <button type="button" data-testid="render-fail" onClick={() => onRenderResult?.({ ok: false, message: 'Layout failed.' })}>Render failed</button>
    <button type="button" data-testid="player" onClick={() => onPreferencesChange?.({ speed: 1.1 })}>Player</button>
    <button type="button" data-testid="player-error" onClick={() => onPlayerError?.('Audio could not start.')}>Player error</button>
    <button type="button" data-testid="player-error-cleared" onClick={() => onPlayerError?.()}>Clear player error</button>
    <button type="button" data-testid="close-parts-settings" onClick={() => editChrome?.onClosePartsSettings?.()}>Close parts settings</button>
    <button type="button" data-testid="choose-tab-click" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null, clickedSurface: 'tab' })}>Choose tab note</button>
    <span data-testid="export-blocked">{exportBlockedReason ?? ''}</span>
    {editing && <>
      <div role="group" aria-label="Editing surface">
        <button type="button" aria-pressed={editingSurface === 'notation' || showBoth} onClick={() => onEditingSurfaceChange?.('notation')}>Notation</button>
        <button type="button" aria-pressed={editingSurface === 'tab' || showBoth} onClick={() => onEditingSurfaceChange?.('tab')}>Tablature</button>
      </div>
      <button type="button" data-testid="choose-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null })}>Choose note</button>
      <button type="button" data-testid="choose-grace" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 2, kind: 'note', noteId: 5, graceIndex: 0, graceGroupId: 'g1' })}>Choose grace</button>
      <button type="button" data-testid="choose-grace-in-range" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 2, kind: 'note', noteId: 5, graceIndex: 0, graceGroupId: 'g1' })}>Choose grace in range</button>
      <button type="button" data-testid="choose-next-note" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 2, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 2, graceIndex: null, graceGroupId: null })}>Choose next note</button>
      <button type="button" data-testid="choose-empty" onClick={() => onSelectionChange?.({ track: 1, staff: 1, measure: 1, beat: 2, voice: 1, string: 2, fret: null, kind: 'empty', noteId: null, graceIndex: null, graceGroupId: null })}>Choose empty</button>
      <button type="button" data-testid="clear-note-selection" onClick={() => onSelectionChange?.(null)}>Clear note selection</button>
      <button type="button" data-testid="choose-stale-voice-range" onClick={() => {
        const start = { track: 1, staff: 1, measure: 1, beat: 1, voice: 2, string: 3, fret: 0, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };
        onSelectionChange?.(start);
        onPassageChange?.({ start, end: { ...start, beat: 2 } });
      }}>Choose a range in a removed voice</button>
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
const tremoloPair = vi.hoisted(() => ({ active: false, strokes: null as 1 | 2 | 3 | null, edit: vi.fn((source: string, ..._args: unknown[]) => `${source}<!--tremolo-->`) }));
vi.mock('../../app/frontend/music/editor/twoNoteTremolo', async importOriginal => {
  const real = await importOriginal<typeof import('../../app/frontend/music/editor/twoNoteTremolo')>();
  return { ...real,
    inspectMusicXmlTwoNoteTremolo: (...args: Parameters<typeof real.inspectMusicXmlTwoNoteTremolo>) => tremoloPair.active
      ? tremoloPair.strokes === null ? null : { strokes: tremoloPair.strokes, role: 'start' as const }
      : real.inspectMusicXmlTwoNoteTremolo(...args),
    setMusicXmlTwoNoteTremolo: (...args: Parameters<typeof real.setMusicXmlTwoNoteTremolo>) => tremoloPair.active
      ? tremoloPair.edit(...args) : real.setMusicXmlTwoNoteTremolo(...args),
  };
});
// A trill line is read from the real source, which these fake sources do not hold; a test can say what is there.
const trillLine = vi.hoisted(() => ({ under: false, extent: [] as unknown[] }));
vi.mock('../../app/frontend/music/editor/trillLine', async importOriginal => {
  const real = await importOriginal<typeof import('../../app/frontend/music/editor/trillLine')>();
  return {
    ...real,
    inspectMusicXmlTrillLine: (...args: Parameters<typeof real.inspectMusicXmlTrillLine>) => trillLine.under || real.inspectMusicXmlTrillLine(...args),
    trillLineExtent: (...args: Parameters<typeof real.trillLineExtent>) => (trillLine.under ? trillLine.extent : real.trillLineExtent(...args)) as ReturnType<typeof real.trillLineExtent>,
    setMusicXmlTrillLine: (source: string, ...rest: unknown[]) => (trillLine.under ? `${source}<!--trill-line-removed-->` : (real.setMusicXmlTrillLine as (...a: unknown[]) => string)(source, ...rest)),
  };
});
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

// The button with this exact name: by its aria-label, or its text when it has none. A role
// query computes every button's accessible name, which this test does dozens of times;
// anything this cannot settle (no match, or several) goes to the role query.
function buttonNamed(name: string) {
  const matches = [...document.querySelectorAll<HTMLButtonElement>('button')]
    .filter(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name);
  return matches.length === 1 ? matches[0] : screen.getByRole('button', { name, exact: true, hidden: false });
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

  it('rejects oversized imports for each supported size class and accepts an empty file picker', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport();
    fireEvent.change(screen.getAllByLabelText('Choose tablature file').at(-1)!, { target: { files: [] } });
    for (const [name, size, message] of [
      ['large.musicxml', 8_000_001, 'Choose MusicXML smaller than 8 MB.'],
      ['large.pdf', 10_000_001, 'Choose a PDF smaller than 10 MB.'],
      ['large.txt', 100_001, 'Choose a file smaller than 100 KB.'],
    ] as const) {
      selectFile(name, '', size);
      expect(screen.getByRole('alert').textContent).toContain(message);
    }
    for (const name of ['untitled', '']) {
      selectFile(name);
      expect(screen.getByRole('alert').textContent).toContain('Choose a .tef, .txt');
    }
    expect(readMusicXml).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(call => String(call[0]).includes('_imports'))).toBe(false);
  });

  it('opens target-specific context menus that run shared commands', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('context-beat'));
    const menu = screen.getByRole('menu', { name: 'Score actions' });
    expect(within(menu).getByRole('menuitem', { name: /Edit fret/ })).toBeTruthy();
    const more = openContextSubmenu('More');
    fireEvent.click(within(more).getByRole('menuitem', { name: /Play from here/ }));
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
    expect(document.activeElement).toBe(screen.getByLabelText('Fret'));
    frame.mockRestore();
    delete (window as any).__played;
  });

  it('drops a practice playback range when entering edit mode', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByTestId('choose-range'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Selection inspector').textContent).toBe('Nothing selected');
  });

  it('shows a player error until it is dismissed, closes the File menu when a ribbon menu opens, and switches surfaces from the score', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByTestId('player-error'));
    expect(screen.getByText('Audio could not start.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }));
    expect(screen.queryByText('Audio could not start.')).toBeNull();
    fireEvent.click(screen.getByTestId('player-error'));
    fireEvent.click(screen.getByTestId('player-error-cleared'));
    expect(screen.queryByText('Audio could not start.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const file = document.querySelector<HTMLDetailsElement>('.wb-file-menu')!;
    fireEvent.click(screen.getByText('File', { selector: 'summary' }));
    await waitFor(() => expect(file.open).toBe(true));
    fireEvent.click(document.querySelector<HTMLButtonElement>('.editor-toolbar-menu')!);
    expect(file.open).toBe(false);
    fireEvent.click(screen.getByTestId('close-parts-settings'));
    // An error outside a dialog also shows as a toast, which its dismiss button clears.
    runCommand('Piano keyboard');
    fireEvent.click(screen.getByRole('button', { name: 'Enter C4' }));
    expect(document.querySelector('.score-error-toast')?.textContent).toContain('Select a beat to enter a note.');
    fireEvent.click(document.querySelector<HTMLButtonElement>('.score-error-toast-dismiss')!);
    expect(document.querySelector('.score-error-toast')).toBeNull();

    // Both surfaces at once: picking the surface that is already the editing one leaves only the other.
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Notation' }));
    fireEvent.click(screen.getByTestId('choose-tab-click'));
    fireEvent.click(screen.getByRole('button', { name: 'Tablature' }));
  });

  it('keeps the voice when a typed fret is not a number and the inspector is asked to move', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.change(fretInput(), { target: { value: '1a' } });
    runContextCommand('Voice', 'Voice 2');
    expect(within(screen.getByRole('dialog', { name: 'Edit fret' })).getByRole('alert').textContent).toContain('Enter a whole-number fret before saving or leaving.');
    expect(within(screen.getByRole('dialog', { name: 'Edit fret' })).getByLabelText('Fret')).toBeTruthy();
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
    fireEvent.change(fretInput(), { target: { value: '1a' } });
    fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole-number fret');
    // Leaving with unsaved work asks first; Cancel keeps the work and returns focus.
    fireEvent.change(fretInput(), { target: { value: '3' } });
    fireEvent.click(fretApply());
    const home = screen.getByRole('link', { name: 'Playtab home' });
    home.focus();
    fireEvent.click(home);
    const leave = await screen.findByRole('dialog', { name: 'Unsaved changes', hidden: true });
    fireEvent.click(within(leave).getByRole('button', { name: 'Cancel', hidden: true }));
    expect(assign).not.toHaveBeenCalled();
    // Focus goes back to where it was once the next frame is drawn.
    await waitFor(() => expect(document.activeElement).toBe(home));
    // A fret typed wrong at that moment stops "Save and continue" before anything is saved.
    fireEvent.click(screen.getByRole('link', { name: 'Playtab home' }));
    fireEvent.change(fretInput(), { target: { value: '2b' } });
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

  it('moves a surviving playback range after deleting an earlier measure', async () => {
    const source = '<score-partwise><part><measure/><measure/><measure/></part></score-partwise>';
    const deleted = '<score-partwise><part><measure/><measure/></part></score-partwise>';
    const identity = { nextId: 1, noteIds: [], nextMeasureId: 4, measureIds: ['m1', 'm2', 'm3'], nextBeatId: 1, beatIds: [] };
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity,
      score: { title: 'Imported tune', masterBars: Array.from({ length: value === deleted ? 2 : 3 }, () => ({})),
        tracks: [{ staves: [{ bars: Array.from({ length: value === deleted ? 2 : 3 }, () => ({ voices: [{ beats }] })) }] }] } }));
    deleteMusicXmlMeasure.mockReturnValue({ source: deleted, noteCount: 2, restCount: 0, labelCount: 0 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    fireEvent.click(screen.getByTestId('choose-later-range'));
    runCommand('Delete measure…');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete measure' })).getByRole('button', { name: 'Delete measure', exact: true }));
    expect(readMusicXml.mock.calls.at(-1)?.[3]?.carries).toEqual([
      { kind: 'measure', id: 'm1', address: '0' }, { kind: 'measure', id: 'm3', address: '1' },
    ]);
    expect(screen.getByText('Measure deleted. Playback selection moved with surviving measures.')).toBeTruthy();
    expect(screen.getAllByText('Measure 2 selected').length).toBeGreaterThan(0);
  });

  it.each([1, 2] as const)('adds and removes a two-note tremolo with %s strokes as individual history steps', async strokes => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value,
      score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    tremoloPair.active = true;
    tremoloPair.strokes = null;
    try {
      render(<App />);
      await screen.findByRole('button', { name: /Practice demo/ });
      openImport(); selectFile('import.musicxml', source);
      await screen.findByRole('heading', { name: 'Imported tune' });
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      fireEvent.click(screen.getByTestId('choose-note'));
      const label = `Tremolo between notes, ${strokes} stroke${strokes === 1 ? '' : 's'}`;
      runCommand(label);
      expect(tremoloPair.edit).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0 }, strokes);
      expect(screen.getByText(`Two-note tremolo with ${strokes} stroke${strokes === 1 ? '' : 's'} added.`)).toBeTruthy();
      fireEvent.click(buttonNamed('Undo'));
      tremoloPair.strokes = strokes;
      fireEvent.click(screen.getByTestId('choose-note'));
      runCommand(label);
      expect(tremoloPair.edit).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0 }, null);
      expect(screen.getByText('Two-note tremolo removed.')).toBeTruthy();
      expect(buttonNamed('Undo').getAttribute('title')).toContain('Remove two-note tremolo');
    } finally {
      tremoloPair.active = false;
      tremoloPair.strokes = null;
      tremoloPair.edit.mockClear();
    }
  });

  it('copies a whole range of multiple measures and describes the clipboard without editing the score', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value,
      score: { ...preview.score, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }, { voices: [{ beats }] }] }] }] } }));
    const clipboard = { measures: ['<measure/>', '<measure/>'], meters: ['4/4', '4/4'], staves: [1], tabStaff: 1, title: 'Imported tune' };
    copyMusicXmlMeasures.mockReturnValue(clipboard);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-two-measures'));
    runCommand('Copy passage');
    expect(copyMusicXmlMeasures).toHaveBeenLastCalledWith(source, expect.anything(), 0, 1);
    expect(screen.getByText('Copied 2 measures (1–2).')).toBeTruthy();
    expect(screen.getByText('Clipboard: 2 measures from “Imported tune”.')).toBeTruthy();
    expect(buttonNamed('Undo').hasAttribute('disabled')).toBe(true);
  });

  it('preserves the principal beat identity when removing its last note', async () => {
    const source = '<score-partwise><part id="P1"><measure><attributes><divisions>1</divisions></attributes><note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice></note></measure></part></score-partwise>';
    const removed = source.replace('<pitch><step>G</step><octave>3</octave></pitch>', '<rest/>');
    const identity = { nextId: 2, noteIds: ['n1'], nextMeasureId: 2, measureIds: ['m1'], nextBeatId: 2, beatIds: ['e1'] };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity,
      sourceBeatIdByAddress: new Map([['0:1:0', 'e1']]),
      score: { ...preview.score, tracks: [{ staves: [{ bars: [{ voices: [{ beats: [{
        notes: value === removed ? [] : [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: value === removed,
      }] }] }] }] }] } }));
    removeMusicXmlNotes.mockReturnValue({ source: removed, dependencies: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Remove note');
    expect(readMusicXml.mock.calls.at(-1)?.[3]?.carries).toEqual([
      { kind: 'measure', id: 'm1', address: '0' }, { kind: 'beat', id: 'e1', address: '0:1:0' },
    ]);
    expect(buttonNamed('Undo').getAttribute('title')).toContain('Remove note');
  });

  it('sets a barline across a range and toggles repeated measures without losing their source notes', async () => {
    const source = '<score-partwise><part id="P1"><measure number="1"><note><rest/></note></measure><measure number="2"><note><rest/></note></measure><measure number="3"><note><rest/></note></measure></part></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value,
      score: { ...preview.score, masterBars: [{}, {}, {}], tracks: [{ staves: [{ bars: Array.from({ length: 3 }, () => ({ voices: [{ beats }] })) }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-two-measures'));
    runCommand('Double barline');
    const barred = readMusicXml.mock.calls.at(-1)?.[0] as string;
    expect(barred.match(/<bar-style>light-light<\/bar-style>/g)).toHaveLength(2);
    expect(buttonNamed('Undo').getAttribute('title')).toContain('barline at measure 1–2');
    fireEvent.click(buttonNamed('Undo'));
    fireEvent.click(screen.getByTestId('clear-range'));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    fireEvent.click(screen.getByTestId('choose-repeat-range'));
    runCommand('Measure repeat (%)');
    expect(screen.getByRole('dialog', { name: 'Add measure repeat' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Show this measure as a repeat/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add repeat' }));
    const repeated = readMusicXml.mock.calls.at(-1)?.[0] as string;
    expect(repeated).toContain('<measure-repeat type="start" slashes="1">1</measure-repeat>');
    expect(screen.getByText('Measure repeat added.')).toBeTruthy();
    runCommand('Measure repeat (%)');
    const cleared = readMusicXml.mock.calls.at(-1)?.[0] as string;
    expect(cleared).not.toContain('measure-repeat');
    expect(cleared.match(/<note>/g)).toHaveLength(3);
    expect(screen.getByText('Measure repeat removed.')).toBeTruthy();
  });

  it('sets a barline on one measure, leaves the last measure alone, and holds a repeat back while a fret is pending', async () => {
    const source = '<score-partwise><part id="P1"><measure number="1"><note><rest/></note></measure><measure number="2"><note><rest/></note></measure><measure number="3"><note><rest/></note></measure></part></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value,
      score: { ...preview.score, masterBars: [{}, {}, {}], tracks: [{ staves: [{ bars: Array.from({ length: 3 }, () => ({ voices: [{ beats }] })) }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Double barline');
    expect(buttonNamed('Undo').getAttribute('title')).toContain('Double barline at measure 1 (');
    const lastMeasureTitle = buttonNamed('Undo').getAttribute('title');
    selectMockPlayerPosition(mockTabNote({ measure: 3, beat: 1, noteId: 5 }));
    runCommand('Double barline');
    expect(buttonNamed('Undo').getAttribute('title')).toBe(lastMeasureTitle);

    selectMockPlayerPosition(mockTabNote({ measure: 2, beat: 1, noteId: 3 }));
    fireEvent.change(fretInput(), { target: { value: '7' } });
    runCommand('Measure repeat (%)');
    expect(screen.getByText('Apply the pending fret before adding a measure repeat.')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Edit fret' })).getByRole('button', { name: 'Cancel' }));

    // The choice is for a score that has since changed: Undo lands between opening the dialog and applying it.
    runCommand('Measure repeat (%)');
    const repeatDialog = screen.getByRole('dialog', { name: 'Add measure repeat' });
    fireEvent.click(buttonNamed('Undo'));
    fireEvent.click(within(repeatDialog).getByRole('button', { name: 'Add repeat' }));
    // The refusal closes the dialog and says why in the error toast; no repeat is written.
    expect(within(repeatDialog).queryByRole('button', { name: 'Add repeat' })).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('The score changed since this repeat choice was opened. Open it again.');
    expect(screen.queryByText('Measure repeat added.')).toBeNull();
  });

  it('writes a repeat in an imported score with its source identities, and unrepeats a range of measures in one step', async () => {
    const source = '<score-partwise><part id="P1"><measure number="1"><note><rest/></note></measure><measure number="2"><note><rest/></note></measure><measure number="3"><note><rest/></note></measure></part></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    const identity = { nextId: 2, noteIds: ['n1'], nextMeasureId: 2, measureIds: ['m1', 'm2', 'm3'], nextBeatId: 2, beatIds: ['e1'] };
    readMusicXml.mockImplementation((value: string) => {
      const count = [...value.matchAll(/<measure(?=\s)/g)].length;
      return { ...preview, source: value, sourceIdentity: identity, score: { ...preview.score,
        masterBars: Array.from({ length: count }, () => ({ timeSignatureNumerator: 4, timeSignatureDenominator: 4 })),
        tracks: [{ staves: [{ bars: Array.from({ length: count }, () => ({ voices: [{ beats }] })) }] }] } };
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    runCommand('Measure repeat (%)');
    fireEvent.click(screen.getByRole('radio', { name: /Show this measure as a repeat/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add repeat' }));
    expect(readMusicXml.mock.calls.at(-1)?.[0]).toContain('<measure-repeat type="start"');
    expect(readMusicXml.mock.calls.at(-1)?.[3]).toEqual({ source: expect.any(String), map: identity, carries: [] });
    expect(screen.getByText('Measure repeat added.')).toBeTruthy();

    // Measure 2 is now a repeat; a range over measures 2 and 3 turns the repeat off for both.
    fireEvent.click(screen.getByTestId('choose-repeat-range'));
    selectMockPlayerPosition(mockTabNote({ measure: 2, beat: 1, noteId: 3 }));
    runCommand('Measure repeat (%)');
    expect(buttonNamed('Undo').getAttribute('title')).toContain('Unrepeat measure 2–3');
    expect(readMusicXml.mock.calls.at(-1)?.[0]).not.toContain('<measure-repeat type="start"');
  });

  it('reports a measure repeat that the native score cannot be read for', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    readMusicXml.mockImplementationOnce(() => { throw new Error('The score could not be read.'); });
    runCommand('Measure repeat (%)');
    expect(screen.getByText('The score could not be read.')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Add measure repeat' })?.hasAttribute('open')).not.toBe(true);
  });

  it('inserts a new repeat after the selected measure when that placement is chosen', async () => {
    const measure = `<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>G</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><notations><technical><string>3</string><fret>0</fret></technical></notations></note></measure>`;
    const source = `<score-partwise><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${measure}</part></score-partwise>`;
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1, realValue: 55, realValueWithoutHarmonic: 55 }], playbackStart: 0, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => {
      const count = [...value.matchAll(/<measure(?=\s)/g)].length;
      return { ...preview, source: value, score: { ...preview.score,
        masterBars: Array.from({ length: count }, () => ({ timeSignatureNumerator: 4, timeSignatureDenominator: 4 })),
        tracks: [{ staves: [{ bars: Array.from({ length: count }, () => ({ voices: [{ beats }] })) }] }] } };
    });
    insertMusicXmlMeasure.mockImplementation((value, model, index, placement) => insertMusicXmlMeasureImpl(value, model as any, index, placement));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Measure repeat (%)');
    fireEvent.click(screen.getByRole('radio', { name: /Insert a repeat measure after/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add repeat' }));
    const repeated = readMusicXml.mock.calls.at(-1)?.[0] as string;
    expect([...repeated.matchAll(/<measure(?=\s)/g)]).toHaveLength(2);
    const measures = [...repeated.matchAll(/<measure(?=\s)[^>]*>([\s\S]*?)<\/measure>/g)].map(match => match[1]);
    expect(measures[0]).not.toContain('<measure-repeat');
    expect(measures[1]).toContain('<measure-repeat type="start"');
    expect(measures[1]).toContain('<rest/>');
    expect(screen.getByText('Measure repeat added.')).toBeTruthy();
  });

  it('keeps the first selected measure and inserts repeats before the later measures in a range', async () => {
    const measure = (number: number) => `<measure number="${number}"><attributes><divisions>1</divisions>${number === 1 ? '<time><beats>4</beats><beat-type>4</beat-type></time>' : ''}</attributes><note><pitch><step>G</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><notations><technical><string>3</string><fret>0</fret></technical></notations></note></measure>`;
    const source = `<score-partwise><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${[1, 2, 3].map(measure).join('')}</part></score-partwise>`;
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1, realValue: 55, realValueWithoutHarmonic: 55 }], playbackStart: 0, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => {
      const count = [...value.matchAll(/<measure(?=\s)/g)].length;
      return { ...preview, source: value, score: { ...preview.score,
        masterBars: Array.from({ length: count }, () => ({ timeSignatureNumerator: 4, timeSignatureDenominator: 4 })),
        tracks: [{ staves: [{ bars: Array.from({ length: count }, () => ({ voices: [{ beats }] })) }] }] } };
    });
    insertMusicXmlMeasure.mockImplementation((value, model, index, placement) => insertMusicXmlMeasureImpl(value, model as any, index, placement));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-next-note'));
    fireEvent.click(screen.getByTestId('choose-repeat-range'));
    runCommand('Measure repeat (%)');
    fireEvent.click(screen.getByRole('button', { name: 'Add repeat' }));
    const repeated = readMusicXml.mock.calls.at(-1)?.[0] as string;
    const measures = [...repeated.matchAll(/<measure(?=\s)[^>]*>([\s\S]*?)<\/measure>/g)].map(match => match[1]);
    expect(measures).toHaveLength(4);
    expect(measures[0]).not.toContain('<measure-repeat');
    expect(measures[1]).not.toContain('<measure-repeat');
    expect(measures[2]).toContain('<measure-repeat type="start"');
    expect(measures[2]).toContain('<rest/>');
    expect(measures[3]).not.toContain('<measure-repeat type="start"');
    expect(screen.getByText('Measure repeat added.')).toBeTruthy();
  });

  it('clears a partial range across measure boundaries with no selected note and collects shared dependencies once', async () => {
    const source = '<score-partwise><part><measure/><measure/><measure/></part></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value,
      score: { ...preview.score, masterBars: [{}, {}, {}], tracks: [{ staves: [{ bars: Array.from({ length: 3 }, () => ({ voices: [{ beats }] })) }] }] } }));
    removeMusicXmlNotes.mockImplementation((value: string) => ({ source: `${value}<!--removed-->`, dependencies: ['tie'] }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    openImport(); selectFile('import.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-partial-range'));
    fireEvent.click(screen.getByTestId('clear-selection'));
    runCommand('Clear to rests…');
    expect(removeMusicXmlNotes.mock.calls.map(call => call[2])).toEqual([
      { measure: 0, beat: 1, voice: 0 }, { measure: 1, beat: 0, voice: 0 },
      { measure: 1, beat: 1, voice: 0 }, { measure: 2, beat: 0, voice: 0 },
    ]);
    expect(cutMusicXmlMeasures).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Clear range' });
    expect(dialog.textContent).toContain('4 notes');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear', exact: true }));
    expect(screen.getByText('Cleared M1 B2 – M3 B1; it now holds rests.')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Selection beat' })).toBeNull();
    expect(buttonNamed('Undo').getAttribute('title')).toContain('Clear M1 B2 – M3 B1');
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
    // A sign-out the server refuses is reported and leaves the page where it is.
    assign.mockClear();
    fetchMock.mockResolvedValueOnce(response({ error: 'Could not sign out.' }, false, 500));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not sign out');
    expect(assign).not.toHaveBeenCalled();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    root.remove();
  });

  it('keeps a cleared selection cleared when retained controls run after it is gone', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    // These public command callbacks retain their guard even when invoked by
    // a consumer rather than through their disabled React buttons.
    act(() => {
      retainedControls.commands!['duration-8'].run(document.body);
      retainedControls.commands!['apply-fret'].run(document.body);
    });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
    expect(promoteNativeScore).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByTestId('choose-note'));
    const staleVoiceCommand = retainedControls.commands!['voice-2'];
    fireEvent.click(screen.getByTestId('clear-note-selection'));
    act(() => staleVoiceCommand.run(document.body));
    expect(screen.queryByLabelText('Fret')).toBeNull();
    expect(screen.getByLabelText('Selection inspector').textContent).toBe('Nothing selected');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
  });

  it('refuses retained range commands when their voice is absent from the rendered revision', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('range.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-stale-voice-range'));
    // A queued command must also defend itself after its rendering context
    // changed, even if its new UI representation has become disabled.
    for (const [command, message] of [
      ['hairpin-crescendo', 'Select the notes the hairpin covers.'],
      ['slur', 'Select the notes the slur covers.'],
      ['ottava-8va', 'Select the notes the octave line covers.'],
      ['pedal', 'A pedal mark needs at least two beats'],
    ]) {
      act(() => retainedControls.commands![command].run(document.body));
      expect(screen.getByRole('alert').textContent).toContain(message);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
    }
    act(() => retainedControls.commands!['clear-range'].run(document.body));
    expect(screen.getByText('The selected range already holds only rests.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('choose-next-note'));
    act(() => retainedControls.commands!['trill-line'].run(document.body));
    expect(screen.getByRole('alert').textContent).toContain('A trill line needs at least two');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
  });

  it('refuses a queued time-based marking when a grace note has lost its principal beat', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const grace = { notes: [{ string: 3, fret: 2, id: 5 }], playbackStart: 0, graceType: 1,
      graceIndex: 0, graceGroup: { id: 'g1' }, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [grace] }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('orphan-grace.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-grace'));
    act(() => retainedControls.commands!['dynamic-f'].run(document.body));
    expect(screen.getByRole('alert').textContent).toContain('This grace note has no note after it to place that on.');
    expect(notationMocks.setMusicXmlDynamic).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
  });

  it('distinguishes whole-measure selection across voices from a partial range in voice two', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1, 2].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats }, { beats }] }] }] }] } }));
    feelMocks.measureTabVoices.mockReturnValue(['1', '2']);
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
      render(<App />);
      await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
      openImport(); selectFile('voices.musicxml', source);
      await screen.findByRole('heading', { name: 'Imported tune' });
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      fireEvent.click(screen.getByTestId('choose-note'));
      runCommand('Select measure');
      expect(screen.getAllByText('Measure 1 selected, all voices')).toHaveLength(1);
      fireEvent.click(screen.getByTestId('choose-stale-voice-range'));
      expect(screen.getAllByText('M1 B1 – M1 B2 selected, voice 2')).toHaveLength(1);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
    } finally {
      feelMocks.measureTabVoices.mockReturnValue(['1']);
    }
  });

  it.each([false, true])('carries the duration typed in note input to each note entered after it [session identities: %s]', async (withIdentity) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    promoteNativeScore.mockReturnValue('<score-partwise/>');
    changeMusicXmlDuration.mockReturnValue('<score-partwise><resized/></score-partwise>');
    readMusicXml.mockImplementation((source: string, filename: string) => ({ ...preview, source, filename,
      score: { title: score.title, masterBars: [{}], tracks: [{ staves: [{ tuning: [62, 57, 50, 45], capo: 0, bars: [] }] }] } }));
    addMusicXmlNote.mockReturnValue('<score-partwise><resized/><note/></score-partwise>');
    inspectMusicXmlDuration.mockReturnValue({ denominator: 4, dots: 0, rest: true });
    const sessionIdentity = withIdentity ? retainPreviewIdentities(readMusicXml) : undefined;
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    selectSurface('Notation');
    fireEvent.click(screen.getByTestId('choose-empty'));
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
    changeMusicXmlDuration.mockReturnValue('<score-partwise><resized/></score-partwise>');
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-5'));
    changeMusicXmlDuration.mockClear();
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.click(screen.getByTestId('key-c'));
    expect(changeMusicXmlDuration).not.toHaveBeenCalled();
    expect(addMusicXmlNote).toHaveBeenLastCalledWith('<score-partwise><resized/></score-partwise>', expect.anything(), expect.objectContaining({ measure: 0, beat: 1, voice: 0 }));
    if (sessionIdentity) expect(readMusicXml.mock.calls.some(call => (call[3] as { map?: unknown } | undefined)?.map === sessionIdentity)).toBe(true);
    else expect(readMusicXml.mock.calls.every(call => call[3] === undefined)).toBe(true);
  });

  it('carries the imported measure identity when adding a note to an empty beat', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false },
      { notes: [], playbackStart: 480, graceType: 0, isRest: true }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ tuning: [62, 59, 55, 50, 67], capo: 0, bars: [{ voices: [{ beats }] }] }] }] } }));
    const identity = retainPreviewIdentities(readMusicXml);
    addMusicXmlNote.mockReturnValue('<score-partwise><added/></score-partwise>');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport(); selectFile('empty-beat.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-empty'));
    fireEvent.change(fretInput(), { target: { value: '3' } });
    fireEvent.click(fretApply());
    expect(addMusicXmlNote).toHaveBeenCalledWith(source, expect.anything(), { measure: 0, beat: 1, voice: 0, string: 2, fret: 3 });
    expect(readMusicXml).toHaveBeenLastCalledWith('<score-partwise><added/></score-partwise>', expect.any(String), expect.any(String),
      expect.objectContaining({ source, map: identity, carries: expect.arrayContaining([{ kind: 'measure', id: 'm1', address: '0' }]) }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(false);
  });

  it.each([false, true])('cancels dependent note removal from a focused SVG safely [grace: %s]', async (grace) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 2, id: 5 }], playbackStart: 0, graceType: grace ? 1 : 0, isRest: false },
      { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 480, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    const result = { source: '<score-partwise removed="true"/>', dependencies: ['slur'] };
    removeMusicXmlNotes.mockReturnValue(result); removeMusicXmlGrace.mockReturnValue(result);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport(); selectFile('svg-removal.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId(grace ? 'choose-grace' : 'choose-note'));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('tabindex', '0'); document.body.append(svg); svg.focus();
    try {
      expect(document.activeElement).toBe(svg);
      act(() => retainedControls.commands!['remove-note'].run(document.body));
      const dialog = screen.getByRole('dialog', { name: 'Confirm note removal' });
      expect(dialog.textContent).toContain('slur');
      const engine = grace ? removeMusicXmlGrace : removeMusicXmlNotes;
      expect(engine).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0, string: 3 });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(document.activeElement).not.toBe(svg);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
      expect(readMusicXml.mock.calls.some(call => call[0] === result.source)).toBe(false);
    } finally { svg.remove(); }
  });

  it('opens a default bend draft for an unmapped staff selection without changing history', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-notation-note'));
    act(() => retainedControls.commands!.bend.run(document.body));
    const dialog = screen.getByRole('dialog', { name: 'Bend' });
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Amount').value).toBe('2');
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Shape').value).toBe('bend');
    expect(within(dialog).queryByRole('button', { name: 'Remove bend' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
    expect(setMusicXmlBend).not.toHaveBeenCalled();
  });

  it('uses the default instrument when a new-score callback supplies an unavailable preset', async () => {
    const source = '<score-partwise><part/></score-partwise>';
    createBlankMusicXml.mockReturnValue(source);
    readMusicXml.mockImplementation((value: string, filename: string) => ({ ...preview, source: value, filename }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    let error: string | null | undefined;
    act(() => { error = retainedControls.create!({ title: 'Fallback score', tempo: '96', numerator: '4', denominator: '4', measures: '2',
      tuning: [62, 59, 55, 50, 67], fifthNut: 5, instrument: 'retired-preset', others: [] }); });
    expect(error).toBeNull();
    expect(createBlankMusicXml).toHaveBeenCalledWith({ title: 'Fallback score', tempo: 96, numerator: 4, denominator: 4, measures: 2,
      tuning: [62, 59, 55, 50, 67], fifthNut: 5, part: undefined });
    expect(screen.getByRole('heading', { name: 'Fallback score' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads drum sticking from the principal beat when a grace note is selected', async () => {
    const source = '<score-partwise><part/></score-partwise>';
    const beats = [{ notes: [{ string: 3, fret: 2, id: 5 }], playbackStart: 0, graceType: 1, isRest: false },
      { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 480, graceType: 0, isRest: false }];
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ playbackInfo: { primaryChannel: 9 }, staves: [{ tuning: [36, 38, 42], bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport(); selectFile('drum-grace.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-grace'));
    expect(notationMocks.inspectSticking).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 1, voice: 0 });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
  });

  it('handles range deletion with a focused SVG opener without treating it as an HTML control', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    cutMusicXmlMeasures.mockReturnValue({ source: '<score-partwise><rests/></score-partwise>', notes: 2, labels: 0, lyrics: 0, spans: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport(); selectFile('svg-range.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    fireEvent.click(screen.getByTestId('choose-range'));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('tabindex', '0'); document.body.append(svg); svg.focus();
    try {
      expect(document.activeElement).toBe(svg);
      fireEvent.click(screen.getByTestId('key-Backspace'));
      const dialog = screen.getByRole('dialog', { name: 'Clear range' });
      expect(dialog.textContent).toContain('Clear measure 1?');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(document.activeElement).not.toBe(svg);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
    } finally { svg.remove(); }
  });

  it('opens an empty standalone text draft when an imported preview has no optional lyrics field', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, lyricsSection: undefined }));
    setMusicXmlStandaloneLyrics.mockReturnValue('<score-partwise><lyrics/></score-partwise>');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport(); selectFile('no-lyrics.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    runCommand('Lyrics & chords…');
    const dialog = screen.getByRole('dialog', { name: 'Lyrics and chords text' });
    expect(within(dialog).getByLabelText<HTMLTextAreaElement>('Lyrics and chords text').value).toBe('');
    fireEvent.change(within(dialog).getByLabelText('Lyrics and chords text'), { target: { value: 'Verse' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply text' }));
    expect(setMusicXmlStandaloneLyrics).toHaveBeenCalledWith(source, 'Verse');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(false);
  });

  it('uses safe part labels when an imported track has no name metadata', async () => {
    const source = '<score-partwise version="4.0"><part id="P1"/><part id="P2"/></score-partwise>';
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, partIds: ['P1', 'P2'],
      score: { ...preview.score, tracks: [{ name: 'Banjo', staves: [{ tuning: [62, 59, 55, 50, 67], bars: [] }] }, { staves: [] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport(); selectFile('unnamed-part.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('move-part'));
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain('Move part up');
    fireEvent.click(screen.getByTestId('remove-part'));
    const dialog = screen.getByRole('dialog', { name: 'Remove part' });
    expect(dialog.textContent).toContain('this part');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([false, true])('adds or edits grace notes after the selected beat: existing=%s', async (existing) => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beat = { notes: [{ string: 3, fret: 0, id: 1 }], playbackStart: 0, graceType: 0, isRest: false };
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score,
      tracks: [{ staves: [{ bars: [{ voices: [{ beats: [beat] }] }] }] }] } }));
    const events = [{ denominator: 16, notes: [{ string: 3, fret: 2, transition: 'none' }] }];
    inspectMusicXmlGraceGroup.mockImplementation((_source: string, _score: unknown, _position: unknown, placement: string) =>
      ({ destination: 0, graceBeats: existing && placement === 'after' ? events : [], readOnly: [], connections: [] }));
    applyMusicXmlGraceGroup.mockReturnValue('<score-partwise><after-grace/></score-partwise>');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport(); selectFile('after-grace.musicxml', source);
    await screen.findByRole('heading', { name: 'Imported tune' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    runCommand('Add grace…');
    const dialog = screen.getByRole('dialog', { name: /(?:Add|Edit).*grace group/ });
    const placement = within(dialog).getByLabelText<HTMLSelectElement>('Grace position');
    if (existing) expect(placement.value).toBe('after');
    else fireEvent.change(placement, { target: { value: 'after' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply grace group' }));
    expect(applyMusicXmlGraceGroup).toHaveBeenLastCalledWith(source, expect.anything(), { measure: 0, beat: 0, voice: 0 }, expect.any(Array), 'after');
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('title')).toContain(`${existing ? 'Edit' : 'Add'} grace group after a beat`);
    expect(screen.getByText(existing ? 'Grace group updated.' : 'Grace group added after the selected beat.')).toBeTruthy();
  });

  it('takes a pedal mark and a trill line off the selected beat, and says when no trill line is there', async () => {
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    // The part is a piano: the toolbox offers its Pedal group only for a keyboard part.
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ name: 'Piano', staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    // A full stop means a dotted duration only while entering notes; otherwise it is left alone.
    fireEvent.click(screen.getByTestId('key-.'));
    expect(screen.queryByRole('alert')).toBeNull();
    try {
      notationMocks.inspectMusicXmlPedal.mockReturnValue(true);
      fireEvent.click(screen.getByTestId('choose-note'));
      runCommand('Pedal mark');
      expect(notationMocks.removeMusicXmlPedal).toHaveBeenCalled();
      expect(screen.getByText('Pedal removed.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      // A hairpin the beat is under is taken off by the toolbox's own button for that hairpin.
      notationMocks.inspectMusicXmlDynamics.mockReturnValue({ dynamic: null, hairpin: 'crescendo' });
      fireEvent.click(screen.getByTestId('choose-note'));
      runCommand('Crescendo');
      expect(notationMocks.removeMusicXmlHairpin).toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      notationMocks.inspectMusicXmlDynamics.mockReturnValue({ dynamic: null, hairpin: null });
      trillLine.under = true;
      trillLine.extent = [{ measure: 0, beat: 0, voice: 0 }];
      fireEvent.click(screen.getByTestId('choose-note'));
      runCommand('Trill line');
      expect(screen.getByText('Trill line removed.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      trillLine.extent = [];
      fireEvent.click(screen.getByTestId('choose-note'));
      runCommand('Trill line');
      expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('not under a trill line'))).toBe(true);
    } finally {
      notationMocks.inspectMusicXmlPedal.mockReturnValue(false);
      trillLine.under = false;
    }
  });

  it('adds the note clicked on the staff at the string and fret it plays on', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await screen.findByRole('button', { name: /Practice demo/ });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-staff-pitch'));
    const suggested = staffSuggestion(55, null, demo);
    expect(suggested).toBeTruthy();
    const string = String(suggested!.string);
    runContextCommand('Add written pitch', `Add G3 · fret ${suggested!.fret}`);
    const fret = String(suggested!.fret);
    // Adding from a staff pitch uses its suggested playable string and fret.
    expect(screen.getByText(`Fret ${fret}`)).toBeTruthy();
    expect(screen.getByText(`String ${string}`)).toBeTruthy();
  });

  it('marks, spans and spells the selected beat from the notation palette, each as one undo step', async () => {
    const mocks = notationMocks;
    const source = '<score-partwise version="4.0"><part/></score-partwise>';
    const beats = [0, 1].map(index => ({ notes: [{ string: 3, fret: index, id: index + 1 }], playbackStart: index * 480, graceType: 0, isRest: false }));
    // The part is a piano: the toolbox offers its Pedal group only for a keyboard part.
    readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, score: { ...preview.score, tracks: [{ name: 'Piano', staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toBeTruthy());
    openImport();
    selectFile('import.musicxml', source);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Imported tune' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByTestId('choose-note'));
    const at = { measure: 0, beat: 0, voice: 0 };
    const pressed = (name: string) => withRibbonCommand(name, element => element.getAttribute('aria-pressed'));
    const undo = () => fireEvent.click(buttonNamed('Undo'));
    const reselect = () => fireEvent.click(screen.getByTestId('choose-note'));
    try {
      // A mark, then the same mark taken off.
      runCommand('Staccato');
      expect(mocks.setMusicXmlMarks).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'staccato', true);
      expect(screen.getByText('Staccato added.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlMarks.mockReturnValue({ rest: false, marks: ['staccato'] });
      reselect();
      expect(pressed('Staccato')).toBe('true');
      runCommand('Staccato');
      expect(mocks.setMusicXmlMarks).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'staccato', false);
      expect(screen.getByText('Staccato removed.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlMarks.mockReturnValue({ rest: false, marks: [] });

      // Dynamics toggle on a beat.
      runCommand('Mezzo forte (mf)');
      expect(mocks.setMusicXmlDynamic).toHaveBeenLastCalledWith(source, expect.anything(), at, 'mf');
      expect(screen.getByText('Dynamic mf set.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlDynamics.mockReturnValue({ dynamic: 'mf', hairpin: 'crescendo' });
      reselect();
      expect(pressed('Mezzo forte (mf)')).toBe('true');
      runCommand('Mezzo forte (mf)');
      expect(mocks.setMusicXmlDynamic).toHaveBeenLastCalledWith(source, expect.anything(), at, null);
      expect(screen.getByText('Dynamic removed.')).toBeTruthy();
      undo();
      // A hairpin the beat is under is taken out by the same button.
      expect(pressed('Crescendo')).toBe('true');
      runCommand('Crescendo');
      expect(mocks.removeMusicXmlHairpin).toHaveBeenLastCalledWith(source, expect.anything(), at);
      expect(screen.getByText('Crescendo removed.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlDynamics.mockReturnValue({ dynamic: null, hairpin: null });
      reselect();
      runCommand('Diminuendo');
      expect(mocks.addMusicXmlHairpin).toHaveBeenLastCalledWith(source, expect.anything(), at, at, 'diminuendo');
      expect(screen.getByText('Diminuendo added.')).toBeTruthy();
      undo();

      // Slurs, glissandi and octave lines.
      runCommand('Slur');
      expect(mocks.addMusicXmlSlur).toHaveBeenLastCalledWith(source, expect.anything(), at, null);
      undo();
      runCommand('Glissando');
      expect(mocks.addMusicXmlGlissando).toHaveBeenLastCalledWith(source, expect.anything(), at);
      undo();
      runCommand('8va (octave higher)');
      expect(mocks.addMusicXmlOttava).toHaveBeenLastCalledWith(source, expect.anything(), at, at, '8va');
      expect(screen.getByText('8va line added.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: true, glissando: true, ottava: '8va' });
      reselect();
      runCommand('Slur');
      expect(mocks.removeMusicXmlSlur).toHaveBeenLastCalledWith(source, expect.anything(), at);
      undo();
      runCommand('Glissando');
      expect(mocks.removeMusicXmlGlissando).toHaveBeenLastCalledWith(source, expect.anything(), at);
      undo();
      runCommand('8va (octave higher)');
      expect(mocks.removeMusicXmlOttava).toHaveBeenLastCalledWith(source, expect.anything(), at);
      undo();
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: false, glissando: false, ottava: null });
      reselect();

      // Spelling and moving pitch.
      runCommand('Flat (♭)');
      expect(mocks.setMusicXmlSpelling).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'flat');
      expect(screen.getByText('Spelled as flat (♭).')).toBeTruthy();
      undo();
      expect(commandDisabled('Natural (♮)')).toBe(true);
      runCommand('Raise a semitone');
      expect(mocks.transposeMusicXmlBeats).toHaveBeenLastCalledWith(source, expect.anything(), [at], 1);
      undo();
      runCommand('Lower an octave');
      expect(mocks.transposeMusicXmlBeats).toHaveBeenLastCalledWith(source, expect.anything(), [at], -12);
      undo();

      // Stem direction and notehead shape.
      runCommand('Stem down');
      expect(mocks.setMusicXmlStems).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'down');
      expect(screen.getByText('Stem down set.')).toBeTruthy();
      undo();
      expect(pressed('Automatic stem')).toBe('true');
      runCommand('Break the beam after this beat');
      expect(mocks.setMusicXmlBeams).toHaveBeenLastCalledWith(source, expect.anything(), [at], 'split');
      undo();
      runCommand('X notehead');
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
      runCommand('Accent');
      expect(mocks.setMusicXmlMarks).toHaveBeenLastCalledWith(source, expect.anything(), both, 'accent', true);
      expect(screen.getByText('Accent added on the range.')).toBeTruthy();
      undo();
      runCommand('Crescendo');
      expect(mocks.addMusicXmlHairpin).toHaveBeenLastCalledWith(source, expect.anything(), both[0], both[1], 'crescendo');
      undo();
      runCommand('Slur');
      expect(mocks.addMusicXmlSlurRange).toHaveBeenLastCalledWith(source, expect.anything(), expect.arrayContaining([both[0], both[1]]));
      undo();
      runCommand('15ma (two octaves higher)');
      expect(mocks.addMusicXmlOttavaRange).toHaveBeenLastCalledWith(source, expect.anything(), expect.arrayContaining([both[0], both[1]]), '15ma');
      undo();
      runCommand('Raise an octave');
      expect(mocks.transposeMusicXmlBeats).toHaveBeenLastCalledWith(source, expect.anything(), both, 12);
      undo();

      // Over the range, a slur and an octave line under the anchor are taken out of every voice in it.
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: true, glissando: false, ottava: '15ma' });
      fireEvent.click(screen.getByTestId('choose-range'));
      runCommand('Slur');
      expect(mocks.removeMusicXmlSlurRange).toHaveBeenLastCalledWith(source, expect.anything(), at, expect.arrayContaining([both[0], both[1]]));
      undo();
      runCommand('15ma (two octaves higher)');
      expect(mocks.removeMusicXmlOttavaRange).toHaveBeenLastCalledWith(source, expect.anything(), at, expect.arrayContaining([both[0], both[1]]));
      undo();
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: false, glissando: false, ottava: null });
      fireEvent.click(screen.getByTestId('choose-range'));

      // An engine refusal is shown and nothing is recorded.
      mocks.setMusicXmlMarks.mockImplementationOnce(() => { throw new Error('Staccato needs a note; a rest cannot take it.'); });
      runCommand('Staccato');
      expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('needs a note'))).toBe(true);
      expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);

      // Colour, courtesy accidental, cue note, pedal and sticking go through the same single-step path.
      runCommand('Red notes');
      expect(mocks.setMusicXmlColors).toHaveBeenLastCalledWith(source, expect.anything(), both, 'red');
      expect(screen.getByText('Colour red set.')).toBeTruthy();
      undo();
      runCommand('Automatic colour');
      expect(screen.getByText('Colour cleared.')).toBeTruthy();
      undo();
      runCommand('Courtesy accidental (in parentheses)');
      expect(mocks.setMusicXmlCourtesy).toHaveBeenCalled();
      undo();
      runCommand('Cue note');
      expect(mocks.setMusicXmlCues).toHaveBeenLastCalledWith(source, expect.anything(), both, true);
      undo();
      mocks.inspectMusicXmlSpelling.mockReturnValue({ spelling: 'sharp', available: ['auto', 'sharp', 'flat'], courtesy: true } as any);
      mocks.inspectMusicXmlNoteStyle.mockReturnValue({ stem: 'auto', notehead: 'normal', cue: true, rest: false });
      reselect();
      runCommand('Courtesy accidental (in parentheses)');
      expect(mocks.setMusicXmlCourtesy).toHaveBeenLastCalledWith(source, expect.anything(), both, false);
      expect(screen.getByText('Parentheses removed.')).toBeTruthy();
      undo();
      runCommand('Cue note');
      expect(mocks.setMusicXmlCues).toHaveBeenLastCalledWith(source, expect.anything(), both, false);
      expect(screen.getByText('Cue note cleared.')).toBeTruthy();
      undo();
      mocks.inspectMusicXmlSpelling.mockReturnValue({ spelling: null, available: ['auto', 'sharp', 'flat'], courtesy: null, quarter: 'quarter-sharp' } as any);
      reselect();
      runCommand('Quarter sharp (quarter tone)');
      expect(mocks.setMusicXmlQuarterTone).toHaveBeenLastCalledWith(source, expect.anything(), both, null);
      expect(screen.getByText('Quarter tone removed.')).toBeTruthy();
      undo();
      runCommand('Pedal mark');
      expect(screen.getByText(/Pedal added\.|A pedal mark needs at least two beats/)).toBeTruthy();
      // The measure-level commands run the engines that read the real source, so a fake source is refused.
      runCommand('Measure repeat (%)');
      const repeatDialog = screen.getByRole('dialog', { name: 'Add measure repeat' });
      fireEvent.click(within(repeatDialog).getByRole('button', { name: 'Add repeat' }));
      expect(within(repeatDialog).getByRole('alert')).toBeTruthy();
      fireEvent.click(within(repeatDialog).getByRole('button', { name: 'Cancel' }));
      expect(commandDisabled('Double barline')).toBe(true);
      expect(commandDisabled('System break')).toBe(true);
      runCommand('Trill line');

      // A grace note takes its own marks and a slur to its note; its dynamics go on that note.
      // The range above is still selected, so clear it first: a grace note with no range takes the grace slur.
      fireEvent.click(screen.getByTestId('clear-range'));
      fireEvent.click(screen.getByTestId('choose-grace'));
      expect(commandDisabled('Staccato')).toBe(false);
      expect(commandDisabled('Glissando')).toBe(false);
      expect(commandDisabled('Slur')).toBe(false);
      runCommand('Slur');
      expect(mocks.addMusicXmlGraceSlur).toHaveBeenCalledTimes(1);
      expect(mocks.addMusicXmlGraceSlur).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.anything(), 'slur');
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: true, glissando: false, ottava: null });
      fireEvent.click(screen.getByTestId('choose-grace'));
      runCommand('Slur');
      expect(mocks.removeMusicXmlGraceSlur).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.anything(), 'slur');
      expect(screen.getByText('Slur removed.')).toBeTruthy();
      // A dynamic, hairpin or octave line set on a grace note goes on the note it leads to.
      fireEvent.click(screen.getByTestId('choose-grace'));
      runCommand('Mezzo forte (mf)');
      expect(mocks.setMusicXmlDynamic).toHaveBeenLastCalledWith(expect.any(String), expect.anything(), { measure: 0, beat: 1, voice: 0 }, 'mf');
    } finally {
      for (const mock of Object.values(mocks)) mock.mockClear();
      mocks.inspectMusicXmlSpelling.mockReturnValue({ spelling: 'auto', available: ['auto', 'sharp', 'flat'] });
      mocks.inspectMusicXmlMarks.mockReturnValue({ rest: false, marks: [] });
      mocks.inspectMusicXmlDynamics.mockReturnValue({ dynamic: null, hairpin: null });
      mocks.inspectMusicXmlSpanners.mockReturnValue({ slur: false, glissando: false, ottava: null });
      mocks.inspectMusicXmlNoteStyle.mockReturnValue({ stem: 'auto', notehead: 'normal', rest: false });
    }
  }, 45000);

  it('slurs a selected range that starts on a grace note across the whole range', async () => {
    const mocks = notationMocks;
    for (const mock of Object.values(mocks)) mock.mockClear();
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
    fireEvent.click(screen.getByTestId('choose-range'));
    fireEvent.click(screen.getByTestId('choose-grace-in-range'));
    runCommand('Slur');
    expect(mocks.addMusicXmlSlurRange).toHaveBeenLastCalledWith(source, expect.anything(), expect.arrayContaining([{ measure: 0, beat: 0, voice: 0 }, { measure: 0, beat: 1, voice: 0 }]));
    expect(mocks.addMusicXmlGraceSlur).not.toHaveBeenCalled();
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
    fireEvent.change(fretInput(), { target: { value: '4' } });
    fireEvent.click(fretApply());
    expect(screen.getByRole('alert').textContent).toContain('The selected source note is no longer available');
    // The engine cannot read the source, or refuses the edit.
    musicXmlEditorState.mockImplementation(() => { throw new Error('This source cannot be read.'); });
    fireEvent.click(fretApply());
    expect(screen.getByRole('alert').textContent).toContain('This source cannot be read.');
    // A fret out of range, or the one already there, is not applied.
    musicXmlEditorState.mockReturnValue({ notes: [] });
    fireEvent.change(fretInput(), { target: { value: '40' } });
    fireEvent.click(fretApply());
    expect(screen.getByRole('alert').textContent).toContain('Frets must be whole numbers from 0 to 36.');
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
    selectSurface('Notation');
    fireEvent.click(screen.getByTestId('key-3'));
    expect(screen.getAllByRole('alert').map(item => item.textContent).join(' ')).toContain('tuplet');
    // Outside a tuplet, a value the editor cannot read is left alone.
    inspectMusicXmlTriplet.mockReturnValue({ triplet: false, canRemove: false });
    inspectMusicXmlDuration.mockReturnValue({ denominator: null, dots: 0, rest: false, reason: 'Kept as written' });
    fireEvent.click(screen.getByTestId('choose-next-note'));
    fireEvent.click(screen.getByTestId('key-3'));
    expect(changeMusicXmlDuration).not.toHaveBeenCalled();
    // In tablature, a digit where there is no string is not a fret.
    selectSurface('Tablature');
    fireEvent.click(screen.getByTestId('choose-staff-pitch'));
    fireEvent.click(screen.getByTestId('key-3'));
    expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled')).toBe(true);
  }, 60000);
});
