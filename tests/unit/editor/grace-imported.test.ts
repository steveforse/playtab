import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlGraceGroup, applyMusicXmlGraceGroup, inspectMusicXmlGraceGroup, removeMusicXmlGrace } from '../../../app/frontend/music/editor/grace';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const load = (source = tie) => readMusicXml(source, 'grace.musicxml').score;
const first = { measure: 0, beat: 0, voice: 0 };

describe('grace groups from incomplete imports', () => {
  it('refuses removing grace notes missing string and fret annotations', () => {
    const original = addMusicXmlGraceGroup(tie, load(), first, [{ string: 4, fret: 2 }], 16);
    const imported = load(original);
    const graceXml = new XMLSerializer().serializeToString(parseDocument(original).getElementsByTagName('note')[0]);
    for (const damaged of [graceXml.replace(/<notations>[\s\S]*?<\/notations>/, ''), graceXml.replace(/<technical>[\s\S]*?<\/technical>/, '')]) {
      expect(() => removeMusicXmlGrace(original.replace(graceXml, damaged), imported, first)).toThrow('does not match the selected grace note');
    }
    const misplaced = graceXml.replace('<notations><technical>', '').replace('</technical></notations>', '');
    expect(() => removeMusicXmlGrace(original.replace(graceXml, misplaced), imported, { ...first, string: 4 })).toThrow('protected string attachment');
  });

  it('writes valid hammer-ons and pull-offs before and after the main beat', () => {
    for (const placement of ['before', 'after'] as const) {
      for (const transition of ['hammer-on', 'pull-off'] as const) {
        const mainFret = transition === 'hammer-on' ? (placement === 'before' ? 2 : 0) : (placement === 'before' ? 0 : 2);
        const graceFret = mainFret === 0 ? 2 : 0;
        const source = tie.replace('<string>4</string><fret>0</fret>', `<string>4</string><fret>${mainFret}</fret>`);
        const result = applyMusicXmlGraceGroup(source, load(source), first, [{ denominator: 16, notes: [{ string: 4, fret: graceFret, transition }] }], placement);
        const info = inspectMusicXmlGraceGroup(result, load(result), first, placement);
        expect(info.readOnly).toEqual([]);
        expect(info.graceBeats[0].notes[0].transition).toBe(transition);
      }
    }
  });

  it('refuses after-grace transitions that go in the wrong fret direction', () => {
    expect(() => applyMusicXmlGraceGroup(tie, load(), first, [{ denominator: 16, notes: [{ string: 4, fret: 2, transition: 'pull-off' }] }], 'after')).toThrow('lower fret than the note it comes from (fret 0)');
  });

  it('numbers a new grace slide separately from an unnumbered imported glissando', () => {
    const source = tie.replace('<notations><technical>', '<notations><glissando type="continue"/><technical>');
    const result = applyMusicXmlGraceGroup(source, load(), first, [{ denominator: 16, notes: [{ string: 4, fret: 2, transition: 'slide' }] }]);
    expect(result).toContain('<slide type="start" number="2"/>');
  });

  it('connects across intervening grace notes on other strings', () => {
    const result = applyMusicXmlGraceGroup(tie, load(), first, [
      { denominator: 16, notes: [{ string: 4, fret: 2, transition: 'pull-off' }] },
      { denominator: 16, notes: [{ string: 3, fret: 0, transition: 'none' }] },
      { denominator: 16, notes: [{ string: 4, fret: 1, transition: 'none' }] },
    ]);
    const info = inspectMusicXmlGraceGroup(result, load(result), first);
    expect(info.readOnly).toEqual([]);
    expect(info.graceBeats[0].notes[0].transition).toBe('pull-off');
  });

  it('does not skip an earlier after-grace when seeking an incoming ordinary endpoint', () => {
    const grace = (after: boolean) => `<note><grace slash="yes"${after ? ' steal-time-previous="25"' : ''}/><pitch><step>E</step><octave>3</octave></pitch><voice>1</voice><type>16th</type><staff>1</staff><notations><technical><string>4</string><fret>${after ? 4 : 2}</fret>${after ? '' : '<hammer-on type="stop"/>'}</technical></notations></note>`;
    const source = tie.replace('<note>', `${grace(true)}${grace(false)}<note>`);
    expect(inspectMusicXmlGraceGroup(source, load(source.replace('<hammer-on type="stop"/>', '')), { ...first, beat: 2 }).readOnly.join(' ')).toContain('starts outside the grace group');
  });
});
