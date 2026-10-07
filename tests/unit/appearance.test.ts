// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyScoreScale,
  applyScoreTypeface,
  clampScoreScale,
  defaultAppearance,
  maximumScoreScale,
  minimumScoreScale,
  readAppearance,
  scoreFontFamilies,
  writeAppearance,
  type ScoreRenderResources,
} from '../../app/frontend/appearance';

const serifDefaults = () => ({
  fingeringFont: { families: ['Georgia', 'serif'], size: 12 },
  inlineFingeringFont: { families: ['Georgia', 'serif'], size: 12 },
  effectFont: { families: ['Georgia', 'serif'], size: 12 },
  numberedNotationFont: { families: ['Arial', 'sans-serif'], size: 16 },
  numberedNotationGraceFont: { families: ['Arial', 'sans-serif'], size: 14 },
  tablatureFont: { families: ['Arial', 'sans-serif'], size: 14 },
  graceFont: { families: ['Arial', 'sans-serif'], size: 12 },
});

describe('score typeface', () => {
  afterEach(() => window.localStorage.clear());

  it('keeps Bravura first so notation glyphs still resolve', () => {
    expect(scoreFontFamilies('serif')[0]).toBe('Bravura');
    expect(scoreFontFamilies('sans')[0]).toBe('Bravura');
  });

  it('names the bundled serif and sans faces', () => {
    expect(scoreFontFamilies('serif')).toContain('Newsreader');
    expect(scoreFontFamilies('sans')).toContain('IBM Plex Sans');
  });

  it('replaces every score text font, leaving absent resources alone', () => {
    const resources: ScoreRenderResources = { ...serifDefaults(), tablatureFont: undefined };
    applyScoreTypeface(resources, 'serif');
    expect(resources.fingeringFont?.families).toEqual(scoreFontFamilies('serif'));
    expect(resources.numberedNotationFont?.families).toEqual(scoreFontFamilies('serif'));
    expect(resources.graceFont?.families).toEqual(scoreFontFamilies('serif'));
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
  afterEach(() => window.localStorage.clear());

  it('stores the choice and reads it back', () => {
    writeAppearance({ scoreTypeface: 'serif', scoreScale: 1.15 });
    expect(readAppearance()).toEqual({ scoreTypeface: 'serif', scoreScale: 1.15 });
  });

  it('reads the bare typeface that AP-01 wrote', () => {
    window.localStorage.setItem('playtab:appearance', 'serif');
    expect(readAppearance()).toEqual({ scoreTypeface: 'serif', scoreScale: 1 });
  });

  it('falls back to the default for a missing, corrupt or unreadable value', () => {
    expect(readAppearance()).toEqual(defaultAppearance);
    window.localStorage.setItem('playtab:appearance', 'not json');
    expect(readAppearance()).toEqual(defaultAppearance);
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ scoreTypeface: 'comic-sans', scoreScale: 'big' }));
    expect(readAppearance()).toEqual(defaultAppearance);
  });

  it('clamps a stored scale outside the range', () => {
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ scoreTypeface: 'sans', scoreScale: 9 }));
    expect(readAppearance().scoreScale).toBe(maximumScoreScale);
  });
});
