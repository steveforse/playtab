import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlGlissando, addMusicXmlGraceSlur, removeMusicXmlGraceSlur, addMusicXmlOttava, addMusicXmlSlur, inspectMusicXmlSpanners, removeMusicXmlGlissando, removeMusicXmlOttava,
  removeMusicXmlSlur } from '../../../app/frontend/music/musicxml-editor';
import './support';
import { rich } from './support';

const score = (source = rich) => readMusicXml(source, 'rich.musicxml').score;
const d3 = { measure: 0, beat: 1, voice: 1 };
const e3 = { measure: 0, beat: 2, voice: 1 };
const fsharp = { measure: 0, beat: 3, voice: 1 };
const tied = { measure: 0, beat: 4, voice: 1 };
const nextBar = { measure: 1, beat: 0, voice: 1 };
const lastE = { measure: 1, beat: 1, voice: 1 };

const count = (source: string, name: string, type?: string) => Array.from(new DOMParser().parseFromString(source, 'application/xml').getElementsByTagName(name))
  .filter(item => !type || item.getAttribute('type') === type).length;

const tabNotes = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats)).filter(beat => beat.notes.length && !beat.graceType);

describe('slurs', () => {
  it('slurs a note to the next note on both staves, and alphaTab draws it', () => {
    const source = addMusicXmlSlur(rich, score(), d3, null);
    expect(count(source, 'slur', 'start')).toBe(2);
    expect(count(source, 'slur', 'stop')).toBe(2);
    const beats = tabNotes(source);
    expect(beats[0].notes[0].slurDestination).toBe(beats[1].notes[0]);
    expect(inspectMusicXmlSpanners(source, score(source), d3).slur).toBe(true);
    expect(inspectMusicXmlSpanners(source, score(source), e3).slur).toBe(true);
    expect(inspectMusicXmlSpanners(source, score(source), fsharp).slur).toBe(false);
  });

  it('slurs a range, skipping a rest at either end, and across a barline', () => {
    const range = addMusicXmlSlur(rich, score(), d3, fsharp);
    expect(inspectMusicXmlSpanners(range, score(range), e3).slur).toBe(true);
    expect(inspectMusicXmlSpanners(range, score(range), tied).slur).toBe(false);
    const across = addMusicXmlSlur(rich, score(), tied, null);
    expect(inspectMusicXmlSpanners(across, score(across), nextBar).slur).toBe(true);
    expect(() => addMusicXmlSlur(rich, score(), lastE, null)).toThrow('no later note');
    expect(() => addMusicXmlSlur(rich, score(), d3, d3)).toThrow('needs two notes');
  });

  it('numbers overlapping slurs apart and removes the innermost one', () => {
    let source = addMusicXmlSlur(rich, score(), d3, fsharp);
    source = addMusicXmlSlur(source, score(source), e3, tied);
    const numbers = Array.from(new DOMParser().parseFromString(source, 'application/xml').getElementsByTagName('slur')).map(item => item.getAttribute('number'));
    expect([...new Set(numbers)].sort()).toEqual(['1', '2']);
    const removed = removeMusicXmlSlur(source, score(source), tied);
    expect(inspectMusicXmlSpanners(removed, score(removed), tied).slur).toBe(false);
    expect(inspectMusicXmlSpanners(removed, score(removed), e3).slur).toBe(true);
    expect(count(removed, 'slur', 'start')).toBe(2);
    expect(() => removeMusicXmlSlur(rich, score(), d3)).toThrow('not under a slur');
    const bare = removeMusicXmlSlur(addMusicXmlSlur(rich, score(), d3, null), score(addMusicXmlSlur(rich, score(), d3, null)), d3);
    expect(count(bare, 'slur')).toBe(0);
    // The tab string and fret stay.
    expect(bare).toContain('<string>4</string><fret>0</fret>');
  });
});

describe('glissandi', () => {
  it('runs a glissando to the next note and removes it from either end', () => {
    const source = addMusicXmlGlissando(rich, score(), e3);
    expect(count(source, 'glissando', 'start')).toBe(2);
    const beats = tabNotes(source);
    expect(beats[1].notes[0].slideTarget).toBe(beats[2].notes[0]);
    expect(inspectMusicXmlSpanners(source, score(source), e3).glissando).toBe(true);
    expect(() => addMusicXmlGlissando(source, score(source), e3)).toThrow('already runs here');
    const removed = removeMusicXmlGlissando(source, score(source), fsharp);
    expect(count(removed, 'glissando')).toBe(0);
    expect(() => removeMusicXmlGlissando(removed, score(removed), e3)).toThrow('not under a glissando');
  });
});

describe('octave lines', () => {
  it('draws an 8va over a range in both staves and removes it', () => {
    const source = addMusicXmlOttava(rich, score(), d3, fsharp, '8va');
    expect(count(source, 'octave-shift')).toBe(4);
    expect(inspectMusicXmlSpanners(source, score(source), e3).ottava).toBe('8va');
    expect(inspectMusicXmlSpanners(source, score(source), tied).ottava).toBeNull();
    expect(tabNotes(source)[1].ottava).toBe(model.Ottavia._8va);
    expect(() => addMusicXmlOttava(source, score(source), e3, tied, '15ma')).toThrow('already covers');
    const removed = removeMusicXmlOttava(source, score(source), e3);
    expect(count(removed, 'octave-shift')).toBe(0);
    expect(() => removeMusicXmlOttava(removed, score(removed), e3)).toThrow('not under an octave line');
  });

  it('draws 8vb, 15ma and 15mb', () => {
    for (const [kind, value] of [['8vb', model.Ottavia._8vb], ['15ma', model.Ottavia._15ma], ['15mb', model.Ottavia._15mb]] as const) {
      const source = addMusicXmlOttava(rich, score(), d3, e3, kind);
      expect(tabNotes(source)[0].ottava).toBe(value);
      expect(inspectMusicXmlSpanners(source, score(source), d3).ottava).toBe(kind);
    }
    expect(() => addMusicXmlOttava(rich, score(), d3, e3, '9va' as '8va')).toThrow('Choose 8va');
  });

  it('slurs a grace note to the note it leads to, in every staff lane, and takes it out', () => {
    const grace = { measure: 0, beat: 0, voice: 1 };
    expect(inspectMusicXmlSpanners(rich, score(), grace)).toEqual({ slur: false, glissando: false, ottava: null });
    const slurred = addMusicXmlGraceSlur(rich, score(), grace);
    expect(count(slurred, 'slur', 'start')).toBe(count(rich, 'slur', 'start') + 2);
    expect(count(slurred, 'slur', 'stop')).toBe(count(rich, 'slur', 'stop') + 2);
    expect(inspectMusicXmlSpanners(slurred, score(slurred), grace).slur).toBe(true);
    expect(score(slurred).tracks[0].staves[0].bars[0].voices[1].beats[0].notes.some(note => note.isSlurOrigin)).toBe(true);
    expect(() => addMusicXmlGraceSlur(slurred, score(slurred), grace)).toThrow('already has a slur');
    const clear = removeMusicXmlGraceSlur(slurred, score(slurred), grace);
    expect(count(clear, 'slur')).toBe(count(rich, 'slur'));
    expect(inspectMusicXmlSpanners(clear, score(clear), grace).slur).toBe(false);
    expect(() => removeMusicXmlGraceSlur(rich, score(), grace)).toThrow('has no slur');
    expect(() => addMusicXmlGraceSlur(rich, score(), d3)).toThrow('Select a grace note');
    // A glissando goes the same way, and is its own mark.
    const slid = addMusicXmlGraceSlur(rich, score(), grace, 'glissando');
    expect(inspectMusicXmlSpanners(slid, score(slid), grace)).toEqual({ slur: false, glissando: true, ottava: null });
    expect(count(slid, 'glissando', 'start')).toBe(count(rich, 'glissando', 'start') + 2);
    expect(count(removeMusicXmlGraceSlur(slid, score(slid), grace, 'glissando'), 'glissando')).toBe(count(rich, 'glissando'));
    expect(() => removeMusicXmlGraceSlur(slid, score(slid), grace)).toThrow('has no slur');
  });
});
