// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { useScoreSession } from '../../app/frontend/editor/useScoreSession';
import { demo } from '../../app/frontend/music/score';

const response = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

// The hook's inputs, with every callback stubbed.
const inputs: Parameters<typeof useScoreSession>[0] = {
  currentDocument: demo, pendingFretRef: { current: null }, source: null, warnings: [], preview: null, score: demo,
  setPreview: vi.fn(), setScore: vi.fn(), setMessage: vi.fn(), setError: vi.fn(), setHistoryRevision: vi.fn(),
  commitPendingFret: () => true, load: vi.fn(), applyDisplay: vi.fn(), loadPreview: vi.fn(), restoreSnapshot: vi.fn(),
  onSignOut: vi.fn(), openTab: vi.fn(),
};

describe('score session defensive checks', () => {
  afterAll(() => { vi.unstubAllGlobals(); });

  it('does not fetch a saved version when the score has no saved id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([]));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useScoreSession(inputs));
    // The library list is the only request made on mount.
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(async () => { await result.current.reloadSavedVersion(); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(inputs.restoreSnapshot).not.toHaveBeenCalled();
  });

  it('refuses a second save while the first is still in flight', async () => {
    let finish!: (value: unknown) => void;
    const pending = new Promise(resolve => { finish = resolve; });
    const fetchMock = vi.fn((_path: string, options?: RequestInit) => options?.method ? pending : Promise.resolve(response([])));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useScoreSession(inputs));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    let first!: Promise<boolean>;
    act(() => { first = result.current.save(); });
    let second: boolean | undefined;
    await act(async () => { second = await result.current.save(); });
    expect(second).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => { finish(response({ id: 3, title: demo.title, revision: 1 })); });
    expect(await first).toBe(true);
  });

  it('drops a save that returns after another document has opened in the session', async () => {
    let finish!: (value: unknown) => void;
    const pending = new Promise(resolve => { finish = resolve; });
    const fetchMock = vi.fn((_path: string, options?: RequestInit) => options?.method ? pending : Promise.resolve(response([])));
    vi.stubGlobal('fetch', fetchMock);
    const setScore = vi.fn();
    const { result } = renderHook(() => useScoreSession({ ...inputs, setScore }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    let saved!: Promise<boolean>;
    act(() => { saved = result.current.save('A copy'); });
    // Another document begins its session before the response arrives.
    act(() => { result.current.beginSession({ document: demo, original: null, diagnostics: [], id: null, revision: null }, demo); });
    await act(async () => { finish(response({ id: 9, title: 'A copy', revision: 1 })); });
    expect(await saved).toBe(false);
    // The late response renames nothing in the document now open.
    expect(setScore).not.toHaveBeenCalled();
  });
});
