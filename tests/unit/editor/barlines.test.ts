import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { readMusicXml, promoteNativeScore } from '../../../app/frontend/music/musicxml';
import { demo } from '../../../app/frontend/music/score';
import { BARLINE_STYLES, inspectMusicXmlBarline, setMusicXmlBarlines } from '../../../app/frontend/music/editor/barlines';
import { addMusicXmlRepeat } from '../../../app/frontend/music/musicxml-editor';
import './support';

const source = promoteNativeScore(demo);
const read = (value = source) => readMusicXml(value, 'demo.musicxml').score;

describe('barline styles', () => {
  it('writes each style on the measure’s closing barline, and alphaTab reads it', () => {
    expect(inspectMusicXmlBarline(source, 1)).toBe('regular');
    const expected: Record<string, model.BarLineStyle> = { double: model.BarLineStyle.LightLight, final: model.BarLineStyle.LightHeavy,
      dashed: model.BarLineStyle.Dashed, dotted: model.BarLineStyle.Dotted, heavy: model.BarLineStyle.Heavy };
    for (const style of BARLINE_STYLES.filter(item => item !== 'regular')) {
      const changed = setMusicXmlBarlines(source, [1], style);
      expect(inspectMusicXmlBarline(changed, 1)).toBe(style);
      expect(inspectMusicXmlBarline(changed, 0)).toBe('regular');
      expect(read(changed).tracks[0].staves[0].bars[1].barLineRight).toBe(expected[style]);
    }
  });

  it('takes a style off again, and covers a run of measures', () => {
    const run = setMusicXmlBarlines(source, [0, 1], 'double');
    expect([0, 1, 2].map(index => inspectMusicXmlBarline(run, index))).toEqual(['double', 'double', 'regular']);
    const cleared = setMusicXmlBarlines(run, [0, 1], 'regular');
    expect(cleared).not.toContain('bar-style');
    expect(cleared).not.toContain('<barline');
  });

  it('keeps the terminal measure at the renderer’s final style and excludes it from range edits', () => {
    const count = read().masterBars.length;
    const last = count - 1;
    expect(inspectMusicXmlBarline(source, last)).toBe('final');
    expect(() => setMusicXmlBarlines(source, [last], 'double')).toThrow('final measure');

    const ranged = setMusicXmlBarlines(source, [last - 1, last], 'double');
    expect(inspectMusicXmlBarline(ranged, last - 1)).toBe('double');
    expect(inspectMusicXmlBarline(ranged, last)).toBe('final');
    const finalMeasure = ranged.match(/<measure(?:\s[^>]*)?>[\s\S]*?<\/measure>/g)!.at(-1)!;
    expect(finalMeasure).not.toContain('<bar-style>light-light</bar-style>');
  });

  it('leaves a repeat sign alone, and refuses bad input', () => {
    const repeated = addMusicXmlRepeat(source, read(), 0, 1, 2);
    expect(() => setMusicXmlBarlines(repeated, [1], 'double')).toThrow('repeat sign');
    expect(() => setMusicXmlBarlines(source, [], 'double')).toThrow('Select a measure');
    expect(() => setMusicXmlBarlines(source, [99], 'double')).toThrow('cannot be found');
    expect(() => setMusicXmlBarlines(source, [1], 'wavy' as never)).toThrow('Choose a barline');
  });
});

describe('regular barlines on measures without one', () => {
  it('writes nothing when a measure without a closing barline is set back to regular', () => {
    const plain = promoteNativeScore(demo);
    const changed = setMusicXmlBarlines(plain, [1], 'regular');
    expect(inspectMusicXmlBarline(changed, 1)).toBe('regular');
    expect(changed).not.toContain('bar-style');
  });
});
