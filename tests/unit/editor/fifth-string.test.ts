import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, promoteNativeScore, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote, applyMusicXmlScoreSettings, inspectMusicXmlScoreSettings } from '../../../app/frontend/music/musicxml-editor';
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

  // A notation staff paired with the tablature must agree with the 5th
  // string's neck frets before the duplicate staff is dropped.
  it('opens a paired notation and tablature score with a fretted 5th string', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8')
      .replace('<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>\n    <note><rest/>',
        '<note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>\n    <note><rest/>')
      .replace('<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice><type>quarter</type><staff>2</staff><notations><technical><string>3</string><fret>0</fret></technical></notations></note>\n    <note><rest/>',
        '<note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration><voice>2</voice><type>quarter</type><staff>2</staff><notations><technical><string>5</string><fret>7</fret></technical></notations></note>\n    <note><rest/>');
    expect(paired).toContain('<fret>7</fret>');
    const beats = readMusicXml(paired, 'paired.musicxml').score.tracks[0].staves[0].bars[0].voices.flatMap(voice => voice.beats);
    const fifth = beats.flatMap(beat => beat.notes).find(note => note.string === 1)!;
    expect([fifth.fret, fifth.realValue]).toEqual([7, 69]);
  });

  it('keeps capo-relative 5th-string frets under a capo', () => {
    const capoed = blank.replace('<staff-lines>5</staff-lines>', '<staff-lines>5</staff-lines><capo>2</capo>');
    const score = readMusicXml(capoed, 'fifth.musicxml').score;
    const added = addMusicXmlNote(capoed, score, { measure: 0, beat: 0, voice: 0, string: 5, fret: 2 });
    expect(fifthNote(added).realValue).toBe(67 + 2 + 2);
  });

  // TablEdit shows a 5th-string fret it keeps below the 5th-string capo at
  // its neck fret; the importer marks it, and it plays from the neck.
  it('plays a marked 5th-string neck fret below the capo from the neck', () => {
    const capoed = blank.replace('<staff-lines>5</staff-lines>', '<staff-lines>5</staff-lines><capo>3</capo>');
    const plain = addMusicXmlNote(capoed, readMusicXml(capoed, 'fifth.musicxml').score, { measure: 0, beat: 0, voice: 0, string: 5, fret: 7 });
    const marked = plain.replace('<fret>7</fret>', '<fret>7</fret><other-technical>TEF below fifth capo 2</other-technical>');
    expect(marked).toContain('TEF below fifth capo 2');
    expect(fifthNote(marked).fret).toBe(7);
    expect(fifthNote(marked).realValue).toBe(fifthNote(plain).realValue - 5);
  });

  // A long-neck banjo is three frets longer: its 5th string starts at fret 8,
  // so the note 2 frets above the open string (A4) is written at fret 10.
  describe('a long-neck banjo, whose 5th string starts at fret 8', () => {
    const settings = { title: 'Fifth', tempo: 96, tuning: [62, 59, 55, 50, 67], mode: 'frets' as const };
    const scoreOf = (source: string) => readMusicXml(source, 'fifth.musicxml').score;
    const setNut = (source: string, fifthNut: number) => applyMusicXmlScoreSettings(source, scoreOf(source), { ...settings, fifthNut }).source;
    const standardNote = addMusicXmlNote(blank, scoreOf(blank), { measure: 0, beat: 0, voice: 0, string: 5, fret: 7 });
    const longNeckBlank = setNut(blank, 8);

    it('is a score setting, written only when it is not the standard 5', () => {
      expect(inspectMusicXmlScoreSettings(blank, scoreOf(blank)).fifthNut).toBe(5);
      expect(longNeckBlank).toContain('name="playtab-fifth-string-nut">8<');
      expect(inspectMusicXmlScoreSettings(longNeckBlank, scoreOf(longNeckBlank)).fifthNut).toBe(8);
      expect(setNut(longNeckBlank, 5)).not.toContain('playtab-fifth-string-nut');
      expect(() => setNut(blank, 7)).toThrow('fret 5, or at fret 8');
    });

    it('moves the 5th string\'s frets when the start moves, so every pitch stays', () => {
      const longNeck = setNut(standardNote, 8);
      expect([fifthNote(longNeck).fret, fifthNote(longNeck).realValue]).toEqual([10, 69]);
      const back = setNut(longNeck, 5);
      expect([fifthNote(back).fret, fifthNote(back).realValue]).toEqual([7, 69]);
      expect(back).not.toContain('playtab-fifth-string-nut');
    });

    it('writes and plays frets from the 8th, and refuses the ones below it', () => {
      const added = addMusicXmlNote(longNeckBlank, scoreOf(longNeckBlank), { measure: 0, beat: 0, voice: 0, string: 5, fret: 10 });
      expect(added).toMatch(/<step>A<\/step><octave>4<\/octave>/);
      expect([fifthNote(added).fret, fifthNote(added).realValue]).toEqual([10, 69]);
      expect(() => addMusicXmlNote(longNeckBlank, scoreOf(longNeckBlank), { measure: 0, beat: 0, voice: 0, string: 5, fret: 7 }))
        .toThrow('The 5th string starts at the 8th fret');
      const open = addMusicXmlNote(longNeckBlank, scoreOf(longNeckBlank), { measure: 0, beat: 0, voice: 0, string: 5, fret: 0 });
      expect(fifthNote(open).realValue).toBe(67);
    });

    it('pairs a capo with a 5th-string spike eight frets above it', () => {
      const capoed = applyMusicXmlScoreSettings(longNeckBlank, scoreOf(longNeckBlank), { ...settings, fifthNut: 8, capo: 2 }).source;
      expect(inspectMusicXmlScoreSettings(capoed, scoreOf(capoed))).toMatchObject({ capo: 2, fifthCapo: 10, fifthNut: 8 });
    });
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
