// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyScoreFace,
  applyScoreScale,
  clampScoreScale,
  defaultAppearance,
  isScoreFace,
  maximumScoreScale,
  minimumScoreScale,
  readAppearance,
  scoreFaces,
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

describe('score faces', () => {
  it('offers three sans and four serif faces', () => {
    const groups = Object.values(scoreFaces).map(face => face.group);
    expect(groups.filter(group => group === 'sans')).toHaveLength(3);
    expect(groups.filter(group => group === 'serif')).toHaveLength(4);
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
    expect(isScoreFace('newsreader')).toBe(true);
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
  afterEach(() => window.localStorage.clear());

  it('stores the choice and reads it back', () => {
    writeAppearance({ scoreFace: 'source-serif', scoreScale: 1.15 });
    expect(readAppearance()).toEqual({ scoreFace: 'source-serif', scoreScale: 1.15 });
  });

  it('maps the values AP-01 stored before the face list existed', () => {
    window.localStorage.setItem('playtab:appearance', 'serif');
    expect(readAppearance()).toEqual({ scoreFace: 'newsreader', scoreScale: 1 });
    window.localStorage.setItem('playtab:appearance', 'sans');
    expect(readAppearance()).toEqual({ scoreFace: 'plex-sans', scoreScale: 1 });
  });

  it('falls back to the default for a missing, corrupt or unreadable value', () => {
    expect(readAppearance()).toEqual(defaultAppearance);
    window.localStorage.setItem('playtab:appearance', 'not json');
    expect(readAppearance()).toEqual(defaultAppearance);
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ scoreFace: 'comic-sans', scoreScale: 'big' }));
    expect(readAppearance()).toEqual(defaultAppearance);
  });

  it('clamps a stored scale outside the range', () => {
    window.localStorage.setItem('playtab:appearance', JSON.stringify({ scoreFace: 'atkinson', scoreScale: 9 }));
    expect(readAppearance()).toEqual({ scoreFace: 'atkinson', scoreScale: maximumScoreScale });
  });
});
