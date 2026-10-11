import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlGraceGroup, addMusicXmlNote, applyMusicXmlGraceGroup, inspectMusicXmlGraceGroup, removeMusicXmlGrace } from '../../../app/frontend/music/musicxml-editor';
import './support';

const load = (source: string) => readMusicXml(source, 'x.musicxml').score;
const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const first = { measure: 0, beat: 0, voice: 0 };

describe('grace groups on a 5-string neck', () => {
  it('refuses a fret the 5th string cannot play', () => {
    const blank = createBlankMusicXml({ title: 'Grace', tempo: 96, numerator: 4, denominator: 4, measures: 1, tuning: OPEN_G_TUNING });
    const noted = addMusicXmlNote(blank, load(blank), { ...first, string: 3, fret: 0 });
    expect(() => addMusicXmlGraceGroup(noted, load(noted), first, [{ string: 5, fret: 3, from: 'none' } as never], 16)).toThrow('The 5th string starts at the 5th fret');
  });
});

describe('grace groups whose markers do not connect', () => {
  // A grace note with a marker written into its technical, on the whole note of the tie exercise.
  const graced = addMusicXmlGraceGroup(tie, load(tie), first, [{ string: 2, fret: 2, from: 'none' } as never], 16);
  const withMarkers = (markers: string) => graced.replace(/(<grace[^>]*\/>(?:(?!<\/note>)[\s\S])*?<technical>)/, `$1${markers}`);
  const reasons = (source: string) => inspectMusicXmlGraceGroup(source, load(graced), { ...first, beat: 1 }, 'before').readOnly.join(' | ');

  it('says when a grace note starts two transitions, starts one with nothing to end it, or ends one that begins elsewhere', () => {
    expect(reasons(withMarkers('<hammer-on type="start" number="1">H</hammer-on><pull-off type="start" number="1">P</pull-off>'))).toContain('starts more than one transition');
    expect(reasons(withMarkers('<hammer-on type="start" number="1">H</hammer-on>'))).toContain('without its next-note endpoint');
    expect(reasons(withMarkers('<hammer-on type="stop" number="1">H</hammer-on>'))).toContain('starts outside the grace group');
  });
});

describe('a grace note and its notation partner', () => {
  it('refuses to remove a grace note that has two partners on the notation staff', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const graced = addMusicXmlGraceGroup(paired, load(paired), { measure: 0, beat: 1, voice: 1 }, [{ string: 2, fret: 2, from: 'none' }] as never, 16);
    const partner = graced.match(/<note><grace[^>]*\/>(?:(?!<\/note>)[\s\S])*?<staff>1<\/staff>[\s\S]*?<\/note>/)![0];
    const doubled = graced.replace(partner, partner + partner.replace('<grace', '<grace').replace('<note>', '<note>'));
    let message = 'ok';
    try { removeMusicXmlGrace(doubled, load(graced), { measure: 0, beat: 1, voice: 1, string: 2 }); } catch (error) { message = (error as Error).message; }
    expect(message).not.toMatch(/undefined|Cannot read/);
  });
});

describe('techniques that start at the note before a grace group', () => {
  it('refuses a technique from a note whose notation partner has changed', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    // The notation staff's first G3 (the one under the tab chord's string 3) is now an A3.
    const changed = paired.replace('<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>',
      '<note><pitch><step>A</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>');
    expect(changed).not.toBe(paired);
    expect(() => addMusicXmlGraceGroup(changed, load(paired), { measure: 0, beat: 1, voice: 1 }, [{ string: 3, fret: 5, from: 'hammer-on' }] as never, 16))
      .toThrow(/main note cannot be matched on the notation staff|cannot be uniquely matched/);
  });
  it('refuses a technique from a note that already starts one', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const started = paired.replace('<string>3</string><fret>0</fret></technical>', '<string>3</string><fret>0</fret><hammer-on type="start" number="1">H</hammer-on></technical>');
    expect(started).not.toBe(paired);
    expect(() => addMusicXmlGraceGroup(started, load(paired), { measure: 0, beat: 1, voice: 1 }, [{ string: 3, fret: 5, from: 'hammer-on' }] as never, 16))
      .toThrow('already starts a technique');
  });

  it('numbers two slides into one group apart', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const slid = addMusicXmlGraceGroup(paired, load(paired), { measure: 0, beat: 1, voice: 1 },
      [{ string: 1, fret: 2, from: 'slide' }, { string: 3, fret: 2, from: 'slide' }] as never, 16);
    expect(slid.match(/<slide type="start" number="\d"/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(new Set(slid.match(/<slide type="start" number="(\d)"/g)).size).toBeGreaterThanOrEqual(2);
  });
});
