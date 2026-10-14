// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useScoreSession } from '../../app/frontend/editor/useScoreSession';
import { demo } from '../../app/frontend/music/score';
import type { MusicXmlPreview } from '../../app/frontend/music/musicxml';

const response = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const inputs = (): Parameters<typeof useScoreSession>[0] => ({ currentDocument: demo, pendingFretRef: { current: null }, source: null, warnings: [], preview: null, score: demo,
  setPreview: vi.fn(), setScore: vi.fn(), setMessage: vi.fn(), setError: vi.fn(), setHistoryRevision: vi.fn(), commitPendingFret: () => true,
  load: vi.fn(), applyDisplay: vi.fn(), loadPreview: vi.fn(), restoreSnapshot: vi.fn(), onSignOut: vi.fn(), openTab: vi.fn() });
const snapshot = { document: demo, original: null, diagnostics: [], id: null, revision: null };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('score session lifecycle', () => {
  it('allows a clean initial document to unload and protects changes or pending frets', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const initial = inputs(); const { result, rerender } = renderHook(props => useScoreSession(props), { initialProps: initial });
    await waitFor(() => expect(result.current.library).toEqual([]));
    const unload = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event; };
    expect(unload().defaultPrevented).toBe(false);
    initial.pendingFretRef.current = { selection: {} as never, value: '4' };
    expect(unload().defaultPrevented).toBe(true);
    initial.pendingFretRef.current = null;
    rerender({ ...initial, currentDocument: { ...demo, title: 'Unsaved edit' } });
    expect(unload().defaultPrevented).toBe(true);
  });

  it('does not repeat cleared leave or discard actions and tolerates a removed opener', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const initial = { ...inputs(), currentDocument: { ...demo, title: 'Unsaved edit' } };
    const { result } = renderHook(() => useScoreSession(initial));
    await act(async () => { await result.current.confirmDiscard(); });
    act(() => result.current.discardAndLeave());
    const leave = vi.fn(); const removed = document.createElement('button');
    act(() => result.current.requestLeave(leave, removed));
    expect(result.current.leaveOpen).toBe(true);
    act(() => result.current.cancelLeave());
    act(() => result.current.discardAndLeave());
    expect(leave).not.toHaveBeenCalled();
    act(() => result.current.askDiscard(leave));
    await act(async () => { await result.current.confirmDiscard(); });
    await act(async () => { await result.current.confirmDiscard(); });
    expect(leave).toHaveBeenCalledOnce();
  });

  it('can finish a clean leave without an action and safely saves a dirty session with no action', async () => {
    const fetchMock = vi.fn((_path: string, options?: RequestInit) => Promise.resolve(response(options?.method ? { id: 4, title: demo.title, revision: 1 } : [])));
    vi.stubGlobal('fetch', fetchMock);
    const initial = inputs(); const { result, rerender } = renderHook(props => useScoreSession(props), { initialProps: initial });
    await act(async () => { await result.current.saveAndContinue(); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    rerender({ ...initial, currentDocument: { ...demo, title: 'Edited' } });
    await act(async () => { await result.current.saveAndContinue(); });
    expect(result.current.savedId).toBe(4);
    expect(result.current.guardError).toBe('');
    expect(result.current.leaveOpen).toBe(false);
  });

  it('restores a saved plaintext source with its import diagnostic', async () => {
    vi.stubGlobal('fetch', vi.fn((path: string) => Promise.resolve(response(path === '/api/songs/42' ? { score: demo, source_text: 'original tab', revision: 3 } : []))));
    const initial = inputs(); const { result } = renderHook(() => useScoreSession(initial));
    act(() => result.current.beginSession({ ...snapshot, id: 42, revision: 2 }, demo));
    await act(async () => { await result.current.reloadSavedVersion(); });
    expect(initial.restoreSnapshot).toHaveBeenCalledWith({ document: demo, original: 'original tab', diagnostics: ['Imported from plaintext using equal-note rhythm. Original text is preserved with this score.'], id: 42, revision: 3 });
  });

  it('does not resurrect a preview cleared before its copy rename updater runs', async () => {
    vi.stubGlobal('fetch', vi.fn((_path: string, options?: RequestInit) => Promise.resolve(response(options?.method ? { id: 8, title: 'Copy', revision: 1 } : []))));
    const initial = { ...inputs(), preview: { score: { title: 'Imported' } } as MusicXmlPreview };
    const setPreview = vi.fn((update: unknown) => { expect((update as (current: null) => unknown)(null)).toBeNull(); });
    const { result } = renderHook(() => useScoreSession({ ...initial, setPreview }));
    await act(async () => { expect(await result.current.save('Copy')).toBe(true); });
    expect(setPreview).toHaveBeenCalledOnce();
  });

  it('ignores an old session save failure without clearing the new session save', async () => {
    let rejectOld!: (error: Error) => void; let resolveNew!: (value: unknown) => void;
    const oldRequest = new Promise((_resolve, reject) => { rejectOld = reject; });
    const newRequest = new Promise(resolve => { resolveNew = resolve; });
    let saves = 0;
    vi.stubGlobal('fetch', vi.fn((_path: string, options?: RequestInit) => options?.method ? ++saves === 1 ? oldRequest : newRequest : Promise.resolve(response([]))));
    const { result } = renderHook(() => useScoreSession(inputs()));
    let oldSave!: Promise<boolean>; let newSave!: Promise<boolean>;
    act(() => { oldSave = result.current.save('Old copy'); });
    act(() => result.current.beginSession(snapshot, demo));
    act(() => { newSave = result.current.save(); });
    await act(async () => { rejectOld(new Error('Old request failed')); expect(await oldSave).toBe(false); });
    expect(result.current.saving).toBe(true);
    expect(result.current.saveError).toBe('');
    expect(result.current.failedCopyName).toBeNull();
    await act(async () => { resolveNew(response({ id: 12, title: demo.title, revision: 1 })); expect(await newSave).toBe(true); });
    expect(result.current.saving).toBe(false); expect(result.current.savedId).toBe(12);
  });
});
