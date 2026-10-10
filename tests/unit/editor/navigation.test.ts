import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlNavigation, setMusicXmlNavigation, type NavigationMark } from '../../../app/frontend/music/musicxml-editor';
import { jumpsEnd } from '../../../app/frontend/music/editor/navigation';
import './support';
import { rich } from './support';

const directions = (source: string, bar: number) => [...(readMusicXml(source, 'rich.musicxml').score.masterBars[bar].directions ?? [])];
const { Direction } = model;

describe('navigation marks', () => {
  it('puts a segno and a coda at the start of a measure, drawn by alphaTab', () => {
    let source = setMusicXmlNavigation(rich, 0, 'segno', true);
    source = setMusicXmlNavigation(source, 1, 'coda', true);
    expect(inspectMusicXmlNavigation(source, 0)).toEqual(['segno']);
    expect(inspectMusicXmlNavigation(source, 1)).toEqual(['coda']);
    expect(directions(source, 0)).toEqual([Direction.TargetSegno]);
    expect(directions(source, 1)).toEqual([Direction.TargetCoda]);
    // The sign comes before the measure's notes.
    expect(source).toMatch(/<direction placement="above"><direction-type><segno\/><\/direction-type><sound segno="segno"\/><\/direction>/);
  });

  it('puts a jump at the end of a measure, read as al Fine or al Coda when the score has one', () => {
    let source = setMusicXmlNavigation(rich, 0, 'fine', true);
    source = setMusicXmlNavigation(source, 1, 'dacapo', true);
    expect(directions(source, 0)).toEqual([Direction.TargetFine]);
    expect(directions(source, 1)).toEqual([Direction.JumpDaCapoAlFine]);
    expect(source).toMatch(/<sound dacapo="yes"\/>(<barline[^>]*location="right")?/);
    let coda = setMusicXmlNavigation(rich, 0, 'to-coda', true);
    coda = setMusicXmlNavigation(coda, 1, 'dalsegno', true);
    expect(directions(coda, 0)).toEqual([Direction.JumpDaCoda]);
    expect(directions(coda, 1)).toEqual([Direction.JumpDalSegnoAlCoda]);
    // With neither a Fine nor a To Coda, the jump is a plain D.C.
    expect(directions(setMusicXmlNavigation(rich, 1, 'dacapo', true), 1)).toEqual([Direction.JumpDaCapo]);
  });

  it('takes a mark off again, and leaves a measure as it was when a mark is already as asked', () => {
    const marked = setMusicXmlNavigation(setMusicXmlNavigation(rich, 0, 'segno', true), 0, 'fine', true);
    expect(inspectMusicXmlNavigation(marked, 0)).toEqual(['segno', 'fine']);
    const cleared = setMusicXmlNavigation(setMusicXmlNavigation(marked, 0, 'segno', false), 0, 'fine', false);
    expect(inspectMusicXmlNavigation(cleared, 0)).toEqual([]);
    expect(setMusicXmlNavigation(cleared, 0, 'segno', false)).toBe(cleared);
    expect(setMusicXmlNavigation(marked, 0, 'fine', true)).toBe(marked);
    expect(directions(cleared, 0)).toEqual([]);
  });

  it('keeps the other attributes of a measure sound', () => {
    const withTempo = rich.replace('<measure number="2">', '<measure number="2"><sound tempo="90" dacapo="yes"/>');
    expect(inspectMusicXmlNavigation(withTempo, 1)).toEqual(['dacapo']);
    const cleared = setMusicXmlNavigation(withTempo, 1, 'dacapo', false);
    expect(cleared).toContain('<sound tempo="90"/>');
    expect(inspectMusicXmlNavigation(cleared, 1)).toEqual([]);
  });

  it('refuses a mark that would send playback round in circles, which would freeze the audio', () => {
    // A Coda before the D.C. that leads to it: after the jump to the coda, the D.C. is met again.
    let source = setMusicXmlNavigation(rich, 0, 'coda', true);
    source = setMusicXmlNavigation(source, 1, 'to-coda', true);
    expect(() => setMusicXmlNavigation(source, 1, 'dacapo', true)).toThrow('round in circles');
    expect(() => setMusicXmlNavigation(source, 1, 'dalsegno', true)).not.toThrow();
    // A D.S. whose Coda is in its own measure loops the same way.
    const loop = setMusicXmlNavigation(setMusicXmlNavigation(rich, 0, 'segno', true), 1, 'to-coda', true);
    expect(() => setMusicXmlNavigation(setMusicXmlNavigation(loop, 1, 'coda', true), 1, 'dalsegno', true)).toThrow('round in circles');
    // Taking marks off is always allowed.
    expect(inspectMusicXmlNavigation(setMusicXmlNavigation(source, 0, 'coda', false), 0)).toEqual([]);
  });

  it('plays the jumps as alphaTab does', () => {
    const marks = (...sets: NavigationMark[][]) => sets.map(set => new Set(set));
    expect(jumpsEnd(marks([], []))).toBe(true);
    expect(jumpsEnd(marks([], ['dacapo']))).toBe(true);
    expect(jumpsEnd(marks(['fine'], ['dacapo']))).toBe(true);
    // To Coda, then the Coda after the D.C.: the usual layout.
    expect(jumpsEnd(marks([], ['to-coda', 'dacapo'], ['coda']))).toBe(true);
    expect(jumpsEnd(marks(['segno'], ['dalsegno', 'to-coda'], ['coda']))).toBe(true);
    // A D.S. with no segno is not taken; a D.C. al Coda with no coda goes on.
    expect(jumpsEnd(marks([], ['dalsegno']))).toBe(true);
    expect(jumpsEnd(marks([], ['to-coda', 'dacapo']))).toBe(true);
    expect(jumpsEnd(marks(['coda'], ['to-coda', 'dacapo']))).toBe(false);
    expect(jumpsEnd(marks(['segno'], ['coda', 'to-coda', 'dalsegno']))).toBe(false);
  });

  it('refuses a mark it does not know and a measure that is not there', () => {
    expect(() => setMusicXmlNavigation(rich, 0, 'da-capo' as 'fine', true)).toThrow('Choose segno');
    expect(() => setMusicXmlNavigation(rich, 5, 'fine', true)).toThrow('cannot be found');
    expect(() => inspectMusicXmlNavigation(rich, 5)).toThrow('cannot be found');
  });
});
