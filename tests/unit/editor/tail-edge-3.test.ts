import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlPart } from '../../../app/frontend/music/editor/parts';
import { changeMusicXmlPickup, insertMusicXmlMeasure, duplicateMusicXmlMeasure, setMusicXmlBend, connectMusicXmlTie, connectMusicXmlTransition } from '../../../app/frontend/music/musicxml-editor';
import { MAX_MEASURES } from '../../../app/frontend/music/score';
import './support';

const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('measure limits and pickups across parts', () => {
  it('refuses another measure at the limit, for an insertion and a duplication', () => {
    const full = createBlankMusicXml({ title: 'Full', tempo: 96, numerator: 4, denominator: 4, measures: MAX_MEASURES, tuning: OPEN_G_TUNING });
    const score = load(full);
    expect(() => insertMusicXmlMeasure(full, score, 0, 'after')).toThrow(`more than ${MAX_MEASURES} measures`);
    expect(() => duplicateMusicXmlMeasure(full, score, 0)).toThrow(`more than ${MAX_MEASURES} measures`);
  });

  it('takes a bend off both staves and leaves no empty technical or notations behind', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const position = { measure: 0, beat: 0, voice: 2, string: 3, fret: 0 };
    const bent = setMusicXmlBend(paired, load(paired), position, { amount: 2, shape: 'bend' });
    expect(bent.match(/<bend>/g)!.length).toBe(2);
    const straight = setMusicXmlBend(bent, load(bent), position, null);
    expect(straight).not.toContain('<bend>');
    expect(straight).not.toMatch(/<technical>\s*<\/technical>/);
    expect(straight).not.toMatch(/<notations>\s*<\/notations>/);
  });

  it('refuses a tie, a transition or a bend when the notation staff has a different note under the tab', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const staff1 = '<voice>1</voice><type>quarter</type><staff>1</staff>';
    const origin = { measure: 0, beat: 0, voice: 2, string: 3, fret: 0 };
    const destination = { ...origin, beat: 1 };
    const changed = paired.replace('<step>G</step><octave>3</octave></pitch><duration>1</duration>' + staff1, '<step>A</step><octave>3</octave></pitch><duration>1</duration>' + staff1);
    expect(changed).not.toBe(paired);
    const score = load(paired);
    expect(() => connectMusicXmlTie(changed, score, origin, destination)).toThrow('uniquely matched to its paired notation staff');
    expect(() => setMusicXmlBend(changed, score, origin, { amount: 2, shape: 'bend' })).toThrow('uniquely matched to its paired notation staff');
    expect(() => connectMusicXmlTransition(changed, score, 'hammer-on', origin, { ...destination, fret: 2 })).toThrow('cannot be uniquely identified');
  });

  it('resizes the pickup in every part of a band', () => {
    const pickup = fs.readFileSync('tests/fixtures/editor-pickup.musicxml', 'utf8');
    const { source } = addMusicXmlPart(pickup, load(pickup), { name: 'Mandolin', tuning: [76, 69, 62, 55], program: 25 });
    const current = readMusicXml(source, 'band.musicxml').score;
    const first = current.masterBars[0].calculateDuration();
    const written = changeMusicXmlPickup(source, current, first > 960 ? 1 : 3, 4);
    expect(written.match(/implicit="yes"/g)!.length).toBeGreaterThanOrEqual(2);
  });
});
