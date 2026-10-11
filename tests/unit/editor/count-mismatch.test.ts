import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { changeMusicXmlMeter, connectMusicXmlTie, connectMusicXmlTransition, deleteMusicXmlMeasure, duplicateMusicXmlMeasure, insertMusicXmlMeasure, inspectMusicXmlMeterRange,
  inspectMusicXmlNoteTechniques, inspectMusicXmlTie, inspectMusicXmlTransitions, removeMusicXmlTie, removeMusicXmlTransition, setMusicXmlBend } from '../../../app/frontend/music/musicxml-editor';
import './support';

// The score shows two measures; the source it is paired with has lost one. Every edit that
// finds its place in the source by measure must say so instead of editing the wrong bar.
const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const wide = readMusicXml(tie, 'tie.musicxml').score;
const shortened = tie.replace(/<measure number="2">[\s\S]*<\/part>/, '</part>');
const note = { measure: 0, beat: 0, voice: 1, string: 4, fret: 0 };
const next = { measure: 1, beat: 0, voice: 1, string: 4, fret: 0 };

describe('edits refuse a source whose measures are not the rendered score\'s', () => {
  it('for notes, ties and transitions', () => {
    expect(() => inspectMusicXmlTie(shortened, wide, note)).toThrow(/measure count/);
    expect(() => connectMusicXmlTie(shortened, wide, note, next)).toThrow(/measure count/);
    expect(() => removeMusicXmlTie(shortened, wide, note)).toThrow(/measure count/);
    expect(() => inspectMusicXmlNoteTechniques(shortened, wide, note)).toThrow(/measure count/);
    expect(() => setMusicXmlBend(shortened, wide, note, null)).toThrow(/measure count/);
    expect(() => inspectMusicXmlTransitions(shortened, wide, note)).toThrow(/measure count/);
    expect(() => connectMusicXmlTransition(shortened, wide, 'hammer-on', note, next)).toThrow(/measure count/);
    expect(() => removeMusicXmlTransition(shortened, wide, note, 'slide', 'outgoing')).toThrow(/measure count/);
  });

  it('for measures', () => {
    expect(() => insertMusicXmlMeasure(shortened, wide, 0, 'after')).toThrow(/measure/i);
    expect(() => insertMusicXmlMeasure(tie, wide, 0, 'beside' as never)).toThrow('Invalid measure insertion position.');
    expect(() => insertMusicXmlMeasure(tie, wide, 7, 'after')).toThrow('selected measure cannot be identified safely');
    expect(() => duplicateMusicXmlMeasure(shortened, wide, 1)).toThrow(/measure/i);
    expect(() => deleteMusicXmlMeasure(shortened, wide, 1)).toThrow(/measure/i);
    expect(() => inspectMusicXmlMeterRange(shortened, wide, 1, 'this')).toThrow(/measure/i);
    expect(() => changeMusicXmlMeter(shortened, wide, 1, 3, 4, 'this')).toThrow(/measure/i);
  });
});
