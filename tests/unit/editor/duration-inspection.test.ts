import { describe, expect, it } from 'vitest';
import { changeMusicXmlDuration, inspectMusicXmlDuration } from '../../../app/frontend/music/musicxml-editor';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import './support';

const position = { measure: 0, voice: 0, beat: 0 };
const source = (notes: string) => `<score-partwise><part id="P1"><measure number="1">${notes}</measure></part></score-partwise>`;

describe('duration inspection boundaries', () => {
  it('reports missing beats and preserves unfamiliar or multiple-dot durations', () => {
    expect(inspectMusicXmlDuration('<score-partwise/>', position)).toMatchObject({ denominator: null, dots: 0, rest: false, reason: 'Select an ordinary beat to edit its rhythm.' });
    expect(inspectMusicXmlDuration(source('<note><rest/><type>128th</type></note>'), position)).toMatchObject({ denominator: null, rest: true, reason: 'This imported duration is preserved but cannot be edited with these buttons.' });
    expect(inspectMusicXmlDuration(source('<note><rest/><type>quarter</type><dot/><dot/></note>'), position)).toMatchObject({ denominator: 4, dots: 2, rest: true, reason: 'Imported multiple-dot value is preserved until you choose a supported replacement.' });
  });

  it('distinguishes grace beats, editable triplets and unsupported imported ratios', () => {
    expect(inspectMusicXmlDuration(source('<note><grace/><rest/><type>eighth</type></note>'), position)).toMatchObject({ reason: 'Grace durations are edited with their group.' });
    const tuplet = (actual: number, normal: number) => source(`<note><rest/><type>eighth</type><time-modification><actual-notes>${actual}</actual-notes><normal-notes>${normal}</normal-notes></time-modification></note>`);
    expect(inspectMusicXmlDuration(tuplet(3, 2), position)).toMatchObject({ denominator: null, rest: true, writtenDenominator: 8, writtenDots: 0,
      reason: 'Edit this triplet as a group.' });
    expect(inspectMusicXmlDuration(tuplet(5, 4), position)).toMatchObject({ denominator: null, rest: true, writtenDenominator: 8, writtenDots: 0,
      reason: 'Edit this quintuplet as a group.' });
    expect(inspectMusicXmlDuration(tuplet(5, 2), position)).toMatchObject({ denominator: null, rest: true, writtenDenominator: 8, writtenDots: 0,
      reason: 'This imported tuplet ratio is preserved; timing editing is unavailable.' });
  });

  it('rejects an unsupported duration, a stale beat, or an unidentifiable source measure', () => {
    const blank = createBlankMusicXml({ title: 'Rest', tempo: 96, numerator: 4, denominator: 4, measures: 1, tuning: OPEN_G_TUNING });
    const score = readMusicXml(blank, 'rest.musicxml').score;
    expect(() => changeMusicXmlDuration(blank, score, position, 3 as never)).toThrow('Unsupported note duration');
    expect(() => changeMusicXmlDuration(blank, score, { ...position, measure: 9 }, 4)).toThrow('Select an ordinary beat');
    expect(() => changeMusicXmlDuration('<score-partwise/>', score, position, 4)).toThrow('source measure cannot be identified');
    expect(() => changeMusicXmlDuration('<score-partwise><part id="P1"/></score-partwise>', score, position, 4)).toThrow('source measure cannot be identified');
  });
});

describe('imported tuplet values', () => {
  it('leaves the written value unknown when the tuplet note has a type it cannot name', () => {
    const tuplet = source(`<note><rest/><type>128th</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification></note>`);
    expect(inspectMusicXmlDuration(tuplet, position)).toMatchObject({ denominator: null, rest: true, writtenDenominator: null, reason: 'Edit this triplet as a group.' });
  });
});
