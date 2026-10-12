import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { copyMusicXmlMeasures, pasteMusicXmlMeasures } from '../../../app/frontend/music/musicxml-editor';
import './support';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('inserting measures at the start of a part', () => {
  const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
  const wide = load(tie);

  it('takes the attributes of a copied measure that has none, and adds those the first measure lacks', () => {
    // The second measure carries no attributes of its own.
    const plain = pasteMusicXmlMeasures(tie, wide, copyMusicXmlMeasures(tie, wide, 1, 1), 0, 'insert', 'frets');
    expect(readMusicXml(plain, 'x.musicxml').score.masterBars).toHaveLength(3);
    // The first measure of another score states a key that this one does not.
    const keyed = tie.replace('<time>', '<key><fifths>2</fifths></key><time>');
    const adds = pasteMusicXmlMeasures(tie, wide, copyMusicXmlMeasures(keyed, load(keyed), 0, 0), 0, 'insert', 'frets');
    expect(adds).toContain('<fifths>2</fifths>');
    // And one that states a different time signature's key where this one already has one replaces it.
    const both = pasteMusicXmlMeasures(keyed, load(keyed), copyMusicXmlMeasures(keyed.replace('<fifths>2</fifths>', '<fifths>3</fifths>'), load(keyed), 0, 0), 0, 'insert', 'frets');
    expect(both).toContain('<fifths>3</fifths>');
  });
});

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

describe('replacing measures that hold a positioned direction', () => {
  it('refuses when the copied measures count time in other units than the destination', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    // The same exercise written in divisions of 2 per quarter.
    const finer = tie.replace('<divisions>1</divisions>', '<divisions>2</divisions>').replace(/<duration>(\d+)<\/duration>/g, (_, ticks) => `<duration>${Number(ticks) * 2}</duration>`);
    const clipboard = copyMusicXmlMeasures(finer, load(finer), 0, 0);
    // The destination's first measure opens with a dynamic that carries an offset.
    const dynamic = '<direction placement="below"><direction-type><dynamics><p/></dynamics></direction-type><offset>0</offset></direction>';
    const marked = tie.replace('</attributes>', `</attributes>${dynamic}`);
    expect(marked).not.toBe(tie);
    expect(() => pasteMusicXmlMeasures(marked, load(marked), clipboard, 0, 'replace', 'frets')).toThrow('positioned direction in different timing units');
  });
});

describe('restating the key after copied measures', () => {
  it('puts the restated key before whatever the following measure already states', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const clipboard = copyMusicXmlMeasures(tie, load(tie), 0, 0);
    // The destination is in a key the copied measures are not, and its second measure states only a clef.
    const keyed = tie.replace('<time>', '<key><fifths>2</fifths></key><time>').replace('<measure number="2">', '<measure number="2"><attributes><clef><sign>TAB</sign><line>5</line></clef></attributes>');
    expect(keyed).not.toBe(tie);
    const pasted = pasteMusicXmlMeasures(keyed, load(keyed), clipboard, 1, 'insert', 'frets');
    const afterPaste = pasted.slice(pasted.indexOf('<measure number="3"'));
    expect(afterPaste).toContain('<fifths>2</fifths>');
    expect(afterPaste.indexOf('<fifths>2</fifths>')).toBeLessThan(afterPaste.indexOf('<clef>'));
  });
});
