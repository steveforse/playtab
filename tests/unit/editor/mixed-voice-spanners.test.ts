import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlOttava, addMusicXmlOttavaRange, addMusicXmlSlurRange, inspectMusicXmlSpanners, removeMusicXmlOttavaRange, removeMusicXmlSlur,
  removeMusicXmlSlurRange } from '../../../app/frontend/music/musicxml-editor';
import type { PlaybackEndpoints } from '../../../app/frontend/editor/audition';
import { passagePositionsAllVoices } from '../../../app/frontend/editor/passage';
import './support';

// Voice 1 has four quarter notes (D E F# F#); voice 2 has two half notes (G, then D).
const source = fs.readFileSync('tests/fixtures/editor-two-voice.musicxml', 'utf8');
const load = (xml: string) => readMusicXml(xml, 'two-voice.musicxml').score;
const score = load(source);

// A passage of whole beats in measure 1, with 1-based beat numbers as the App's passages have.
const passage = (startBeat: number, endBeat: number) => ({
  start: { measure: 1, beat: startBeat }, end: { measure: 1, beat: endBeat },
}) as unknown as PlaybackEndpoints;
const whole = passage(1, 4);
const twoBeats = passage(1, 2);

// Beats of the selection voice (voice 0) and of the second voice (voice 1), as the editor addresses them.
const first = { measure: 0, beat: 0, voice: 0 };
const second = { measure: 0, beat: 1, voice: 0 };
const third = { measure: 0, beat: 2, voice: 0 };
const fourth = { measure: 0, beat: 3, voice: 0 };
const other = { measure: 0, beat: 0, voice: 1 };
const otherSecond = { measure: 0, beat: 1, voice: 1 };

const count = (xml: string, name: string, type?: string) => Array.from(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName(name))
  .filter(item => !type || item.getAttribute('type') === type).length;
const slurred = (xml: string, beat: { measure: number; beat: number; voice: number }) => inspectMusicXmlSpanners(xml, load(xml), beat).slur;

describe('a slur over a range in two voices', () => {
  it('slurs each voice from its first note to its last, one pair per voice', () => {
    const out = addMusicXmlSlurRange(source, score, passagePositionsAllVoices(score, whole, 0));
    expect(count(out, 'slur', 'start')).toBe(2);
    expect(count(out, 'slur', 'stop')).toBe(2);
    // Voice 1: D to F-sharp. Voice 2: G to D, so its second note is under the slur too.
    expect(slurred(out, first)).toBe(true);
    expect(slurred(out, fourth)).toBe(true);
    expect(slurred(out, other)).toBe(true);
    expect(slurred(out, otherSecond)).toBe(true);
  });

  it('gives a voice with a single note in the range no slur', () => {
    // Voice 2 has its G in the range, and its D begins after the range ends.
    const out = addMusicXmlSlurRange(source, score, passagePositionsAllVoices(score, twoBeats, 0));
    expect(count(out, 'slur', 'start')).toBe(1);
    expect(slurred(out, first)).toBe(true);
    expect(slurred(out, second)).toBe(true);
    expect(slurred(out, other)).toBe(false);
  });

  it('refuses when no voice has two notes in the range', () => {
    expect(() => addMusicXmlSlurRange(source, score, [first])).toThrow('A slur needs two notes.');
  });

  it('takes out the slur under the anchor and the other voices’ slurs in the range, as one edit', () => {
    const added = addMusicXmlSlurRange(source, score, passagePositionsAllVoices(score, whole, 0));
    const addedScore = load(added);
    const removed = removeMusicXmlSlurRange(added, addedScore, first, passagePositionsAllVoices(addedScore, whole, 0));
    expect(count(removed, 'slur')).toBe(0);
    expect(slurred(removed, other)).toBe(false);
  });

  it('removes the same slurs from an anchor in the other voice', () => {
    const added = addMusicXmlSlurRange(source, score, passagePositionsAllVoices(score, whole, 0));
    const addedScore = load(added);
    const removed = removeMusicXmlSlurRange(added, addedScore, otherSecond, passagePositionsAllVoices(addedScore, whole, 0));
    expect(count(removed, 'slur')).toBe(0);
  });

  it('takes out only the anchor’s slur when the range is not given', () => {
    const added = addMusicXmlSlurRange(source, score, passagePositionsAllVoices(score, whole, 0));
    const addedScore = load(added);
    const removed = removeMusicXmlSlurRange(added, addedScore, first, []);
    expect(count(removed, 'slur', 'start')).toBe(1);
    expect(slurred(removed, other)).toBe(true);
    expect(removed).toBe(removeMusicXmlSlur(added, addedScore, first));
  });

  it('refuses to remove where no beat of the range is under a slur', () => {
    expect(() => removeMusicXmlSlurRange(source, score, first, passagePositionsAllVoices(score, whole, 0))).toThrow('This beat is not under a slur.');
  });
});

describe('an octave line over a range in two voices', () => {
  it('draws one line in each voice that has a note in the range', () => {
    const out = addMusicXmlOttavaRange(source, score, passagePositionsAllVoices(score, whole, 0), '8va');
    expect(count(out, 'octave-shift')).toBe(4);
    expect(inspectMusicXmlSpanners(out, load(out), first).ottava).toBe('8va');
    expect(inspectMusicXmlSpanners(out, load(out), other).ottava).toBe('8va');
    expect(inspectMusicXmlSpanners(out, load(out), fourth).ottava).toBe('8va');
  });

  it('gives a voice with one note in the range a line over that note alone', () => {
    const out = addMusicXmlOttavaRange(source, score, passagePositionsAllVoices(score, twoBeats, 0), '15mb');
    // Voice 1 runs from D to E; voice 2 has only its G, so its line is over that one note.
    expect(count(out, 'octave-shift')).toBe(4);
    expect(inspectMusicXmlSpanners(out, load(out), other).ottava).toBe('15mb');
    expect(inspectMusicXmlSpanners(out, load(out), otherSecond).ottava).toBeNull();
  });

  it('refuses a range with no note in it, an unknown kind, and removal where no beat is under a line', () => {
    expect(() => addMusicXmlOttavaRange(source, score, [], '8va')).toThrow('Select the notes the octave line covers.');
    expect(() => addMusicXmlOttavaRange(source, score, passagePositionsAllVoices(score, whole, 0), '9va' as '8va')).toThrow('Choose 8va');
    expect(() => removeMusicXmlOttavaRange(source, score, first, passagePositionsAllVoices(score, whole, 0))).toThrow('not under an octave line');
  });

  it('takes out the lines of every voice in the range', () => {
    const added = addMusicXmlOttavaRange(source, score, passagePositionsAllVoices(score, whole, 0), '8va');
    const addedScore = load(added);
    const removed = removeMusicXmlOttavaRange(added, addedScore, first, passagePositionsAllVoices(addedScore, whole, 0));
    expect(count(removed, 'octave-shift')).toBe(0);
  });

  it('leaves a single-voice range as it was: one line from its first to its last beat', () => {
    const single = addMusicXmlOttava(source, score, first, second, '8va');
    expect(count(single, 'octave-shift')).toBe(2);
    expect(inspectMusicXmlSpanners(single, load(single), first).ottava).toBe('8va');
  });
});

describe('a range with rests in it', () => {
  // Voice 2's second half note made a rest: the rest is passed over, and the voice keeps one note, too few to slur.
  const withRest = source.replace(/<note><pitch><step>D<\/step><octave>3<\/octave><\/pitch><duration>2<\/duration>.*?<\/note>/,
    '<note><rest/><duration>2</duration><voice>2</voice><type>half</type><staff>1</staff></note>');
  it('slurs only the voice with two notes in the range', () => {
    expect(withRest).not.toBe(source);
    const restScore = load(withRest);
    const out = addMusicXmlSlurRange(withRest, restScore, passagePositionsAllVoices(restScore, whole, 0));
    expect(count(out, 'slur', 'start')).toBe(1);
    expect(slurred(out, first)).toBe(true);
    expect(slurred(out, other)).toBe(false);
  });
});
