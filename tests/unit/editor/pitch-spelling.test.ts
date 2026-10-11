import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlSpelling, setMusicXmlCourtesy, setMusicXmlSpelling, spellPitch, transposeMusicXmlBeats } from '../../../app/frontend/music/musicxml-editor';
import './support';
import { rich } from './support';

const score = (source = rich) => readMusicXml(source, 'rich.musicxml').score;
const d3 = { measure: 0, beat: 1, voice: 1 };
const fsharp = { measure: 0, beat: 3, voice: 1 };
const tied = { measure: 0, beat: 4, voice: 1 };
const nextBar = { measure: 1, beat: 0, voice: 1 };

const tabBeats = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats)).filter(beat => beat.notes.length && !beat.graceType);
const notesNamed = (source: string, tag: string) => Array.from(new DOMParser().parseFromString(source, 'application/xml').getElementsByTagName(tag)).map(item => item.textContent);

describe('spelling a pitch', () => {
  it('finds the letter and octave that take an accidental', () => {
    expect(spellPitch(54, 'flat')).toEqual({ step: 'G', alter: -1, octave: 3 });
    expect(spellPitch(60, 'sharp')).toEqual({ step: 'B', alter: 1, octave: 3 });
    expect(spellPitch(59, 'flat')).toEqual({ step: 'C', alter: -1, octave: 4 });
    expect(spellPitch(62, 'double-sharp')).toEqual({ step: 'C', alter: 2, octave: 4 });
    expect(spellPitch(50, 'double-flat')).toEqual({ step: 'E', alter: -2, octave: 3 });
    expect(spellPitch(62, 'natural')).toEqual({ step: 'D', alter: 0, octave: 4 });
    expect(spellPitch(61, 'natural')).toBeNull();
    expect(spellPitch(49, 'double-flat')).toBeNull();
    expect(spellPitch(61, 'auto')).toEqual({ step: 'C', alter: 1, octave: 4 });
  });
});

describe('spelling a beat', () => {
  it('reports what a beat shows and what it can show', () => {
    const sharp = inspectMusicXmlSpelling(rich, score(), fsharp);
    expect(sharp.spelling).toBe('auto');
    expect(sharp.available).toEqual(['auto', 'sharp', 'flat', 'double-sharp']);
    expect(inspectMusicXmlSpelling(rich, score(), d3).available).toEqual(['auto', 'natural', 'double-sharp', 'double-flat']);
  });

  it('spells an F♯ as G♭ in both staves, and alphaTab draws the flat', () => {
    const source = setMusicXmlSpelling(rich, score(), [fsharp], 'flat');
    expect(notesNamed(source, 'accidental')).toEqual(['flat', 'flat']);
    expect(inspectMusicXmlSpelling(source, score(source), fsharp).spelling).toBe('flat');
    const beat = tabBeats(source)[2];
    expect(beat.notes[0].accidentalMode).toBe(model.NoteAccidentalMode.ForceFlat);
    expect(beat.notes[0].realValue).toBe(54);
    // The tab string and fret stay.
    expect(source).toContain('<string>4</string><fret>4</fret>');
  });

  it('spells a note tied across a barline the same way, and clears it again', () => {
    const source = setMusicXmlSpelling(rich, score(), [tied], 'flat');
    expect(inspectMusicXmlSpelling(source, score(source), nextBar).spelling).toBe('flat');
    expect(notesNamed(source, 'accidental')).toHaveLength(4);
    const cleared = setMusicXmlSpelling(source, score(source), [tied], 'auto');
    expect(notesNamed(cleared, 'accidental')).toEqual([]);
    expect(inspectMusicXmlSpelling(cleared, score(cleared), nextBar).spelling).toBe('auto');
  });

  it('puts a natural sign on a white key and refuses one on a black key', () => {
    const source = setMusicXmlSpelling(rich, score(), [d3], 'natural');
    expect(tabBeats(source)[0].notes[0].accidentalMode).toBe(model.NoteAccidentalMode.ForceNatural);
    expect(() => setMusicXmlSpelling(rich, score(), [fsharp], 'natural')).toThrow('cannot be spelled that way');
    expect(() => setMusicXmlSpelling(rich, score(), [d3], 'loud' as 'flat')).toThrow('Choose automatic');
  });
});

describe('moving notes by semitones', () => {
  const e3 = { measure: 0, beat: 2, voice: 1 };

  it('raises notes along their strings in both staves, a hammer-on and a slide together', () => {
    const source = transposeMusicXmlBeats(rich, score(), [d3, e3, fsharp], 2);
    const beats = tabBeats(source);
    expect(beats.slice(0, 3).map(beat => beat.notes[0].fret)).toEqual([2, 4, 6]);
    expect(beats.slice(0, 3).map(beat => beat.notes[0].realValue)).toEqual([52, 54, 56]);
    // Both staves moved: the notation staff's D3 is now E3.
    const xml = new DOMParser().parseFromString(source, 'application/xml');
    const staffSteps = (staff: string) => Array.from(xml.getElementsByTagName('note')).filter(note => note.getElementsByTagName('staff')[0]?.textContent === staff && !note.getElementsByTagName('grace').length)
      .slice(0, 3).map(note => note.getElementsByTagName('step')[0]?.textContent);
    expect(staffSteps('1')).toEqual(['E', 'F', 'G']);
    expect(staffSteps('2')).toEqual(['E', 'F', 'G']);
  });

  it('keeps both ends of a hammer-on, pull-off or slide together', () => {
    expect(() => transposeMusicXmlBeats(rich, score(), [d3], 2)).toThrow('joined to another by a hammer-on');
  });

  it('moves a tied note with the notes it is tied to', () => {
    const source = transposeMusicXmlBeats(rich, score(), [tied], 1);
    const beats = tabBeats(source);
    expect(beats[3].notes[0].realValue).toBe(55);
    expect(beats[4].notes[0].realValue).toBe(55);
  });

  it('clears a forced accidental, and refuses to leave the neck', () => {
    const flat = setMusicXmlSpelling(rich, score(), [tied], 'flat');
    const moved = transposeMusicXmlBeats(flat, score(flat), [tied], 1);
    expect(notesNamed(moved, 'accidental')).toEqual([]);
    expect(() => transposeMusicXmlBeats(rich, score(), [tied], -5)).toThrow('off the neck');
    expect(() => transposeMusicXmlBeats(rich, score(), [tied], 0)).toThrow('Move by 1 to 24');
    expect(() => transposeMusicXmlBeats(rich, score(), [tied], 12)).not.toThrow();
  });

  it('spells a grace note on its own', () => {
    const grace = { measure: 0, beat: 0, voice: 1 };
    const info = inspectMusicXmlSpelling(rich, score(), grace);
    expect(info.available.length).toBeGreaterThan(1);
    const flat = info.available.find(option => option !== 'auto' && option !== info.spelling)!;
    const source = setMusicXmlSpelling(rich, score(), [grace], flat);
    expect(inspectMusicXmlSpelling(source, score(source), grace).spelling).toBe(flat);
    // The ordinary beats keep their own spelling.
    expect(inspectMusicXmlSpelling(source, score(source), fsharp).spelling).toBe(inspectMusicXmlSpelling(rich, score(), fsharp).spelling);
  });
});

describe('courtesy accidentals', () => {
  const noteWith = (source: string, tag: string) => Array.from(new DOMParser().parseFromString(source, 'application/xml').getElementsByTagName(tag));

  it('puts the written accidental in parentheses in both staves, and alphaTab keeps the flag', () => {
    const sharp = setMusicXmlSpelling(rich, score(), [d3], 'natural');
    expect(inspectMusicXmlSpelling(sharp, score(sharp), d3).courtesy).toBe(false);
    const paren = setMusicXmlCourtesy(sharp, score(sharp), [d3], true);
    expect(noteWith(paren, 'accidental').map(item => item.getAttribute('parentheses'))).toEqual(['yes', 'yes']);
    expect(inspectMusicXmlSpelling(paren, score(paren), d3).courtesy).toBe(true);
    // The patched importer reads the attribute (upstream ignores it).
    const flagged = tabBeats(paren).flatMap(beat => beat.notes).filter(note => (note as unknown as { playtabAccidentalParens?: boolean }).playtabAccidentalParens);
    expect(flagged).toHaveLength(1);
    const plain = setMusicXmlCourtesy(paren, score(paren), [d3], false);
    expect(noteWith(plain, 'accidental').map(item => item.getAttribute('parentheses'))).toEqual([null, null]);
    expect(inspectMusicXmlSpelling(plain, score(plain), d3).courtesy).toBe(false);
  });

  it('asks for a written accidental first', () => {
    expect(inspectMusicXmlSpelling(rich, score(), d3).courtesy).toBeNull();
    expect(() => setMusicXmlCourtesy(rich, score(), [d3], true)).toThrow('Spell the note');
  });
});
