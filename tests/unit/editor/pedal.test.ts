import { describe, expect, it } from 'vitest';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlPedal, inspectMusicXmlPedal, removeMusicXmlPedal } from '../../../app/frontend/music/editor/pedal';
import './support';
import { rich } from './support';

const score = (source = rich) => readMusicXml(source, 'rich.musicxml').score;
const first = { measure: 0, beat: 1, voice: 1 };
const last = { measure: 0, beat: 4, voice: 1 };

describe('pedal marks', () => {
  const barPedals = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.sustainPedals);

  it('writes a start and a stop in each staff, and alphaTab reads them as a pedal down and up', () => {
    expect(inspectMusicXmlPedal(rich, score(), first)).toBe(false);
    const marked = addMusicXmlPedal(rich, score(), first, last);
    expect(marked.match(/<pedal type="start" line="yes"\/>/g)).toHaveLength(2);
    expect(marked.match(/<pedal type="stop"\/>/g)).toHaveLength(2);
    expect(inspectMusicXmlPedal(marked, score(marked), first)).toBe(true);
    expect(inspectMusicXmlPedal(marked, score(marked), last)).toBe(true);
    // Down at the first beat, up at the last: pedal types 0 and 2.
    expect(barPedals(marked).map(marker => marker.pedalType)).toEqual(expect.arrayContaining([0, 2]));
  });

  it('refuses an overlapping pedal, and takes one out', () => {
    const marked = addMusicXmlPedal(rich, score(), first, last);
    expect(() => addMusicXmlPedal(marked, score(marked), first, last)).toThrow('already covers');
    const removed = removeMusicXmlPedal(marked, score(marked), first);
    expect(inspectMusicXmlPedal(removed, score(removed), first)).toBe(false);
    expect(removed).not.toContain('<pedal');
    expect(() => removeMusicXmlPedal(removed, score(removed), first)).toThrow('not under a pedal');
  });
});
