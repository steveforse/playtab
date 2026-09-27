import { describe, expect, it } from 'vitest';
import { createBlankMusicXml, OPEN_G_TUNING, promoteNativeScore, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote } from '../../../app/frontend/music/musicxml-editor';
import { normalizeScore, pitch, demo, type Score } from '../../../app/frontend/music/score';
import { parseAscii } from '../../../app/frontend/music/ascii';
import { toAlphaTab } from '../../../app/frontend/music/alphatab';
import './support';

// A fretted 5th-string note is written at its neck fret, as printed banjo
// tab and TablEdit show it: 2 frets above the 5th string's nut (A4) is 7.
describe('5th-string neck frets', () => {
  const blank = createBlankMusicXml({ title: 'Fifth', tempo: 96, numerator: 4, denominator: 4, measures: 1, tuning: OPEN_G_TUNING });
  const fifthNote = (source: string) => readMusicXml(source, 'fifth.musicxml').score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes
    .find(note => note.string === 1)!;

  it('writes and plays a neck fret on the 5th string', () => {
    const score = readMusicXml(blank, 'fifth.musicxml').score;
    const added = addMusicXmlNote(blank, score, { measure: 0, beat: 0, voice: 0, string: 5, fret: 7 });
    expect(added).toMatch(/<step>A<\/step><octave>4<\/octave>/);
    const note = fifthNote(added);
    expect(note.fret).toBe(7);
    expect(note.realValue).toBe(69);
    expect(() => addMusicXmlNote(blank, score, { measure: 0, beat: 0, voice: 0, string: 5, fret: 3 }))
      .toThrow('The 5th string starts at the 5th fret');
    const open = addMusicXmlNote(blank, score, { measure: 0, beat: 0, voice: 0, string: 5, fret: 0 });
    expect(fifthNote(open).realValue).toBe(67);
  });

  it('keeps capo-relative 5th-string frets under a capo', () => {
    const capoed = blank.replace('<staff-lines>5</staff-lines>', '<staff-lines>5</staff-lines><capo>2</capo>');
    const score = readMusicXml(capoed, 'fifth.musicxml').score;
    const added = addMusicXmlNote(capoed, score, { measure: 0, beat: 0, voice: 0, string: 5, fret: 2 });
    expect(fifthNote(added).realValue).toBe(67 + 2 + 2);
  });

  it('converts older native scores and text tabs to neck frets', () => {
    const old: Score = { ...demo, fretConvention: 'relative-to-string-nut', measures: [{ beats: Array.from({ length: 4 }, () => ({ duration: 4 as const, notes: [{ string: 5, fret: 2 }] })) }] };
    const converted = normalizeScore(old);
    expect(converted.fretConvention).toBe('fifth-string-neck');
    expect(converted.measures[0].beats[0].notes[0].fret).toBe(7);
    expect(pitch(converted.measures[0].beats[0].notes[0], converted)).toBe(69);
    expect(normalizeScore(converted)).toBe(converted);
    expect(promoteNativeScore(old)).toMatch(/<pitch><step>A<\/step><octave>4<\/octave><\/pitch>.*?<fret>7<\/fret>/);
    const staffNote = toAlphaTab(old).tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0];
    expect([staffNote.fret, staffNote.realValue]).toEqual([7, 69]);

    const tab = ['D|---0-0-0-|', 'B|---------|', 'G|---------|', 'D|---------|', 'g|-7-------|'].join('\n');
    const parsed = parseAscii(tab, 'Text', 4).score;
    const typed = parsed.measures[0].beats[0].notes[0];
    expect([typed.string, typed.fret, pitch(typed, parsed)]).toEqual([5, 7, 69]);
    expect(() => parseAscii(tab.replace('g|-7-', 'g|-3-'), 'Text', 4)).toThrow('The 5th string starts at the 5th fret');
  });
});
