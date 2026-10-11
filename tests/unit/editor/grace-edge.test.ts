import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlGraceGroup, applyMusicXmlGraceGroup, graceBeatPlacement, inspectMusicXmlGraceGroup, removeMusicXmlGrace, removeMusicXmlGraceGroup } from '../../../app/frontend/music/musicxml-editor';
import { unsupportedGraceDetail } from '../../../app/frontend/music/editor/grace';
import { DOMParser } from '@xmldom/xmldom';
import './support';

const note = (xml: string, attributes = '') => new DOMParser().parseFromString(`<note${attributes}>${xml}</note>`, 'application/xml').documentElement as unknown as Element;
const slashed = '<grace slash="yes"/><pitch><step>E</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type><staff>2</staff>';
const technical = (inner: string) => `<notations><technical>${inner}</technical></notations>`;

describe('what the grace dialog will not rewrite', () => {
  it('names the first detail it cannot keep', () => {
    expect(unsupportedGraceDetail(note(slashed, ' print-object="no"'), false)).toBe('a print-object note attribute');
    expect(unsupportedGraceDetail(note(slashed.replace('slash="yes"', 'slash="no"')), false)).toBe('an unslashed grace');
    expect(unsupportedGraceDetail(note(slashed.replace('slash="yes"', 'slash="yes" size="small"')), false)).toBe('a grace size setting');
    // An after-grace may steal time from the note before it.
    expect(unsupportedGraceDetail(note(slashed.replace('slash="yes"', 'slash="yes" steal-time-previous="25"')), false, 'after')).toBeNull();
    expect(unsupportedGraceDetail(note(slashed.replace('slash="yes"', 'slash="yes" steal-time-previous="25"')), false, 'before')).toBe('a grace steal-time-previous setting');
    expect(unsupportedGraceDetail(note(`${slashed}<stem>up</stem>`), false)).toBe('a stem element');
    expect(unsupportedGraceDetail(note(slashed.replace('<octave>4</octave>', '<octave>4</octave><cents>5</cents>')), false)).toBe('an unfamiliar pitch detail');
    expect(unsupportedGraceDetail(note(`${slashed}<notations><slide type="start" number="1" line-type="dashed"/></notations>`), false)).toBe('a styled slide');
    expect(unsupportedGraceDetail(note(`${slashed}<notations><slide type="start" number="1"/></notations>`), false)).toBeNull();
    expect(unsupportedGraceDetail(note(`${slashed}<notations><fermata/></notations>`), false)).toBe('a fermata notation');
    expect(unsupportedGraceDetail(note(`${slashed}${technical('<other-technical>TEF thing</other-technical>')}`), false)).toBe('the marking “TEF thing”');
    expect(unsupportedGraceDetail(note(`${slashed}${technical('<harmonic/>')}`), false)).toBe('a harmonic technique');
    expect(unsupportedGraceDetail(note(`${slashed}${technical('<string>3</string>')}`), true)).toBe('no tablature string and fret');
    expect(unsupportedGraceDetail(note(`${slashed}${technical('<string>3</string><fret>2</fret>')}`), true)).toBeNull();
  });
});

describe('after-grace groups the editor keeps whole', () => {
  const fixture = fs.readFileSync('tests/fixtures/editor-after-grace.musicxml', 'utf8');
  const load = (value: string) => readMusicXml(value, 'after.musicxml');
  const group = { measure: 0, beat: 2, voice: 0 };
  const reasons = (value: string) => inspectMusicXmlGraceGroup(value, load(value).score, group, 'after').readOnly;

  it('reads the fixture as editable', () => {
    expect(reasons(fixture)).toEqual([]);
  });

  it('says why a group is read-only', () => {
    expect(reasons(fixture.replace('<type>eighth</type><notations><slide type="stop" number="2"/>', '<type>16th</type><notations><slide type="stop" number="2"/>')).join(' ')).toContain('mixes display durations');
    expect(reasons(fixture.replaceAll('<type>eighth</type>', '<type>half</type>')).join(' ')).toContain('uses a half display duration');
    // A transition that ends twice, or whose start is not on the main note.
    expect(reasons(fixture.replace('<slide type="stop" number="1"/>', '<slide type="stop" number="1"/><slide type="stop" number="5"/>')).join(' ')).toContain('ends more than one transition');
    expect(reasons(fixture.replace('<slide type="start" number="1"/>', '')).join(' ')).toContain('starts outside the main note and grace group');
    expect(reasons(fixture.replace('<slide type="stop" number="1"/>', '<slide type="stop" number="1"/><slide type="start" number="7"/>')).join(' ')).toContain('leaves the grace group');
    expect(reasons(fixture.replace('<slide type="stop" number="1"/>', '<slide type="continue" number="1"/>')).join(' ')).toContain('unfamiliar transition marker');
  });

  it('knows where a grace group sits, and where there is none', () => {
    expect(graceBeatPlacement(fixture, load(fixture).score, group)).toBe('after');
    expect(graceBeatPlacement(fixture, load(fixture).score, { measure: 9, beat: 0, voice: 0 })).toBeNull();
  });

  it('removes a group, or one string of it, and refuses what it cannot match', () => {
    const score = load(fixture).score;
    expect(removeMusicXmlGraceGroup(fixture, score, group, 'after').source).not.toContain('<grace');
    expect(() => removeMusicXmlGraceGroup(fixture, score, { measure: 1, beat: 0, voice: 0 }, 'after')).toThrow();
    const oneString = removeMusicXmlGrace(fixture, score, { ...group, string: 1 } as never);
    expect(oneString.source.match(/<grace /g)).toHaveLength(1);
    expect(oneString.groupRemoved).toBe(false);
    expect(() => removeMusicXmlGrace(fixture, score, { ...group, string: 4 } as never)).toThrow('grace string cannot be matched safely');
    expect(() => removeMusicXmlGrace(fixture, score, { measure: 0, beat: 0, voice: 0 })).toThrow('Select a grace note to remove it.');
  });
});

describe('a grace group that takes a transition from the note before it', () => {
  const fixture = fs.readFileSync('tests/fixtures/editor-after-grace.musicxml', 'utf8');
  const plain = fixture.replace(/\s*<note><grace[^]*?<\/note>/g, '').replace(/<slide type="start" number="\d"\/>/g, '');
  const load = (value: string) => readMusicXml(value, 'after.musicxml');
  const place = { measure: 0, beat: 1, voice: 0 };
  const group = (from: 'hammer-on' | 'pull-off' | 'slide' | 'none', fret: number, string = 4) => [{ denominator: 16 as const, notes: [{ string, fret, transition: 'none' as const, from }] }];
  const apply = (source: string, beats: ReturnType<typeof group>) => () => applyMusicXmlGraceGroup(source, load(source).score, place, beats, 'before');

  it('refuses a hammer-on to a lower fret, a pull-off to a higher one, a slide that stays put, and a start that is taken', () => {
    // The note before the group is on string 4 at fret 0.
    expect(apply(plain, group('hammer-on', 0))).toThrow('a hammer-on needs a higher fret than the earlier note');
    expect(apply(plain, group('pull-off', 3))).toThrow('a pull-off needs a lower fret than the earlier note');
    expect(apply(plain, group('slide', 0))).toThrow('a slide needs a different fret from the earlier note');
    expect(apply(plain, group('hammer-on', 3, 3))).toThrow('needs an earlier ordinary note on string 3');
    // The transition is written when it fits, with the slide numbered.
    const written = apply(plain, group('slide', 3))();
    expect(written).toContain('<slide type="stop"');
    expect(apply(plain, [{ denominator: 16 as const, notes: [{ string: 4, fret: 40, transition: 'none' as const, from: 'none' as const }] }])).toThrow();
  });

  it('refuses an after-group with a transition from before, and a second group on the same beat', () => {
    expect(() => applyMusicXmlGraceGroup(plain, load(plain).score, place, group('slide', 3), 'after')).toThrow('only a grace group before a note can take a transition');
    const withGroup = addMusicXmlGraceGroup(plain, load(plain).score, place, [{ string: 1, fret: 2 }], 16);
    expect(() => addMusicXmlGraceGroup(withGroup, load(withGroup).score, { ...place, beat: 2 }, [{ string: 1, fret: 2 }], 16)).toThrow('already has a grace group');
  });
});

