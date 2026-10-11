// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { model } from '@coderline/alphatab';
import { applyScoreColours, defaultAppearance, readAppearance, scoreColours } from '../../app/frontend/appearance';
import { writtenPlaybackRange } from '../../app/frontend/editor/audition';

afterEach(() => { vi.unstubAllGlobals(); document.getElementById('playtab-root')?.remove(); });

describe('score colours', () => {
  it('skips a colour the renderer has not made, and refuses one it cannot read', () => {
    expect(() => applyScoreColours({}, 'light')).not.toThrow();
    const original = scoreColours.light.mainGlyphColor;
    scoreColours.light.mainGlyphColor = 'blue-ish';
    try {
      expect(() => applyScoreColours({ mainGlyphColor: { raw: 0, updateRgba: () => {} } }, 'light')).toThrow('unsupported colour: blue-ish');
    } finally {
      scoreColours.light.mainGlyphColor = original;
    }
  });
});

describe('stored appearance', () => {
  it('falls back to the defaults for storage that is empty, not an object, or not there', () => {
    const store = (value: string | null) => vi.stubGlobal('localStorage', { getItem: () => value, setItem: () => {} });
    store('null');
    expect(readAppearance()).toEqual(defaultAppearance);
    store('"text"');
    expect(readAppearance()).toEqual(defaultAppearance);
    store('{not json');
    expect(readAppearance()).toEqual(defaultAppearance);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
    expect(readAppearance()).toEqual(defaultAppearance);
    // An account whose stored settings are empty or unreadable leaves the browser's own in charge.
    const root = document.createElement('div');
    root.id = 'playtab-root';
    root.dataset.preferences = '{}';
    document.body.append(root);
    store(null);
    expect(readAppearance()).toEqual(defaultAppearance);
    root.dataset.preferences = 'nonsense';
    expect(readAppearance()).toEqual(defaultAppearance);
  });
});

describe('written playback range', () => {
  const endpoint = (beat: number) => ({ noteId: null, track: 1, staff: 1, measure: 1, beat, voice: 1, string: 3, fret: 0, kind: 'note' as const, graceIndex: null, graceGroupId: null });
  const bar = { index: 0 } as model.Bar;
  const beat = (start: number, grace = 0) => ({ graceType: grace, playbackStart: start, playbackDuration: 480, voice: { bar } }) as model.Beat;
  const scoreOf = (beats: model.Beat[]) => ({ masterBars: [{ start: 0 }], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] }) as unknown as model.Score;

  it('has no range for a beat that is not there, a grace note with nothing after it, or an end before the start', () => {
    const score = scoreOf([beat(0), beat(480)]);
    expect(writtenPlaybackRange(score, { start: endpoint(1), end: endpoint(9) })).toBeNull();
    expect(writtenPlaybackRange(score, { start: endpoint(9), end: endpoint(1) })).toBeNull();
    // A grace note that ends the bar leads to no ordinary beat.
    expect(writtenPlaybackRange(scoreOf([beat(0), beat(480, 1)]), { start: endpoint(2), end: endpoint(2) })).toBeNull();
    // The end comes before the start.
    expect(writtenPlaybackRange(score, { start: endpoint(2), end: endpoint(1) })).toBeNull();
  });
});
