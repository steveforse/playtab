// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demo } from '../../app/frontend/music/score';
import { keysAt } from '../../app/frontend/music/percussionMap';
import { scoreFontFamilies } from '../../app/frontend/appearance';
import soundFontBanks from 'playtab:soundfonts';

HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
HTMLDialogElement.prototype.close ??= function () { this.open = false; };

const alphaTab = vi.hoisted(() => {
  class EventBus<T = unknown> {
    listeners: ((event: T) => void)[] = [];
    // Like alphaTab's, subscribing returns the function that unsubscribes.
    on(listener: (event: T) => void) { this.listeners.push(listener); return () => { this.listeners = this.listeners.filter(item => item !== listener); }; }
    emit(event: T = {} as T) { this.listeners.forEach(listener => listener(event)); }
  }
  class FakeAlphaTabApi {
    static latest: FakeAlphaTabApi;
    settings: unknown;
    playerReady = new EventBus<void>();
    playerStateChanged = new EventBus<{ state: number }>();
    playerPositionChanged = new EventBus<{ currentTime: number; endTime: number }>();
    noteMouseDown = new EventBus<any>();
    beatMouseDown = new EventBus<any>();
    renderFinished = new EventBus<void>();
    postRenderFinished = new EventBus<void>();
    error = new EventBus<{ message?: string }>();
    playbackRangeHighlightChanged = new EventBus<any>();
    midiLoaded = new EventBus<any>();
    score: any = null;
    changeTrackMute = vi.fn();
    changeTrackSolo = vi.fn();
    changeTrackVolume = vi.fn();
    boundsLookup = null;
    playbackSpeed = 1;
    masterVolume = 1;
    isLooping = false;
    metronomeVolume = 0;
    renderScore = vi.fn();
    render = vi.fn();
    updateSettings = vi.fn();
    destroy = vi.fn();
    stop = vi.fn();
    pause = vi.fn();
    play = vi.fn();
    playPause = vi.fn();
    loadMidiForScore = vi.fn();
    player = { loadMidiFile: vi.fn(), playOneTimeMidiFile: vi.fn() };
    playbackRange: unknown = null;
    tickPosition = 0;
    downloadMidi = vi.fn();
    print = vi.fn();
    highlightPlaybackRange = vi.fn();
    clearPlaybackRangeHighlight = vi.fn();
    applyPlaybackRangeFromHighlight = vi.fn();
    constructor(_element: unknown, settings: unknown) {
      const given = (settings ?? {}) as { notation?: object };
      const built: Record<string, unknown> = { ...given, notation: { elements: new Map(), ...given.notation } };
      const display = (built.display ?? {}) as Record<string, unknown>;
      const resources = (display.resources ?? {}) as Record<string, { families: string[]; size: number } | { raw: number; rgba: string; updateRgba(): void }>;
      const defaults: Record<string, number> = { fingeringFont: 12, inlineFingeringFont: 12, effectFont: 12, numberedNotationFont: 16, numberedNotationGraceFont: 14, tablatureFont: 14, graceFont: 12 };
      for (const [font, size] of Object.entries(defaults)) resources[font] = { families: ['Arial', 'sans-serif'], size };
      // alphaTab builds a Color per score colour, with `raw` the ARGB int and
      // `r`/`g`/`b`/`a` read-only views of it.
      const colours: Record<string, [number, number, number, number]> = {
        staffLineColor: [165, 165, 165, 255], barSeparatorColor: [34, 34, 17, 255], barNumberColor: [200, 0, 0, 255],
        mainGlyphColor: [0, 0, 0, 255], secondaryGlyphColor: [0, 0, 0, 100], scoreInfoColor: [0, 0, 0, 255],
      };
      for (const [name, [r, g, b, a]] of Object.entries(colours)) {
        resources[name] = {
          raw: ((a << 24) | (r << 16) | (g << 8) | b) | 0,
          rgba: '',
          updateRgba() { this.rgba = `rgba(${(this.raw >> 16) & 255},${(this.raw >> 8) & 255},${this.raw & 255},${this.raw >>> 24})`; },
        };
      }
      display.resources = resources;
      built.display = display;
      this.settings = built;
      FakeAlphaTabApi.latest = this;
    }
  }
  return { FakeAlphaTabApi, toAlphaTab: vi.fn(() => ({ tracks: [] })) };
});

vi.mock('@coderline/alphatab', () => ({
  AlphaTabApi: alphaTab.FakeAlphaTabApi,
  PlayerOutputMode: { WebAudioAudioWorklets: 0, WebAudioScriptProcessor: 1 },
  TabRhythmMode: { Hidden: 0, ShowWithBeams: 1, ShowWithBars: 2, Automatic: 3 },
  NotationElement: { ScoreTitle: 0, ScoreSubTitle: 1, ScoreArtist: 2, ScoreAlbum: 3, ScoreWords: 4, ScoreMusic: 5, ScoreWordsAndMusic: 6, ScoreCopyright: 7, GuitarTuning: 8 },
  model: { Clef: { Neutral: 0, F4: 3, G2: 4 }, Ottavia: { _15ma: 0, _8va: 1, Regular: 2, _8vb: 3, _15mb: 4 },
    NoteAccidentalMode: { Default: 0, SwapAccidentals: 1, ForceNatural: 2, ForceSharp: 3, ForceDoubleSharp: 4, ForceFlat: 5, ForceDoubleFlat: 6 } },
  midi: {},
}));
vi.mock('../../app/frontend/music/alphatab', () => ({ toAlphaTab: alphaTab.toAlphaTab }));
const dimming = vi.hoisted(() => ({ dimOtherParts: vi.fn() }));
vi.mock('../../app/frontend/music/dimParts', () => dimming);
const audition = vi.hoisted(() => ({
  writtenPlaybackRange: vi.fn(() => ({ startTick: 0, endTick: 480 })),
  scoreHasRepeats: vi.fn(() => false),
  linearAuditionMidi: vi.fn(() => ({ events: [] })),
  pitchNoteMidi: vi.fn(() => ({ events: [] })),
}));
vi.mock('../../app/frontend/editor/audition', () => audition);

import {
  availableSoundFonts,
  createHorizontalPageScrollHandler,
  createEditingStaffInteractionHandler,
  createPaginatedCursorHandler,
  createPaginatedInteractionHandlers,
  cssLengthInPixels,
  defaultPlayerPreferences,
  downloadBytes,
  downloadMixedMidi,
  mapPaginatedSelection,
  paginateAlphaTabSurface,
  playbackOnlyScrollHandler,
  resolveSelectionTarget,
  showNotation,
  paginatedCursorPosition,
  paginatedPageForY,
  paginatedPoint,
  type PlayerControls,
  Player,
  selectionFromBeat,
  selectionFromNote,
} from '../../app/frontend/Player';

Object.defineProperty(HTMLAnchorElement.prototype, 'click', { configurable: true, value: vi.fn() });

// The App gives the Player its title-bar and bottom-bar hosts; standalone
// renders get their own, removed after each test.
const chromeHostsInUse: HTMLElement[] = [];
// Export is a control on the Player; the File menu calls it.
const exportControls: { current: PlayerControls | null } = { current: null };

function chromeHosts() {
  const hosts = { transport: document.createElement('div'), view: document.createElement('div') };
  Object.values(hosts).forEach(host => { document.body.appendChild(host); chromeHostsInUse.push(host); });
  return hosts;
}

// View options and playback settings sit in popovers, closed until opened.
function openControls() {
  for (const name of [/^View/, 'Playback settings']) {
    const button = screen.getByRole('button', { name });
    if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
  }
}

afterEach(() => {
  cleanup();
  chromeHostsInUse.splice(0).forEach(host => host.remove());
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const preview = {
  id: 'preview-1', source: '<score-partwise/>', filename: 'tune.musicxml', sourceFormat: 'musicxml',
  score: { title: 'Imported tune', masterBars: [], tempo: 100 }, tuningLabel: 'g C G C D', lyricsSection: 'VERSE\nThere once was a ship', timedLyrics: [], chordDiagrams: [],
} as any;

function readyPlayer(nextPreview: any = null) {
  render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={nextPreview} />);
  const api = alphaTab.FakeAlphaTabApi.latest;
  act(() => {
    api.playerReady.emit();
    api.renderFinished.emit();
  });
  return api;
}

function exportScore(format: string) {
  act(() => exportControls.current?.openExport());
  fireEvent.change(screen.getByLabelText('Export format'), { target: { value: format } });
  fireEvent.click(screen.getByRole('button', { name: 'Export file', exact: true }));
}

describe('notation player', () => {
  function memoryStorage() {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
    return values;
  }

  it('keeps view options open while pressing inside their popover', () => {
    readyPlayer();
    const button = screen.getByRole('button', { name: /^View/ });
    fireEvent.click(button);
    fireEvent.pointerDown(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.pointerDown(document);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('plays without workspace hosts and recovers a removed sound bank and unnamed parts', () => {
    const unknownBank = { ...defaultPlayerPreferences(), soundFontId: 'bank-no-longer-installed' };
    const unnamed = { ...preview, id: 'unnamed-parts', score: { ...preview.score, tracks: [{ name: ' ' }, {}] } };
    const { rerender } = render(<Player score={demo} preview={unnamed} preferences={unknownBank} />);
    rerender(<Player score={demo} preview={unnamed} preferences={unknownBank} editChrome={chromeHosts()} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => { api.playerReady.emit(); api.renderFinished.emit(); });
    openControls();
    expect(screen.getByRole('button', { name: 'Banjo', exact: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Part 2', exact: true })).toBeTruthy();
    expect((api.settings as any).player.soundFont).toContain(availableSoundFonts[0].filename);
    const click = screen.getByRole('button', { name: 'Click', exact: true });
    fireEvent.click(click);
    expect(api.metronomeVolume).toBe(0.6);
    fireEvent.click(click);
    expect(api.metronomeVolume).toBe(0);
  });

  it('ignores native alphaTab selection events outside editing mode', () => {
    const onSelection = vi.fn();
    render(<Player score={demo} onSelectionChange={onSelection} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    const beat = { notes: [] } as any;
    act(() => {
      api.noteMouseDown.emit({ beat });
      api.beatMouseDown.emit(beat);
    });
    expect(onSelection).not.toHaveBeenCalled();
  });

  it('shows the banjo part by default, other parts on request, and mixes every part', () => {
    const stored = memoryStorage();
    const band = { ...preview, id: 'band', filename: `band-${Date.now()}.musicxml`, score: { ...preview.score, tracks: [{ name: 'Banjo' }, { name: 'Guitar' }, { name: 'Bass' }] } };
    const api = readyPlayer(band);
    openControls();
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [0]);
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [0, 1, 2]);
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [1]);
    expect((screen.getByLabelText('Show Guitar') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Show Bass'));
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [1, 2]);
    fireEvent.click(screen.getByLabelText('Show Guitar'));
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [2]);
    expect(stored.get(`playtab.parts.${band.filename}`)).toBe('2');

    api.score = { tracks: band.score.tracks };
    fireEvent.click(screen.getByRole('button', { name: 'Banjo only' }));
    expect(api.changeTrackSolo).toHaveBeenCalledWith([band.score.tracks[0]], true);
    expect(api.changeTrackSolo).toHaveBeenCalledWith([band.score.tracks[1]], false);
    fireEvent.click(screen.getByRole('button', { name: 'Mute Bass' }));
    expect(screen.getByRole('button', { name: 'Mute Bass' }).getAttribute('aria-pressed')).toBe('true');
    expect(api.changeTrackMute).toHaveBeenLastCalledWith([band.score.tracks[2]], true);
    fireEvent.click(screen.getByRole('button', { name: 'Solo Guitar' }));
    expect(api.changeTrackSolo).toHaveBeenLastCalledWith([band.score.tracks[2]], false);
    expect(api.changeTrackSolo).toHaveBeenCalledWith([band.score.tracks[1]], true);
    fireEvent.change(screen.getByLabelText('Guitar volume'), { target: { value: '0.5' } });
    expect(api.changeTrackVolume).toHaveBeenCalledWith([band.score.tracks[1]], 0.5);
    // A reloaded MIDI (every render) gets the mix again.
    api.changeTrackMute.mockClear();
    act(() => api.midiLoaded.emit());
    expect(api.changeTrackMute).toHaveBeenCalledWith([band.score.tracks[2]], true);
  });

  it('remembers the parts shown, including the older "all" choice', () => {
    const band = { ...preview, id: 'band-2', filename: `band-all-${Date.now()}.musicxml`, score: { ...preview.score, tracks: [{ name: 'Banjo' }, { name: 'Guitar' }] } };
    memoryStorage().set(`playtab.parts.${band.filename}`, 'all');
    const api = readyPlayer(band);
    openControls();
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [0, 1]);
    expect((screen.getByRole('button', { name: 'Show all' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('reads the parts remembered by id, by older index, and falls back to the first part', () => {
    const show = (stored: string | null, name: string) => {
      const values = memoryStorage();
      const band = { ...preview, id: name, filename: `${name}-${Date.now()}.musicxml`, partIds: ['P1', 'P2', 'P3'], score: { ...preview.score, tracks: [{ name: 'Banjo' }, { name: 'Guitar' }, { name: 'Bass' }] } };
      if (stored !== null) values.set(`playtab.parts.${band.filename}`, stored);
      const api = readyPlayer(band);
      const shown = (api.renderScore as any).mock.lastCall[1];
      cleanup();
      return shown;
    };
    expect(show('P3,P1', 'ids')).toEqual([0, 2]);
    // Older entries counted from zero; ones that match nothing are dropped.
    expect(show('1,7,P9', 'indexes')).toEqual([1]);
    expect(show('7,P9', 'nothing')).toEqual([0]);
    expect(show(null, 'unset')).toEqual([0]);
  });

  it('follows playback only while it plays, through the handler it gives alphaTab', () => {
    const custom = { [Symbol.dispose]: () => {}, forceScrollTo: vi.fn(), onBeatCursorUpdating: vi.fn() };
    let playing = false;
    const handler = playbackOnlyScrollHandler({} as any, custom as any, () => playing);
    handler.forceScrollTo({} as any);
    handler.onBeatCursorUpdating({} as any, {} as any, true, 0 as any, false as any);
    expect(custom.forceScrollTo).not.toHaveBeenCalled();
    playing = true;
    handler.forceScrollTo({} as any);
    handler.onBeatCursorUpdating({} as any, {} as any, true, 0 as any, false as any);
    expect(custom.forceScrollTo).toHaveBeenCalledTimes(1);
    expect(custom.onBeatCursorUpdating).toHaveBeenCalledTimes(1);
    // With no handler of its own it uses alphaTab's default.
    const fallback = { forceScrollTo: vi.fn(), onBeatCursorUpdating: vi.fn() };
    playbackOnlyScrollHandler({ _defaultScrollHandler: fallback } as any, null, () => true).forceScrollTo({} as any);
    expect(fallback.forceScrollTo).toHaveBeenCalledTimes(1);
    handler[Symbol.dispose]();
  });

  it('finds a selection\'s place in the score, by exact match or just by location, and none for no selection', () => {
    const scene = outlineScene();
    expect(resolveSelectionTarget(scene.score as any, null)).toBeNull();
    const exact = resolveSelectionTarget(scene.score as any, scene.noteSelection);
    expect(exact?.note?.id).toBe(7);
    // A position that is empty but whose beat is there: the beat, with no note.
    const empty = resolveSelectionTarget(scene.score as any, scene.emptySelection);
    expect(empty).toMatchObject({ note: null, selection: { kind: 'empty', string: 2 } });
    // Another string than the beat has: it resolves to the location, an empty one.
    const elsewhere = resolveSelectionTarget(scene.score as any, { ...scene.emptySelection, string: null });
    expect(elsewhere).not.toBeNull();
    expect(resolveSelectionTarget(scene.score as any, { ...scene.noteSelection, measure: 9 })).toBeNull();
    // A note selection with a missing note falls back to the beat's location.
    expect(resolveSelectionTarget(scene.score as any, { ...scene.noteSelection, kind: 'rest' as const, string: null })).not.toBeNull();
  });

  it('shows standard notation for a drum part through its own staff, and leaves a part without tablature alone', () => {
    const tabStaff: any = { showTablature: true, showStandardNotation: false };
    const drumStaff: any = { playtabPercussionOf: tabStaff, showStandardNotation: false, showTablature: false };
    const plain: any = { showTablature: false, showStandardNotation: false };
    const score: any = { tracks: [{ staves: [tabStaff, drumStaff], playbackInfo: { primaryChannel: 9 } }, { staves: [plain], playbackInfo: { primaryChannel: 0 } }] };
    showNotation(score, true);
    expect(drumStaff.showStandardNotation).toBe(true);
    // A drum part's tab keeps showing its lanes; a part with no tab is left as it is.
    expect(tabStaff.showStandardNotation).toBe(false);
    expect(plain.showStandardNotation).toBe(false);
    showNotation(score, false);
    expect(drumStaff.showStandardNotation).toBe(false);
  });

  it('places a selection on a beat by its location when no string matches, and numbers a beat that has no index', () => {
    const scene = outlineScene();
    // A string the beat does not have: the beat is found by where it is.
    expect(resolveSelectionTarget(scene.score as any, { ...scene.emptySelection, string: 9 })).toMatchObject({ note: null, selection: { kind: 'empty', string: 9, noteId: null } });
    expect(resolveSelectionTarget(scene.score as any, { ...scene.noteSelection, string: 9 })?.beat).toBeTruthy();
    // A beat without an index takes its place in the voice.
    const beat = scene.score.tracks[0].staves[0].bars[0].voices[0].beats[0] as any;
    beat.index = undefined;
    expect(selectionFromBeat(beat)).toMatchObject({ measure: 1, beat: 1 });
  });

  it('renders again when edit mode is entered, with or without a stylesheet to adjust', () => {
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = { tracks: [], masterBars: [] };
    api.render.mockClear();
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing />);
    expect(api.render).toHaveBeenCalled();
    // With a stylesheet, the tuning legend and the grouped empty measures follow edit mode.
    api.score = { tracks: [], masterBars: [], stylesheet: { globalDisplayTuning: true } };
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} />);
    expect(api.score.stylesheet.globalDisplayTuning).toBe(true);
    expect(api.score.stylesheet.perTrackMultiBarRest).toBeNull();
  });

  it('forgets the playback range when the session changes, and pauses when it is switched away from', () => {
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} sessionKey={1} active />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} sessionKey={2} active />);
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} sessionKey={2} active={false} />);
    expect(api.pause).toHaveBeenCalled();
  });

  it('opens the range menu for a right-click inside the range, and not for one outside it', () => {
    const scene = outlineScene();
    const beat = scene.score.tracks[0].staves[0].bars[0].voices[0].beats[0] as any;
    beat.notes = [];
    const onContextMenu = vi.fn();
    const here = { ...scene.emptySelection, string: 3 };
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={here} passage={{ start: here, end: here }} onContextMenu={onContextMenu} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    const root = screen.getByTestId('notation');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200 } as DOMRect);
    root.append(surface);
    const barBounds: any = { realBounds: { y: 0, h: 40 }, beats: [] };
    barBounds.beats.push({ beat, barBounds, onNotesX: 30, visualBounds: { x: 10, y: 0, w: 40, h: 40 },
      notes: [{ note: { string: 5 }, noteHeadBounds: { y: -5, h: 10 } }, { note: { string: 1 }, noteHeadBounds: { y: 35, h: 10 } }] });
    api.score = scene.score;
    api.boundsLookup = { staffSystems: [{ bars: [{ bars: [barBounds] }] }], getBeatAtPos: vi.fn(() => beat), findBeat: vi.fn(() => barBounds.beats[0]), getNoteAtPos: vi.fn(() => null) };
    fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: 20 });
    expect(onContextMenu).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'range' }));
  });

  it('renders the edit parts workspace into its edit chrome portal', () => {
    const hosts = { ...chromeHosts(), parts: document.createElement('div') };
    document.body.appendChild(hosts.parts);
    chromeHostsInUse.push(hosts.parts);
    const guitarStaff = { tuning: [64, 59, 55, 50, 45, 40], bars: [], showTablature: true, showStandardNotation: false };
    const band = { ...preview, score: { ...preview.score, tracks: [
      { name: 'Guitar', staves: [guitarStaff] }, { name: 'Bass', staves: [{ tuning: [43, 38, 33, 28], bars: [], showTablature: true }] },
    ] } };
    const onEditPart = vi.fn();
    const { rerender } = render(<Player controlsRef={exportControls} score={demo} preview={band} editing editingSurface="notation" editChrome={{ ...hosts, partsWorkspace: true }} onEditPart={onEditPart} />);
    expect(within(hosts.parts).queryByRole('group', { name: 'Edit a part' })).toBeNull();
    const closedPartsDialog = hosts.parts.querySelector('.parts-workspace-dialog') as HTMLDialogElement;
    expect(closedPartsDialog).toBeTruthy();
    expect(closedPartsDialog.open).toBe(false);
    rerender(<Player controlsRef={exportControls} score={demo} preview={band} editing editingSurface="notation"
      editChrome={{ ...hosts, partsWorkspace: true, partsSettingsOpen: true }} onEditPart={onEditPart} />);
    const partsDialog = hosts.parts.querySelector('.parts-workspace-dialog') as HTMLDialogElement;
    expect(partsDialog.open).toBe(true);
    fireEvent.click(within(partsDialog).getByRole('button', { name: 'Edit Bass' }));
    expect(onEditPart).toHaveBeenCalledWith(1);
    expect(guitarStaff.showStandardNotation).toBe(true);
    expect(guitarStaff.showTablature).toBe(false);
    rerender(<Player controlsRef={exportControls} score={demo} preview={band} editing editingSurface="notation" editChrome={hosts} />);
    expect(within(hosts.parts).queryByRole('region', { name: 'Parts workspace' })).toBeNull();
    expect(within(hosts.parts).getByRole('region', { name: 'Parts' })).toBeTruthy();
  });

  it('renames a part and chooses its sound, but not the sound of a drum part', () => {
    memoryStorage();
    const band = { ...preview, id: 'band-3', filename: `band-sound-${Date.now()}.musicxml`, score: { ...preview.score, tracks: [
      { name: 'Vocals', playbackInfo: { program: 105 } }, { name: 'Harmonica', playbackInfo: { program: 24 } }, { name: 'Kit', playbackInfo: { primaryChannel: 9, program: 0 } },
    ] } };
    const onPartChange = vi.fn(() => true);
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={band} onPartChange={onPartChange} />);
    openControls();
    openControls();
    openControls();
    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Harmonica' }));
    const form = screen.getByRole('form', { name: 'Harmonica details' });
    expect((within(form).getByLabelText('Part sound') as HTMLSelectElement).value).toBe('24');
    fireEvent.change(within(form).getByLabelText('Part sound'), { target: { value: '105' } });
    fireEvent.change(within(form).getByLabelText('Part name'), { target: { value: 'Banjo' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(onPartChange).toHaveBeenLastCalledWith(1, { name: 'Banjo', program: 105 });
    expect(screen.queryByRole('form', { name: 'Harmonica details' })).toBeNull();

    // Saving with nothing changed just closes the form.
    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Vocals' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onPartChange).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Rename or change the sound of Kit' }));
    const drums = screen.getByRole('form', { name: 'Kit details' });
    expect(within(drums).queryByLabelText('Part sound')).toBeNull();
    expect(within(drums).getByText('Drum parts play the drum kit.')).toBeTruthy();
    // A refused change keeps the form open.
    onPartChange.mockReturnValueOnce(false);
    fireEvent.change(within(drums).getByLabelText('Part name'), { target: { value: 'Drums' } });
    fireEvent.click(within(drums).getByRole('button', { name: 'Save' }));
    expect(onPartChange).toHaveBeenLastCalledWith(2, { name: 'Drums' });
    expect(screen.getByRole('form', { name: 'Kit details' })).toBeTruthy();
    fireEvent.click(within(drums).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form', { name: 'Kit details' })).toBeNull();
  });

  it('keeps the parts in the editor column, with other parts shown dimmed around the edited one', () => {
    const stored = memoryStorage();
    const band = { ...preview, id: 'band-4', filename: `band-edit-${Date.now()}.musicxml`, score: { ...preview.score, tracks: [{ name: 'Banjo' }, { name: 'Guitar' }, { name: 'Bass' }] } };
    const hosts = { transport: document.createElement('div'), view: document.createElement('div'), parts: document.createElement('div') };
    Object.values(hosts).forEach(host => document.body.appendChild(host));
    const onAddPart = vi.fn();
    const { rerender } = render(<Player controlsRef={exportControls} score={demo} preview={band} editing editChrome={hosts} onAddPart={onAddPart} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    const column = within(hosts.parts);
    fireEvent.click(column.getByRole('button', { name: 'Add part…' }));
    expect(onAddPart).toHaveBeenCalledWith(expect.any(HTMLElement));
    expect(column.getByRole('region', { name: 'Parts' })).toBeTruthy();
    expect(column.getByText('Editing')).toBeTruthy();
    expect((column.getByLabelText('Show Banjo') as HTMLInputElement).disabled).toBe(true);
    // The parts list is not repeated in the playback settings.
    fireEvent.click(within(hosts.transport).getByRole('button', { name: 'Playback settings' }));
    expect(within(hosts.transport).queryByRole('region', { name: 'Parts' })).toBeNull();

    fireEvent.click(column.getByLabelText('Show Bass'));
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [0, 2]);
    expect(dimming.dimOtherParts).toHaveBeenLastCalledWith(band.score, true);
    expect(stored.get(`playtab.parts.${band.filename}`)).toBe('0,2');
    // Clicking a part's name while editing does not hide the edited part.
    expect(column.queryByRole('button', { name: 'Guitar' })).toBeNull();

    fireEvent.click(column.getByRole('button', { name: 'Collapse parts' }));
    expect(stored.get('playtab.partsCollapsed')).toBe('true');
    expect(column.queryByRole('button', { name: 'Mute Bass' })).toBeNull();
    expect(column.getByText('Guitar')).toBeTruthy();
    fireEvent.click(column.getByRole('button', { name: 'Expand parts' }));
    expect(column.getByRole('button', { name: 'Mute Bass' })).toBeTruthy();

    // Leaving the editor keeps the parts shown.
    rerender(<Player controlsRef={exportControls} score={demo} preview={band} editChrome={hosts} />);
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [0, 2]);
    expect(dimming.dimOtherParts).toHaveBeenLastCalledWith(band.score, false);
    // The parts list stays in the column in practice, so a part can be chosen
    // there too: clicking a name shows that part alone.
    expect(within(hosts.parts).getByRole('region', { name: 'Parts' })).toBeTruthy();
    expect(within(hosts.parts).queryByText('Editing')).toBeNull();
    fireEvent.click(within(hosts.parts).getByRole('button', { name: 'Guitar' }));
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [1]);
    // It is not repeated in the playback settings.
    fireEvent.click(within(hosts.transport).getByRole('button', { name: 'Playback settings' }));
    expect(within(hosts.transport).queryByRole('region', { name: 'Parts' })).toBeNull();
    Object.values(hosts).forEach(host => host.remove());
  });

  it('chooses the part to edit from the parts list and with Alt+Up/Down', () => {
    memoryStorage();
    const fretted = (strings: number) => [{ tuning: Array.from({ length: strings }, () => 60) }];
    const band = { ...preview, id: 'band-5', filename: `band-switch-${Date.now()}.musicxml`, partIds: ['P1', 'P2', 'P3', 'P4'], score: { ...preview.score, tracks: [
      { name: 'Banjo', staves: fretted(5) }, { name: 'Guitar', staves: fretted(6) }, { name: 'Vocals', staves: [{ tuning: [] }] }, { name: 'Bass', staves: fretted(4) },
    ] } };
    const onEditPart = vi.fn();
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={band} onEditPart={onEditPart} />);
    openControls();
    const panel = screen.getByRole('region', { name: 'Parts' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Edit Guitar' }));
    expect(onEditPart).toHaveBeenLastCalledWith(1);
    // A part with no tablature cannot be edited.
    expect(within(panel).queryByRole('button', { name: 'Edit Vocals' })).toBeNull();

    const selection = { track: 1, staff: 1, measure: 2, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={band} onEditPart={onEditPart} editing selection={selection} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    api.score = band.score;
    const editing = screen.getByRole('region', { name: 'Parts' });
    expect(within(editing).queryByRole('button', { name: 'Edit Banjo' })).toBeNull();
    fireEvent.click(within(editing).getByRole('button', { name: 'Edit Bass' }));
    expect(onEditPart).toHaveBeenLastCalledWith(3);

    // Alt+Down and Alt+Up go to the next and previous shown part that can be edited.
    fireEvent.click(within(editing).getByLabelText('Show Vocals'));
    fireEvent.click(within(editing).getByLabelText('Show Bass'));
    fireEvent.keyDown(screen.getByTestId('notation'), { key: 'ArrowDown', altKey: true });
    expect(onEditPart).toHaveBeenLastCalledWith(3, selection);
    fireEvent.click(within(editing).getByLabelText('Show Guitar'));
    fireEvent.keyDown(screen.getByTestId('notation'), { key: 'ArrowDown', altKey: true });
    expect(onEditPart).toHaveBeenLastCalledWith(1, selection);
    fireEvent.keyDown(screen.getByTestId('notation'), { key: 'ArrowUp', altKey: true });
    expect(onEditPart).toHaveBeenLastCalledWith(3, selection);
  });

  it('shows a part added to the score with the parts already shown', () => {
    const stored = memoryStorage();
    const filename = `band-added-${Date.now()}.musicxml`;
    const band = { ...preview, id: 'band-6', filename, partIds: ['P1', 'P2'], score: { ...preview.score, tracks: [{ name: 'Banjo' }, { name: 'Guitar' }] } };
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={band} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [0]);
    const added = { ...band, id: 'band-7', partIds: ['P1', 'P2', 'P3'], score: { ...band.score, tracks: [...band.score.tracks, { name: 'Mandolin' }] } };
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={added} />);
    expect(api.renderScore).toHaveBeenLastCalledWith(added.score, [0, 2]);
    expect(stored.get(`playtab.parts.${filename}`)).toBe('P1,P3');
  });

  it('shows only the first part when the remembered choice cannot be read', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage blocked'); });
    try {
      const band = { ...preview, id: 'band-9', filename: `band-blocked-${Date.now()}.musicxml`, partIds: ['P1', 'P2'], score: { ...preview.score, tracks: [{ name: 'Banjo' }, { name: 'Guitar' }] } };
      render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={band} />);
      expect(alphaTab.FakeAlphaTabApi.latest.renderScore).toHaveBeenLastCalledWith(band.score, [0]);
    } finally { spy.mockRestore(); }
  });

  it('lists and draws parts in the file\'s order, and moves or removes them', () => {
    const stored = memoryStorage();
    const filename = `band-order-${Date.now()}.musicxml`;
    stored.set(`playtab.parts.${filename}`, 'all');
    // The banjo is edited (first track) but second in the file.
    const band = { ...preview, id: 'band-8', filename, partIds: ['P2', 'P1', 'P3'], partOrder: [1, 0, 2], score: { ...preview.score, tracks: [{ name: 'Banjo' }, { name: 'Guitar' }, { name: 'Bass' }] } };
    const onMovePart = vi.fn();
    const onRemovePart = vi.fn();
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={band} onMovePart={onMovePart} onRemovePart={onRemovePart} onPartChange={() => true} />);
    openControls();
    const api = alphaTab.FakeAlphaTabApi.latest;
    expect(api.renderScore).toHaveBeenLastCalledWith(band.score, [1, 0, 2]);
    const panel = screen.getByRole('region', { name: 'Parts' });
    expect(within(panel).getAllByRole('listitem').map(row => row.textContent?.match(/^(Guitar|Banjo|Bass)/)?.[0])).toEqual(['Guitar', 'Banjo', 'Bass']);

    fireEvent.click(within(panel).getByRole('button', { name: 'Rename or change the sound of Guitar' }));
    expect((within(panel).getByRole('button', { name: 'Move Guitar up' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(panel).getByRole('button', { name: 'Move Guitar down' }));
    expect(onMovePart).toHaveBeenLastCalledWith(1, 'down');
    fireEvent.click(within(panel).getByRole('button', { name: 'Remove Guitar…' }));
    expect(onRemovePart).toHaveBeenLastCalledWith(1, expect.any(HTMLElement));
    fireEvent.click(within(panel).getByRole('button', { name: 'Rename or change the sound of Bass' }));
    expect((within(panel).getByRole('button', { name: 'Move Bass down' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(panel).getByRole('button', { name: 'Move Bass up' }));
    expect(onMovePart).toHaveBeenLastCalledWith(2, 'up');
  });

  it('leaves a part the mix does not list at its own volume', () => {
    const tracks = [0, 1].map(() => ({ playbackInfo: { volume: 15 } }));
    const heard: number[][] = [];
    const instance = { score: { tracks }, downloadMidi: vi.fn(() => heard.push(tracks.map(track => track.playbackInfo.volume))) } as any;
    downloadMixedMidi(instance, [{ mute: false, solo: false, volume: 0.5 }]);
    expect(heard[0]).toEqual([8, 15]);
    expect(tracks.map(track => track.playbackInfo.volume)).toEqual([15, 15]);
  });

  it('writes the mix into a MIDI file and restores the playback volumes', () => {
    const tracks = [0, 1, 2].map(() => ({ playbackInfo: { volume: 15 } }));
    const heard: number[][] = [];
    const instance = { score: { tracks }, downloadMidi: vi.fn(() => heard.push(tracks.map(track => track.playbackInfo.volume))) } as any;
    downloadMixedMidi(instance, [{ mute: false, solo: false, volume: 0.5 }, { mute: true, solo: false, volume: 1 }, { mute: false, solo: false, volume: 1 }]);
    downloadMixedMidi(instance, [{ mute: false, solo: false, volume: 1 }, { mute: false, solo: true, volume: 1 }, { mute: false, solo: false, volume: 1 }]);
    expect(heard).toEqual([[8, 0, 15], [0, 15, 0]]);
    expect(tracks.map(track => track.playbackInfo.volume)).toEqual([15, 15, 15]);
  });

  it('prints the parts drawn in grey around the edited part plainly', () => {
    vi.useFakeTimers();
    memoryStorage();
    const band = { ...preview, id: 'band-9', filename: `band-print-${Date.now()}.musicxml`, lyricsSection: '', score: { ...preview.score, tracks: [{ name: 'Banjo' }, { name: 'Guitar' }] } };
    const hosts = { transport: document.createElement('div'), view: document.createElement('div'), parts: document.createElement('div') };
    Object.values(hosts).forEach(host => document.body.appendChild(host));
    const { rerender } = render(<Player controlsRef={exportControls} score={demo} preview={band} editing editChrome={hosts} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => { api.playerReady.emit(); api.renderFinished.emit(); });
    fireEvent.click(within(hosts.parts).getByLabelText('Show Guitar'));
    api.score = band.score;
    dimming.dimOtherParts.mockClear();
    act(() => exportControls.current?.openExport());
    fireEvent.change(screen.getByLabelText('Export format'), { target: { value: 'pdf' } });
    fireEvent.click(screen.getByRole('button', { name: 'Export file', exact: true }));
    expect(dimming.dimOtherParts).toHaveBeenLastCalledWith(band.score, false);
    expect(api.print).toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(dimming.dimOtherParts).toHaveBeenLastCalledWith(band.score, true);
    exportScore('pdf');
    rerender(<Player controlsRef={exportControls} score={demo} preview={band} editChrome={hosts} />);
    dimming.dimOtherParts.mockClear();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(dimming.dimOtherParts).not.toHaveBeenCalled();
    Object.values(hosts).forEach(host => host.remove());
  });

  it('falls back to the first visible part when all remembered part ids have been replaced', () => {
    const filename = 'replaced-parts.musicxml';
    memoryStorage().set(`playtab.parts.${filename}`, 'old');
    const first = { ...preview, filename, partIds: ['old'], score: { ...preview.score, tracks: [{ name: 'Original' }] } };
    const { rerender } = render(<Player score={demo} preview={first} />);
    const replacement = { ...first, partIds: ['new'], score: { ...preview.score, tracks: [{ name: 'Replacement' }] } };
    rerender(<Player score={demo} preview={replacement} />);
    expect(alphaTab.FakeAlphaTabApi.latest.renderScore).toHaveBeenLastCalledWith(replacement.score, [0], { reuseViewport: true });
  });

  it('turns off multi rests when entering editing mode', () => {
    const hosts = chromeHosts();
    const { rerender } = render(<Player score={demo} editChrome={hosts} preferences={{ ...defaultPlayerPreferences(), multiRests: true }} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    api.score = { tracks: [], stylesheet: { multiTrackMultiBarRest: true } };
    rerender(<Player score={demo} editChrome={hosts} preferences={{ ...defaultPlayerPreferences(), multiRests: true }} editing />);
    expect(api.score.stylesheet.multiTrackMultiBarRest).toBe(false);
  });

  it('prints the horizontal continuous view with horizontal renderer layout', () => {
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preferences={{ ...defaultPlayerPreferences(), scrollDirection: 'horizontal' }} />);
    act(() => alphaTab.FakeAlphaTabApi.latest.renderFinished.emit());
    exportScore('pdf');
    expect(alphaTab.FakeAlphaTabApi.latest.print).toHaveBeenCalledWith(undefined, expect.objectContaining({ display: { barsPerRow: 4, layoutMode: 'horizontal' } }));
  });

  it('offers no parts panel for a banjo-only score', () => {
    readyPlayer(preview);
    expect(screen.queryByRole('region', { name: 'Parts' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();
  });

  it.each([true, false])('draws sheet music from practice View options [preference owner: %s]', (withOwner) => {
    const staff = { showTablature: true, showStandardNotation: false, tuning: [62, 59, 55, 50, 67], bars: [{ clef: 0, clefOttava: 2 }] };
    const fiddle = { showTablature: true, showStandardNotation: false, tuning: [76, 69, 62, 55], bars: [{ clef: 4, clefOttava: 3 }] };
    const bass = { showTablature: true, showStandardNotation: false, tuning: [43, 38, 33, 28], bars: [{ clef: 4, clefOttava: 3 }] };
    const drums = { showTablature: true, showStandardNotation: false, tuning: [50], bars: [] };
    const notated = { ...preview, id: 'notated', score: { ...preview.score, tracks: [{ name: 'Banjo', staves: [staff] }, { name: 'Fiddle', staves: [fiddle] }, { name: 'Bass', staves: [bass] }, { name: 'Drums', playbackInfo: { primaryChannel: 9 }, staves: [drums] }] } };
    const onPreferencesChange = vi.fn();
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={notated} onPreferencesChange={withOwner ? onPreferencesChange : undefined} />);
    openControls();
    const first = alphaTab.FakeAlphaTabApi.latest;
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show sheet music' }));
    if (withOwner) expect(onPreferencesChange).toHaveBeenCalledWith({ showNotation: true });
    else expect(onPreferencesChange).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Show sheet music' }).checked).toBe(true);
    expect(alphaTab.FakeAlphaTabApi.latest).not.toBe(first);
    expect(staff.showStandardNotation).toBe(true);
    expect(staff.bars[0]).toEqual({ clef: 4, clefOttava: 3 });
    expect(fiddle.bars[0]).toEqual({ clef: 4, clefOttava: 2 });
    expect(bass.bars[0]).toEqual({ clef: 3, clefOttava: 3 });
    expect(drums.showStandardNotation).toBe(false);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show sheet music' }));
    expect(staff.showStandardNotation).toBe(false);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Show sheet music' }).checked).toBe(false);
  });

  it('updates scores on one alphaTab instance until the renderer mode changes', () => {
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} />);
    const nativeApi = alphaTab.FakeAlphaTabApi.latest;
    expect(nativeApi.renderScore).toHaveBeenCalledTimes(1);

    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={{ ...demo, title: 'Edited title' }} />);
    expect(alphaTab.FakeAlphaTabApi.latest).toBe(nativeApi);
    expect(nativeApi.destroy).not.toHaveBeenCalled();
    expect(nativeApi.renderScore).toHaveBeenCalledWith(expect.any(Object), [0], { reuseViewport: true });

    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={preview} />);
    const importedApi = alphaTab.FakeAlphaTabApi.latest;
    expect(importedApi).not.toBe(nativeApi);
    expect(nativeApi.destroy).toHaveBeenCalledOnce();
    expect(importedApi.renderScore).toHaveBeenCalledTimes(1);

    const editedPreview = { ...preview, score: { ...preview.score, title: 'Edited imported tune' } };
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={editedPreview} />);
    expect(alphaTab.FakeAlphaTabApi.latest).toBe(importedApi);
    expect(importedApi.destroy).not.toHaveBeenCalled();
    expect(importedApi.renderScore).toHaveBeenLastCalledWith(editedPreview.score, [0], { reuseViewport: true });
  });

  it('disables new audition while updating but keeps Pause and Restart operable', () => {
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1,
      string: 3, fret: 0, kind: 'note' as const, graceIndex: null, graceGroupId: null };
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => { api.playerReady.emit(); api.renderFinished.emit(); });
    expect((screen.getByRole('button', { name: 'Play' }) as HTMLButtonElement).disabled).toBe(false);
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={{ ...demo, title: 'Changed' }} editing selection={selection} />);
    expect(screen.queryByRole('button', { name: 'Play selection' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Pause' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Restart' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(api.pause).toHaveBeenCalled();
    expect(api.stop).toHaveBeenCalled();
    expect(api.play).not.toHaveBeenCalled();
    // Space while the score is updating pauses instead of starting.
    api.pause.mockClear();
    api.playPause.mockClear();
    fireEvent.keyDown(screen.getByTestId('notation'), { key: ' ', code: 'Space' });
    expect(api.pause).toHaveBeenCalledTimes(1);
    expect(api.playPause).not.toHaveBeenCalled();
    act(() => { api.renderFinished.emit(); api.postRenderFinished.emit(); });
    expect((screen.getByRole('button', { name: 'Play' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('does nothing when asked to play a selection before the player is ready or with nothing selected', () => {
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = { tracks: [], masterBars: [] };
    act(() => exportControls.current!.playSelection());
    act(() => api.playerReady.emit());
    act(() => exportControls.current!.playSelection());
    expect(api.play).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('draws the selection straight away after rendering where there is no animation frame', () => {
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note' as const, graceIndex: null, graceGroupId: null };
    const original = Object.getOwnPropertyDescriptor(window, 'requestAnimationFrame');
    Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: undefined });
    try {
      render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} />);
      const api = alphaTab.FakeAlphaTabApi.latest as any;
      api.score = { tracks: [], masterBars: [] };
      act(() => { api.renderFinished.emit(); api.postRenderFinished.emit(); });
      expect(screen.getByTestId('notation')).toBeTruthy();
    } finally {
      if (original) Object.defineProperty(window, 'requestAnimationFrame', original); else delete (window as any).requestAnimationFrame;
    }
  });

  it('auditions a written range without showing a badge or replacing normal MIDI when there are no repeats', () => {
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1,
      string: 3, fret: 0, kind: 'note' as const, graceIndex: null, graceGroupId: null };
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    (api as any).score = { tracks: [], masterBars: [] };
    act(() => api.playerReady.emit());
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }));
    expect(api.playbackRange).toEqual({ startTick: 0, endTick: 480 });
    expect(api.tickPosition).toBe(0);
    expect(api.play).toHaveBeenCalledOnce();
    expect(api.player.loadMidiFile).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Playing range:/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear playback range' })).toBeNull();
    act(() => exportControls.current!.playFrom());
    expect(api.playbackRange).toBeNull();
    expect(api.loadMidiForScore).not.toHaveBeenCalled();
  });

  it('drops the playback range when an edit leaves it nothing to play', () => {
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1,
      string: 3, fret: 0, kind: 'note' as const, graceIndex: null, graceGroupId: null };
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    (api as any).score = { tracks: [], masterBars: [] };
    act(() => api.playerReady.emit());
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }));
    expect(screen.queryByText(/^Playing range:/)).toBeNull();
    audition.writtenPlaybackRange.mockReturnValueOnce(null as any);
    act(() => api.renderFinished.emit());
    expect(api.playbackRange).toBeNull();
    expect(screen.queryByText(/^Playing range:/)).toBeNull();
  });

  it('loads linear MIDI for repeats, restores full-score MIDI on clear, and retains the range after an edit', () => {
    audition.scoreHasRepeats.mockReturnValueOnce(true).mockReturnValueOnce(true);
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1,
      string: 3, fret: 0, kind: 'note' as const, graceIndex: null, graceGroupId: null };
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    (api as any).score = { tracks: [], masterBars: [] };
    act(() => api.playerReady.emit());
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }));
    expect(api.player.loadMidiFile).toHaveBeenCalledOnce();
    (api as any).playerState = 1;
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={{ ...demo, title: 'Edited' }} editing selection={selection} />);
    expect(api.stop).toHaveBeenCalled();
    act(() => api.renderFinished.emit());
    expect(api.player.loadMidiFile).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Score updated. Press Play to listen.')).toBeNull();
    act(() => exportControls.current!.playFrom());
    expect(api.loadMidiForScore).toHaveBeenCalledOnce();
    expect(api.playbackRange).toBeNull();
  });

  // A one-beat edited part with its bounds, for the selection outline.
  function outlineScene() {
    const staff: any = { index: 0, tuning: [60, 60, 60, 60, 60], bars: [] };
    const track: any = { index: 0, staves: [staff] };
    staff.track = track;
    const bar: any = { index: 0, staff, voices: [], clef: 4, clefOttava: 2, masterBar: { keySignature: 0 } };
    staff.bars.push(bar);
    const voice: any = { index: 0, bar, beats: [] };
    bar.voices.push(voice);
    const beat: any = { index: 0, voice, notes: [], isRest: false, graceType: 0, graceGroup: null, playbackStart: 0, playbackDuration: 480 };
    voice.beats.push(beat);
    const note: any = { id: 7, string: 3, fret: 2, beat };
    beat.notes.push(note);
    const noteBounds = { note, noteHeadBounds: { x: 30, y: 40, w: 10, h: 8 } };
    const beatBounds = { beat, notes: [noteBounds], visualBounds: { x: 28, y: 30, w: 20, h: 60 }, onNotesX: 30 };
    const lookup = { staffSystems: [{ bars: [{ bars: [{ realBounds: { y: 0, h: 100 }, beats: [beatBounds] }] }] }], findBeat: () => beatBounds, getBeatAtPos: () => beat, getNoteAtPos: () => null };
    const place = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, graceIndex: null, graceGroupId: null };
    return { score: { tracks: [track], masterBars: [{ start: 0 }] }, lookup, note,
      noteSelection: { ...place, noteId: 7, string: 3, fret: 2, kind: 'note' as const },
      emptySelection: { ...place, noteId: null, string: 2, fret: null, kind: 'empty' as const } };
  }

  async function outlined(selection: any, withGlyph: boolean, glyphs = 1, renders = 1, augment: (scene: ReturnType<typeof outlineScene>) => void = () => undefined, paper = false) {
    const scene = outlineScene();
    augment(scene);
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} preferences={paper ? { ...defaultPlayerPreferences(), scoreView: 'a4-portrait' } : undefined} passage={paper ? { start: selection, end: selection } : undefined} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = scene.score;
    api.boundsLookup = scene.lookup;
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    if (withGlyph) {
      surface.innerHTML = `<svg>${'<text>2</text>'.repeat(glyphs)}</svg>`;
      // The nearest fret number is framed, wherever it is among the others.
      surface.querySelectorAll('text').forEach((node, index) => {
        const glyph = node as unknown as SVGTextElement;
        const shift = index * 60;
        glyph.getBoundingClientRect = () => ({ x: 25 + shift, y: 39, width: 10, height: 10, left: 25 + shift, top: 39, right: 35 + shift, bottom: 49 }) as DOMRect;
        (glyph as any).getBBox = () => ({ x: 25 + shift, y: 39, width: 10, height: 10 });
      });
    }
    screen.getByTestId('notation').append(surface);
    const original = Object.getOwnPropertyDescriptor(window, 'requestAnimationFrame');
    Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: (callback: FrameRequestCallback) => { callback(0); return 0; } });
    try {
      for (let render = 0; render < renders; render++) act(() => api.renderFinished.emit());
    } finally {
      if (original) Object.defineProperty(window, 'requestAnimationFrame', original);
    }
    return surface;
  }

  it('outlines the same note on a drum part’s percussion staff as well as on its tab', async () => {
    const scene = outlineScene();
    const overlay = await outlined(scene.noteSelection, false, 1, 1, twinScene => {
      const track = twinScene.score.tracks[0] as any;
      const tab = track.staves[0];
      const twinStaff: any = { index: 1, tuning: tab.tuning, bars: [], track, playtabPercussionOf: tab };
      const twinBar: any = { index: 0, staff: twinStaff, voices: [], clef: 4, clefOttava: 2, masterBar: { keySignature: 0 } };
      const twinVoice: any = { index: 0, bar: twinBar, beats: [] };
      const twinBeat: any = { index: 0, voice: twinVoice, notes: [], isRest: false, graceType: 0, graceGroup: null };
      const twinNote: any = { id: 70, string: 3, fret: 2, beat: twinBeat };
      twinBeat.notes.push(twinNote);
      twinVoice.beats.push(twinBeat);
      twinBar.voices.push(twinVoice);
      twinStaff.bars.push(twinBar);
      track.staves.push(twinStaff);
      const twinBounds = { beat: twinBeat, notes: [{ note: twinNote, noteHeadBounds: { x: 30, y: 140, w: 10, h: 8 } }], visualBounds: { x: 28, y: 130, w: 20, h: 60 }, onNotesX: 30 };
      (twinScene.lookup.staffSystems[0].bars[0].bars as any[]).push({ realBounds: { y: 120, h: 100 }, beats: [twinBounds] });
      (twinScene.lookup.staffSystems[0].bars[0].bars as any[]).push({ realBounds: { y: 220, h: 100 }, beats: [{ ...twinBounds, notes: undefined }] });
    });
    expect(overlay.querySelectorAll('.editor-note-selection-html-note').length).toBeGreaterThanOrEqual(2);
  });

  it('positions the selected note overlay in a paper view', async () => {
    const scene = outlineScene();
    const surface = await outlined(scene.noteSelection, false, 1, 1, paperScene => {
      const bounds = paperScene.lookup.staffSystems[0].bars[0].bars[0].beats[0] as any;
      bounds.barBounds = { masterBarBounds: { lineAlignedBounds: { x: 0, y: 30, w: 200, h: 60 } } };
    }, true);
    expect(surface.querySelector('.editor-note-selection-html-note')).toBeTruthy();
  });

  it('outlines a selected note by id when the renderer reports a copied note', async () => {
    const surface = await outlined(outlineScene().noteSelection, false, 1, 1, scene => {
      const bounds = scene.lookup.staffSystems[0].bars[0].bars[0].beats[0];
      bounds.notes[0].note = { ...scene.note };
    });
    expect(surface.querySelector('.editor-note-selection-html-note')).toBeTruthy();
  });

  it('frames the nearest of several matching fret numbers, and draws the outline again without doubling it', async () => {
    const scene = outlineScene();
    const surface = await outlined(scene.noteSelection, true, 3, 2);
    expect(surface.querySelectorAll('.editor-note-selection-svg')).toHaveLength(1);
  });

  it('keeps a selectable cell when note bounds are missing and the surface has not arrived', async () => {
    const surface = await outlined(outlineScene().noteSelection, false, 1, 1, scene => {
      (scene.lookup.staffSystems[0].bars[0].bars[0].beats[0] as any).notes = undefined;
    });
    expect(surface.querySelector('.editor-note-selection-empty')).toBeTruthy();
    surface.remove();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 0; });
    act(() => alphaTab.FakeAlphaTabApi.latest.postRenderFinished.emit());
    expect(screen.getByTestId('notation').querySelector('.editor-note-selection-empty')).toBeTruthy();
  });

  it('outlines the selected note by framing its fret number, or with an overlay when no fret glyph is near', async () => {
    const scene = outlineScene();
    const framed = await outlined(scene.noteSelection, true);
    expect(framed.querySelector('.editor-note-selection-svg')?.getAttribute('data-note-id')).toBe('7');
    cleanup();
    const overlay = await outlined(scene.noteSelection, false);
    const box = overlay.querySelector<HTMLElement>('.editor-note-selection-html-note');
    expect(box).toBeTruthy();
    expect(box!.dataset.noteId).toBe('7');
  });

  // The stem length handle (decision 68): a square at the selected beat's stem end, dragged to a shift.
  async function stemHandled(options: { end?: unknown; shift?: number; selection?: any; ranged?: boolean; surface?: 'notation' | 'tab'; paper?: boolean; bare?: boolean; onStemLength?: (...args: unknown[]) => void; onSelectionChange?: (...args: unknown[]) => void } = {}) {
    const scene = outlineScene();
    cleanup();
    const beatBounds = scene.lookup.findBeat(null as never) as any;
    beatBounds.playtabStemEnd = options.end;
    scene.note.beat.playtabStemShift = options.shift ?? 0;
    const selection = options.selection ?? scene.noteSelection;
    const passage = options.ranged ? { start: selection, end: { ...selection, beat: 2 } } : undefined;
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing editingSurface={options.surface ?? 'notation'} selection={selection} passage={passage}
      preferences={options.paper ? { ...defaultPlayerPreferences(), scoreView: 'a4-portrait' } : undefined}
      onStemLength={options.onStemLength ?? vi.fn()} onSelectionChange={options.onSelectionChange} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = scene.score;
    api.boundsLookup = scene.lookup;
    if (!options.bare) {
      const surface = document.createElement('div');
      surface.className = 'at-surface';
      screen.getByTestId('notation').append(surface);
    }
    const original = Object.getOwnPropertyDescriptor(window, 'requestAnimationFrame');
    Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: (callback: FrameRequestCallback) => { callback(0); return 0; } });
    try {
      act(() => api.renderFinished.emit());
    } finally {
      if (original) Object.defineProperty(window, 'requestAnimationFrame', original);
    }
    return { handle: document.querySelector<HTMLElement>('.editor-stem-handle'), selection };
  }
  const stemEnd = { x: 40, y: 20, space: 10, up: true, moves: true };
  // jsdom has no PointerEvent, so the pointer's fields are put on a plain event.
  const pointer = (target: EventTarget, type: string, init: Record<string, unknown>) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, init);
    target.dispatchEvent(event);
  };
  const drag = (handle: HTMLElement, clientY: number, pointerId = 1) => pointer(handle, 'pointerdown', { button: 0, clientY, pointerId });

  it('offers the stem length handle only on a stemmed beat, one beat at a time, with the notation shown', async () => {
    expect((await stemHandled()).handle).toBeNull();
    expect((await stemHandled({ end: stemEnd, surface: 'tab' })).handle).toBeNull();
    expect((await stemHandled({ end: stemEnd, ranged: true })).handle).toBeNull();
    const { handle } = await stemHandled({ end: stemEnd });
    expect(handle?.getAttribute('aria-label')).toBe('Stem length handle');
  });

  it('sets the stem to the shift the drag ends at, once on release, and keeps the direction the staff drew', async () => {
    const onStemLength = vi.fn();
    const { handle, selection } = await stemHandled({ end: stemEnd, shift: 5, onStemLength });
    drag(handle!, 100);
    pointer(window, 'pointermove', { clientY: 80, pointerId: 1 });
    expect(handle!.style.transform).toBe(`translateY(${-(25 - 5) / 10 * 10}px)`);
    pointer(window, 'pointerup', { clientY: 80, pointerId: 1 });
    expect(onStemLength).toHaveBeenCalledWith(selection, 25, true);
    expect(handle!.style.transform).toBe('');
  });

  it('does nothing when the drag ends where it began, or when another pointer moves it', async () => {
    const onStemLength = vi.fn();
    const { handle } = await stemHandled({ end: stemEnd, onStemLength });
    drag(handle!, 100);
    pointer(window, 'pointermove', { clientY: 100, pointerId: 2 });
    pointer(window, 'pointerup', { clientY: 100, pointerId: 1 });
    expect(onStemLength).not.toHaveBeenCalled();
    // A press with another button, and a second press during a drag, do not start one.
    pointer(handle!, 'pointerdown', { button: 2, clientY: 100, pointerId: 1 });
    drag(handle!, 100);
    drag(handle!, 50, 3);
    pointer(window, 'pointerup', { clientY: 100, pointerId: 1 });
    expect(onStemLength).not.toHaveBeenCalled();
    drag(handle!, 100);
    pointer(handle!, 'pointerup', { clientY: 100, pointerId: 1 });
    expect(onStemLength).not.toHaveBeenCalled();
  });

  it('cancels a drag on Escape or a cancelled pointer, and ignores Escape when nothing is dragged', async () => {
    const onStemLength = vi.fn();
    const { handle } = await stemHandled({ end: stemEnd, onStemLength });
    fireEvent.keyDown(window, { key: 'Escape' });
    drag(handle!, 100);
    pointer(window, 'pointermove', { clientY: 40, pointerId: 1 });
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: 'Escape' });
    drag(handle!, 100);
    pointer(window, 'pointerup', { clientY: 40, pointerId: 2 });
    pointer(window, 'pointercancel', { pointerId: 2 });
    fireEvent.keyDown(window, { key: 'Escape' });
    pointer(window, 'pointerup', { clientY: 40, pointerId: 1 });
    expect(onStemLength).not.toHaveBeenCalled();
    drag(handle!, 100);
    pointer(window, 'pointermove', { clientY: 40, pointerId: 1 });
    pointer(window, 'pointercancel', { pointerId: 1 });
    pointer(window, 'pointerup', { clientY: 40, pointerId: 1 });
    expect(onStemLength).not.toHaveBeenCalled();
    expect(handle!.style.transform).toBe('');
  });

  it('keeps the handle from selecting the staff under it', async () => {
    const onSelectionChange = vi.fn();
    const { handle } = await stemHandled({ end: stemEnd, onSelectionChange });
    const before = onSelectionChange.mock.calls.length;
    fireEvent.mouseDown(handle!);
    fireEvent.click(handle!);
    expect(onSelectionChange.mock.calls.length).toBe(before);
  });

  it('moves the selection to the nearest place the score has, and takes the score’s values for the place it is on', async () => {
    const onSelectionChange = vi.fn();
    const scene = outlineScene();
    const gone = { ...scene.noteSelection, measure: 9 };
    await stemHandled({ selection: gone, onSelectionChange });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ measure: 1 }));
    onSelectionChange.mockClear();
    await stemHandled({ selection: { ...scene.noteSelection, fret: 5 }, onSelectionChange });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ fret: 2, noteId: 7 }));
  });

  it('places the handle in a paper view, and over the notation when no surface element wraps it', async () => {
    const paper = await stemHandled({ end: stemEnd, paper: true });
    expect(paper.handle).not.toBeNull();
    const bare = await stemHandled({ end: stemEnd, bare: true });
    expect(bare.handle).not.toBeNull();
  });

  it('outlines an empty beat on the string row that was selected', async () => {
    const overlay = await outlined(outlineScene().emptySelection, false);
    expect(overlay.querySelector('.editor-note-selection-empty')).toBeTruthy();
  });

  it('passes staff clicks, drags and context menus on to the editor as selections, passages and menus', () => {
    const scene = outlineScene();
    const beat = scene.score.tracks[0].staves[0].bars[0].voices[0].beats[0] as any;
    beat.notes = [];
    const onSelectionChange = vi.fn();
    const onPassageChange = vi.fn();
    const onContextMenu = vi.fn();
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={{ ...scene.emptySelection, string: 3 }} onSelectionChange={onSelectionChange}
      onPassageChange={onPassageChange} onContextMenu={onContextMenu} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    const root = screen.getByTestId('notation');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200 } as DOMRect);
    root.append(surface);
    const systemAt = (top: number) => {
      const barBounds: any = { realBounds: { y: top, h: 40 }, beats: [] };
      barBounds.beats.push({ beat, barBounds, onNotesX: 30, visualBounds: { x: 10, y: top, w: 40, h: 40 },
        notes: [{ note: { string: 5 }, noteHeadBounds: { y: top - 5, h: 10 } }, { note: { string: 1 }, noteHeadBounds: { y: top + 35, h: 10 } }] });
      return { bars: [{ bars: [barBounds] }] };
    };
    api.score = scene.score;
    api.boundsLookup = { staffSystems: [systemAt(0), systemAt(200)], getBeatAtPos: vi.fn(() => beat), findBeat: vi.fn(() => ({ beat, visualBounds: { x: 10, y: 0, w: 40, h: 40 }, onNotesX: 30 })), getNoteAtPos: vi.fn(() => null) };
    // A click selects the beat; the passage is cleared.
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    expect(onSelectionChange).toHaveBeenCalledWith(expect.objectContaining({ measure: 1, kind: 'empty' }));
    expect(onPassageChange).toHaveBeenLastCalledWith(null);
    fireEvent.mouseUp(window);
    // A double-click selects the measure as a passage.
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20, detail: 2 });
    expect(onPassageChange).toHaveBeenLastCalledWith(expect.objectContaining({ start: expect.anything(), end: expect.anything() }));
    fireEvent.mouseUp(window);
    // A drag extends the range, but not over a spot that is on no beat.
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    const calls = onSelectionChange.mock.calls.length;
    api.boundsLookup.getBeatAtPos.mockReturnValueOnce(null);
    fireEvent.mouseMove(window, { clientX: 60, clientY: 20, buttons: 1 });
    expect(onSelectionChange).toHaveBeenCalledTimes(calls);
    fireEvent.mouseMove(window, { clientX: 40, clientY: 20, buttons: 1 });
    fireEvent.mouseUp(window);
    // Right-click opens the context menu for the beat, then (inside a range) for the range.
    fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: 20 });
    expect(onContextMenu).toHaveBeenLastCalledWith(expect.objectContaining({ scope: expect.stringMatching(/beat|range/) }));
    // Another right-click, now on a measure that was just selected as a passage.
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20, detail: 2 });
    fireEvent.mouseUp(window);
    fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: 20 });
    // The key and Shift+F10 menus, already opened at the selection, are not opened twice.
    fireEvent.contextMenu(root, { button: 0, clientX: 20, clientY: 20 });
    expect(onContextMenu.mock.calls.length).toBeGreaterThan(1);
    // Space above the staff is the measure: a click selects it as a passage, and so does a right-click.
    api.boundsLookup.findBeat = vi.fn(() => ({ beat, visualBounds: { x: 10, y: 0, w: 40, h: 40 }, onNotesX: 30,
      barBounds: { masterBarBounds: { bars: [{ visualBounds: { y: 0 }, beats: [] }] } } }));
    onPassageChange.mockClear();
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: -5 });
    fireEvent.mouseUp(window);
    expect(onPassageChange).toHaveBeenLastCalledWith(expect.objectContaining({ start: expect.anything() }));
    onPassageChange.mockClear();
    fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: -5 });
    expect(onPassageChange).toHaveBeenLastCalledWith(expect.objectContaining({ start: expect.anything() }));
    // When the selected voice has no beats in that measure there is no measure to take.
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={{ ...scene.emptySelection, string: 3, voice: 4 }} onSelectionChange={onSelectionChange}
      onPassageChange={onPassageChange} onContextMenu={onContextMenu} />);
    onPassageChange.mockClear();
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: -5 });
    fireEvent.mouseUp(window);
    fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: -5 });
    expect(onPassageChange).not.toHaveBeenCalledWith(expect.objectContaining({ start: expect.anything() }));
    // With nothing listening for a menu, a right-click opens none.
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={{ ...scene.emptySelection, string: 3 }} onSelectionChange={onSelectionChange} onPassageChange={onPassageChange} />);
    onContextMenu.mockClear();
    fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: 20 });
    expect(onContextMenu).not.toHaveBeenCalled();
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing onSelectionChange={onSelectionChange} onPassageChange={onPassageChange} />);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: -5 });
    expect(onPassageChange).toHaveBeenLastCalledWith(expect.objectContaining({ start: expect.anything() }));
  });

  it('uses alphaTab playback range highlighting for edit passages and clears it when the passage ends', () => {
    const scene = outlineScene();
    const voice = scene.note.beat.voice;
    const secondBeat: any = { ...scene.note.beat, id: 8, index: 1, playbackStart: 480, notes: [] };
    secondBeat.voice = voice;
    voice.beats.push(secondBeat);
    const start = scene.noteSelection;
    const end = { ...start, beat: 2, noteId: null, fret: null, kind: 'empty' as const };
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing passage={{ start, end }} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = scene.score;
    api.boundsLookup = scene.lookup;
    const original = Object.getOwnPropertyDescriptor(window, 'requestAnimationFrame');
    Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: (callback: FrameRequestCallback) => { callback(0); return 0; } });
    try {
      act(() => api.renderFinished.emit());
      expect(api.highlightPlaybackRange).toHaveBeenLastCalledWith(scene.note.beat, secondBeat);
      rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing passage={null} />);
      expect(api.clearPlaybackRangeHighlight).toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(window, 'requestAnimationFrame', original);
    }
  });

  it('draws no selection or range while the score, its bounds or the beat are not there, and keeps playback range highlights removed', () => {
    const scene = outlineScene();
    const selection = scene.noteSelection;
    const surfaceIn = () => {
      const surface = document.createElement('div');
      surface.className = 'at-surface';
      screen.getByTestId('notation').append(surface);
      return surface;
    };
    const finish = (api: any) => {
      const original = Object.getOwnPropertyDescriptor(window, 'requestAnimationFrame');
      Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: (callback: FrameRequestCallback) => { callback(0); return 0; } });
      try { act(() => api.renderFinished.emit()); } finally { if (original) Object.defineProperty(window, 'requestAnimationFrame', original); }
    };
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} passage={{ start: selection, end: selection }} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    const surface = surfaceIn();
    // No rendered score yet, then a selection that is not in it, then no bounds, then no bounds for the beat.
    api.score = null;
    finish(api);
    api.score = { tracks: [], masterBars: [{ start: 0 }] };
    finish(api);
    api.score = scene.score;
    api.boundsLookup = null;
    finish(api);
    api.boundsLookup = { staffSystems: [], findBeat: vi.fn(() => null), getBeatAtPos: vi.fn(), getNoteAtPos: vi.fn() };
    finish(api);
    expect(surface.querySelector('.editor-note-selection')).toBeNull();
    // An unresolved passage clears alphaTab's shared selection layer.
    finish(api);
    expect(api.clearPlaybackRangeHighlight).toHaveBeenCalled();
    // A loaded score can temporarily have no tablature staff.
    api.boundsLookup = scene.lookup;
    api.score = { tracks: [], masterBars: [{ start: 0 }] };
    finish(api);
    expect(api.clearPlaybackRangeHighlight).toHaveBeenCalled();
    api.score = scene.score;
    // Playing the selection draws its range as bands only.
    const beatBounds = { beat: scene.score.tracks[0].staves[0].bars[0].voices[0].beats[0], visualBounds: { x: 10, y: 20, w: 25, h: 40 }, realBounds: { x: 10, y: 20, w: 25, h: 40 }, notes: [] };
    api.boundsLookup = { staffSystems: [], findBeat: vi.fn(() => beatBounds), getBeatAtPos: vi.fn(), getNoteAtPos: vi.fn() };
    act(() => api.playerReady.emit());
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }));
    finish(api);
    expect(surface.querySelectorAll('.editor-playback-selection')).toHaveLength(0);
  });

  it('does nothing on a navigation or range key it has nowhere to take, or while not editing', () => {
    const scene = outlineScene();
    const onSelectionChange = vi.fn();
    const onPassageChange = vi.fn();
    const props = { controlsRef: exportControls, editChrome: chromeHosts(), score: demo, onSelectionChange, onPassageChange } as const;
    const { rerender } = render(<Player {...props} editing />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = scene.score;
    const notation = screen.getByTestId('notation');
    const press = (init: KeyboardEventInit) => fireEvent.keyDown(notation, init);
    // Nothing selected: extending or select-all starts from nothing; select-all takes the first beat.
    press({ key: 'ArrowRight', shiftKey: true });
    expect(onSelectionChange).not.toHaveBeenCalled();
    press({ key: 'a', ctrlKey: true });
    expect(onPassageChange).toHaveBeenLastCalledWith(expect.objectContaining({ start: expect.anything() }));
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ measure: 1, beat: 1 }));
    onSelectionChange.mockClear();
    // At the only beat there is none before or after it, and a selection that is not in the score leads nowhere.
    rerender(<Player {...props} editing selection={scene.noteSelection} />);
    press({ key: 'ArrowRight', shiftKey: true });
    press({ key: 'ArrowLeft', shiftKey: true });
    press({ key: 'ArrowRight', shiftKey: true, ctrlKey: true });
    press({ key: 'ArrowLeft', shiftKey: true, ctrlKey: true });
    rerender(<Player {...props} editing selection={{ ...scene.noteSelection, measure: 9 }} />);
    press({ key: 'ArrowRight', shiftKey: true });
    expect(onSelectionChange).not.toHaveBeenCalled();
    // A score with no beats has nothing to select or navigate to.
    api.score = { tracks: [{ staves: [{ tuning: [60, 60, 60, 60, 60], bars: [{ index: 0, voices: [{ index: 0, beats: [] }] }] }] }], masterBars: [{ start: 0 }] };
    press({ key: 'a', ctrlKey: true });
    press({ key: 'ArrowRight' });
    // Not editing, the arrows are the page's.
    rerender(<Player {...props} selection={scene.noteSelection} />);
    api.score = scene.score;
    press({ key: 'ArrowRight' });
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it('maps note and rest locations to editor identities', () => {
    const beat = {
      index: 1, graceType: 0, graceGroup: null, isRest: false,
      voice: { index: 0, beats: [], bar: { index: 0, staff: { index: 0, track: { index: 0 } } } },
    } as any;
    const note = { id: 42, string: 3, fret: 2, beat } as any;
    expect(selectionFromNote(note)).toMatchObject({ noteId: 42, measure: 1, beat: 2, voice: 1, string: 3, fret: 2, kind: 'note' });
    expect(selectionFromBeat({ ...beat, isRest: true } as any)).toMatchObject({ measure: 1, beat: 2, voice: 1, string: null, kind: 'rest' });
  });

  it('emits note and empty-beat selections only in edit mode', () => {
    const onSelectionChange = vi.fn();
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing onSelectionChange={onSelectionChange} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    const beat = {
      index: 0, graceType: 0, graceGroup: null, isRest: true, notes: [],
      voice: { index: 0, beats: [], bar: { index: 0, staff: { index: 0, track: { index: 0 } } } },
    } as any;
    const note = { id: 7, string: 5, fret: 0, beat: { ...beat, isRest: false, notes: [{}] } } as any;
    act(() => api.noteMouseDown.emit(note));
    expect(onSelectionChange).toHaveBeenCalledWith(expect.objectContaining({ noteId: 7, string: 1, measure: 1, beat: 1 }));
    act(() => api.beatMouseDown.emit(beat));
    expect(onSelectionChange).toHaveBeenCalledWith(expect.objectContaining({ kind: 'rest', string: null }));
  });

  it('navigates a pitch-only selection, handles stale string positions and ranges to the measure end', () => {
    const onSelectionChange = vi.fn();
    const onPassageChange = vi.fn();
    const onContextMenu = vi.fn();
    const onFretKey = vi.fn(() => true);
    const staff: any = { index: 0, tuning: [60, 60, 60], track: { index: 0 } };
    const bar: any = { index: 0, staff };
    const voice: any = { index: 0, bar, beats: [] };
    const beats = [0, 1].map(index => ({ index, graceType: 0, graceGroup: null, isRest: false, notes: [] as any[], voice }));
    beats.forEach(beat => beat.notes.push({ id: beat.index + 1, string: 0, fret: 0, beat }));
    beats[0].notes.push({ id: 9, string: 0, fret: 2, beat: beats[0] });
    voice.beats = beats; bar.voices = [voice]; staff.bars = [bar];
    const initial = selectionFromBeat(beats[0] as any, 'empty', null);
    const props = { score: demo, editing: true, onSelectionChange, onPassageChange, onContextMenu, onFretKey, editChrome: chromeHosts() };
    const { rerender } = render(<Player {...props} selection={initial} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    api.score = { tracks: [{ staves: [staff] }] };
    const notation = screen.getByTestId('notation');
    fireEvent.keyDown(notation, { key: 'ArrowRight' });
    expect(onSelectionChange.mock.lastCall![0]).toMatchObject({ beat: 2 });
    fireEvent.keyDown(notation, { key: 'ArrowDown' });
    expect(onSelectionChange.mock.lastCall![0]).toMatchObject({ string: 2 });
    fireEvent.keyDown(notation, { key: '4' });
    expect(onFretKey).toHaveBeenCalledWith(initial, '4');
    fireEvent.keyDown(notation, { key: 'ArrowRight', shiftKey: true, ctrlKey: true });
    expect(onPassageChange.mock.lastCall![0]).toMatchObject({ start: { beat: 1 }, end: { beat: 2 } });
    rerender(<Player {...props} selection={initial} passage={{ start: initial, end: initial }} />);
    fireEvent.keyDown(notation, { key: 'ContextMenu' });
    expect(onContextMenu.mock.lastCall![0]).toMatchObject({ scope: 'range' });
    // A stale location still has a sensible empty-cell destination on vertical navigation.
    rerender(<Player {...props} selection={{ ...initial, measure: 99 }} />);
    fireEvent.keyDown(notation, { key: 'ArrowDown' });
    expect(onSelectionChange.mock.lastCall![0]).toMatchObject({ measure: 99, kind: 'empty', string: 2 });
    api.score = null;
    const count = onSelectionChange.mock.calls.length;
    fireEvent.keyDown(notation, { key: 'ArrowRight' });
    expect(onSelectionChange).toHaveBeenCalledTimes(count);
  });

  it('navigates to the next beat while retaining the selected string', () => {
    const onSelectionChange = vi.fn();
    const bar = { index: 0, staff: { index: 0, track: { index: 0 } } } as any;
    const voice = { index: 0, beats: [], bar } as any;
    const beatOne = { index: 0, graceType: 0, graceGroup: null, isRest: false, notes: [], voice } as any;
    const beatTwo = { index: 1, graceType: 0, graceGroup: null, isRest: false, notes: [], voice } as any;
    const noteOne = { id: 1, string: 3, fret: 0, beat: beatOne } as any;
    const noteTwo = { id: 2, string: 3, fret: 2, beat: beatTwo } as any;
    beatOne.notes = [noteOne]; beatTwo.notes = [noteTwo]; voice.beats = [beatOne, beatTwo];
    bar.voices = [voice];
    const scoreModel = { tracks: [{ staves: [{ bars: [bar] }] }] } as any;
    const initial = selectionFromNote(noteOne);
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={initial} onSelectionChange={onSelectionChange} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    (api as any).score = scoreModel;
    fireEvent.keyDown(screen.getByTestId('notation'), { key: 'ArrowRight' });
    expect(onSelectionChange).toHaveBeenCalledWith(expect.objectContaining({ measure: 1, beat: 2, string: 3, fret: 2 }));
  });

  it('extends, selects all and clears an editing range from the keyboard', () => {
    const onSelectionChange = vi.fn();
    const onPassageChange = vi.fn();
    const makeBar = (index: number) => {
      const bar = { index, staff: { index: 0, track: { index: 0 } } } as any;
      const voice = { index: 0, beats: [], bar } as any;
      voice.beats = [0, 1].map(event => {
        const beat = { index: event, graceType: 0, graceGroup: null, isRest: false, notes: [], voice } as any;
        beat.notes = [{ id: index * 10 + event + 1, string: 3, fret: event, beat }];
        return beat;
      });
      bar.voices = [voice];
      return bar;
    };
    const bars = [makeBar(0), makeBar(1)];
    const initial = selectionFromNote(bars[0].voices[0].beats[0].notes[0]);
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={initial} onSelectionChange={onSelectionChange} onPassageChange={onPassageChange} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    (api as any).score = { tracks: [{ staves: [{ bars }] }] };
    const notation = screen.getByTestId('notation');
    fireEvent.keyDown(notation, { key: 'ArrowRight', shiftKey: true });
    expect(onPassageChange).toHaveBeenLastCalledWith({ start: expect.objectContaining({ measure: 1, beat: 1 }), end: expect.objectContaining({ measure: 1, beat: 2 }) });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ measure: 1, beat: 2 }));
    const second = onSelectionChange.mock.lastCall![0];
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={second} passage={onPassageChange.mock.lastCall![0]} onSelectionChange={onSelectionChange} onPassageChange={onPassageChange} />);
    fireEvent.keyDown(notation, { key: 'ArrowRight', shiftKey: true, ctrlKey: true });
    expect(onPassageChange).toHaveBeenLastCalledWith({ start: expect.objectContaining({ measure: 1, beat: 1 }), end: expect.objectContaining({ measure: 2, beat: 2 }) });
    const last = onSelectionChange.mock.lastCall![0];
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={last} passage={onPassageChange.mock.lastCall![0]} onSelectionChange={onSelectionChange} onPassageChange={onPassageChange} />);
    fireEvent.keyDown(notation, { key: 'ArrowLeft', shiftKey: true, metaKey: true });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ measure: 2, beat: 1 }));
    fireEvent.keyDown(notation, { key: 'Escape' });
    expect(onPassageChange).toHaveBeenLastCalledWith(null);
    fireEvent.keyDown(notation, { key: 'a', ctrlKey: true });
    expect(onPassageChange).toHaveBeenLastCalledWith({ start: expect.objectContaining({ measure: 1, beat: 1 }), end: expect.objectContaining({ measure: 2, beat: 2 }) });
  });

  it('moves to the nearest string the beat has when the next one is not on its staff', () => {
    const onSelectionChange = vi.fn();
    const staffOf = (index: number, strings: number, string: number) => {
      const staff = { index, tuning: Array(strings).fill(60), track: { index: 0 } } as any;
      const bar = { index: 0, staff } as any;
      const voice = { index: 0, beats: [], bar } as any;
      const beat = { index: 0, graceType: 0, graceGroup: null, isRest: false, notes: [], voice } as any;
      beat.notes.push({ id: index + 1, string, fret: 0, beat });
      voice.beats = [beat];
      bar.voices = [voice];
      staff.bars = [bar];
      return staff;
    };
    const wide = staffOf(0, 5, 3);
    const narrow = staffOf(1, 3, 1);
    const scoreModel = { tracks: [{ staves: [wide, narrow], playbackInfo: { primaryChannel: 0 } }] } as any;
    const selection = selectionFromNote(narrow.bars[0].voices[0].beats[0].notes[0]);
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} onSelectionChange={onSelectionChange} />);
    (alphaTab.FakeAlphaTabApi.latest as any).score = scoreModel;
    // The first staff has five strings, so "down" asks for string 4; the narrow staff has none and offers its nearest.
    fireEvent.keyDown(screen.getByTestId('notation'), { key: 'ArrowDown' });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ staff: 2, string: 3 }));
  });

  it('moves between strings and beats from the keyboard, opens the menu, plays, and asks before leaving a pending edit', () => {
    const onSelectionChange = vi.fn();
    const onContextMenu = vi.fn();
    const onBeforeNavigate = vi.fn(() => true);
    const staff = { index: 0, tuning: [60, 60, 60, 60, 60], track: { index: 0 } } as any;
    const bar = { index: 0, staff } as any;
    const voice = { index: 0, beats: [], bar } as any;
    const beats = [0, 1].map(index => ({ index, graceType: 0, graceGroup: null, isRest: false, notes: [], voice })) as any[];
    beats.forEach(beat => beat.notes.push({ id: beat.index + 1, string: 3, fret: beat.index, beat }));
    voice.beats = beats;
    bar.voices = [voice];
    staff.bars = [bar];
    const scoreModel = { tracks: [{ staves: [staff], playbackInfo: { primaryChannel: 0 } }] } as any;
    const initial = selectionFromNote(beats[0].notes[0]);
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={null} onSelectionChange={onSelectionChange}
      onContextMenu={onContextMenu} onBeforeNavigate={onBeforeNavigate} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = scoreModel;
    const notation = screen.getByTestId('notation');
    // With nothing selected, the first arrow selects the first beat.
    fireEvent.keyDown(notation, { key: 'ArrowRight' });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ measure: 1, beat: 1 }));
    const withSelection = (selection: any) => rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} onSelectionChange={onSelectionChange}
      onContextMenu={onContextMenu} onBeforeNavigate={onBeforeNavigate} />);
    withSelection(initial);
    // Nothing lies before the first beat.
    const beforeLeft = onSelectionChange.mock.calls.length;
    fireEvent.keyDown(notation, { key: 'ArrowLeft' });
    expect(onSelectionChange).toHaveBeenCalledTimes(beforeLeft);
    // Up and down move between the strings of the beat; an unplayed string is an empty position.
    fireEvent.keyDown(notation, { key: 'ArrowDown' });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ string: 4 }));
    fireEvent.keyDown(notation, { key: 'ArrowUp' });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ string: 2 }));
    // The menu key opens the common actions at the selection.
    fireEvent.keyDown(notation, { key: 'ContextMenu' });
    expect(onContextMenu).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'beat' }));
    fireEvent.keyDown(notation, { key: 'F10', shiftKey: true });
    expect(onContextMenu).toHaveBeenCalledTimes(2);
    // Space plays the selected beat once the player is ready.
    act(() => api.playerReady.emit());
    fireEvent.keyDown(notation, { key: ' ', code: 'Space' });
    expect(api.play).toHaveBeenCalledTimes(1);
    // A refused guard stops navigation and range extension.
    onBeforeNavigate.mockReturnValue(false);
    const calls = onSelectionChange.mock.calls.length;
    fireEvent.keyDown(notation, { key: 'ArrowRight' });
    fireEvent.keyDown(notation, { key: 'ArrowRight', shiftKey: true });
    expect(onSelectionChange).toHaveBeenCalledTimes(calls);
    onBeforeNavigate.mockReturnValue(true);
    // Switching part does nothing when only one part is shown.
    fireEvent.keyDown(notation, { key: 'ArrowDown', altKey: true });
    // Play from the selected beat, through the Player's controls.
    act(() => api.playerReady.emit());
    exportControls.current!.playFrom();
    expect(api.play).toHaveBeenCalled();
    exportControls.current!.playPitch(60);
    expect(api.player.playOneTimeMidiFile).toHaveBeenCalledTimes(1);
    api.score = null;
    exportControls.current!.playPitch(62);
    expect(audition.pitchNoteMidi).toHaveBeenLastCalledWith(62, 0);
  });

  it('extends a range given from outside from its first beat when Shift+Arrow is pressed', () => {
    const onSelectionChange = vi.fn();
    const onPassageChange = vi.fn();
    const staff = { index: 0, tuning: [60, 60, 60, 60, 60], track: { index: 0 } } as any;
    const bar = { index: 0, staff } as any;
    const voice = { index: 0, beats: [], bar } as any;
    const beats = [0, 1, 2].map(index => ({ index, graceType: 0, graceGroup: null, isRest: false, notes: [], voice })) as any[];
    beats.forEach(beat => beat.notes.push({ id: beat.index + 1, string: 3, fret: beat.index, beat }));
    voice.beats = beats;
    bar.voices = [voice];
    staff.bars = [bar];
    const scoreModel = { tracks: [{ staves: [staff], playbackInfo: { primaryChannel: 0 } }] } as any;
    const at = (beat: number) => selectionFromNote(beats[beat].notes[0]);
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={at(0)} passage={{ start: at(0), end: at(1) }}
      onSelectionChange={onSelectionChange} onPassageChange={onPassageChange} />);
    (alphaTab.FakeAlphaTabApi.latest as any).score = scoreModel;
    fireEvent.keyDown(screen.getByTestId('notation'), { key: 'ArrowRight', shiftKey: true });
    expect(onPassageChange).toHaveBeenLastCalledWith(expect.objectContaining({ start: expect.objectContaining({ beat: 1 }) }));
  });

  it('gives the editor the selection the score actually draws when it names a position that now holds a note', () => {
    const onSelectionChange = vi.fn();
    const staff = { index: 0, tuning: [60, 60, 60, 60, 60], track: { index: 0 } } as any;
    const bar = { index: 0, staff } as any;
    const voice = { index: 0, beats: [], bar } as any;
    const beat = { index: 0, graceType: 0, graceGroup: null, isRest: false, notes: [], voice } as any;
    beat.notes.push({ id: 1, string: 3, fret: 0, beat });
    voice.beats = [beat];
    bar.voices = [voice];
    staff.bars = [bar];
    const scoreModel = { tracks: [{ staves: [staff], playbackInfo: { primaryChannel: 0 } }] } as any;
    const drawn = selectionFromNote(beat.notes[0]);
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={null} onSelectionChange={onSelectionChange} />);
    (alphaTab.FakeAlphaTabApi.latest as any).score = scoreModel;
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={{ ...drawn, kind: 'empty', noteId: null, fret: null }} onSelectionChange={onSelectionChange} />);
    expect(onSelectionChange).toHaveBeenLastCalledWith(expect.objectContaining({ noteId: 1, kind: 'note' }));
  });

  it('ignores editing keys and the menu key when the score is not being edited or nothing is selected', () => {
    const onSelectionChange = vi.fn();
    const onContextMenu = vi.fn();
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} onSelectionChange={onSelectionChange} onContextMenu={onContextMenu} />);
    const notation = screen.getByTestId('notation');
    fireEvent.keyDown(notation, { key: 'ArrowRight' });
    fireEvent.keyDown(notation, { key: 'a', ctrlKey: true });
    expect(onSelectionChange).not.toHaveBeenCalled();
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={null} onSelectionChange={onSelectionChange} onContextMenu={onContextMenu} />);
    fireEvent.keyDown(notation, { key: 'ContextMenu' });
    expect(onContextMenu).not.toHaveBeenCalled();
    // Delete with nothing selected has nothing to act on.
    const onSelectionDelete = vi.fn();
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={null} onSelectionDelete={onSelectionDelete} onSelectionChange={onSelectionChange} onContextMenu={onContextMenu} />);
    fireEvent.keyDown(notation, { key: 'Delete' });
    expect(onSelectionDelete).not.toHaveBeenCalled();
    // Playing from the selection or sounding a pitch waits for the player to be ready.
    exportControls.current!.playFrom();
    exportControls.current!.playPitch(60);
    expect((alphaTab.FakeAlphaTabApi.latest as any).play).not.toHaveBeenCalled();
  });

  it('restarts an audition at the passage start and returns to zero if its score has gone', () => {
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: null, kind: 'empty' as const, graceIndex: null, graceGroupId: null };
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    api.score = { tracks: [], masterBars: [] };
    act(() => api.playerReady.emit());
    act(() => exportControls.current!.playSelection());
    audition.writtenPlaybackRange.mockReturnValueOnce({ startTick: 120, endTick: 480 });
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(api.tickPosition).toBe(120);
    api.score = null;
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(api.tickPosition).toBe(0);
  });

  it('reports a selection that cannot be played, and stops the player before it starts another passage', () => {
    const selection = { noteId: null, track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note' as const, graceIndex: null, graceGroupId: null };
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={selection} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = { tracks: [], masterBars: [] };
    act(() => api.playerReady.emit());
    // A passage or beat that maps to no ticks says so, and does not start playing.
    audition.writtenPlaybackRange.mockReturnValueOnce(null as any);
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }));
    expect(screen.getByText('The selected passage cannot be mapped to playable score beats.')).toBeTruthy();
    expect(api.play).not.toHaveBeenCalled();
    audition.writtenPlaybackRange.mockReturnValueOnce(null as any);
    act(() => exportControls.current!.playFrom());
    expect(screen.getByText('The selected beat cannot be mapped to a playable position.')).toBeTruthy();
    // While the player is running, starting another passage stops it first.
    act(() => api.playerStateChanged.emit({ state: 1 }));
    act(() => exportControls.current!.playSelection());
    expect(api.stop).toHaveBeenCalled();
    api.stop.mockClear();
    act(() => exportControls.current!.playFrom());
    expect(api.stop).toHaveBeenCalled();
    expect(api.play).toHaveBeenCalledTimes(2);
  });

  it('selects an empty staff string from a point inside a beat', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200 } as DOMRect);
    root.append(surface);
    const bar = { index: 0, staff: { index: 0, track: { index: 0 } } } as any;
    const voice = { index: 0, bar } as any;
    const beat = { index: 0, isRest: false, notes: [], voice } as any;
    const api = new alphaTab.FakeAlphaTabApi();
    const systemAt = (rowBeat: any, top: number) => ({ bars: [{ bars: [{ beats: [{
      beat: rowBeat,
      notes: [
        { note: { string: 5 }, noteHeadBounds: { y: top - 5, h: 10 } },
        { note: { string: 1 }, noteHeadBounds: { y: top + 35, h: 10 } },
      ],
    }] }] }] });
    (api as any).boundsLookup = {
      staffSystems: [systemAt(beat, 0), systemAt({ ...beat, index: 1 }, 200)],
      getBeatAtPos: vi.fn(() => beat),
      findBeat: vi.fn(() => ({ beat, visualBounds: { y: 0, h: 40 } })),
      getNoteAtPos: vi.fn(() => null),
    };
    const onSelection = vi.fn();
    const detach = createEditingStaffInteractionHandler(root, api as any, 'continuous', onSelection);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    expect(onSelection).toHaveBeenCalledWith(expect.objectContaining({ measure: 1, beat: 1, string: 3, kind: 'empty' }), false, 'beat');
    fireEvent.mouseMove(window, { clientX: 24, clientY: 20, buttons: 1 });
    expect(onSelection).toHaveBeenCalledTimes(1);
    fireEvent.mouseMove(window, { clientX: 35, clientY: 20, buttons: 1 });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ measure: 1, beat: 1, string: 3, kind: 'empty' }), true, 'beat');
    fireEvent.mouseUp(window);
    // A double-click on the same empty spot selects the whole measure.
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20, detail: 2 });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ measure: 1, kind: 'empty' }), false, 'measure');
    fireEvent.mouseUp(window);
    const count = onSelection.mock.calls.length;
    detach();
    fireEvent.mouseMove(window, { clientX: 50, clientY: 20, buttons: 1 });
    expect(onSelection).toHaveBeenCalledTimes(count);
  });

  it('opens note details after hovering a tablature note, but not a notation note', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 } as DOMRect);
    root.append(surface);
    const staff = { index: 0, tuning: [62, 59, 55, 50, 67], track: { index: 0 } } as any;
    const bar = { index: 0, staff } as any;
    const voice = { index: 0, bar } as any;
    const beat = { index: 0, isRest: false, notes: [] as any[], voice, graceType: 0, graceGroup: null } as any;
    const note = { id: 10, string: 3, fret: 5, beat } as any;
    beat.notes.push(note);
    const makeRow = (y: number) => {
      const row: any = { realBounds: { x: 0, y, w: 200, h: 60 }, visualBounds: { x: 0, y, w: 200, h: 60 }, beats: [], findBeatAtPos: () => ({ beat }) };
      row.beats.push({ beat, barBounds: row, onNotesX: 30, visualBounds: row.visualBounds,
        notes: [{ note, noteHeadBounds: { x: 32, y: y + 20, w: 10, h: 10 } }] });
      return row;
    };
    const notationRow = makeRow(0);
    const tabRow = makeRow(120);
    const foundBounds = { ...tabRow.beats[0], barBounds: { masterBarBounds: { bars: [notationRow, tabRow] } } };
    const api = new alphaTab.FakeAlphaTabApi();
    (api as any).boundsLookup = {
      staffSystems: [], getBeatAtPos: vi.fn(() => beat), findBeat: vi.fn(() => foundBounds),
      getNoteAtPos: vi.fn(() => note),
    };
    const onSelection = vi.fn();
    const onHover = vi.fn();
    const detach = createEditingStaffInteractionHandler(root, api as any, 'continuous', onSelection,
      undefined, undefined, undefined, undefined, undefined, onHover);

    fireEvent.mouseMove(root, { clientX: 35, clientY: 145, buttons: 0 });
    act(() => vi.advanceTimersByTime(350));
    expect(onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'pointer', selection: expect.objectContaining({ noteId: 10, clickedSurface: 'tab' }) }));

    fireEvent.mouseMove(root, { clientX: 35, clientY: 25, buttons: 0 });
    expect(onHover).toHaveBeenLastCalledWith(null);
    detach();
    vi.useRealTimers();
  });

  it('moves a note to another beat with Alt held, and opens the menu on a touch long-press', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200 } as DOMRect);
    root.append(surface);
    const staff = { index: 0, tuning: [60, 60, 60, 60, 60], track: { index: 0 } } as any;
    const voice = { index: 0, bar: { index: 0, staff } } as any;
    const beatA = { index: 0, isRest: false, notes: [] as any[], voice, graceType: 0, graceGroup: null } as any;
    const beatB = { ...beatA, index: 1, notes: [] } as any;
    const note = { id: 5, string: 3, fret: 2, beat: beatA } as any;
    beatA.notes.push(note);
    let current = beatA;
    const api = new alphaTab.FakeAlphaTabApi();
    (api as any).boundsLookup = { staffSystems: [], getBeatAtPos: vi.fn(() => current), findBeat: vi.fn((beat: any) => ({ beat, visualBounds: { y: 0, h: 40 } })),
      getNoteAtPos: vi.fn((beat: any) => beat === beatA ? note : null) };
    const onSelection = vi.fn();
    const onNoteMove = vi.fn();
    const onContext = vi.fn(() => true);
    const detach = createEditingStaffInteractionHandler(root, api as any, 'continuous', onSelection, onContext, undefined, undefined, undefined, onNoteMove);
    fireEvent.mouseDown(root, { button: 0, altKey: true, clientX: 20, clientY: 20 });
    expect(onSelection).toHaveBeenCalledWith(expect.objectContaining({ kind: 'note', noteId: 5 }), false, 'beat');
    // Dragging with Alt held does not extend a range; letting go on another beat moves the note.
    current = beatB;
    fireEvent.mouseMove(window, { clientX: 60, clientY: 20, buttons: 1 });
    expect(onSelection).toHaveBeenCalledTimes(1);
    fireEvent.mouseUp(window, { clientX: 60, clientY: 20 });
    expect(onNoteMove).toHaveBeenCalledWith(expect.objectContaining({ beat: 1 }), expect.objectContaining({ beat: 2 }));
    // Letting go on the same beat moves nothing.
    current = beatA;
    fireEvent.mouseDown(root, { button: 0, altKey: true, clientX: 20, clientY: 20 });
    fireEvent.mouseUp(window, { clientX: 22, clientY: 20 });
    expect(onNoteMove).toHaveBeenCalledTimes(1);
    // Other mouse buttons do nothing.
    fireEvent.mouseDown(root, { button: 1, clientX: 20, clientY: 20 });
    expect(onSelection).toHaveBeenCalledTimes(2);
    // A touch held for half a second opens the context menu; the browser's own event that follows is swallowed.
    vi.useFakeTimers();
    // jsdom has no PointerEvent, so a mouse event stands in with the pointer's type.
    const pointer = (type: string, pointerType: string, x = 20, y = 20) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      root.dispatchEvent(event);
    };
    try {
      pointer('pointerdown', 'touch');
      pointer('pointermove', 'touch', 22, 20);
      vi.advanceTimersByTime(600);
      expect(onContext).toHaveBeenCalledTimes(1);
      fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: 20 });
      expect(onContext).toHaveBeenCalledTimes(1);
      // Moving away cancels a long-press, and a touch that is lifted early never opens a menu.
      pointer('pointerdown', 'touch');
      pointer('pointermove', 'touch', 80, 80);
      vi.advanceTimersByTime(600);
      expect(onContext).toHaveBeenCalledTimes(1);
      pointer('pointerdown', 'mouse');
      pointer('pointerup', 'mouse');
    } finally {
      vi.useRealTimers();
    }
    detach();
  });

  it('selects a drum hit or an empty spot on the percussion staff through the tab it comes from, and drags a hit to another drum', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 300, bottom: 300 } as DOMRect);
    root.append(surface);
    const lanes = [36, 38, 42, 46];
    // A tab staff for the drum part, and the percussion staff drawn from it.
    const track: any = { index: 0, staves: [] };
    const tabStaff: any = { index: 0, tuning: lanes, capo: 0, track, bars: [] };
    const drumStaff: any = { index: 1, tuning: lanes, capo: 0, track, playtabPercussionOf: tabStaff, bars: [] };
    track.staves.push(tabStaff, drumStaff);
    const build = (staff: any) => {
      const bar: any = { index: 0, staff, voices: [], clef: 4, clefOttava: 2, masterBar: { keySignature: 0 } };
      staff.bars.push(bar);
      const voice: any = { index: 0, bar, beats: [] };
      bar.voices.push(voice);
      const beat: any = { index: 0, voice, notes: [], isRest: false, graceType: 0, graceGroup: null };
      voice.beats.push(beat);
      const note: any = { id: staff.index + 20, string: 2, fret: 0, beat, realValue: 38 };
      beat.notes.push(note);
      return { beat, note };
    };
    const tab = build(tabStaff);
    const drum = build(drumStaff);
    const line = [...Array(11).keys()].find(candidate => keysAt(candidate, lanes).length > 0)!;
    const barBounds = (y: number, beat: any): any => ({ realBounds: { y, h: 80 }, visualBounds: { y, h: 80 }, findBeatAtPos: () => ({ beat }), beats: [{ beat, notes: [], barBounds: null }] });
    const percussionBar = barBounds(0, drum.beat);
    const tabBar = barBounds(120, tab.beat);
    const found = { beat: drum.beat, visualBounds: { y: 0, h: 80 }, barBounds: { masterBarBounds: { bars: [percussionBar, tabBar] } }, notes: [] };
    const api = new alphaTab.FakeAlphaTabApi() as any;
    let noteAt: any = drum.note;
    api.boundsLookup = { staffSystems: [], getBeatAtPos: vi.fn(() => drum.beat), findBeat: vi.fn(() => found), getNoteAtPos: vi.fn(() => noteAt) };
    const onSelection = vi.fn();
    const onPitchDrag = vi.fn();
    const detach = createEditingStaffInteractionHandler(root, api, 'continuous', onSelection, undefined, undefined, undefined, onPitchDrag);
    // A hit selects the tab note it was drawn from, and can be dragged to the drum written at the height it is let go.
    const y = 80 - line * 10;
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: y });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'note', noteId: 20 }), false, 'beat');
    fireEvent.mouseMove(window, { clientX: 20, clientY: y + 40, buttons: 1 });
    fireEvent.mouseUp(window, { clientX: 20, clientY: y });
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: y + 30 });
    fireEvent.mouseUp(window, { clientX: 20, clientY: y });
    // The drag is reported for the hit it started on: always a note on a lane (App relies on this; decision 64).
    expect(onPitchDrag).toHaveBeenCalledWith(expect.objectContaining({ noteId: 20, kind: 'note', string: expect.any(Number) }), expect.any(Number));
    // An empty spot names the drum written there; a drag from it is not a hit being moved.
    noteAt = null;
    tab.beat.isRest = true;
    const hiHatLine = [...Array(11).keys()].find(candidate => keysAt(candidate, lanes).length > 1)!;
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 80 - hiHatLine * 10 });
    expect(onSelection.mock.lastCall![0]).toMatchObject({ kind: 'rest', staffAlternatives: expect.any(Array) });
    tab.beat.isRest = false;
    fireEvent.mouseUp(window);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: y });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'empty' }), false, 'beat');
    const drags = onPitchDrag.mock.calls.length;
    fireEvent.mouseUp(window, { clientX: 20, clientY: y + 30 });
    expect(onPitchDrag).toHaveBeenCalledTimes(drags);
    // A spot above the staff (the measure number) is the measure.
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: -20 });
    expect(onSelection.mock.lastCall![0]).not.toHaveProperty('staffPitch');
    // A drag ending outside the drum lanes cannot invent a drum pitch.
    noteAt = drum.note;
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: y });
    const beforeMissingPitch = onPitchDrag.mock.calls.length;
    fireEvent.mouseUp(window, { clientX: 20, clientY: -200 });
    expect(onPitchDrag).toHaveBeenCalledTimes(beforeMissingPitch);
    found.barBounds.masterBarBounds.bars = [];
    noteAt = null;
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: y });
    expect(onSelection.mock.lastCall![0]).not.toHaveProperty('staffPitch');
    detach();
  });

  it('hands a click on another part, an Alt-drag and a drum drag to the editor, and follows playback only when playing', () => {
    const lanes = [36, 38, 42];
    const banjo: any = { index: 0, staves: [] };
    const guitar: any = { index: 1, staves: [] };
    const tabStaff: any = { index: 0, tuning: lanes, capo: 0, track: banjo, bars: [] };
    const drumStaff: any = { index: 1, tuning: lanes, capo: 0, track: banjo, playtabPercussionOf: tabStaff, bars: [] };
    const guitarStaff: any = { index: 0, tuning: [64, 59, 55, 50, 45, 40], capo: 0, track: guitar, bars: [] };
    banjo.staves.push(tabStaff, drumStaff);
    guitar.staves.push(guitarStaff);
    const build = (staff: any, notes = 1) => {
      const bar: any = { index: 0, staff, voices: [], clef: 4, clefOttava: 2, masterBar: { keySignature: 0 } };
      staff.bars.push(bar);
      const voice: any = { index: 0, bar, beats: [] };
      bar.voices.push(voice);
      const beats = [0, 1].map(index => ({ index, voice, notes: [] as any[], isRest: false, graceType: 0, graceGroup: null })) as any[];
      voice.beats.push(...beats);
      beats.slice(0, notes).forEach(beat => beat.notes.push({ id: staff.index * 10 + staff.track.index * 100 + 1, string: 2, fret: 0, beat, realValue: 38 }));
      return beats;
    };
    const [tabBeat, tabSecond] = build(tabStaff);
    const [drumBeat] = build(drumStaff);
    const [guitarBeat] = build(guitarStaff);
    const onEditPart = vi.fn();
    const onPitchDrag = vi.fn();
    const onNoteMove = vi.fn();
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing onEditPart={onEditPart} onPitchDrag={onPitchDrag} onNoteMove={onNoteMove} onSelectionChange={vi.fn()} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = { tracks: [banjo, guitar], masterBars: [{ start: 0 }] };
    const root = screen.getByTestId('notation');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 300, bottom: 300 } as DOMRect);
    root.append(surface);
    const bars = (beat: any): any => ({ realBounds: { y: 0, h: 80 }, visualBounds: { y: 0, h: 80 }, findBeatAtPos: () => ({ beat }), beats: [{ beat, notes: [], barBounds: null }] });
    let current: any = guitarBeat;
    let noteAt: any = null;
    api.boundsLookup = {
      staffSystems: [],
      getBeatAtPos: vi.fn(() => current),
      findBeat: vi.fn((beat: any) => ({ beat, visualBounds: { y: 0, h: 80 }, barBounds: { masterBarBounds: { bars: [bars(beat), bars(tabBeat)] } }, notes: [] })),
      getNoteAtPos: vi.fn(() => noteAt),
    };
    // A click on another part's staff asks the editor to edit that part.
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    expect(onEditPart).toHaveBeenCalledWith(1, expect.objectContaining({ track: 2 }));
    fireEvent.mouseUp(window);
    // A drum hit dragged to another height hands over its new drum.
    current = drumBeat;
    noteAt = drumBeat.notes[0];
    const line = [...Array(11).keys()].find(candidate => keysAt(candidate, lanes).length > 0)!;
    const y = 80 - line * 10;
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: y + 30 });
    fireEvent.mouseUp(window, { clientX: 20, clientY: y });
    expect(onPitchDrag).toHaveBeenCalled();
    // Alt-drag a note to another beat.
    current = tabBeat;
    noteAt = tabBeat.notes[0];
    fireEvent.mouseDown(root, { button: 0, altKey: true, clientX: 20, clientY: 20 });
    current = tabSecond;
    noteAt = null;
    fireEvent.mouseUp(window, { clientX: 80, clientY: 20 });
    expect(onNoteMove).toHaveBeenCalledWith(expect.objectContaining({ beat: 1 }), expect.objectContaining({ beat: 2 }));
    // Playback scrolling follows the music only once it plays.
    const follow = vi.fn();
    api._defaultScrollHandler = { forceScrollTo: follow, onBeatCursorUpdating: follow };
    api.customScrollHandler.forceScrollTo({});
    expect(follow).not.toHaveBeenCalled();
    act(() => api.playerStateChanged.emit({ state: 1 }));
    api.customScrollHandler.forceScrollTo({});
    expect(follow).toHaveBeenCalledTimes(1);
    // The same listeners remain mounted in read mode and must not forward editing gestures.
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} onEditPart={onEditPart} onPitchDrag={onPitchDrag} onNoteMove={onNoteMove} onSelectionChange={vi.fn()} />);
    onEditPart.mockClear(); onPitchDrag.mockClear(); onNoteMove.mockClear();
    current = guitarBeat; noteAt = null;
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseUp(window);
    expect(onEditPart).not.toHaveBeenCalled();
    current = drumBeat; noteAt = drumBeat.notes[0];
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: y + 30 });
    fireEvent.mouseUp(window, { clientX: 20, clientY: y });
    expect(onPitchDrag).not.toHaveBeenCalled();
    current = tabBeat; noteAt = tabBeat.notes[0];
    fireEvent.mouseDown(root, { button: 0, altKey: true, clientX: 20, clientY: 20 });
    current = tabSecond; noteAt = null;
    fireEvent.mouseUp(window, { clientX: 80, clientY: 20 });
    expect(onNoteMove).not.toHaveBeenCalled();
  });

  it('reads the pitch clicked on the notation staff from the noteheads drawn there, and lets a notehead be dragged to another pitch', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 400, bottom: 400 } as DOMRect);
    root.append(surface);
    const staff: any = { index: 0, tuning: [62, 59, 55, 50, 67], capo: 0, bars: [] };
    const track: any = { index: 0, staves: [staff] };
    staff.track = track;
    const bar: any = { index: 0, staff, voices: [], clef: 4, clefOttava: 2, masterBar: { keySignature: 0 } };
    staff.bars.push(bar);
    const voice: any = { index: 0, bar, beats: [] };
    bar.voices.push(voice);
    const beats = [0, 1, 2].map(index => ({ index, voice, notes: [] as any[], isRest: false, graceType: 0, graceGroup: null })) as any[];
    voice.beats.push(...beats);
    // Three notes on different steps (G4, B4, D5), drawn 12 px apart on the notation row.
    const values = [67, 71, 74];
    // One spelled by the key, one forced sharp, one forced flat, so each way of spelling a drawn notehead is read.
    const modes = [2, 3, 5];
    values.forEach((value, index) => beats[index].notes.push({ id: index + 1, string: 3, fret: 0, beat: beats[index], realValue: value, accidentalMode: modes[index] }));
    const heads = [{ y: 40, h: 8 }, { y: 28, h: 8 }, { y: 16, h: 8 }];
    const notationBar: any = { realBounds: { y: 0, h: 80 }, visualBounds: { y: 0, h: 80 }, beats: [], findBeatAtPos: () => ({ beat: beats[0] }) };
    const tabBar: any = { realBounds: { y: 120, h: 60 }, visualBounds: { y: 120, h: 60 }, beats: [], findBeatAtPos: () => ({ beat: beats[0] }) };
    beats.forEach((beat, index) => {
      notationBar.beats.push({ beat, barBounds: notationBar, onNotesX: 30 + index * 40, visualBounds: { x: 20 + index * 40, y: 0, w: 30, h: 80 }, notes: [{ note: beat.notes[0], noteHeadBounds: { x: 30 + index * 40, ...heads[index], w: 10 } }] });
      tabBar.beats.push({ beat, barBounds: tabBar, onNotesX: 30 + index * 40, visualBounds: { x: 20 + index * 40, y: 120, w: 30, h: 60 }, notes: [{ note: beat.notes[0], noteHeadBounds: { x: 30 + index * 40, y: 130 + index * 10, h: 8, w: 10 } }] });
    });
    const found = (beat: any) => notationBar.beats[beat.index];
    const api = new alphaTab.FakeAlphaTabApi() as any;
    let current = beats[0];
    let noteAt: any = beats[0].notes[0];
    api.boundsLookup = {
      staffSystems: [{ bars: [{ bars: [notationBar, tabBar] }] }],
      getBeatAtPos: vi.fn(() => current),
      findBeat: vi.fn((beat: any) => ({ ...found(beat), barBounds: { masterBarBounds: { bars: [notationBar, tabBar] } } })),
      getNoteAtPos: vi.fn(() => noteAt),
    };
    const onSelection = vi.fn();
    const onPitchDrag = vi.fn();
    const detach = createEditingStaffInteractionHandler(root, api, 'continuous', onSelection, undefined, undefined, undefined, onPitchDrag);
    // Pressing on a notehead selects its note, and letting go lower down names another pitch.
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 44 });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'note', noteId: 1, clickedSurface: 'notation' }), false, 'beat');
    fireEvent.mouseMove(window, { clientX: 35, clientY: 60, buttons: 1 });
    fireEvent.mouseUp(window, { clientX: 35, clientY: 56 });
    expect(onPitchDrag).toHaveBeenCalledWith(expect.objectContaining({ noteId: 1 }), expect.any(Number));
    const successfulDrags = onPitchDrag.mock.calls.length;
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 44 });
    fireEvent.mouseUp(window, { clientX: 35, clientY: 150 });
    expect(onPitchDrag).toHaveBeenCalledTimes(successfulDrags);
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 44 });
    surface.remove();
    fireEvent.mouseUp(window, { clientX: 35, clientY: 60 });
    expect(onPitchDrag).toHaveBeenCalledTimes(successfulDrags);
    root.append(surface);
    // The clicked beat can be blank while adjacent noteheads still locate its pitch.
    notationBar.beats[0].notes = undefined;
    noteAt = null;
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 44 });
    expect(onSelection.mock.lastCall![0]).toMatchObject({ kind: 'empty', staffPitch: expect.any(Number) });
    fireEvent.mouseUp(window);
    notationBar.beats[0].notes = [{ note: beats[0].notes[0], noteHeadBounds: { x: 30, ...heads[0], w: 10 } }];
    notationBar.beats.forEach((bounds: any) => bounds.notes[0].noteHeadBounds.h = 0);
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 44 });
    expect(onSelection.mock.lastCall![0]).toMatchObject({ kind: 'empty', staffPitch: expect.any(Number) });
    fireEvent.mouseUp(window);
    notationBar.beats.forEach((bounds: any) => bounds.notes[0].noteHeadBounds.h = 8);
    // A rendered notehead still chooses the notation toolbox if pitch sampling
    // is unavailable at the font baseline.
    const notationNotes = notationBar.beats.map((bounds: any) => bounds.notes);
    notationBar.beats.forEach((bounds: any) => { bounds.notes = undefined; });
    noteAt = beats[0].notes[0];
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 44 });
    expect(onSelection.mock.lastCall![0]).toMatchObject({ kind: 'note', clickedSurface: 'notation' });
    fireEvent.mouseUp(window);
    notationBar.beats.forEach((bounds: any, index: number) => { bounds.notes = notationNotes[index]; });
    noteAt = null;
    beats[0].isRest = true;
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 5 });
    expect(onSelection.mock.lastCall![0]).toMatchObject({ kind: 'rest', staffPitch: expect.any(Number) });
    fireEvent.mouseUp(window);
    beats[0].isRest = false;
    // A click well away from the noteheads is an empty position at that pitch, on the notation staff.
    noteAt = null;
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 5 });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'empty', staffPitch: expect.any(Number) }), false, 'beat');
    fireEvent.mouseUp(window);
    // On the tablature row it names the string instead.
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 150 });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'empty', clickedSurface: 'tab' }), false, 'beat');
    fireEvent.mouseUp(window);
    // The Music Notation surface alone draws no tab row: the notation row still names the pitch.
    staff.showStandardNotation = true;
    staff.showTablature = false;
    api.boundsLookup.staffSystems = [{ bars: [{ bars: [notationBar] }] }];
    api.boundsLookup.findBeat = vi.fn((beat: any) => ({ ...found(beat), barBounds: { masterBarBounds: { bars: [notationBar] } } }));
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 5 });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'empty', staffPitch: expect.any(Number) }), false, 'beat');
    fireEvent.mouseUp(window);
    // A lone row of a staff that also shows its tab is not known to be the notation row, so it names no pitch.
    staff.showTablature = true;
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 5 });
    expect(onSelection.mock.lastCall![0]).not.toHaveProperty('staffPitch');
    fireEvent.mouseUp(window);
    detach();
  });

  it('places a click on an empty tablature beat from the beat’s own bounds, or by default when there are none', () => {
    const run = (barHeight: number, notes: (beat: any) => any = () => []) => {
      const root = document.createElement('div');
      const surface = document.createElement('div');
      surface.className = 'at-surface';
      vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 400, bottom: 400 } as DOMRect);
      root.append(surface);
      const staff: any = { index: 0, tuning: [62, 59, 55, 50, 67], capo: 0, bars: [] };
      const track: any = { index: 0, staves: [staff] };
      staff.track = track;
      const bar: any = { index: 0, staff, voices: [], clef: 4, clefOttava: 2, masterBar: { keySignature: 0 } };
      staff.bars.push(bar);
      const voice: any = { index: 0, bar, beats: [] };
      bar.voices.push(voice);
      const beat: any = { index: 0, voice, notes: [], isRest: false, graceType: 0, graceGroup: null };
      voice.beats.push(beat);
      const tabBar: any = { realBounds: { y: 0, h: barHeight }, visualBounds: { y: 0, h: barHeight }, beats: [] };
      tabBar.beats.push({ beat, barBounds: tabBar, onNotesX: 30, visualBounds: { x: 20, y: 0, w: 30, h: barHeight }, notes: notes(beat) });
      const api = new alphaTab.FakeAlphaTabApi() as any;
      api.boundsLookup = { staffSystems: [{ bars: [{ bars: [tabBar] }, { bars: [] }] }], getBeatAtPos: vi.fn(() => beat), findBeat: vi.fn(() => tabBar.beats[0]), getNoteAtPos: vi.fn(() => null) };
      const onSelection = vi.fn();
      const onContext = vi.fn(() => true);
      const detach = createEditingStaffInteractionHandler(root, api, 'continuous', onSelection, onContext);
      fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 50 });
      fireEvent.mouseUp(window);
      // The menu key's context-menu event (button 0) is for the keyboard, not for this handler, unless nothing says otherwise.
      fireEvent.contextMenu(root, { button: 2, clientX: 35, clientY: 50 });
      expect(onContext).toHaveBeenCalled();
      detach();
      return onSelection.mock.lastCall![0];
    };
    // With bounds, the five strings share the beat's height: a click at 50 of 80 is the fourth string.
    expect(run(80)).toMatchObject({ kind: 'empty', string: 4 });
    // Reversed drawn row centers cannot define positive tablature spacing.
    expect(run(80, () => [
      { note: { string: 5 }, noteHeadBounds: { y: 60, h: 8 } },
      { note: { string: 1 }, noteHeadBounds: { y: 0, h: 8 } },
    ])).toMatchObject({ kind: 'empty', string: 4 });
    // A single note on a row with zero height uses the stable default spacing.
    expect(run(0, () => [{ note: { string: 5 }, noteHeadBounds: { y: 0, h: 8 } }])).toMatchObject({ kind: 'empty', string: 4 });
    // With none the strings sit 14 px apart from the top: 50 px rounds to the fifth.
    expect(run(0)).toMatchObject({ kind: 'empty', string: 5 });
    // A beat drawn without a notes list, and a note that is on none of the part's strings, give no row to measure from.
    expect(run(80, () => undefined)).toMatchObject({ kind: 'empty', string: 4 });
    expect(run(80, beat => [{ note: { string: 0, fret: 0, beat }, noteHeadBounds: { x: 30, y: 10, w: 10, h: 8 } }])).toMatchObject({ kind: 'empty', string: 4 });
  });

  it('names no pitch for a click on a notation row with no noteheads drawn to measure from', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 400, bottom: 400 } as DOMRect);
    root.append(surface);
    const staff: any = { index: 0, tuning: [62, 59, 55, 50, 67], capo: 0, bars: [] };
    const track: any = { index: 0, staves: [staff] };
    staff.track = track;
    const bar: any = { index: 0, staff, voices: [], clef: 4, clefOttava: 2, masterBar: { keySignature: 0 } };
    staff.bars.push(bar);
    const voice: any = { index: 0, bar, beats: [] };
    bar.voices.push(voice);
    const beat: any = { index: 0, voice, notes: [], isRest: true, graceType: 0, graceGroup: null };
    voice.beats.push(beat);
    const notationBar: any = { realBounds: { y: 0, h: 80 }, visualBounds: { y: 0, h: 80 }, beats: [] };
    const tabBar: any = { realBounds: { y: 120, h: 60 }, visualBounds: { y: 120, h: 60 }, beats: [] };
    notationBar.beats.push({ beat, barBounds: notationBar, onNotesX: 30, visualBounds: { x: 20, y: 0, w: 30, h: 80 }, notes: [] });
    tabBar.beats.push({ beat, barBounds: tabBar, onNotesX: 30, visualBounds: { x: 20, y: 120, w: 30, h: 60 }, notes: [] });
    const api = new alphaTab.FakeAlphaTabApi() as any;
    api.boundsLookup = { staffSystems: [{ bars: [{ bars: [notationBar, tabBar] }] }], getBeatAtPos: vi.fn(() => beat), findBeat: vi.fn(() => notationBar.beats[0]), getNoteAtPos: vi.fn(() => null) };
    const onSelection = vi.fn();
    const detach = createEditingStaffInteractionHandler(root, api, 'continuous', onSelection);
    fireEvent.mouseDown(root, { button: 0, clientX: 35, clientY: 20 });
    fireEvent.mouseUp(window);
    detach();
    expect(onSelection.mock.lastCall![0]).not.toHaveProperty('staffPitch');
  });

  it('finds the part under the pointer when other parts are drawn around the edited one', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200 } as DOMRect);
    root.append(surface);
    // The guitar (track 1) is drawn above the edited banjo (track 0).
    const beatOf = (track: number) => ({ index: 0, isRest: false, notes: [], voice: { index: 0, bar: { index: 0, staff: { index: 0, tuning: [60, 60, 60, 60, 60], track: { index: track } } } } }) as any;
    const guitar = beatOf(1);
    const banjo = beatOf(0);
    const barOf = (beat: any, y: number) => ({ visualBounds: { y, h: 40 }, beats: [{ beat }], findBeatAtPos: () => ({ beat }) });
    const bars = [barOf(guitar, 20), barOf(banjo, 100)];
    const bounds = (beat: any) => ({ beat, visualBounds: { y: beat === guitar ? 20 : 100, h: 40 }, barBounds: { masterBarBounds: { bars } } });
    const api = new alphaTab.FakeAlphaTabApi();
    // alphaTab reports the guitar's beat wherever the point is.
    (api as any).boundsLookup = { staffSystems: [], getBeatAtPos: vi.fn(() => guitar), findBeat: vi.fn(bounds), getNoteAtPos: vi.fn(() => null) };
    const onSelection = vi.fn();
    const onContext = vi.fn(() => true);
    const onOtherPart = vi.fn();
    const detach = createEditingStaffInteractionHandler(root, api as any, 'continuous', onSelection, onContext, () => false, onOtherPart);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 104 });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ track: 1, measure: 1, beat: 1, kind: 'empty' }), false, 'beat');
    fireEvent.mouseUp(window);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 30 });
    expect(onOtherPart).toHaveBeenLastCalledWith(1, expect.objectContaining({ track: 2, measure: 1, beat: 1 }));
    // Dragging onto the guitar does not extend a banjo selection.
    fireEvent.mouseMove(window, { clientX: 60, clientY: 30, buttons: 1 });
    expect(onSelection).toHaveBeenCalledTimes(1);
    fireEvent.mouseUp(window);
    // Above the top staff is the banjo's measure.
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 5 });
    expect(onSelection).toHaveBeenLastCalledWith(expect.objectContaining({ track: 1, measure: 1 }), false, 'measure');
    fireEvent.mouseUp(window);
    // The editor menu opens for the banjo only.
    fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: 30 });
    expect(onContext).not.toHaveBeenCalled();
    fireEvent.contextMenu(root, { button: 2, clientX: 20, clientY: 110 });
    expect(onContext).toHaveBeenCalledWith(expect.objectContaining({ track: 1 }), 'beat', 20, 110);
    banjo.isRest = true;
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 5 });
    expect(onSelection.mock.lastCall![0]).toMatchObject({ kind: 'rest' });
    fireEvent.mouseUp(window);
    banjo.isRest = false;
    // A rendered row with no beat metadata still falls back to the beat alphaTab found.
    bars[0].beats = [];
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 5 });
    expect(onSelection.mock.lastCall![0]).toMatchObject({ track: 1 });
    fireEvent.mouseUp(window);
    // Incomplete row metadata must not turn an actual other-part beat into an editable measure.
    bars[0].beats = [{ beat: {} as any }];
    const beforeIncompleteRow = onSelection.mock.calls.length;
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 5 });
    expect(onSelection).toHaveBeenCalledTimes(beforeIncompleteRow);
    bars[0] = barOf(guitar, 20);
    const count = onSelection.mock.calls.length;
    bars[1] = barOf(beatOf(2), 100);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 5 });
    expect(onSelection).toHaveBeenCalledTimes(count);
    bars[1] = barOf(banjo, 100);
    detach();

    // A beat alphaTab has no bounds for cannot be selected.
    (api as any).boundsLookup.findBeat = vi.fn((beat: any) => (beat === guitar ? bounds(beat) : null));
    const later = vi.fn();
    const again = createEditingStaffInteractionHandler(root, api as any, 'continuous', later, onContext, () => false, onOtherPart);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 104 });
    expect(later).not.toHaveBeenCalled();
    again();
  });

  it('opens the editor menu from a right-click, a long-press or the keyboard, and leaves other menus alone', () => {
    vi.useFakeTimers();
    try {
      const root = document.createElement('div');
      const surface = document.createElement('div');
      surface.className = 'at-surface';
      vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200 } as DOMRect);
      root.append(surface);
      document.body.append(root);
      const bar = { index: 0, staff: { index: 0, track: { index: 0 } } } as any;
      const beat = { index: 0, isRest: false, notes: [], voice: { index: 0, bar } } as any;
      const api = new alphaTab.FakeAlphaTabApi();
      (api as any).boundsLookup = {
        staffSystems: [],
        getBeatAtPos: vi.fn(() => beat),
        findBeat: vi.fn(() => ({ beat, visualBounds: { y: 0, h: 40 } })),
        getNoteAtPos: vi.fn(() => null),
      };
      const onContext = vi.fn(() => true);
      let keyboard = false;
      const detach = createEditingStaffInteractionHandler(root, api as any, 'continuous', vi.fn(), onContext, () => keyboard);
      const menu = (init: MouseEventInit) => { const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...init }); root.dispatchEvent(event); return event; };
      expect(menu({ button: 2, clientX: 20, clientY: 20 }).defaultPrevented).toBe(true);
      expect(onContext).toHaveBeenLastCalledWith(expect.objectContaining({ measure: 1, beat: 1 }), 'beat', 20, 20);
      expect(menu({ button: 0, clientX: 0, clientY: 0 }).defaultPrevented).toBe(false);
      keyboard = true;
      expect(menu({ button: 0, clientX: 0, clientY: 0 }).defaultPrevented).toBe(true);
      expect(onContext).toHaveBeenCalledTimes(1);

      const pointer = (type: string, x: number, y: number) => {
        const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }) as MouseEvent & { pointerType: string };
        Object.defineProperty(event, 'pointerType', { value: 'touch' });
        root.dispatchEvent(event);
      };
      pointer('pointerdown', 30, 30);
      pointer('pointermove', 60, 30);
      vi.advanceTimersByTime(600);
      expect(onContext).toHaveBeenCalledTimes(1);
      pointer('pointerdown', 30, 30);
      vi.advanceTimersByTime(600);
      expect(onContext).toHaveBeenCalledTimes(2);
      expect(menu({ button: 0, clientX: 30, clientY: 30 }).defaultPrevented).toBe(true);
      expect(onContext).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(1000);
      pointer('pointerdown', 40, 40);
      keyboard = false;
      expect(menu({ button: 0, clientX: 40, clientY: 40 }).defaultPrevented).toBe(true);
      expect(onContext).toHaveBeenLastCalledWith(expect.anything(), 'beat', 40, 40);
      pointer('pointerup', 40, 40);
      vi.advanceTimersByTime(1000);
      onContext.mockReturnValue(false);
      pointer('pointerdown', 40, 40);
      expect(menu({ button: 0, clientX: 40, clientY: 40 }).defaultPrevented).toBe(false);
      pointer('pointerup', 40, 40);
      pointer('pointerdown', 40, 40);
      vi.advanceTimersByTime(600);
      pointer('pointerup', 40, 40);
      detach();
      // Without a keyboard-menu check, a menu event that is not a right-click is left alone.
      const plain = createEditingStaffInteractionHandler(root, api as any, 'continuous', vi.fn(), onContext);
      expect(menu({ button: 0, clientX: 0, clientY: 0 }).defaultPrevented).toBe(false);
      plain();
      root.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it('selects the whole measure from the zone above its top staff', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200 } as DOMRect);
    root.append(surface);
    const bar = { index: 1, staff: { index: 0, track: { index: 0 } } } as any;
    const beat = { index: 0, isRest: false, notes: [], voice: { index: 0, bar } } as any;
    const api = new alphaTab.FakeAlphaTabApi();
    (api as any).boundsLookup = {
      staffSystems: [],
      getBeatAtPos: vi.fn(() => beat),
      findBeat: vi.fn(() => ({ beat, visualBounds: { y: 40, h: 40 }, barBounds: { masterBarBounds: { bars: [{ visualBounds: { y: 40 } }] } } })),
      getNoteAtPos: vi.fn(() => null),
    };
    const onSelection = vi.fn();
    const detach = createEditingStaffInteractionHandler(root, api as any, 'continuous', onSelection);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20, shiftKey: true });
    expect(onSelection).toHaveBeenCalledWith(expect.objectContaining({ measure: 2, beat: 1, string: null }), true, 'measure');
    detach();
  });

  it('forwards fret keys to the buffer owner and deletes only when Backspace is not consumed', () => {
    const consumed = new Set(['1', '2', 'Enter', 'Escape']);
    const onFretKey = vi.fn((_: unknown, key: string) => consumed.has(key));
    const onSelectionDelete = vi.fn();
    const onBeforeNavigate = vi.fn(() => false);
    const initial = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null } as any;
    const onSelection = vi.fn();
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={initial} onFretKey={onFretKey} onBeforeNavigate={onBeforeNavigate} onSelectionChange={onSelection} onSelectionDelete={onSelectionDelete} />);
    const notation = screen.getByTestId('notation');
    fireEvent.keyDown(notation, { key: '1' });
    fireEvent.keyDown(notation, { key: '2' });
    fireEvent.keyDown(notation, { key: 'Enter' });
    fireEvent.keyDown(notation, { key: 'Escape' });
    fireEvent.keyDown(notation, { key: 'Tab' });
    expect(onFretKey.mock.calls.map(call => call[1])).toEqual(['1', '2', 'Enter', 'Escape', 'Tab']);
    consumed.add('Backspace');
    fireEvent.keyDown(notation, { key: 'Backspace' });
    expect(onSelectionDelete).not.toHaveBeenCalled();
    consumed.delete('Backspace');
    fireEvent.keyDown(notation, { key: 'Backspace' });
    expect(onSelectionDelete).toHaveBeenCalledWith(initial);
    fireEvent.keyDown(notation, { key: 'ArrowRight' });
    expect(onBeforeNavigate).toHaveBeenCalled();
    expect(onSelection).not.toHaveBeenCalled();
  });

  it('offers Alt+letters to notation commands and plain letters to note input, and leaves keys typed into a field alone', () => {
    const onNotationKey = vi.fn((code: string) => code === 'KeyS');
    const onFretKey = vi.fn((_: unknown, key: string) => key === 'c');
    const initial = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note', noteId: 1, graceIndex: null, graceGroupId: null } as any;
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing selection={initial} onNotationKey={onNotationKey} onFretKey={onFretKey} />);
    const notation = screen.getByTestId('notation');
    expect(fireEvent.keyDown(notation, { key: 's', code: 'KeyS', altKey: true })).toBe(false);
    expect(onNotationKey).toHaveBeenLastCalledWith('KeyS');
    expect(fireEvent.keyDown(notation, { key: 'c' })).toBe(false);
    expect(fireEvent.keyDown(notation, { key: 'd' })).toBe(true);
    // A key typed into a field on the page is not the score's.
    const field = document.createElement('input');
    document.body.append(field);
    onFretKey.mockClear();
    fireEvent.keyDown(field, { key: 'c' });
    expect(onFretKey).not.toHaveBeenCalled();
    field.remove();
  });

  it('initializes alphaTab, drives transport, speed, loop and metronome controls', () => {
    const api = readyPlayer();
    openControls();
    expect(alphaTab.toAlphaTab).toHaveBeenCalledWith(demo);
    expect((api.settings as any).player.soundFont).toBe(`/notation/soundfont/${availableSoundFonts[0].filename}`);
    expect((api.settings as any).display.barsPerRow).toBe(4);
    expect((api.settings as any).notation.rhythmMode).toBe(2);
    if (availableSoundFonts.length > 1) expect(screen.getByLabelText('Sound bank')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Lyrics & chords' })).toBeNull();
    expect(screen.queryByText('5 strings')).toBeNull();
    expect((screen.getByLabelText('Hide TAB labels') as HTMLInputElement).checked).toBe(false);
    expect(api.renderScore).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Playback settings' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();

    act(() => {
      api.playerStateChanged.emit({ state: 1 });
      api.playerPositionChanged.emit({ currentTime: 61_000, endTime: 125_000 });
    });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(screen.getAllByText('1:01 / 2:05')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(api.stop).toHaveBeenCalledOnce();
    expect(api.pause).toHaveBeenCalledOnce();

    fireEvent.change(screen.getByLabelText('Playback speed'), { target: { value: '1.25' } });
    fireEvent.change(screen.getByLabelText('Playback volume'), { target: { value: '0.65' } });
    fireEvent.click(screen.getByRole('button', { name: /Loop/ }));
    fireEvent.click(screen.getByRole('button', { name: /Click/ }));
    expect(api.playbackSpeed).toBe(1.25);
    expect(api.masterVolume).toBe(0.65);
    expect(api.isLooping).toBe(true);
    expect(api.metronomeVolume).toBe(0.6);

    act(() => api.error.emit({ message: '' }));
    expect(screen.getByRole('alert').textContent).toContain('Notation or audio could not load.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry audio' }));
    expect(api.destroy).toHaveBeenCalledOnce();
    expect(alphaTab.FakeAlphaTabApi.latest).not.toBe(api);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers paper-size views and horizontal score scrolling', () => {
    const api = readyPlayer();
    openControls();
    expect((screen.getByLabelText('Score view') as HTMLSelectElement).value).toBe('continuous');
    expect((screen.getByLabelText('Scroll direction') as HTMLSelectElement).value).toBe('vertical');
    expect((api.settings as any).display.layoutMode).toBe('page');

    fireEvent.change(screen.getByLabelText('Score view'), { target: { value: 'a4-portrait' } });
    expect(screen.getByLabelText('Banjo tablature').classList.contains('score-paper-a4-portrait')).toBe(true);
    fireEvent.change(screen.getByLabelText('Scroll direction'), { target: { value: 'horizontal' } });
    expect(screen.getByLabelText('Banjo tablature').classList.contains('score-paper-horizontal')).toBe(true);
    expect(screen.getByLabelText('Banjo tablature').classList.contains('score-paper-paginated')).toBe(true);
    expect((alphaTab.FakeAlphaTabApi.latest.settings as any).display.layoutMode).toBe('page');
    fireEvent.change(screen.getByLabelText('Score view'), { target: { value: 'continuous' } });
    expect((alphaTab.FakeAlphaTabApi.latest.settings as any).display.layoutMode).toBe('horizontal');
    expect((alphaTab.FakeAlphaTabApi.latest.settings as any).player.scrollElement).toBe(screen.getByTestId('notation').closest('.score-viewport'));
  });

  it('splits rendered alphaTab systems into page-sized HTML sheets', () => {
    const surface = document.createElement('div');
    for (const [top, height] of [[10, 80], [500, 80], [1_050, 80], [1_170, 80]]) {
      const system = document.createElement('div');
      system.style.position = 'absolute';
      system.style.top = `${top}px`;
      system.style.height = `${height}px`;
      surface.append(system);
    }
    paginateAlphaTabSurface(surface, 'a4-portrait');
    expect(surface.querySelectorAll('.score-page')).toHaveLength(2);
    expect(surface.querySelector('[data-page-number="2"]')?.querySelector('[data-playtab-page="2"]')).toBeTruthy();
    expect(surface.querySelector('[data-page-number="2"]')?.children[1]).toBeTruthy();
    expect((surface.querySelector('[data-page-number="2"]')?.children[1] as HTMLElement).style.top).toBe('120px');
    expect(surface.dataset.playtabPaginated).toBe('a4-portrait');
    expect(JSON.parse(surface.dataset.playtabOriginalPageTops || '[]')).toEqual([0, 1_050]);
  });

  it('keeps fixed pages side by side in horizontal mode', () => {
    const surface = document.createElement('div');
    surface.style.width = '740px';
    for (const [top, height] of [[10, 80], [1_050, 80], [1_170, 80]]) {
      const system = document.createElement('div');
      system.style.position = 'absolute';
      system.style.top = String(top) + 'px';
      system.style.height = String(height) + 'px';
      surface.append(system);
    }
    paginateAlphaTabSurface(surface, 'a4-portrait', true);
    expect(surface.querySelectorAll('.score-page')).toHaveLength(2);
    expect(surface.style.height).toBe(String(297 * 96 / 25.4 - 48) + 'px');
    expect(surface.querySelector('.score-page')?.style.width).toBe('794px');
    expect((surface.querySelector('[data-page-number="2"]')?.children[1] as HTMLElement).style.top).toBe('120px');
    expect(surface.dataset.playtabPaginationDirection).toBe('horizontal');
  });

  it('covers pagination coordinate helpers, cursor placement, and selection mapping', () => {
    expect(cssLengthInPixels('10mm')).toBeCloseTo(10 * 96 / 25.4);
    expect(cssLengthInPixels('2in')).toBe(192);
    expect(cssLengthInPixels('12px')).toBe(12);
    expect(cssLengthInPixels('auto')).toBe(0);

    const empty = document.createElement('div');
    paginateAlphaTabSurface(empty, 'continuous');
    expect(paginatedPageForY(empty, 10).page).toBeUndefined();
    expect(paginatedCursorPosition(empty, 10)).toEqual({ x: 0, y: 10 });
    expect(paginatedPoint(empty, new MouseEvent('mousemove'))).toBeNull();

    const blankRoot = document.createElement('div');
    const blankSurface = document.createElement('div');
    blankSurface.className = 'at-surface';
    blankRoot.append(blankSurface);
    expect(paginatedPageForY(blankRoot, 10).page).toBeUndefined();

    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    surface.style.marginLeft = '12px';
    surface.dataset.playtabOriginalPageTops = JSON.stringify([0, 100]);
    const firstPage = document.createElement('div');
    firstPage.className = 'score-page';
    const secondPage = document.createElement('div');
    secondPage.className = 'score-page';
    Object.defineProperties(firstPage, { offsetLeft: { value: 10 }, offsetTop: { value: 5 } });
    Object.defineProperties(secondPage, { offsetLeft: { value: 210 }, offsetTop: { value: 10 } });
    vi.spyOn(firstPage, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 200, top: 0, bottom: 200 } as DOMRect);
    vi.spyOn(secondPage, 'getBoundingClientRect').mockReturnValue({ left: 210, right: 410, top: 0, bottom: 200 } as DOMRect);
    surface.append(firstPage, secondPage);
    root.append(surface);

    expect(paginatedPageForY(root, 150).page).toBe(secondPage);
    expect(paginatedCursorPosition(root, 150)).toEqual({ x: 222, y: 60 });
    expect(paginatedPoint(root, new MouseEvent('mousemove', { clientX: 220, clientY: 20 }))).toEqual({ x: 10, y: 120, pageIndex: 1 });
    expect(paginatedPoint(root, new MouseEvent('mousemove', { clientX: 500, clientY: 20 }))).toBeNull();

    const selection = document.createElement('div');
    selection.className = 'at-selection';
    const overlay = document.createElement('div');
    overlay.style.transform = 'scale(0.5) translate(10px, 20px)';
    selection.append(overlay);
    root.append(selection);
    mapPaginatedSelection(root, [{ x: 7, y: 150 }, { x: 8, y: 150 }]);
    expect(overlay.style.left).toBe('229px');
    expect(overlay.style.top).toBe('60px');
    expect(overlay.style.transform).toBe('scale(0.5)');

    const cursorHandler: any = createPaginatedCursorHandler(root);
    cursorHandler.onAttach();
    cursorHandler.onDetach();
    const bounds = { barBounds: { masterBarBounds: { visualBounds: { x: 10, y: 50, w: 80, h: 30 } } } };
    const barCursor = { setBounds: vi.fn() };
    const beatCursor = { setBounds: vi.fn(), transitionToX: vi.fn() };
    cursorHandler.placeBarCursor(barCursor, bounds);
    cursorHandler.placeBeatCursor(beatCursor, bounds, 20);
    cursorHandler.transitionBeatCursor(beatCursor, bounds, 20, 30, 100, 0);
    expect(barCursor.setBounds).toHaveBeenCalledWith(32, 55, 80, 30);
    expect(beatCursor.transitionToX).toHaveBeenCalled();
  });

  it('handles fixed-page mouse selection and cleans up its listeners', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    surface.dataset.playtabOriginalPageTops = JSON.stringify([0]);
    const page = document.createElement('div');
    page.className = 'score-page';
    vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 200, top: 0, bottom: 200 } as DOMRect);
    surface.append(page);
    root.append(surface);
    const api = new alphaTab.FakeAlphaTabApi();
    const beat = {};
    const lookup = vi.fn(() => beat);
    (api as any).boundsLookup = { getBeatAtPos: lookup };
    const detach = createPaginatedInteractionHandlers(root, api as any);

    fireEvent.mouseMove(root, { clientX: 20, clientY: 20 });
    fireEvent.mouseUp(window, { clientX: 20, clientY: 20 });
    fireEvent.mouseDown(root, { button: 2, clientX: 20, clientY: 20 });
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(root, { clientX: 25, clientY: 25 });
    fireEvent.mouseUp(window, { clientX: 25, clientY: 25 });
    expect(api.highlightPlaybackRange).toHaveBeenCalled();
    expect(api.applyPlaybackRangeFromHighlight).toHaveBeenCalledOnce();
    const callCount = (api.highlightPlaybackRange as any).mock.calls.length;
    detach();
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    expect((api.highlightPlaybackRange as any).mock.calls.length).toBe(callCount);
  });

  it('leaves a click to the editor while editing, instead of starting a playback range', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    surface.dataset.playtabOriginalPageTops = JSON.stringify([0]);
    const page = document.createElement('div');
    page.className = 'score-page';
    vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 200, top: 0, bottom: 200 } as DOMRect);
    surface.append(page);
    root.append(surface);
    const api = new alphaTab.FakeAlphaTabApi();
    (api as any).boundsLookup = { getBeatAtPos: vi.fn(() => ({})) };
    const detach = createPaginatedInteractionHandlers(root, api as any, () => true);
    fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    expect(api.highlightPlaybackRange).not.toHaveBeenCalled();
    detach();
  });

  it('finds nothing to select when there is no drawn score, no bounds, or no beat under the pointer', () => {
    const makeRoot = (withSurface: boolean) => {
      const root = document.createElement('div');
      if (withSurface) {
        const surface = document.createElement('div');
        surface.className = 'at-surface';
        vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200 } as DOMRect);
        root.append(surface);
      }
      return root;
    };
    const api = new alphaTab.FakeAlphaTabApi() as any;
    const onSelection = vi.fn();
    const press = (root: HTMLElement) => fireEvent.mouseDown(root, { button: 0, clientX: 20, clientY: 20 });
    // No drawn score yet.
    let root = makeRoot(false);
    let detach = createEditingStaffInteractionHandler(root, api, 'continuous', onSelection);
    press(root);
    detach();
    // A score with no bounds, then bounds with no beat there, then a beat that has no bounds.
    root = makeRoot(true);
    detach = createEditingStaffInteractionHandler(root, api, 'continuous', onSelection);
    api.boundsLookup = null;
    press(root);
    api.boundsLookup = { staffSystems: [], getBeatAtPos: vi.fn(() => null), findBeat: vi.fn(() => null), getNoteAtPos: vi.fn(() => null) };
    press(root);
    api.boundsLookup.getBeatAtPos = vi.fn(() => ({ index: 0 }));
    press(root);
    detach();
    // In a paginated view the point is found through the page the pointer is on.
    root = makeRoot(false);
    detach = createEditingStaffInteractionHandler(root, api, 'a4-portrait' as never, onSelection);
    press(root);
    detach();
    expect(onSelection).not.toHaveBeenCalled();
  });

  it('paginates after render and maps playback highlight callbacks', () => {
    const preferences = { ...defaultPlayerPreferences(), scoreView: 'a4-portrait' as const };
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preferences={preferences} />);
    openControls();
    openControls();
    const api = alphaTab.FakeAlphaTabApi.latest;
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    screen.getByTestId('notation').append(surface);
    const original = Object.getOwnPropertyDescriptor(window, 'requestAnimationFrame');
    Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: (callback: FrameRequestCallback) => { callback(0); return 0; } });
    act(() => {
      api.renderFinished.emit();
      api.playbackRangeHighlightChanged.emit({ highlightBlocks: [] });
      api.playbackRangeHighlightChanged.emit({});
    });
    Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: undefined });
    act(() => api.renderFinished.emit());
    if (original) Object.defineProperty(window, 'requestAnimationFrame', original);
    else delete (window as any).requestAnimationFrame;
    expect(api.renderScore).toHaveBeenCalled();
    // A press on the paginated score asks whether the score is being edited before it selects a playback range.
    const page = document.createElement('div');
    page.className = 'score-page';
    vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 200, top: 0, bottom: 200 } as DOMRect);
    surface.dataset.playtabOriginalPageTops = JSON.stringify([0]);
    surface.append(page);
    fireEvent.mouseDown(screen.getByTestId('notation'), { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseUp(window);
  });

  it('scrolls fixed horizontal pages only when playback crosses a page', () => {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    surface.dataset.playtabOriginalPageTops = JSON.stringify([0, 1_000]);
    const firstPage = document.createElement('div');
    firstPage.className = 'score-page';
    const secondPage = document.createElement('div');
    secondPage.className = 'score-page';
    surface.append(firstPage, secondPage);
    root.append(surface);
    const viewport = document.createElement('div');
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 400 });
    Object.defineProperty(viewport, 'scrollLeft', { configurable: true, writable: true, value: 0 });
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ left: 0 } as DOMRect);
    vi.spyOn(firstPage, 'getBoundingClientRect').mockReturnValue({ left: 0 } as DOMRect);
    vi.spyOn(secondPage, 'getBoundingClientRect').mockReturnValue({ left: 800 } as DOMRect);
    const scrollTo = vi.fn();
    Object.defineProperty(viewport, 'scrollTo', { configurable: true, value: scrollTo });
    const handler = createHorizontalPageScrollHandler(root, viewport);
    const beat = (y: number, x = 100) => ({ barBounds: { masterBarBounds: { visualBounds: { x, y } } } });

    handler.onBeatCursorUpdating(beat(100) as any, undefined, 0 as any, 0, 0, 0);
    handler.onBeatCursorUpdating(beat(200, 200) as any, undefined, 0 as any, 0, 0, 0);
    expect(scrollTo).toHaveBeenCalledOnce();
    expect(scrollTo).toHaveBeenNthCalledWith(1, { left: 0, behavior: 'smooth' });
    handler.onBeatCursorUpdating(beat(1_100) as any, undefined, 0 as any, 0, 0, 0);
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenNthCalledWith(2, { left: 800, behavior: 'smooth' });
    handler.onBeatCursorUpdating(beat(1_200, 300) as any, undefined, 0 as any, 0, 0, 0);
    expect(scrollTo).toHaveBeenCalledTimes(2);
    handler.forceScrollTo(beat(1_200, 300) as any);
    expect(scrollTo).toHaveBeenCalledTimes(3);
    (handler as any)[Symbol.dispose]();
  });

  it('initializes persistent player preferences supplied by the host app', () => {
    const preferences = {
      speed: 0.75, volume: 0.6, loop: true, metronome: true, barsPerRow: 2, lyricsColumns: 3,
      scoreView: 'letter-landscape' as const, scrollDirection: 'horizontal' as const,
      showChordDiagrams: true, hideTabClef: true, soundFontId: availableSoundFonts[0].id,
    };
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={preview} preferences={preferences} />);
    openControls();
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => {
      api.playerReady.emit();
      api.renderFinished.emit();
    });
    expect((screen.getByLabelText('Playback speed') as HTMLInputElement).value).toBe('0.75');
    expect((screen.getByLabelText('Playback volume') as HTMLInputElement).value).toBe('0.6');
    expect((screen.getByRole('button', { name: /Loop/ }) as HTMLButtonElement).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Measures per line') as HTMLSelectElement).value).toBe('2');
    expect((screen.getByLabelText('Score view') as HTMLSelectElement).value).toBe('letter-landscape');
    expect((screen.getByLabelText('Scroll direction') as HTMLSelectElement).value).toBe('horizontal');
    expect((screen.getByLabelText('Hide TAB labels') as HTMLInputElement).checked).toBe(true);
    expect((api.settings as any).display).toMatchObject({ barsPerRow: 2, layoutMode: 'page' });
    expect(api.playbackSpeed).toBe(0.75);
    expect(api.masterVolume).toBe(0.6);
    expect(api.isLooping).toBe(true);
    expect(api.metronomeVolume).toBe(0.6);
    expect((api as any).customCursorHandler).toBeTruthy();
    expect((api as any).customScrollHandler).toBeTruthy();
  });

  it('switches between the available sound banks', async () => {
    readyPlayer();
    openControls();
    const option = availableSoundFonts[1];
    const select = screen.getByLabelText('Sound bank');
    fireEvent.change(select, { target: { value: option.id } });
    await waitFor(() => expect(alphaTab.FakeAlphaTabApi.latest.settings).toMatchObject({ player: { soundFont: `/notation/soundfont/${option.filename}` } }));
  });

  it('plays the Philharmonia Banjo bank by default', () => {
    const api = readyPlayer();
    openControls();
    // The fake API stores the settings object alphaTab was built with.
    const settings = api.settings as unknown as { player: { soundFont: string } };
    expect((screen.getByLabelText('Sound bank') as HTMLSelectElement).value).toBe('philharmonia-banjo-f');
    expect(settings.player.soundFont).toBe('/notation/soundfont/philharmonia-banjo-f.sf2');
  });

  it('sets the score text fonts, size and ink on the fake API', () => {
    type FakeFont = { families: string[]; size: number };
    type FakeColour = { raw: number; rgba: string; updateRgba(): void };
    type FakeScoreSettings = { display: { resources: Record<string, FakeFont | FakeColour> } };
    const resources = () => {
      // The fake API stores the settings object alphaTab was built with.
      const settings = alphaTab.FakeAlphaTabApi.latest.settings as unknown as FakeScoreSettings;
      return settings.display.resources;
    };
    const font = (name: string): FakeFont => {
      const value = resources()[name];
      if (!('families' in value)) throw new Error(`${name} is not a font`);
      return value;
    };
    const colour = (name: string): FakeColour => {
      const value = resources()[name];
      if (!('updateRgba' in value)) throw new Error(`${name} is not a colour`);
      return value;
    };
    readyPlayer();
    expect(font('tablatureFont').families).toEqual(scoreFontFamilies('arimo'));
    expect(font('effectFont').families).toEqual(scoreFontFamilies('arimo'));
    // Bravura's letterforms are serif; naming it made the sans faces show serifs.
    expect(font('tablatureFont').families).not.toContain('Bravura');
    expect(font('tablatureFont').size).toBe(12.5);
    expect(colour('mainGlyphColor').rgba).toBe('rgba(0,0,0,255)');
    cleanup();
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={null} appearance={{ scoreFace: 'tinos', scoreScale: 1.5, colorMode: 'dark' }} />);
    openControls();
    openControls();
    expect(font('tablatureFont').families).toEqual(scoreFontFamilies('tinos'));
    expect(font('numberedNotationFont').families).toEqual(scoreFontFamilies('tinos'));
    expect(font('tablatureFont').size).toBe(18.75);
    expect(font('effectFont').size).toBeCloseTo(15.75);
    // The dark mode repaints the score's ink, not just the interface.
    expect(colour('mainGlyphColor').rgba).toBe('rgba(232,239,236,255)');
    expect(colour('staffLineColor').rgba).toBe('rgba(95,111,106,255)');
    expect(colour('barNumberColor').rgba).toBe('rgba(255,156,134,255)');
  });

  // The module lists every catalog bank whose source file is present, so a
  // checkout with the optional banks extracted under tmp/ lists those too.
  it('lists the present banks from the build-time module in every mode', () => {
    const catalog: { id: string; source: string }[] = [];
    for (const entry of JSON.parse(readFileSync(resolve(process.cwd(), 'soundfont-catalog.json'), 'utf8')) as unknown[]) {
      if (entry && typeof entry === 'object' && 'id' in entry && 'source' in entry && typeof entry.id === 'string' && typeof entry.source === 'string') {
        catalog.push({ id: entry.id, source: entry.source });
      }
    }

    expect(availableSoundFonts).toEqual(soundFontBanks);
    const present = catalog.filter(entry => existsSync(resolve(process.cwd(), entry.source)));
    expect(present.map(entry => entry.id)).toEqual(expect.arrayContaining(
      catalog.filter(entry => entry.source.startsWith('app/frontend/public/')).map(entry => entry.id),
    ));
    expect(soundFontBanks.map(bank => bank.id)).toEqual(present.map(entry => entry.id));
    for (const bank of soundFontBanks) expect(bank.filename).toMatch(/\.(sf2|sf3)$/);
  });

  it('exports native files and prints a native score', () => {
    const api = readyPlayer();
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => 'blob:test');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    exportScore('txt');
    exportScore('json');
    exportScore('midi');
    exportScore('pdf');
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    expect(api.downloadMidi).toHaveBeenCalledOnce();
    expect(api.print).toHaveBeenCalledOnce();
    vi.runAllTimers();
  });

  it('reports a native print error', () => {
    const api = readyPlayer();
    api.print.mockImplementationOnce(() => { throw new Error('Print failed.'); });
    exportScore('pdf');
    expect(screen.getByRole('alert').textContent).toContain('Print failed.');
  });
  it('tolerates an export control retained after the player unmounts', () => {
    const controls = { current: null as PlayerControls | null };
    const { unmount } = render(<Player score={demo} controlsRef={controls} />);
    const retained = controls.current!;
    unmount();
    expect(() => retained.openExport()).not.toThrow();
    expect(() => retained.playFrom()).not.toThrow();
    expect(() => retained.playPitch(60)).not.toThrow();
  });

  it('opens and closes the export dialog without native dialog methods', () => {
    readyPlayer();
    const dialog = document.querySelector('.export-dialog') as HTMLDialogElement;
    Object.defineProperties(dialog, { showModal: { value: undefined, configurable: true }, close: { value: undefined, configurable: true } });
    act(() => exportControls.current?.openExport());
    expect(dialog.open).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel', exact: true }));
    expect(dialog.open).toBe(false);
  });

  it('uses native dialog methods when the browser provides them', () => {
    const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
    try {
      readyPlayer();
      exportScore('txt');
      expect(document.querySelector('.export-dialog')).toBeTruthy();
    } finally {
      if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
      else delete (HTMLDialogElement.prototype as any).showModal;
      if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
      else delete (HTMLDialogElement.prototype as any).close;
    }
  });

  it('exports imported MusicXML, configures lyrics, and reports blocked print windows', () => {
    let api = readyPlayer(preview);
    openControls();
    expect((screen.getByLabelText('Measures per line') as HTMLSelectElement).value).toBe('4');
    expect(screen.queryByLabelText('Lyrics columns')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Lyrics & chords' })).toBeTruthy();
    expect((screen.getByLabelText('Lyrics and chords') as HTMLElement).hidden).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
    expect((screen.getByLabelText('Banjo tablature') as HTMLElement).hidden).toBe(true);
    expect((screen.getByLabelText('Lyrics and chords') as HTMLElement).hidden).toBe(false);
    expect(screen.queryByLabelText('Measures per line')).toBeNull();
    expect(screen.queryByLabelText('Score view')).toBeNull();
    expect(screen.queryByLabelText('Scroll direction')).toBeNull();
    expect(screen.queryByLabelText('Hide TAB labels')).toBeNull();
    expect((screen.getByLabelText('Lyrics columns') as HTMLSelectElement).value).toBe('2');
    expect(screen.getByText('Column')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Lyrics columns'), { target: { value: '3' } });
    expect((screen.getByLabelText('Lyrics columns') as HTMLSelectElement).value).toBe('3');
    fireEvent.click(screen.getByRole('tab', { name: 'Tablature' }));
    expect(screen.queryByLabelText('Lyrics columns')).toBeNull();
    expect(screen.getByLabelText('Measures per line')).toBeTruthy();
    const createObjectURL = vi.fn(() => 'blob:musicxml');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    fireEvent.change(screen.getByLabelText('Playback speed'), { target: { value: '0.75' } });
    expect(api.playbackSpeed).toBe(0.75);
    fireEvent.change(screen.getByLabelText('Measures per line'), { target: { value: '4' } });
    api = alphaTab.FakeAlphaTabApi.latest;
    act(() => {
      api.playerReady.emit();
      api.renderFinished.emit();
    });
    exportScore('musicxml');
    expect(createObjectURL).toHaveBeenCalledOnce();
    vi.spyOn(window, 'open').mockReturnValue(null);
    exportScore('pdf');
    expect(screen.getByRole('alert').textContent).toContain('print preview window was blocked');
  });

  it('exports only a finished draft, names MusicXML with plain spaces, and explains a blocked export', () => {
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={{ ...preview, source: '<score-partwise edited="yes"/>', score: { ...preview.score, title: 'Tie exercise' } }} />);
    act(() => exportControls.current?.openExport());
    expect(screen.getByText('Export is available once the score finishes rendering.')).toBeTruthy();
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => { api.playerReady.emit(); api.renderFinished.emit(); });
    const names: string[] = [];
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:draft') });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    act(() => exportControls.current?.openExport());
    expect(screen.getByRole('option', { name: 'MusicXML (.musicxml)' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Export format'), { target: { value: 'musicxml' } });
    fireEvent.click(screen.getByRole('button', { name: 'Export file', exact: true }));
    expect(names).toEqual(['Tie exercise.musicxml']);
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={{ ...preview, score: { ...preview.score, title: 'Tie exercise' } }} exportBlockedReason="Apply or clear the pending fret before exporting." />);
    act(() => exportControls.current?.openExport());
    expect(screen.getByText('Apply or clear the pending fret before exporting.')).toBeTruthy();
  });

  it('moves playback, view options and Export into the edit workspace hosts and back', () => {
    const sidebarHost = document.createElement('div');
    sidebarHost.id = 'playback-controls';
    document.body.appendChild(sidebarHost);
    const hosts = { transport: document.createElement('div'), view: document.createElement('div') };
    Object.values(hosts).forEach(host => document.body.appendChild(host));
    const selection = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 3, fret: 0, kind: 'note' as const, noteId: 1, graceIndex: null, graceGroupId: null };
    const onPreferencesChange = vi.fn();
    const { rerender } = render(<Player controlsRef={exportControls} score={demo} editing selection={selection} editChrome={hosts} onPreferencesChange={onPreferencesChange} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    api.score = { tracks: [], masterBars: [] };
    act(() => { api.playerReady.emit(); api.renderFinished.emit(); });
    expect(sidebarHost.querySelector('[aria-label="Playback settings"]')).toBeNull();
    expect(document.querySelector('.score-toolbar')).toBeNull();
    const transport = within(hosts.transport);
    fireEvent.click(transport.getByRole('button', { name: 'Play' }));
    expect(api.playPause).not.toHaveBeenCalled();
    fireEvent.click(transport.getByRole('button', { name: 'Loop' }));
    expect(onPreferencesChange).toHaveBeenCalledWith({ loop: true });
    expect(transport.queryByRole('button', { name: 'Play selection' })).toBeNull();
    expect(api.play).toHaveBeenCalledOnce();
    fireEvent.click(transport.getByRole('button', { name: 'Playback settings' }));
    expect(transport.getByRole('dialog', { name: 'Playback settings' })).toBeTruthy();
    fireEvent.change(transport.getByLabelText('Playback speed'), { target: { value: '0.5' } });
    expect(onPreferencesChange).toHaveBeenCalledWith({ speed: 0.5 });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(transport.queryByRole('dialog', { name: 'Playback settings' })).toBeNull();
    const view = within(hosts.view);
    fireEvent.click(view.getByRole('button', { name: /View/ }));
    fireEvent.change(view.getByLabelText('Measures per line'), { target: { value: '2' } });
    expect(onPreferencesChange).toHaveBeenCalledWith({ barsPerRow: 2 });
    fireEvent.pointerDown(document.body);
    expect(view.queryByRole('dialog', { name: 'View options' })).toBeNull();
    rerender(<Player controlsRef={exportControls} score={demo} selection={selection} editChrome={hosts} />);
    expect(within(hosts.transport).getByRole('button', { name: 'Play' })).toBeTruthy();
    sidebarHost.remove(); Object.values(hosts).forEach(host => host.remove());
  });

  it('renders parts and mixer controls for a native score without an imported preview', () => {
    const parts = document.createElement('div');
    document.body.appendChild(parts);
    const hosts = { ...chromeHosts(), parts, partsWorkspace: true };
    render(<Player score={demo} editing editChrome={hosts} />);
    expect(within(parts).queryByRole('group', { name: 'Edit a part' })).toBeNull();
    parts.remove();
  });

  it('reports render success, render errors and a failed re-render to its owner', () => {
    const results: unknown[] = [];
    const { rerender } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} onRenderResult={result => results.push(result)} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => { api.renderFinished.emit(); });
    act(() => { api.error.emit({ message: 'Font missing.' }); });
    expect(results).toEqual([{ ok: true }, { ok: false, message: 'Font missing.' }]);
    api.renderScore.mockImplementationOnce(() => { throw new Error('Layout exploded.'); });
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={{ ...demo, tempo: demo.tempo + 1 }} onRenderResult={result => results.push(result)} />);
    expect(results.at(-1)).toEqual({ ok: false, message: 'Layout exploded.' });
    api.renderScore.mockImplementationOnce(() => { throw new Error(); });
    rerender(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={{ ...demo, tempo: demo.tempo + 2 }} onRenderResult={result => results.push(result)} />);
    expect(results.at(-1)).toEqual({ ok: false, message: 'The score could not be rendered.' });
  });

  it('offers chord diagrams separately from imported chord names', () => {
    const chordPreview = { ...preview, chordDiagrams: [{ name: 'C', strings: [0, 0, 0, 2, 0], firstFret: 1, barreFrets: [] }] };
    const api = readyPlayer(chordPreview);
    openControls();
    const toggle = screen.getByLabelText('Show chord diagrams');
    expect((toggle as HTMLInputElement).checked).toBe(false);
    fireEvent.click(toggle);
    expect((screen.getByLabelText('Show chord diagrams') as HTMLInputElement).checked).toBe(true);
    expect(alphaTab.FakeAlphaTabApi.latest).not.toBe(api);
    expect(alphaTab.FakeAlphaTabApi.latest.renderScore).toHaveBeenCalled();
  });

  it('can hide repeated TAB labels without using the worker renderer', () => {
    const api = readyPlayer();
    openControls();
    const toggle = screen.getByLabelText('Hide TAB labels');
    fireEvent.click(toggle);
    const updatedApi = alphaTab.FakeAlphaTabApi.latest;
    expect(updatedApi).not.toBe(api);
    expect((updatedApi.settings as any).core).toMatchObject({ useWorkers: false, enableLazyLoading: false });
    expect(updatedApi.renderScore).toHaveBeenCalledWith(expect.objectContaining({ stylesheet: expect.objectContaining({ playtabHideTabClef: true }) }), [0]);
  });

  it('exports TEF2 and TEF3 downloads and shows server loss warnings', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ filename: 'Imported-tune.tef', content: btoa('TEF'), warnings: ['Lyrics are not represented.'] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn(() => 'blob:tef');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    readyPlayer(preview);

    exportScore('tef2');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ version: 'tef2' });
    // The notice follows reading the response, after the request itself.
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Lyrics are not represented.'));

    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ filename: 'tune.tef', content: btoa('TEF3'), warnings: [] }) });
    exportScore('tef3');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('TEF export completed.'));
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    vi.useFakeTimers();
    downloadBytes(btoa('timer'), 'timer.tef');
    vi.runAllTimers();
  });

  it('refuses a TEF export of a long-neck banjo, and an export while input is pending', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    readyPlayer({ ...preview, score: { ...preview.score, playtabFifthStringNut: 8 } });
    exportScore('tef2');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('does not support a long-neck banjo'));
    expect(fetchMock).not.toHaveBeenCalled();
    cleanup();
    // A pending fret in the editor blocks every export until it is applied.
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} preview={preview} exportBlockedReason="Apply or clear the pending fret before exporting." />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => { api.playerReady.emit(); api.renderFinished.emit(); });
    act(() => exportControls.current?.openExport());
    expect(screen.getByRole('alert').textContent).toContain('Apply or clear the pending fret');
  });

  it('measures its chrome when the browser reports resizes, and stops observing when it goes', () => {
    const observed: Element[] = [];
    const callbacks: (() => void)[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class { constructor(public callback: () => void) { callbacks.push(callback); } observe(element: Element) { observed.push(element); } disconnect = disconnect; });
    const chrome = document.createElement('div');
    chrome.className = 'edit-chrome';
    vi.spyOn(chrome, 'getBoundingClientRect').mockReturnValue({ height: 40.4 } as DOMRect);
    document.body.append(chrome);
    try {
      const { unmount } = render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing />);
      expect(observed).toContain(chrome);
      callbacks.forEach(callback => callback());
      expect((alphaTab.FakeAlphaTabApi.latest.settings as any).player.scrollOffsetY).toBe(-53);
      unmount();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      chrome.remove();
      vi.unstubAllGlobals();
    }
  });

  it('combines empty measures when asked, and renders again', () => {
    const onPreferencesChange = vi.fn();
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} onPreferencesChange={onPreferencesChange} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => api.playerReady.emit());
    openControls();
    api.render.mockClear();
    fireEvent.click(screen.getByLabelText('Combine empty measures'));
    expect(onPreferencesChange).toHaveBeenLastCalledWith(expect.objectContaining({ multiRests: true }));
  });

  it('reports TEF export request and response failures', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ error: 'TEF2 cannot represent this score.' }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new Error('not json'); } })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ content: btoa('TEF'), filename: 'tune.tef' }) });
    vi.stubGlobal('fetch', fetchMock);
    readyPlayer();
    exportScore('tef2');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('TEF2 cannot represent this score.'));
    exportScore('tef3');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('TEF export returned an invalid file.'));
    exportScore('tef2');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('TEF export failed (503).'));
    exportScore('tef2');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('TEF export completed.'));
  });

  it('prints a lyrics preview after fitting wide notation to the popup page', async () => {
    const api = readyPlayer(preview);
    const cursor = document.createElement('div');
    cursor.className = 'at-cursors';
    document.querySelector('.score-paper')?.appendChild(cursor);
    const style = document.createElement('style');
    style.textContent = '.score-paper {}';
    document.head.appendChild(style);
    const surface = { style: {} as Record<string, string>, dataset: {} as Record<string, string>, parentNode: { replaceChild: vi.fn() } };
    Object.assign(surface, { querySelectorAll: () => [], getBoundingClientRect: () => ({ width: 200, height: 100 }) });
    const paper = { querySelector: () => surface, getBoundingClientRect: () => ({ width: 100 }) };
    const popup = {
      closed: false,
      document: {
        write: vi.fn(), close: vi.fn(), title: '',
        fonts: { ready: Promise.resolve() },
        querySelector: () => paper,
        createElement: () => ({ style: {}, appendChild: vi.fn() }),
      },
      getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0', borderLeftWidth: '0', borderRightWidth: '0' }),
      focus: vi.fn(), print: vi.fn(),
    };
    vi.spyOn(window, 'open').mockReturnValue(popup as any);
    vi.useFakeTimers();
    exportScore('pdf');
    await Promise.resolve();
    vi.runAllTimers();
    expect(popup.document.write).toHaveBeenCalled();
    expect(popup.focus).toHaveBeenCalled();
    expect(popup.print).toHaveBeenCalled();
    expect(api.print).not.toHaveBeenCalled();
  });

  it('leaves notation at its original size when it already fits the page', async () => {
    readyPlayer(preview);
    const surface = { style: { width: '100px', height: '50px' } as Record<string, string>, dataset: {} as Record<string, string>, parentNode: { replaceChild: vi.fn() } };
    const paper = { querySelector: () => surface, getBoundingClientRect: () => ({ width: 200 }) };
    const popup = {
      closed: false,
      document: {
        write: vi.fn(), close: vi.fn(), title: '', fonts: { ready: Promise.resolve() },
        querySelector: () => paper, createElement: vi.fn(),
      },
      getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0', borderLeftWidth: '0', borderRightWidth: '0' }),
      focus: vi.fn(), print: vi.fn(),
    };
    vi.spyOn(window, 'open').mockReturnValue(popup as any);
    vi.useFakeTimers();
    exportScore('pdf');
    await Promise.resolve();
    vi.runAllTimers();
    expect(surface.dataset.printFit).toBe('true');
    expect(surface.parentNode.replaceChild).not.toHaveBeenCalled();
  });

  it('prints when the popup has no notation surface to fit', async () => {
    readyPlayer({ ...preview, score: { ...preview.score, title: '' } });
    const popup = {
      closed: false,
      document: { write: vi.fn(), close: vi.fn(), title: '', fonts: { ready: Promise.resolve() }, querySelector: () => ({ querySelector: () => null }) },
      focus: vi.fn(), print: vi.fn(),
    };
    vi.spyOn(window, 'open').mockReturnValue(popup as any);
    vi.useFakeTimers();
    exportScore('pdf');
    await Promise.resolve();
    vi.runAllTimers();
    expect(popup.print).toHaveBeenCalled();
    expect(popup.document.title).toBe(demo.title);
  });
});

describe('tablature note hover from pointer, touch and keyboard', () => {
  // A 200x200 surface: the notation row at y 0, the tablature row at y 120. Notes 10 and 11 sit on the tablature at (35, 145).
  function hoverHarness(options: { onContext?: boolean } = {}) {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 } as DOMRect);
    root.append(surface);
    document.body.append(root);
    const staff = { index: 0, tuning: [62, 59, 55, 50, 67], track: { index: 0 } } as any;
    const bar = { index: 0, staff } as any;
    const voice = { index: 0, bar } as any;
    const beat = { index: 0, isRest: false, notes: [] as any[], voice, graceType: 0, graceGroup: null } as any;
    const first = { id: 10, string: 3, fret: 5, beat } as any;
    const second = { id: 11, string: 2, fret: 7, beat } as any;
    beat.notes.push(first, second);
    let hit = first;
    const makeRow = (y: number) => {
      const row: any = { realBounds: { x: 0, y, w: 200, h: 60 }, visualBounds: { x: 0, y, w: 200, h: 60 }, beats: [], findBeatAtPos: () => ({ beat }) };
      row.beats.push({ beat, barBounds: row, onNotesX: 30, visualBounds: row.visualBounds,
        notes: [{ note: first, noteHeadBounds: { x: 32, y: y + 20, w: 10, h: 10 } }, { note: second, noteHeadBounds: { x: 32, y: y + 30, w: 10, h: 10 } }] });
      return row;
    };
    const foundBounds = { ...makeRow(120).beats[0], barBounds: { masterBarBounds: { bars: [makeRow(0), makeRow(120)] } } };
    const api = new alphaTab.FakeAlphaTabApi();
    (api as any).boundsLookup = { staffSystems: [], getBeatAtPos: vi.fn(() => beat), findBeat: vi.fn(() => foundBounds), getNoteAtPos: vi.fn(() => hit) };
    const onSelection = vi.fn();
    const onHover = vi.fn();
    const onContext = options.onContext ? vi.fn(() => true) : undefined;
    const detach = createEditingStaffInteractionHandler(root, api as any, 'continuous', onSelection, onContext, undefined, undefined, undefined, undefined, onHover);
    // jsdom has no PointerEvent, so a mouse event stands in with the pointer's type.
    const pointer = (type: string, pointerType: string, x = 35, y = 145, buttons = 0) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, buttons });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      root.dispatchEvent(event);
    };
    const teardown = () => { detach(); root.remove(); };
    return { root, onHover, onSelection, pointer, teardown, setHit: (note: any) => { hit = note; }, first, second };
  }

  it('shows a touched tablature note, keeps it while the finger rests, and dismisses it after five seconds', () => {
    vi.useFakeTimers();
    try {
      const h = hoverHarness();
      h.pointer('pointerdown', 'touch');
      expect(h.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'touch', x: 35, y: 145 }));
      const shown = h.onHover.mock.calls.length;
      // The same note under the same finger is not announced again.
      h.pointer('pointerdown', 'touch');
      expect(h.onHover).toHaveBeenCalledTimes(shown);
      // A touch that is lifted keeps the note for five seconds, then dismisses it.
      h.pointer('pointerup', 'touch');
      act(() => vi.advanceTimersByTime(4000));
      expect(h.onHover).toHaveBeenCalledTimes(shown);
      act(() => vi.advanceTimersByTime(1000));
      expect(h.onHover).toHaveBeenLastCalledWith(null);
      h.teardown();
    } finally {
      vi.useRealTimers();
    }
  });

  it('replaces a lifted touch by a new touch on the same note, and clears it when a touch lands off the tablature', () => {
    vi.useFakeTimers();
    try {
      const h = hoverHarness();
      h.pointer('pointerdown', 'touch');
      h.pointer('pointerup', 'touch');
      // A second release restarts the five seconds rather than stacking a second timer.
      h.pointer('pointerup', 'touch');
      // A new touch on the note cancels the pending dismissal.
      h.pointer('pointerdown', 'touch');
      act(() => vi.advanceTimersByTime(5000));
      expect(h.onHover).not.toHaveBeenLastCalledWith(null);
      h.pointer('pointerup', 'touch');
      // A touch on the notation row (not the tablature) clears the note at once.
      h.pointer('pointerdown', 'touch', 35, 25);
      expect(h.onHover).toHaveBeenLastCalledWith(null);
      h.teardown();
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits 350 ms before showing a hovered note, moves to the next note and cancels a pending one', () => {
    vi.useFakeTimers();
    try {
      const h = hoverHarness();
      h.pointer('pointermove', 'pen');
      act(() => vi.advanceTimersByTime(100));
      h.pointer('pointermove', 'pen');
      expect(h.onHover).not.toHaveBeenCalledWith(expect.objectContaining({ source: 'pointer' }));
      // A pointer moving between two notes restarts the wait for the second one.
      h.setHit(h.second);
      h.pointer('pointermove', 'pen');
      act(() => vi.advanceTimersByTime(350));
      expect(h.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'pointer', selection: expect.objectContaining({ noteId: 11 }) }));
      // Moving off the tablature cancels the hover.
      h.pointer('pointermove', 'pen', 35, 25);
      expect(h.onHover).toHaveBeenLastCalledWith(null);
      h.teardown();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels a pending pointer hover when a button is held, and a held touch is not dropped by a pen', () => {
    vi.useFakeTimers();
    try {
      const h = hoverHarness();
      // Dragging with a button held drops a hover that is still waiting.
      h.pointer('pointermove', 'pen');
      h.pointer('pointermove', 'pen', 35, 145, 1);
      act(() => vi.advanceTimersByTime(1000));
      expect(h.onHover).toHaveBeenLastCalledWith(null);
      // A held button over a touch hover leaves it to the touch's own release.
      h.pointer('pointerdown', 'touch');
      const count = h.onHover.mock.calls.length;
      h.pointer('pointermove', 'pen', 35, 145, 1);
      expect(h.onHover).toHaveBeenCalledTimes(count);
      // Mouse movement with a button held drops a pointer hover; without one it shows the note after the wait.
      h.pointer('pointerup', 'touch');
      act(() => vi.advanceTimersByTime(5000));
      h.pointer('mousemove', 'mouse', 35, 145, 1);
      expect(h.onHover).toHaveBeenLastCalledWith(null);
      h.pointer('mousemove', 'mouse', 35, 145, 0);
      act(() => vi.advanceTimersByTime(350));
      expect(h.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'pointer' }));
      // Pointer moves from a mouse or a touch are left to the mouse events and the touch long-press.
      const before = h.onHover.mock.calls.length;
      h.pointer('pointermove', 'mouse', 35, 145, 0);
      h.pointer('pointermove', 'touch', 35, 145, 0);
      expect(h.onHover).toHaveBeenCalledTimes(before);
      h.teardown();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the note under a mouse press unless a touch just caused it, and hides it when the pointer leaves', () => {
    vi.useFakeTimers();
    try {
      const h = hoverHarness();
      h.root.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 35, clientY: 145 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 35, clientY: 145 }));
      expect(h.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'pointer' }));
      h.pointer('pointerleave', 'pen');
      expect(h.onHover).toHaveBeenLastCalledWith(null);
      // A pointer that leaves while a touch is showing a note does not hide it.
      h.pointer('pointerdown', 'touch');
      const count = h.onHover.mock.calls.length;
      h.pointer('pointerleave', 'touch');
      expect(h.onHover).toHaveBeenCalledTimes(count);
      // A mouse press right after a touch does not re-show the note: the touch already did.
      h.root.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 35, clientY: 145 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 35, clientY: 145 }));
      expect(h.onHover).toHaveBeenCalledTimes(count);
      h.teardown();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides a touched note when the touch is cancelled, or when a touch lands outside the staff', () => {
    vi.useFakeTimers();
    try {
      const h = hoverHarness();
      h.pointer('pointerdown', 'touch');
      h.pointer('pointercancel', 'touch');
      expect(h.onHover).toHaveBeenLastCalledWith(null);
      // A touch that starts inside the staff keeps the note; one that starts on the page outside it does not.
      h.pointer('pointerdown', 'touch');
      const inside = new MouseEvent('pointerdown', { bubbles: true, clientX: 35, clientY: 145 });
      Object.defineProperty(inside, 'pointerType', { value: 'touch' });
      const count = h.onHover.mock.calls.length;
      h.root.querySelector('.at-surface')!.dispatchEvent(inside);
      expect(h.onHover).toHaveBeenCalledTimes(count);
      expect(h.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'touch' }));
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
      expect(h.onHover).toHaveBeenLastCalledWith(null);
      h.teardown();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a touched note without opening its menu when the editor has no context menu', () => {
    vi.useFakeTimers();
    try {
      const h = hoverHarness();
      h.pointer('pointerdown', 'touch');
      vi.advanceTimersByTime(1000);
      expect(h.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'touch' }));
      h.teardown();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('keyboard hover on a tablature note', () => {
  // One note on string 3 of a one-beat tablature staff, with its selections.
  function outlineScene() {
    const staff: any = { index: 0, tuning: [60, 60, 60, 60, 60], bars: [] };
    const track: any = { index: 0, staves: [staff] };
    staff.track = track;
    const bar: any = { index: 0, staff, voices: [], clef: 4, clefOttava: 2, masterBar: { keySignature: 0 } };
    staff.bars.push(bar);
    const voice: any = { index: 0, bar, beats: [] };
    bar.voices.push(voice);
    const beat: any = { index: 0, voice, notes: [], isRest: false, graceType: 0, graceGroup: null, playbackStart: 0, playbackDuration: 480 };
    voice.beats.push(beat);
    const note: any = { id: 7, string: 3, fret: 2, beat };
    const other: any = { id: 8, string: 1, fret: 4, beat };
    beat.notes.push(note, other);
    const place = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, graceIndex: null, graceGroupId: null };
    return { score: { tracks: [track], masterBars: [{ start: 0 }] }, note, other,
      noteSelection: { ...place, noteId: 7, string: 3, fret: 2, kind: 'note' as const },
      emptySelection: { ...place, noteId: null, string: 2, fret: null, kind: 'empty' as const } };
  }

  // The notation surface with one note on the tablature at (45, 144) on a surface whose screen origin is (10, 20).
  // `layered` also draws the beat on a notation row above the tablature, so the rows are sorted.
  function keyboardScene(options: { width?: number; height?: number; offsetWidth?: number; noteBounds?: boolean; layered?: boolean; paginated?: boolean } = {}) {
    cleanup();
    const scene = outlineScene();
    const onHover = vi.fn();
    const props = { controlsRef: exportControls, editChrome: chromeHosts(), score: demo, editing: true, onTabNoteHover: onHover,
      preferences: options.paginated ? { ...defaultPlayerPreferences(), scoreView: 'a4-portrait' as const } : undefined } as const;
    const { rerender } = render(<Player {...props} selection={null} />);
    const api = alphaTab.FakeAlphaTabApi.latest as any;
    api.score = scene.score;
    const beat = scene.note.beat;
    const notes = options.noteBounds === false ? [] : [{ note: scene.other, noteHeadBounds: { x: 60, y: 120, w: 10, h: 8 } }, { note: scene.note, noteHeadBounds: { x: 30, y: 120, w: 10, h: 8 } }];
    const row = (y: number) => ({ beat, barBounds: { realBounds: { x: 0, y, w: 200, h: 80 }, visualBounds: { x: 0, y, w: 200, h: 80 } },
      visualBounds: { x: 28, y: y + 10, w: 20, h: 60 }, onNotesX: 30, notes });
    const rows = options.layered ? [row(0), row(100)] : [row(100)];
    api.boundsLookup = { staffSystems: [{ bars: [{ bars: [{ realBounds: { y: 0, h: 180 }, beats: rows }] }] }], findBeat: () => rows.at(-1), getBeatAtPos: () => beat, getNoteAtPos: () => null };
    const surface = document.createElement('div');
    surface.className = 'at-surface';
    const rect = { left: 10, top: 20, width: options.width ?? 200, height: options.height ?? 200, right: 0, bottom: 0 } as DOMRect;
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect);
    if (options.offsetWidth !== undefined) Object.defineProperty(surface, 'offsetWidth', { value: options.offsetWidth });
    screen.getByTestId('notation').append(surface);
    const notation = screen.getByTestId('notation');
    // A key press marks the next selection as a keyboard one; focus on the surface lets the hover show.
    const select = (selection: any) => { notation.focus(); fireEvent.keyDown(notation, { key: 'ArrowRight' }); rerender(<Player {...props} selection={selection} />); };
    return { scene, onHover, select, notation, rerender, props, api, beat };
  }

  it('shows the keyboard-selected tablature note where it is drawn, and clears it when the selection leaves the tablature', () => {
    const k = keyboardScene();
    k.select(k.scene.noteSelection);
    expect(k.onHover).toHaveBeenLastCalledWith({ selection: expect.objectContaining({ noteId: 7 }), x: 45, y: 144, source: 'keyboard' });
    // An empty selection is not a note: the hover goes.
    fireEvent.keyDown(k.notation, { key: 'ArrowRight' });
    k.rerender(<Player {...k.props} selection={k.scene.emptySelection} />);
    expect(k.onHover).toHaveBeenLastCalledWith(null);
  });

  it('scales the position to the rendered surface, and falls back to the note position when there is none', () => {
    const scaled = keyboardScene({ width: 200, offsetWidth: 100 });
    scaled.select(scaled.scene.noteSelection);
    // Only the width is scaled here: the surface has no offset height, so the vertical position is unscaled.
    expect(scaled.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ x: 10 + 35 * 2, y: 20 + 124 }));
    const unsized = keyboardScene({ width: 0, height: 0 });
    unsized.select(unsized.scene.noteSelection);
    expect(unsized.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ x: 45, y: 144 }));
    const noHead = keyboardScene({ noteBounds: false });
    noHead.select(noHead.scene.noteSelection);
    // The beat's tablature row stands in for the missing note head: its centre is (38, 140) at x 28 + 10 and y 110 + 30.
    expect(noHead.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ x: 10 + 38, y: 20 + 140 }));
  });

  it('picks the note among the others on the tablature row, and uses the lower row when the notation is above it', () => {
    const k = keyboardScene({ layered: true });
    k.select(k.scene.noteSelection);
    expect(k.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ selection: expect.objectContaining({ noteId: 7 }), x: 45, y: 144 }));
  });

  it('places a paginated score by its page, which is not the continuous layout', () => {
    const k = keyboardScene({ paginated: true });
    k.select(k.scene.noteSelection);
    expect(k.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'keyboard' }));
  });

  it('shows nothing when the note has no tablature row, no note, or no surface to draw on', () => {
    const k = keyboardScene();
    const api = k.api;
    k.onHover.mockClear();
    api.boundsLookup = { ...api.boundsLookup, staffSystems: [] };
    k.select(k.scene.noteSelection);
    expect(k.onHover).not.toHaveBeenCalled();
    // A selection in a measure the score does not have has no note to point at.
    api.boundsLookup = { ...api.boundsLookup, staffSystems: [{ bars: [{ bars: [{ realBounds: { y: 0, h: 180 }, beats: [{ beat: k.beat, barBounds: { realBounds: { y: 0, h: 1 } }, visualBounds: { x: 0, y: 0, w: 1, h: 1 }, notes: [] }] }] }] }] };
    k.onHover.mockClear();
    k.select({ ...k.scene.noteSelection, measure: 9 });
    expect(k.onHover).not.toHaveBeenCalled();
    // A score that is not loaded yet has nothing to point at.
    api.score = null;
    k.onHover.mockClear();
    k.select(k.scene.noteSelection);
    expect(k.onHover).not.toHaveBeenCalled();
  });

  it('shows no keyboard hover when the notation has no surface to draw on', () => {
    const k = keyboardScene();
    k.notation.querySelector('.at-surface')!.remove();
    k.onHover.mockClear();
    k.select(k.scene.noteSelection);
    expect(k.onHover).not.toHaveBeenCalled();
  });

  it('shows the keyboard hover when the notation takes focus with a note selected, and not after a pointer hover', () => {
    const k = keyboardScene();
    k.rerender(<Player {...k.props} selection={k.scene.noteSelection} />);
    act(() => k.notation.focus());
    expect(k.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'keyboard', x: 45, y: 144 }));
    // Focus that comes back from the pointer does not repeat the hover.
    k.onHover.mockClear();
    act(() => k.notation.blur());
    act(() => k.notation.focus());
    expect(k.onHover).toHaveBeenCalledTimes(1);
  });

  it('reports a tablature note under the mouse after its wait, and clears it when the pointer leaves', () => {
    vi.useFakeTimers();
    try {
      const k = keyboardScene();
      k.api.boundsLookup.getNoteAtPos = vi.fn(() => k.scene.note);
      fireEvent.mouseMove(k.notation, { clientX: 45, clientY: 144, buttons: 0 });
      act(() => vi.advanceTimersByTime(350));
      expect(k.onHover).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'pointer', selection: expect.objectContaining({ noteId: 7 }) }));
      // Focus on the notation after a pointer hover is left to the pointer.
      k.onHover.mockClear();
      act(() => k.notation.focus());
      expect(k.onHover).not.toHaveBeenCalled();
      // Over empty staff there is no note to show, so the hover goes.
      k.api.boundsLookup.getNoteAtPos = () => null;
      fireEvent.mouseMove(k.notation, { clientX: 5, clientY: 5, buttons: 0 });
      act(() => vi.advanceTimersByTime(350));
      expect(k.onHover).toHaveBeenLastCalledWith(null);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows no keyboard hover on focus when the note cannot be placed', () => {
    const k = keyboardScene();
    k.rerender(<Player {...k.props} selection={k.scene.noteSelection} />);
    k.api.boundsLookup = null;
    k.onHover.mockClear();
    act(() => k.notation.focus());
    expect(k.onHover).not.toHaveBeenCalled();
  });

  it('clears the keyboard hover when focus leaves the notation while a note is selected', () => {
    const k = keyboardScene();
    k.select(k.scene.noteSelection);
    k.onHover.mockClear();
    // Focus that moves elsewhere takes the note's hover away.
    k.rerender(<Player {...k.props} selection={k.scene.noteSelection} />);
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    fireEvent.keyDown(k.notation, { key: 'ArrowRight' });
    k.rerender(<Player {...k.props} selection={{ ...k.scene.noteSelection, string: 2 }} />);
    expect(k.onHover).toHaveBeenLastCalledWith(null);
  });
});

describe('editor transport, view options and error reports', () => {
  it('plays the score from the transport when editing with nothing selected', () => {
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} editing />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => api.playerReady.emit());
    fireEvent.click(screen.getByRole('button', { name: 'Play', exact: true }));
    expect(api.playPause).toHaveBeenCalledOnce();
  });

  it('reports a playback error to the page instead of its own alert, and clears it on retry', () => {
    const onPlayerError = vi.fn();
    render(<Player controlsRef={exportControls} editChrome={chromeHosts()} score={demo} onPlayerError={onPlayerError} />);
    const api = alphaTab.FakeAlphaTabApi.latest;
    act(() => api.error.emit({ message: '' }));
    expect(onPlayerError).toHaveBeenLastCalledWith('Notation or audio could not load.');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry audio' }));
    expect(onPlayerError).toHaveBeenLastCalledWith(null);
  });

  it('closes the parts and mixer dialog with nothing to report back to', () => {
    const parts = document.createElement('div');
    document.body.appendChild(parts);
    chromeHostsInUse.push(parts);
    render(<Player controlsRef={exportControls} score={demo} editing editingSurface="notation"
      editChrome={{ ...chromeHosts(), parts, partsWorkspace: true, partsSettingsOpen: true }} />);
    const dialog = parts.querySelector('.parts-workspace-dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    fireEvent.click(parts.querySelector('.parts-workspace-close') as HTMLButtonElement);
    expect(dialog.open).toBe(true);
  });

  it('offers the notation and tablature surfaces in the View options, and says why one is unavailable', () => {
    const onEditingSurfaceChange = vi.fn();
    const { unmount } = render(<Player controlsRef={exportControls} score={demo} editing editingSurface="notation"
      onEditingSurfaceChange={onEditingSurfaceChange} editChrome={chromeHosts()} />);
    fireEvent.click(screen.getByRole('button', { name: /^View/ }));
    const notation = screen.getByRole('button', { name: 'Notation', pressed: true });
    expect(notation.getAttribute('aria-disabled')).toBe('true');
    expect(notation.getAttribute('title')).toBe('At least one editing surface must remain visible.');
    fireEvent.click(screen.getByRole('button', { name: 'Tablature' }));
    expect(onEditingSurfaceChange).toHaveBeenLastCalledWith('tab');
    fireEvent.click(notation);
    expect(onEditingSurfaceChange).toHaveBeenLastCalledWith('notation');
    unmount();
    // A preview whose part has no tablature staff offers no tablature surface.
    render(<Player controlsRef={exportControls} score={demo} preview={preview} editing editingSurface="notation" editChrome={chromeHosts()} />);
    fireEvent.click(screen.getByRole('button', { name: /^View/ }));
    const tablature = screen.getByRole('button', { name: 'Tablature' }) as HTMLButtonElement;
    expect(tablature.disabled).toBe(true);
    expect(tablature.getAttribute('title')).toBe('This part has no tablature staff');
  });
});
