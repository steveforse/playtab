// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanNames,
  normaliseToolboxPreferences,
  orderedLabels,
  readToolboxPreferences,
  toolboxListLimit,
  toolboxNameLimit,
  withSurface,
  withoutSurface,
  writeToolboxPreferences,
} from '../../app/frontend/editor/toolboxPreferences';

afterEach(() => {
  window.localStorage.clear();
  document.getElementById('playtab-root')?.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The page's account preferences, as Rails renders them into `#playtab-root`. */
const renderAccount = (preferences: string) => {
  const root = document.createElement('div');
  root.id = 'playtab-root';
  root.dataset.preferences = preferences;
  document.body.append(root);
};

describe('toolbox preferences', () => {
  it('keeps only strings of a sane length, each once, up to the list limit', () => {
    expect(cleanNames('Text')).toBeUndefined();
    expect(cleanNames(['Rhythm', 3, 'Rhythm', null, 'x'.repeat(toolboxNameLimit + 1), 'Text'])).toEqual(['Rhythm', 'Text']);
    const many = Array.from({ length: toolboxListLimit + 5 }, (_, index) => `group ${index}`);
    expect(cleanNames(many)).toHaveLength(toolboxListLimit);
  });

  it('normalises whatever was stored into the two surfaces, dropping bad entries', () => {
    expect(normaliseToolboxPreferences(null)).toEqual({});
    expect(normaliseToolboxPreferences(['notation'])).toEqual({});
    expect(normaliseToolboxPreferences({ piano: { order: ['Rhythm'] }, notation: 'Rhythm', tab: null })).toEqual({});
    expect(normaliseToolboxPreferences({
      notation: { order: ['Rhythm', 'Rhythm', 7], hidden: 'Text', favourites: ['mark-staccato'] },
      tab: { order: ['Dynamics'] },
    })).toEqual({
      notation: { order: ['Rhythm'], favourites: ['mark-staccato'] },
      tab: { order: ['Dynamics'] },
    });
    expect(normaliseToolboxPreferences({ tab: { hidden: ['Text'], favourites: ['tie'] } })).toEqual({ tab: { hidden: ['Text'], favourites: ['tie'] } });
    expect(normaliseToolboxPreferences({ notation: {} })).toEqual({ notation: {} });
  });

  it('orders the labels the user chose, ignores labels the app no longer has, and places missing ones as the default would', () => {
    const defaults = ['A', 'B', 'C', 'D'];
    expect(orderedLabels(defaults)).toEqual(defaults);
    expect(orderedLabels(defaults, ['D', 'Gone', 'A', 'D'])).toEqual(['D', 'A', 'B', 'C']);
    // A label with no entry follows the one before it in the default order: D after C, B after A.
    expect(orderedLabels(defaults, ['C', 'A'])).toEqual(['C', 'D', 'A', 'B']);
    // A new default label placed first, when nothing before it is stored.
    expect(orderedLabels(defaults, ['B'])).toEqual(['A', 'B', 'C', 'D']);
    expect(orderedLabels(defaults, ['Gone'])).toEqual(defaults);
  });

  it('changes one surface at a time, and reset removes only that surface', () => {
    const prefs = { notation: { hidden: ['Text'] }, tab: { order: ['Rhythm'] } };
    expect(withSurface(prefs, 'tab', { favourites: ['tie'] })).toEqual({ notation: { hidden: ['Text'] }, tab: { order: ['Rhythm'], favourites: ['tie'] } });
    expect(withSurface({}, 'notation', { hidden: [] })).toEqual({ notation: { hidden: [] } });
    expect(withoutSurface(prefs, 'notation')).toEqual({ tab: { order: ['Rhythm'] } });
    expect(prefs.notation).toEqual({ hidden: ['Text'] });
  });

  it('reads the account first, then local storage, and falls back to nothing when both are unusable', () => {
    expect(readToolboxPreferences()).toEqual({});

    window.localStorage.setItem('playtab:toolbox', JSON.stringify({ tab: { hidden: ['Text'] } }));
    expect(readToolboxPreferences()).toEqual({ tab: { hidden: ['Text'] } });

    renderAccount(JSON.stringify({ toolbox: { notation: { order: ['Rhythm'] } } }));
    expect(readToolboxPreferences()).toEqual({ notation: { order: ['Rhythm'] } });
  });

  it('uses local storage when the account has no toolbox entry or is not readable', () => {
    window.localStorage.setItem('playtab:toolbox', JSON.stringify({ tab: { hidden: ['Text'] } }));
    renderAccount(JSON.stringify({ colorMode: 'dark' }));
    expect(readToolboxPreferences()).toEqual({ tab: { hidden: ['Text'] } });

    document.getElementById('playtab-root')!.remove();
    renderAccount('not json');
    expect(readToolboxPreferences()).toEqual({ tab: { hidden: ['Text'] } });

    document.getElementById('playtab-root')!.remove();
    renderAccount('[]');
    expect(readToolboxPreferences()).toEqual({ tab: { hidden: ['Text'] } });
  });

  it('treats a corrupt, empty or unreadable local copy as no choices', () => {
    window.localStorage.setItem('playtab:toolbox', 'not json');
    expect(readToolboxPreferences()).toEqual({});

    window.localStorage.setItem('playtab:toolbox', '');
    expect(readToolboxPreferences()).toEqual({});

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(readToolboxPreferences()).toEqual({});
  });

  it('stores the choices at once and writes the account once the movement settles', async () => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal('fetch', vi.fn(async (path: string, options: RequestInit) => {
      calls.push([path, options]);
      return { ok: true, json: async () => ({ preferences: {} }) } as Response;
    }));
    vi.useFakeTimers();

    writeToolboxPreferences({ tab: { hidden: ['Text'] } });
    writeToolboxPreferences({ tab: { hidden: ['Text'], order: ['Rhythm'] }, notation: { favourites: ['tie', 'tie'] } });
    expect(JSON.parse(window.localStorage.getItem('playtab:toolbox')!)).toEqual({ tab: { hidden: ['Text'], order: ['Rhythm'] }, notation: { favourites: ['tie'] } });
    expect(calls).toEqual([]);

    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('/api/account');
    expect(calls[0][1].method).toBe('PATCH');
    expect(JSON.parse(String(calls[0][1].body))).toEqual({
      preferences: { toolbox: { tab: { hidden: ['Text'], order: ['Rhythm'] }, notation: { favourites: ['tie'] } } },
    });
  });

  it('keeps the local copy when local storage refuses the write or the account cannot be reached', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('offline'); });
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    writeToolboxPreferences({ tab: {} });
    expect(set).toHaveBeenCalledTimes(1);
    set.mockRestore();

    writeToolboxPreferences({ tab: { hidden: ['Text'] } });
    await vi.advanceTimersByTimeAsync(500);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('playtab:toolbox')).toBe(JSON.stringify({ tab: { hidden: ['Text'] } }));
  });

  it("updates the page's copy of the account, so a toolbox mounted later reads the new choices", () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response));
    renderAccount(JSON.stringify({ colorMode: 'dark', toolbox: { tab: { hidden: ['Text'] } } }));
    writeToolboxPreferences({ tab: { hidden: ['Rhythm'] } });
    expect(readToolboxPreferences()).toEqual({ tab: { hidden: ['Rhythm'] } });
    expect(JSON.parse(document.getElementById('playtab-root')!.dataset.preferences!).colorMode).toBe('dark');

    document.getElementById('playtab-root')!.dataset.preferences = '[]';
    writeToolboxPreferences({ tab: {} });
    expect(document.getElementById('playtab-root')!.dataset.preferences).toBe('[]');
    document.getElementById('playtab-root')!.dataset.preferences = '{';
    writeToolboxPreferences({ tab: {} });
    expect(document.getElementById('playtab-root')!.dataset.preferences).toBe('{');
  });

  it('sends an unsent change at once when the page goes away, so a reload reads it from the account', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    writeToolboxPreferences({ tab: { favourites: ['tie'] } });
    window.dispatchEvent(new Event('pagehide'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]).toEqual(['/api/account', expect.objectContaining({ keepalive: true })]);

    await vi.advanceTimersByTimeAsync(500);
    window.dispatchEvent(new Event('pagehide'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
