// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { model, type AlphaTabApi } from '@coderline/alphatab';
import { buildSelectionTargets, createHorizontalPageScrollHandler, downloadMixedMidi, paginateAlphaTabSurface,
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

  it('leaves notation-only staves alone and chooses clefs by the lowest open pitch', () => {
    const { score, staff, bar, track } = scoreWithNote();
    staff.showTablature = false;
    staff.showStandardNotation = false;
    showNotation(score, true);
    expect(staff.showStandardNotation).toBe(false);
    staff.showTablature = true;
    for (const [pitch, clef, octave] of [[28, model.Clef.F4, model.Ottavia._8vb], [40, model.Clef.G2, model.Ottavia._8vb], [55, model.Clef.G2, model.Ottavia.Regular]]) {
      staff.stringTuning = new model.Tuning('Test', [pitch], false);
      showNotation(score, true);
      expect([bar.clef, bar.clefOttava]).toEqual([clef, octave]);
    }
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
