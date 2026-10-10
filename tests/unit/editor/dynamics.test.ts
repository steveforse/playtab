import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlHairpin, inspectMusicXmlDynamics, removeMusicXmlHairpin, setMusicXmlDynamic } from '../../../app/frontend/music/musicxml-editor';
import './support';
import { rich } from './support';

const score = (source = rich) => readMusicXml(source, 'rich.musicxml').score;
const d3 = { measure: 0, beat: 1, voice: 1 };
const e3 = { measure: 0, beat: 2, voice: 1 };
const fsharp = { measure: 0, beat: 3, voice: 1 };
const tied = { measure: 0, beat: 4, voice: 1 };

const directionsOf = (source: string, elementName: string) => {
  const xml = new DOMParser().parseFromString(source, 'application/xml');
  return Array.from(xml.getElementsByTagName(elementName)).map(element => {
    let direction = element.parentNode as unknown as Element;
    while (direction && direction.localName !== 'direction') direction = direction.parentNode as unknown as Element;
    return direction.getElementsByTagName('staff')[0].textContent;
  });
};

const tabBeats = (source: string) => score(source).tracks[0].staves[0].bars[0].voices.flatMap(voice => voice.beats).filter(beat => beat.notes.length && !beat.graceType);

describe('dynamics', () => {
  it('writes a dynamic at a beat in both staves, and alphaTab applies it from there', () => {
    expect(inspectMusicXmlDynamics(rich, score(), d3)).toEqual({ dynamic: null, hairpin: null });
    const marked = setMusicXmlDynamic(rich, score(), e3, 'pp');
    expect(directionsOf(marked, 'pp')).toEqual(['1', '2']);
    expect(inspectMusicXmlDynamics(marked, score(marked), e3).dynamic).toBe('pp');
    expect(inspectMusicXmlDynamics(marked, score(marked), d3).dynamic).toBeNull();
    const beats = tabBeats(marked);
    expect(beats[1].dynamics).toBe(model.DynamicValue.PP);
    expect(beats[2].dynamics).toBe(model.DynamicValue.PP);
  });

  it('replaces the dynamic at a beat, and takes it out', () => {
    let source = setMusicXmlDynamic(rich, score(), e3, 'mf');
    source = setMusicXmlDynamic(source, score(source), e3, 'ff');
    expect(directionsOf(source, 'mf')).toEqual([]);
    expect(directionsOf(source, 'ff')).toEqual(['1', '2']);
    expect(inspectMusicXmlDynamics(source, score(source), e3).dynamic).toBe('ff');
    source = setMusicXmlDynamic(source, score(source), e3, null);
    expect(directionsOf(source, 'dynamics')).toEqual([]);
    expect(setMusicXmlDynamic(source, score(source), e3, null)).toBe(source);
    expect(() => setMusicXmlDynamic(rich, score(), e3, 'loud' as 'pp')).toThrow('Choose a dynamic');
    expect(() => setMusicXmlDynamic(rich, score(), { measure: 0, beat: 0, voice: 1 }, 'p')).toThrow('Select an ordinary beat');
  });

  it('draws sforzando markings', () => {
    for (const [mark, value] of [['sfz', model.DynamicValue.SFZ], ['fp', model.DynamicValue.FP], ['rfz', model.DynamicValue.RFZ]] as const) {
      const source = setMusicXmlDynamic(rich, score(), e3, mark);
      expect(tabBeats(source)[1].dynamics).toBe(value);
    }
  });
});

describe('hairpins', () => {
  it('spans a range in both staves, drawn from the first beat to the last', () => {
    const source = addMusicXmlHairpin(rich, score(), e3, fsharp, 'crescendo');
    expect(directionsOf(source, 'wedge')).toEqual(['1', '1', '2', '2']);
    expect(inspectMusicXmlDynamics(source, score(source), d3).hairpin).toBeNull();
    for (const position of [e3, fsharp]) expect(inspectMusicXmlDynamics(source, score(source), position).hairpin).toBe('crescendo');
    expect(inspectMusicXmlDynamics(source, score(source), tied).hairpin).toBeNull();
    const beats = tabBeats(source);
    const { None, Crescendo } = model.CrescendoType;
    expect(beats.slice(0, 4).map(beat => beat.crescendo)).toEqual([None, Crescendo, Crescendo, None]);
  });

  it('takes the range in either order, and draws a diminuendo', () => {
    const source = addMusicXmlHairpin(rich, score(), fsharp, e3, 'diminuendo');
    expect(inspectMusicXmlDynamics(source, score(source), e3).hairpin).toBe('diminuendo');
    expect(tabBeats(source)[1].crescendo).toBe(model.CrescendoType.Decrescendo);
  });

  it('puts a hairpin on a single beat', () => {
    const source = addMusicXmlHairpin(rich, score(), e3, e3, 'crescendo');
    expect(inspectMusicXmlDynamics(source, score(source), e3).hairpin).toBe('crescendo');
    expect(inspectMusicXmlDynamics(source, score(source), fsharp).hairpin).toBeNull();
  });

  it('refuses overlapping hairpins and removes one from anywhere under it', () => {
    const source = addMusicXmlHairpin(rich, score(), d3, fsharp, 'crescendo');
    expect(() => addMusicXmlHairpin(source, score(source), e3, tied, 'diminuendo')).toThrow('already covers');
    const removed = removeMusicXmlHairpin(source, score(source), e3);
    expect(directionsOf(removed, 'wedge')).toEqual([]);
    expect(() => removeMusicXmlHairpin(removed, score(removed), e3)).toThrow('not under a hairpin');
    expect(() => addMusicXmlHairpin(rich, score(), e3, { ...fsharp, voice: 0 }, 'crescendo')).toThrow('one voice');
  });

  it('adds a second hairpin after the first', () => {
    let source = addMusicXmlHairpin(rich, score(), d3, e3, 'crescendo');
    source = addMusicXmlHairpin(source, score(source), fsharp, tied, 'diminuendo');
    expect(inspectMusicXmlDynamics(source, score(source), e3).hairpin).toBe('crescendo');
    expect(inspectMusicXmlDynamics(source, score(source), fsharp).hairpin).toBe('diminuendo');
    expect(directionsOf(source, 'wedge')).toHaveLength(8);
  });
});
