// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyScoreTypeface,
  defaultAppearance,
  readAppearance,
  scoreFontFamilies,
  writeAppearance,
  type ScoreRenderResources,
} from '../../app/frontend/appearance';

const scoreFonts = () => ({
  fingeringFont: { families: ['Georgia', 'serif'] },
  inlineFingeringFont: { families: ['Georgia', 'serif'] },
  effectFont: { families: ['Georgia', 'serif'] },
  numberedNotationFont: { families: ['Arial', 'sans-serif'] },
  numberedNotationGraceFont: { families: ['Arial', 'sans-serif'] },
  tablatureFont: { families: ['Arial', 'sans-serif'] },
  graceFont: { families: ['Arial', 'sans-serif'] },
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
    const resources: ScoreRenderResources = { ...scoreFonts(), tablatureFont: undefined };
    applyScoreTypeface(resources, 'serif');
    expect(resources.fingeringFont?.families).toEqual(scoreFontFamilies('serif'));
    expect(resources.numberedNotationFont?.families).toEqual(scoreFontFamilies('serif'));
    expect(resources.graceFont?.families).toEqual(scoreFontFamilies('serif'));
    expect(resources.tablatureFont).toBeUndefined();
  });

  it('stores the choice and reads it back', () => {
    writeAppearance({ scoreTypeface: 'serif' });
    expect(readAppearance()).toEqual({ scoreTypeface: 'serif' });
    writeAppearance({ scoreTypeface: 'sans' });
    expect(readAppearance()).toEqual({ scoreTypeface: 'sans' });
  });

  it('falls back to the default for a missing or unreadable value', () => {
    expect(readAppearance()).toEqual(defaultAppearance);
    window.localStorage.setItem('playtab:appearance', 'comic-sans');
    expect(readAppearance()).toEqual(defaultAppearance);
  });
});
