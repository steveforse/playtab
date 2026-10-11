import { describe, expect, it } from 'vitest';
import { promoteNativeScore, readMusicXml } from '../../../app/frontend/music/musicxml';
import { demo } from '../../../app/frontend/music/score';
import { inspectMusicXmlSystemBreak, setMusicXmlSystemBreak } from '../../../app/frontend/music/editor/systemBreaks';
import './support';

const source = promoteNativeScore(demo);

describe('system breaks', () => {
  it('writes <print new-system> at the measure, which alphaTab reads as a line break', () => {
    expect(inspectMusicXmlSystemBreak(source, 2)).toBe(false);
    const broken = setMusicXmlSystemBreak(source, 2, true);
    expect(inspectMusicXmlSystemBreak(broken, 2)).toBe(true);
    expect(broken).toContain('<print new-system="yes"/>');
    const track = readMusicXml(broken, 'demo.musicxml').score.tracks[0] as unknown as { lineBreaks?: Set<number> };
    // alphaTab keeps the index of the measure that starts the new system.
    expect([...(track.lineBreaks ?? [])]).toEqual([2]);
  });

  it('takes the break away again and removes the empty <print>', () => {
    const off = setMusicXmlSystemBreak(setMusicXmlSystemBreak(source, 2, true), 2, false);
    expect(inspectMusicXmlSystemBreak(off, 2)).toBe(false);
    expect(off).not.toContain('<print');
  });

  it('keeps other things the <print> says, and refuses the first measure', () => {
    const withPrint = source.replace('<measure number="3">', '<measure number="3"><print page-number="3"/>');
    const broken = setMusicXmlSystemBreak(withPrint, 2, true);
    expect(broken).toContain('page-number="3"');
    expect(setMusicXmlSystemBreak(broken, 2, false)).toContain('<print page-number="3"/>');
    expect(() => setMusicXmlSystemBreak(source, 0, true)).toThrow('first measure');
    expect(() => setMusicXmlSystemBreak(source, 99, true)).toThrow('cannot be found');
  });
});
