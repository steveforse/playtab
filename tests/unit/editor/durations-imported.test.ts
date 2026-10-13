import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { changeMusicXmlDuration, createMusicXmlTriplet, insertMusicXmlBeat, removeMusicXmlTriplet } from '../../../app/frontend/music/editor/durations';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const score = (source = tie) => readMusicXml(source, 'rhythm.musicxml').score;
const position = { measure: 1, beat: 0, voice: 0 };
const insertion = { ...position, placement: 'after' as const, kind: 'rest' as const, denominator: 4 as const, dotted: false };

describe('rhythm editing of imported notation', () => {
  it('refuses notes without string and fret annotations before any rhythm mutation', () => {
    const original = score();
    for (const source of [tie.replaceAll(/<notations>[\s\S]*?<\/notations>/g, ''), tie.replaceAll(/<technical>[\s\S]*?<\/technical>/g, '')]) {
      for (const invoke of [() => changeMusicXmlDuration(source, original, position, 8),
        () => insertMusicXmlBeat(source, original, insertion),
        () => createMusicXmlTriplet(source, original, position),
        () => removeMusicXmlTriplet(source, original, position)]) {
        expect(invoke).toThrow('does not match the rendered score');
      }
    }
  });

  it('returns the source unchanged when its dotted duration already matches', () => {
    const dotted = changeMusicXmlDuration(tie, score(), position, 8, true);
    expect(changeMusicXmlDuration(dotted, score(dotted), position, 8, true)).toBe(dotted);
  });

  it('consumes several small trailing rests without requiring explicit voice tags', () => {
    const quarter = '<note><pitch><step>D</step><octave>3</octave></pitch><duration>2</duration><type>quarter</type><staff>1</staff><notations><technical><string>4</string><fret>0</fret></technical></notations></note>';
    const rest = '<note><rest/><duration>1</duration><type>eighth</type><staff>1</staff></note>';
    const source = tie.replace(/<measure number="2">[\s\S]*?<\/measure>/, `<measure number="2"><attributes><divisions>2</divisions></attributes>${quarter}\n${quarter}\n${quarter}\n${rest}\n${rest}</measure>`);
    const result = insertMusicXmlBeat(source, score(source), insertion);
    const measure = parseDocument(result).getElementsByTagName('measure')[1];
    expect(measure.getElementsByTagName('note')).toHaveLength(4);
    expect(Array.from(measure.getElementsByTagName('duration')).map(item => item.textContent)).toEqual(['2', '2', '2', '2']);
    expect(measure.getElementsByTagName('rest')).toHaveLength(1);
  });
});
