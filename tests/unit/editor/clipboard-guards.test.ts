import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { copyMusicXmlMeasures, pasteMusicXmlMeasures } from '../../../app/frontend/music/musicxml-editor';
import './support';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('replacing measures from the clipboard', () => {
  const score = load(band);
  const clipboard = copyMusicXmlMeasures(band, score, 0, 0);

  it('refuses a destination that is not a measure of the score, and an empty clipboard', () => {
    expect(() => pasteMusicXmlMeasures(band, score, clipboard, 99, 'replace', 'frets')).toThrow('destination measure cannot be identified safely');
    expect(() => pasteMusicXmlMeasures(band, score, { ...clipboard, measures: [] }, 0, 'replace', 'frets')).toThrow('The clipboard is empty.');
  });

  it('refuses to replace the other parts when one of them has a different number of measures', () => {
    // The second part loses its last measure; the edited part keeps all of its own.
    const shortened = band.replace(/(<part id="P2">[\s\S]*?)<measure number="[^"]*"[^>]*>(?:(?!<measure)[\s\S])*<\/measure>(\s*<\/part>)/, '$1$2');
    expect(shortened).not.toBe(band);
    const current = load(shortened);
    expect(() => pasteMusicXmlMeasures(shortened, current, copyMusicXmlMeasures(band, score, 0, 0), 0, 'replace', 'frets', true))
      .toThrow(/does not have the same measures/);
  });
});
