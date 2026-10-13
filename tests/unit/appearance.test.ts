// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyColorMode,
  applyScoreColours,
  applyScoreFace,
  applyScoreScale,
  clampScoreScale,
  colorModeLabels,
  defaultAppearance,
  isScoreDisplay,
  isScoreFace,
  maximumScoreScale,
  minimumScoreScale,
  readAppearance,
  resolveColorMode,
  scoreFaces,
  scoreFontFamilies,
  writeColourMode,
  type ScoreColour,
  type ScoreRenderResources,
} from '../../app/frontend/appearance';

/** alphaTab's Color: `raw` is the ARGB int, `rgba` what `updateRgba()` derives. */
type TestColour = ScoreColour & { rgba: string };
const colour = (): TestColour => ({
  raw: 0,
  rgba: '',
  updateRgba() {
    this.rgba = `rgba(${(this.raw >> 16) & 255},${(this.raw >> 8) & 255},${this.raw & 255},${this.raw >>> 24})`;
  },
});

const serifDefaults = () => ({
  fingeringFont: { families: ['Georgia', 'serif'], size: 12 },
  inlineFingeringFont: { families: ['Georgia', 'serif'], size: 12 },
  effectFont: { families: ['Georgia', 'serif'], size: 12 },
  numberedNotationFont: { families: ['Arial', 'sans-serif'], size: 16 },
  numberedNotationGraceFont: { families: ['Arial', 'sans-serif'], size: 14 },
  tablatureFont: { families: ['Arial', 'sans-serif'], size: 14 },
  graceFont: { families: ['Arial', 'sans-serif'], size: 12 },
});

describe('score faces', () => {
  it('handles render resources with no effect font when applying a face and scale', () => {
    const resources: ScoreRenderResources = { ...serifDefaults(), effectFont: undefined };
    applyScoreFace(resources, 'gentium');
    applyScoreScale(resources, 1.5);
    expect(resources.effectFont).toBeUndefined();
    expect(resources.tablatureFont?.size).toBe(18.75);
    expect(resources.fingeringFont?.families).toEqual(scoreFontFamilies('gentium'));
  });

  it('offers eight sans and eight serif faces', () => {
    const groups = Object.values(scoreFaces).map(face => face.group);
    expect(groups.filter(group => group === 'sans')).toHaveLength(8);
    expect(groups.filter(group => group === 'serif')).toHaveLength(8);
  });

  it('names each face after the family it loads, not after Bravura', () => {
    // Bravura's ASCII letterforms are serif engraving forms; naming it first
    // made the sans options render serifs.
    for (const id of Object.keys(scoreFaces)) {
      if (!isScoreFace(id)) continue;
      expect(scoreFontFamilies(id)[0]).toBe(`"${scoreFaces[id].label}"`);
      expect(scoreFontFamilies(id)).not.toContain('Bravura');
    }
  });

  it('recognises only the bundled faces', () => {
    expect(isScoreFace('newsreader')).toBe(false);
    expect(isScoreFace('Comic Sans')).toBe(false);
    expect(isScoreFace(7)).toBe(false);
  });

  it('applies the chosen face to every score text font, leaving absent resources alone', () => {
    const resources: ScoreRenderResources = { ...serifDefaults(), tablatureFont: undefined };
    applyScoreFace(resources, 'gentium');
    expect(resources.fingeringFont?.families).toEqual(scoreFontFamilies('gentium'));
    expect(resources.numberedNotationFont?.families).toEqual(scoreFontFamilies('gentium'));
    expect(resources.graceFont?.families).toEqual(scoreFontFamilies('gentium'));
    expect(resources.tablatureFont).toBeUndefined();
  });
});

describe('score text size', () => {
  afterEach(() => window.localStorage.clear());

  it('scales each font from its own size, keeping the ratios', () => {
    const resources: ScoreRenderResources = serifDefaults();
    applyScoreScale(resources, 1.5);
    expect(resources.tablatureFont?.size).toBe(21);
    expect(resources.effectFont?.size).toBe(18);
    expect(resources.numberedNotationFont?.size).toBe(24);
  });

  it('leaves the default sizes at 100%', () => {
    const resources: ScoreRenderResources = serifDefaults();
    applyScoreScale(resources, 1);
    expect(resources.tablatureFont?.size).toBe(14);
    expect(resources.effectFont?.size).toBe(12);
  });

  it('clamps to the offered range', () => {
    expect(clampScoreScale(0.1)).toBe(minimumScoreScale);
    expect(clampScoreScale(4)).toBe(maximumScoreScale);
    expect(clampScoreScale(1.25)).toBe(1.25);
  });
});

describe('stored appearance', () => {
  it('returns the default when local storage access is denied', () => {
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    try { expect(readAppearance()).toEqual(defaultAppearance); } finally { read.mockRestore(); }
  });

  afterEach(() => window.localStorage.clear());

  it('stores the colour mode and reads it back', () => {
    writeColourMode('dark');
    expect(readAppearance()).toEqual({ ...defaultAppearance, colorMode: 'dark' });
  });

  it('falls back to the default for a missing, corrupt or unreadable value', () => {
    expect(readAppearance()).toEqual(defaultAppearance);
    window.localStorage.setItem('playtab:appearance', 'not json');
    expect(readAppearance()).toEqual(defaultAppearance);
    window.localStorage.setItem('playtab:appearance', 'serif');
    expect(readAppearance()).toEqual(defaultAppearance);
  });

  it('ignores a typeface or text size stored by an earlier version; a score carries its own', () => {
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ scoreFace: 'edwin', scoreScale: 1.3, colorMode: 'light' }));
    expect(readAppearance()).toEqual({ ...defaultAppearance, colorMode: 'light' });
  });
});

describe('score display', () => {
  it('accepts a typeface Playtab offers and a size inside the range', () => {
    expect(isScoreDisplay({ scoreFace: 'lora', scoreScale: 1.25 })).toBe(true);
    expect(isScoreDisplay({ scoreFace: 'comic-sans', scoreScale: 1 })).toBe(false);
    expect(isScoreDisplay({ scoreFace: 'lora', scoreScale: 3 })).toBe(false);
    expect(isScoreDisplay({ scoreFace: 'lora' })).toBe(false);
    expect(isScoreDisplay({ scoreFace: 'lora', scoreScale: 1, extra: true })).toBe(false);
    expect(isScoreDisplay('lora')).toBe(false);
  });
});

describe('the account store', () => {
  const rootPreferences = (value: string | null) => {
    const root = document.createElement('div');
    root.id = 'playtab-root';
    if (value !== null) root.dataset.preferences = value;
    document.body.append(root);
  };

  afterEach(() => {
    window.localStorage.clear();
    document.getElementById('playtab-root')?.remove();
    vi.useRealTimers();
  });

  it('prefers the colour mode stored on the account over the local copy', () => {
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ colorMode: 'light' }));
    rootPreferences(JSON.stringify({ colorMode: 'dark' }));
    expect(readAppearance()).toEqual({ ...defaultAppearance, colorMode: 'dark' });
  });

  it('uses the local copy while the account has stored nothing', () => {
    rootPreferences('{}');
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ colorMode: 'system' }));
    expect(readAppearance()).toEqual({ ...defaultAppearance, colorMode: 'system' });
  });

  it('falls back to the local copy when the account payload is unreadable', () => {
    rootPreferences('not json');
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ colorMode: 'light' }));
    expect(readAppearance()).toEqual({ ...defaultAppearance, colorMode: 'light' });
  });

  it('writes the setting to the account endpoint once the movement settles', async () => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal('fetch', vi.fn(async (path: string, options: RequestInit) => {
      calls.push([path, options]);
      return { ok: true, json: async () => ({ preferences: {} }) } as Response;
    }));
    vi.useFakeTimers();

    writeColourMode('light');
    writeColourMode('dark');
    expect(window.localStorage.getItem('playtab:appearance')).toBe(JSON.stringify({ colorMode: 'dark' }));
    expect(calls).toEqual([]);

    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toHaveLength(1);
    const [path, options] = calls[0];
    expect(path).toBe('/api/account');
    expect(options.method).toBe('PATCH');
    expect(JSON.parse(String(options.body))).toEqual({ preferences: { colorMode: 'dark' } });
    vi.unstubAllGlobals();
  });

  it('keeps the local copy when the account cannot be written', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('offline'); });
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    writeColourMode('light');
    await vi.advanceTimersByTimeAsync(500);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('playtab:appearance')).toBe(JSON.stringify({ colorMode: 'light' }));
    vi.unstubAllGlobals();
  });
});

describe('colour mode', () => {
  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.colorMode;
  });

  it('resolves system to the OS setting and passes the other two through', () => {
    expect(resolveColorMode('system', true)).toBe('dark');
    expect(resolveColorMode('system', false)).toBe('light');
    expect(resolveColorMode('dark', false)).toBe('dark');
    expect(resolveColorMode('light', true)).toBe('light');
  });

  it('sets the attribute the dark palette hangs on', () => {
    expect(applyColorMode('dark')).toBe('dark');
    expect(document.documentElement.dataset.colorMode).toBe('dark');
    expect(applyColorMode('light')).toBe('light');
    expect(document.documentElement.dataset.colorMode).toBe('light');
  });

  it('stores the mode and falls back to the default for a bad one', () => {
    writeColourMode('dark');
    expect(readAppearance().colorMode).toBe('dark');
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ colorMode: 'neon' }));
    expect(readAppearance().colorMode).toBe(defaultAppearance.colorMode);
  });

  it('paints the score ink for the chosen mode', () => {
    const resources = {
      staffLineColor: colour(), barSeparatorColor: colour(), barNumberColor: colour(),
      mainGlyphColor: colour(), secondaryGlyphColor: colour(), scoreInfoColor: colour(),
    };
    applyScoreColours(resources, 'light');
    expect(resources.staffLineColor?.rgba).toBe('rgba(165,165,165,255)');
    expect(resources.mainGlyphColor?.rgba).toBe('rgba(0,0,0,255)');
    expect(resources.secondaryGlyphColor?.rgba).toBe('rgba(0,0,0,99)');
    applyScoreColours(resources, 'dark');
    expect(resources.staffLineColor?.rgba).toBe('rgba(95,111,106,255)');
    expect(resources.mainGlyphColor?.rgba).toBe('rgba(232,239,236,255)');
    expect(resources.secondaryGlyphColor?.rgba).toBe('rgba(232,239,236,158)');
    expect(resources.barNumberColor?.rgba).toBe('rgba(255,156,134,255)');
  });

  it('offers light, dark and match system', () => {
    expect(Object.keys(colorModeLabels)).toEqual(['light', 'dark', 'system']);
    expect(defaultAppearance.colorMode).toBe('system');
  });
});
