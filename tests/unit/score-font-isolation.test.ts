import { expect, it } from 'vitest';
import { NotationElement, Settings } from '@coderline/alphatab';
import { applyScoreFace, applyScoreScale, isolateScoreFonts } from '../../app/frontend/appearance';

// alphaTab's legacy effect and fingering fonts are one object shared by every
// Settings: a renderer that scaled it in place made the next one start from
// the shrunken size (and scaled it once per key that held it).
const sizesAt = (scale: number) => {
  const resources = new Settings().display.resources;
  isolateScoreFonts(resources as never);
  applyScoreFace(resources as never, 'arimo');
  applyScoreScale(resources as never, scale);
  return {
    tab: resources.tablatureFont.size,
    legacy: resources.effectFont.size,
    words: resources.elementFonts.get(NotationElement.EffectText)!.size,
    title: resources.elementFonts.get(NotationElement.ScoreTitle)!.size,
  };
};

it('scales the same from any earlier scale, every font once, words and titles included', () => {
  const first = sizesAt(1);
  expect(first).toEqual({ tab: 12.5, legacy: 10.5, words: 12, title: 32 });
  const ninety = sizesAt(0.9);
  expect(ninety.tab).toBeCloseTo(11.25);
  expect(ninety.legacy).toBeCloseTo(9.45);
  expect(ninety.words).toBeCloseTo(10.8);
  expect(ninety.title).toBeCloseTo(28.8);
  expect(sizesAt(0.95).words).toBeCloseTo(11.4);
  expect(sizesAt(0.9)).toEqual(ninety);
  expect(sizesAt(1)).toEqual(first);
});
