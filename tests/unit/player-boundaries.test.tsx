// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { model, type AlphaTabApi } from '@coderline/alphatab';
import { buildSelectionTargets, clearPlayerPlaybackRange, setDialogOpen, setPlaybackProperty, createHorizontalPageScrollHandler, createPaginatedInteractionHandlers, editableTrack, mapPaginatedSelection, downloadMixedMidi, paginateAlphaTabSurface,
  paginatedCursorPosition, paginatedPageForY, paginatedPoint, playbackOnlyScrollHandler, resolveSelectionTarget,
  selectionFromBeat, selectionFromNote, showNotation } from '../../app/frontend/Player';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

function scoreWithNote() {
  const score = new model.Score();
  const track = new model.Track(); score.addTrack(track);
  const staff = new model.Staff(); track.addStaff(staff);
  staff.stringTuning = new model.Tuning('Open G', [67, 50, 55, 59, 62], false);
  const bar = new model.Bar(); staff.addBar(bar);
  const voice = new model.Voice(); bar.addVoice(voice);
  const beat = new model.Beat(); voice.addBeat(beat);
  const note = new model.Note(); note.string = 4; note.fret = 3; beat.addNote(note);
  return { score, track, staff, bar, voice, beat, note };
}

describe('player selection and layout boundaries', () => {
  it('retains safe controls while their audio renderer or dialog is unavailable', () => {
    expect(() => setPlaybackProperty(null, 'playbackSpeed', 1.25)).not.toThrow();
    expect(() => clearPlayerPlaybackRange(null, true)).not.toThrow();
    expect(() => setDialogOpen(null, false)).not.toThrow();
    const api = { playbackSpeed: 1, masterVolume: 1, isLooping: false, metronomeVolume: 0, playbackRange: { startTick: 0, endTick: 480 }, stop: vi.fn(), loadMidiForScore: vi.fn() } as unknown as AlphaTabApi;
    setPlaybackProperty(api, 'playbackSpeed', 1.25);
    setPlaybackProperty(api, 'masterVolume', 0.7);
    setPlaybackProperty(api, 'isLooping', true);
    setPlaybackProperty(api, 'metronomeVolume', 0.6);
    expect([api.playbackSpeed, api.masterVolume, api.isLooping, api.metronomeVolume]).toEqual([1.25, 0.7, true, 0.6]);
    clearPlayerPlaybackRange(api, true);
    expect(api.playbackRange).toBeNull();
    expect(api.stop).toHaveBeenCalledOnce();
    expect(api.loadMidiForScore).toHaveBeenCalledOnce();
    clearPlayerPlaybackRange(api, false);
    expect(api.stop).toHaveBeenCalledOnce();
    expect(api.loadMidiForScore).toHaveBeenCalledOnce();
  });

  it('requires tuning on a staff before a track can be edited', () => {
    expect(editableTrack(undefined)).toBe(false);
    expect(editableTrack({})).toBe(false);
    expect(editableTrack({ staves: [{}] } as any)).toBe(false);
    expect(editableTrack({ staves: [{ tuning: [] }] } as any)).toBe(false);
    expect(editableTrack({ staves: [{ tuning: [40] }] } as any)).toBe(true);
  });

  it('continues an existing page range when the pointer leaves the page', () => {
    const surface = document.createElement('div'); surface.className = 'at-surface';
    surface.dataset.playtabOriginalPageTops = '[0]';
    const page = document.createElement('div'); page.className = 'score-page';
    vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 100, top: 0, bottom: 100 } as DOMRect);
    surface.append(page);
    const beat = {} as model.Beat;
    const api = { boundsLookup: { getBeatAtPos: vi.fn(() => beat) }, highlightPlaybackRange: vi.fn(), applyPlaybackRangeFromHighlight: vi.fn() } as unknown as AlphaTabApi;
    const detach = createPaginatedInteractionHandlers(surface, api);
    surface.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 20, clientY: 20 }));
    surface.dispatchEvent(new MouseEvent('mousemove', { clientX: 200, clientY: 200 }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 200, clientY: 200 }));
    expect(api.highlightPlaybackRange).toHaveBeenCalledExactlyOnceWith(beat, beat);
    expect(api.applyPlaybackRangeFromHighlight).toHaveBeenCalledOnce();
    detach();
    delete surface.dataset.playtabOriginalPageTops;
    expect(paginatedPoint(surface, new MouseEvent('click', { clientX: 20, clientY: 20 }))).toBeNull();
  });

  it('paginates once for a matching direction and resets unscaled overlays', () => {
    const surface = document.createElement('div'); surface.className = 'at-surface';
    const system = document.createElement('div'); system.style.height = '80px'; surface.append(system);
    paginateAlphaTabSurface(surface, 'a4-portrait');
    const page = surface.firstElementChild;
    paginateAlphaTabSurface(surface, 'a4-portrait');
    expect(surface.firstElementChild).toBe(page);
    expect(paginatedCursorPosition(surface, 20)).toEqual({ x: 0, y: 20 });
    const root = document.createElement('div'); root.append(surface);
    const selection = document.createElement('div'); selection.className = 'at-selection';
    const overlay = document.createElement('div'); overlay.style.transform = 'translate(8px, 10px)'; selection.append(overlay); root.append(selection);
    mapPaginatedSelection(root, [{ x: 12, y: 20 }]);
    expect(overlay.style.transform).toBe('none');
    expect(overlay.style.left).toBe('12px');
  });

  it('resolves missing and stale selections without inventing a note at an empty string', () => {
    const { score, note } = scoreWithNote();
    const selected = selectionFromNote(note);
    expect(buildSelectionTargets(score)).toHaveLength(5);
    expect(resolveSelectionTarget(score, null)).toBeNull();
    expect(resolveSelectionTarget(score, { ...selected, measure: 99 })).toBeNull();
    expect(resolveSelectionTarget(score, selected)?.note).toBe(note);
    const empty = resolveSelectionTarget(score, { ...selected, kind: 'empty', string: 99 });
    expect(empty?.note).toBeNull();
    expect(empty?.selection).toEqual({ ...selected, kind: 'empty', string: 99, fret: null, noteId: null });
    expect(resolveSelectionTarget(score, { ...selected, kind: 'rest', string: null })?.note).toBe(note);
    expect(resolveSelectionTarget(score, { ...selected, kind: 'note', string: 99 })?.note).toBe(note);
  });

  it('includes pitch-only notes and rest insertion positions in selection targets', () => {
    const { score, note, beat } = scoreWithNote();
    note.string = 0;
    expect(buildSelectionTargets(score)).toHaveLength(6);
    expect(buildSelectionTargets(score)[0].selection.string).toBeNull();
    beat.notes = []; beat.isEmpty = false;
    expect(buildSelectionTargets(score).every(target => target.selection.kind === 'rest')).toBe(true);
  });

  it('deduplicates grace beats and maps a beat whose cached index is absent', () => {
    const { score, beat, voice } = scoreWithNote();
    const grace = new model.Beat(); voice.addBeat(grace);
    grace.graceType = model.GraceType.BeforeBeat;
    grace.graceIndex = 0;
    const group = { id: 'graces', beats: [beat, grace] } as unknown as model.GraceGroup;
    beat.graceGroup = group; grace.graceGroup = group;
    expect(buildSelectionTargets(score)).toHaveLength(10);
    expect(selectionFromBeat(grace)).toEqual(expect.objectContaining({ graceIndex: 0, graceGroupId: 'graces' }));
    beat.index = -1;
    expect(selectionFromBeat(beat).beat).toBe(1);
    voice.beats.length = 0;
    expect(selectionFromBeat(beat).beat).toBe(1);
  });

  it('holds each explicit clef from its measure until the next change', () => {
    const { score, staff, bar } = scoreWithNote();
    staff.showTablature = true;
    const second = new model.Bar(); staff.addBar(second);
    const third = new model.Bar(); staff.addBar(third);
    const fourth = new model.Bar(); staff.addBar(fourth);
    (staff as any).playtabClefChanges = [{ measure: 2, clef: 'bass' }, { measure: 4, clef: 'treble-8va' }];
    showNotation(score, true);
    expect(bar.clef).toBe(model.Clef.G2);
    expect([second.clef, third.clef]).toEqual([model.Clef.F4, model.Clef.F4]);
    expect(fourth.clef).toBe(model.Clef.G2);
    expect(fourth.clefOttava).toBe(model.Ottavia._8va);
  });

  it('leaves a staff that starts without a tab staff alone', () => {
    const { score, staff } = scoreWithNote();
    staff.showTablature = false;
    staff.showStandardNotation = false;
    showNotation(score, true);
    expect(staff.showStandardNotation).toBe(false);
    // The staff's tab state at the first render is the one notation editing
    // restores to, so a staff with no tab stays as it was written.
    expect(staff.showTablature).toBe(false);
  });

  it('chooses clefs by the lowest open pitch and keeps drum notation on its tab', () => {
    const { score, staff, bar, track } = scoreWithNote();
    for (const [pitch, clef, octave] of [[28, model.Clef.F4, model.Ottavia._8vb], [40, model.Clef.G2, model.Ottavia._8vb], [55, model.Clef.G2, model.Ottavia.Regular]]) {
      staff.stringTuning = new model.Tuning('Test', [pitch], false);
      showNotation(score, true);
      expect([bar.clef, bar.clefOttava]).toEqual([clef, octave]);
    }
    // A drum part's notation is its own staff; the tab keeps showing the lanes.
    track.playbackInfo.primaryChannel = 9;
    showNotation(score, true);
    expect(staff.showStandardNotation).toBe(false);
    showNotation({} as model.Score, true);
    showNotation({ tracks: [{}] } as model.Score, true);
  });

  it('handles missing surfaces, empty renderers and page metadata ahead of the DOM', () => {
    const root = document.createElement('div');
    expect(paginatedPageForY(root, 100)).toEqual({ page: undefined, pageIndex: 0, pageTops: [] });
    expect(paginatedCursorPosition(root, 100)).toEqual({ x: 0, y: 100 });
    expect(paginatedPoint(root, new MouseEvent('click'))).toBeNull();
    root.className = 'at-surface';
    paginateAlphaTabSurface(root, 'a4-portrait');
    expect(root.dataset.playtabPaginated).toBeUndefined();
    root.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    paginateAlphaTabSurface(root, 'a4-portrait');
    expect(root.dataset.playtabPaginated).toBeUndefined();
    root.replaceChildren();
    const page = document.createElement('div'); page.className = 'score-page'; root.append(page);
    root.dataset.playtabOriginalPageTops = '[0,100]';
    expect(paginatedPageForY(root, 120).page).toBe(page);
    root.dataset.playtabOriginalPageTops = '[]';
    expect(paginatedPoint(root, new MouseEvent('click'))).toBeNull();
  });

  it('uses measured system dimensions when inline styles are absent', () => {
    const surface = document.createElement('div'); surface.className = 'at-surface';
    const system = document.createElement('div');
    Object.defineProperties(system, { offsetTop: { value: 20 }, offsetHeight: { value: 100 } });
    surface.append(system);
    paginateAlphaTabSurface(surface, 'a4-portrait');
    expect(surface.querySelector('.score-page')).toBeTruthy();
    expect(system.style.top).toBe('20px');
    expect((surface.firstElementChild as HTMLElement).style.width).toBe('');
  });

  it('scrolls only during playback and tolerates a renderer without a scroll handler', () => {
    const root = document.createElement('div');
    const viewport = document.createElement('div');
    viewport.scrollLeft = 100;
    viewport.scrollTo = vi.fn();
    const pageHandler = createHorizontalPageScrollHandler(root, viewport);
    const beat = { barBounds: { masterBarBounds: { visualBounds: { x: 0, y: 100 } } } } as any;
    pageHandler.onBeatCursorUpdating(beat, beat, 0);
    pageHandler.forceScrollTo(beat);
    expect(viewport.scrollTo).toHaveBeenLastCalledWith({ left: 100, behavior: 'smooth' });
    let playing = false;
    const inner = { forceScrollTo: vi.fn(), onBeatCursorUpdating: vi.fn(), [Symbol.dispose]: vi.fn() };
    const handler = playbackOnlyScrollHandler({ _defaultScrollHandler: inner } as unknown as AlphaTabApi, null, () => playing);
    handler.forceScrollTo(beat);
    expect(inner.forceScrollTo).not.toHaveBeenCalled();
    playing = true;
    handler.forceScrollTo(beat);
    handler.onBeatCursorUpdating(beat, beat, 0);
    expect(inner.forceScrollTo).toHaveBeenCalledWith(beat);
    expect(inner.onBeatCursorUpdating).toHaveBeenCalled();
    const absent = playbackOnlyScrollHandler({} as AlphaTabApi, null, () => true);
    expect(() => absent.forceScrollTo(beat)).not.toThrow();
    expect(() => absent.onBeatCursorUpdating(beat, beat, 0)).not.toThrow();
    handler[Symbol.dispose](); pageHandler[Symbol.dispose](); absent[Symbol.dispose]();
  });

  it('restores all track volumes when MIDI export fails and leaves unconfigured parts audible', () => {
    const { score, track } = scoreWithNote();
    const other = new model.Track(); score.addTrack(other);
    track.playbackInfo.volume = 100; other.playbackInfo.volume = 80;
    const api = { score, downloadMidi: vi.fn(() => {
      expect([track.playbackInfo.volume, other.playbackInfo.volume]).toEqual([50, 80]);
      throw new Error('No MIDI');
    }) } as unknown as AlphaTabApi;
    expect(() => downloadMixedMidi(api, [{ mute: false, solo: false, volume: 0.5 }])).toThrow('No MIDI');
    expect([track.playbackInfo.volume, other.playbackInfo.volume]).toEqual([100, 80]);
    const empty = { downloadMidi: vi.fn() } as unknown as AlphaTabApi;
    downloadMixedMidi(empty, []);
    expect(empty.downloadMidi).toHaveBeenCalled();
  });
});
