import { describe, expect, it } from 'vitest';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlBarline, setMusicXmlBarlines } from '../../../app/frontend/music/editor/barlines';
import { setMusicXmlSystemBreak } from '../../../app/frontend/music/editor/systemBreaks';
import { inspectMusicXmlPedal, removeMusicXmlPedal } from '../../../app/frontend/music/editor/pedal';
import { setMusicXmlMeasureRepeat } from '../../../app/frontend/music/editor/measureRepeat';
import { readChord, inspectMusicXmlLyrics } from '../../../app/frontend/music/editor/text';
import { readDocument } from '../../../app/frontend/music/editor/xml';
import { rich } from './support';

const score = (source: string) => readMusicXml(source, 'imported.musicxml').score;
const position = { measure: 0, beat: 1, voice: 1 };

describe('imported marking boundaries', () => {
  it('defaults a barline without a location to the right and preserves its ending when clearing its style', () => {
    const source = '<score-partwise><part id="P1"><measure number="1"><barline><bar-style>light-light</bar-style><ending number="1" type="stop"/></barline></measure><measure number="2"/></part></score-partwise>';
    expect(inspectMusicXmlBarline(source, 0)).toBe('double');
    const cleared = setMusicXmlBarlines(source, [0], 'regular');
    expect(cleared).toContain('<ending number="1" type="stop"/>');
    expect(cleared).not.toContain('bar-style');
    expect(inspectMusicXmlBarline(cleared, 0)).toBe('regular');
    expect(() => setMusicXmlBarlines('<score-partwise><part><measure/></part></score-partwise>', [0], 'regular')).toThrow('final measure');
  });

  it('removing an absent system break leaves the existing measure intact', () => {
    const source = '<score-partwise><part><measure number="1"><attributes><divisions>960</divisions></attributes></measure></part></score-partwise>';
    expect(setMusicXmlSystemBreak(source, 0, false)).toBe(source);
  });

  it('clearing an imported measure repeat retains unrelated attributes', () => {
    const source = '<score-partwise><part><measure number="1"/><measure number="2"><attributes><divisions>960</divisions><measure-style><measure-repeat type="start">1</measure-repeat></measure-style></attributes></measure></part></score-partwise>';
    const cleared = setMusicXmlMeasureRepeat(source, [1], false);
    expect(cleared).toContain('<attributes><divisions>960</divisions></attributes>');
    expect(cleared).not.toContain('measure-style');
  });

  it('ignores isolated pedal stops and continuation markers and can remove an unclosed start', () => {
    const direction = (type: string) => `<direction><direction-type><pedal type="${type}"/></direction-type><staff>2</staff></direction>`;
    const beforeNotes = rich.replace('<note>', `${direction('stop')}${direction('change')}<note>`);
    expect(inspectMusicXmlPedal(beforeNotes, score(beforeNotes), position)).toBe(false);
    const open = rich.replace('<note>', `${direction('start')}<note>`);
    expect(inspectMusicXmlPedal(open, score(open), position)).toBe(true);
    const removed = removeMusicXmlPedal(open, score(open), position);
    expect(removed).not.toContain('<pedal');
    expect(inspectMusicXmlPedal(removed, score(removed), position)).toBe(false);
  });

  it('keeps unnamed unfamiliar harmonies readable without inventing a chord spelling', () => {
    const document = readDocument('<score-partwise><part><measure><harmony/></measure></part></score-partwise>');
    expect(readChord(document.getElementsByTagName('harmony')[0])).toEqual({
      text: 'Unnamed chord',
      reason: 'The imported chord “unnamed” uses a spelling or quality this dialog cannot rewrite faithfully; it is kept until you replace it.',
    });
  });

  it('defaults absent and unknown syllabic settings to single while protecting the unknown setting', () => {
    const missing = rich.replaceAll('<syllabic>single</syllabic><text>Low</text>', '<text>Low</text>');
    expect(inspectMusicXmlLyrics(missing, score(missing), position)).toEqual([{ verse: 1, text: 'Low', syllabic: 'single' }]);
    const unknown = rich.replaceAll('<syllabic>single</syllabic><text>Low</text>', '<syllabic>unknown</syllabic><text>Low</text>');
    expect(inspectMusicXmlLyrics(unknown, score(unknown), position)[0]).toMatchObject({ syllabic: 'single', reason: expect.any(String) });
  });
});
