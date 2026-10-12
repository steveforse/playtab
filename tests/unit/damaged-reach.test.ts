import { describe, expect, it, vi } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import fs from 'node:fs';
import { midi, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { removeMusicXmlGrace, addMusicXmlGraceGroup, addMusicXmlHairpin, connectMusicXmlTie, copyMusicXmlMeasures, inspectMusicXmlDynamics, inspectMusicXmlScoreSettings, pasteMusicXmlMeasures } from '../../app/frontend/music/musicxml-editor';
import { inspectSelection } from '../../app/frontend/editor/selectionInfo';
import { demo } from '../../app/frontend/music/score';

vi.stubGlobal('DOMParser', DOMParser);
vi.stubGlobal('XMLSerializer', XMLSerializer);

const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('a bent note with nothing after it on its string', () => {
  it('plays as an ordinary bent note', () => {
    const bent = tie.replace('<string>4</string><fret>0</fret></technical>', '<string>4</string><fret>0</fret><bend><bend-alter>2</bend-alter></bend></technical>');
    expect(bent).not.toBe(tie);
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(load(bent), new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
    expect(file.events.some(event => event instanceof midi.NoteOnEvent)).toBe(true);
  });
});

describe('a direction whose offset is not a whole number of divisions', () => {
  it('is left out of the span reading instead of placing a hairpin end at a guess', () => {
    const score = load(paired);
    const from = { measure: 0, beat: 0, voice: 1 };
    const to = { measure: 0, beat: 1, voice: 1 };
    const hairpin = addMusicXmlHairpin(paired, score, from, to, 'crescendo');
    const odd = hairpin.replace('<measure number="1">', '<measure number="1"><direction><direction-type><wedge type="stop" number="1"/></direction-type><offset>half</offset><staff>2</staff></direction>');
    expect(odd).not.toBe(hairpin);
    expect(inspectMusicXmlDynamics(odd, score, from).hairpin).toBe('crescendo');
  });
});

describe('a grace note the score draws but the source cannot pair', () => {
  it('reports its placement as unknown instead of failing', () => {
    const graced = addMusicXmlGraceGroup(paired, load(paired), { measure: 0, beat: 1, voice: 1 }, [{ string: 2, fret: 2, from: 'none' }] as never, 16);
    const drawn = readMusicXml(graced, 'graced.musicxml');
    // The notation staff has lost its grace note, so the two staves no longer line up.
    const unpaired = graced.replace(/<note><grace[^>]*\/>(?:(?!<\/note>)[\s\S])*?<staff>1<\/staff>[\s\S]*?<\/note>/, '');
    expect(unpaired).not.toBe(graced);
    const grace = { track: 1, staff: 1, measure: 1, beat: 2, voice: 2, string: 2, fret: 2, kind: 'note' as const, noteId: 1, graceIndex: 0, graceGroupId: 'g1' };
    const info = inspectSelection(grace as never, { ...drawn, source: unpaired }, demo, '2', 'fret');
    expect(info.selectedGracePlacement).toBeDefined();
  });
});

describe('a tie into a measure where the notation staff has only a rest', () => {
  it('is refused, because the tab note has a notation partner at one end and none at the other', () => {
    const attributes = paired.match(/<attributes>[\s\S]*?<\/attributes>/)![0];
    const g3 = (voice: number, staff: number, tab: boolean) => `<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>${voice}</voice><type>quarter</type><staff>${staff}</staff>${tab ? '<notations><technical><string>3</string><fret>0</fret></technical></notations>' : ''}</note>`;
    const four = (voice: number, staff: number, tab: boolean) => g3(voice, staff, tab).repeat(4);
    const header = paired.slice(0, paired.indexOf('<part id="P1">'));
    const build = (secondNotation: string) => `${header}<part id="P1"><measure number="1">${attributes}${four(1, 1, false)}<backup><duration>4</duration></backup>${four(2, 2, true)}</measure>`
      + `<measure number="2">${secondNotation}<backup><duration>4</duration></backup>${four(2, 2, true)}</measure></part></score-partwise>`;
    // The score is drawn from the sound file; the edit is made against a source whose second measure has lost its notation notes.
    const score = load(build(four(1, 1, false)));
    const damaged = build('<note><rest/><duration>4</duration><voice>1</voice><type>whole</type><staff>1</staff></note>');
    expect(score.masterBars).toHaveLength(2);
    expect(() => connectMusicXmlTie(damaged, score, { measure: 0, beat: 3, voice: 2, string: 3, fret: 0 }, { measure: 1, beat: 0, voice: 2, string: 3, fret: 0 }))
      .toThrow('Paired notation tie endpoints cannot be matched safely');
  });
});

// Redundant checks were removed from grace.ts (the grace note and main note partner counts), because these
// two refusals always come first. These tests pin that.
describe('a grace note whose notation partners cannot be paired with it', () => {
  const graced = addMusicXmlGraceGroup(paired, load(paired), { measure: 0, beat: 1, voice: 1 }, [{ string: 2, fret: 2, from: 'none' }] as never, 16);
  const score = load(graced);

  it('is refused by the partner lookup when the notation grace note differs', () => {
    const graceOnlyRest = graced.replace(/(<note><grace[^>]*\/>)(?:<chord\/>)?<pitch>[\s\S]*?<\/pitch>((?:(?!<\/note>)[\s\S])*?<staff>1<\/staff>)/, '$1<rest/>$2');
    expect(graceOnlyRest).not.toBe(graced);
    expect(() => removeMusicXmlGrace(graceOnlyRest, score, { measure: 0, beat: 1, voice: 1, string: 2 })).toThrow('cannot be uniquely matched to its paired notation staff');
  });

  it('is refused by the voice pairing when the notation staff holds only rests', () => {
    const allRests = graced.replace(/<note>((?:<grace[^>]*\/>)?)(<chord\/>)?<pitch>[\s\S]*?<\/pitch>((?:(?!<\/note>)[\s\S])*?<staff>1<\/staff>)/g, '<note>$1<rest/>$3');
    expect(allRests).not.toBe(graced);
    expect(() => removeMusicXmlGrace(allRests, score, { measure: 0, beat: 1, voice: 1, string: 2 })).toThrow('paired notation voice cannot be matched safely for rhythm editing');
    expect(() => addMusicXmlGraceGroup(allRests, score, { measure: 0, beat: 2, voice: 1 }, [{ string: 3, fret: 5, from: 'hammer-on' }] as never, 16))
      .toThrow('paired notation voice cannot be matched safely for rhythm editing');
  });
});

describe('settings and clipboards that arrive without what they usually carry', () => {
  it('says there is no part to configure when the source has none', () => {
    expect(() => inspectMusicXmlScoreSettings('<score-partwise><part-list/></score-partwise>', load(tie))).toThrow('no part to configure');
  });

  it('inserts copied measures that carry no attributes of their own at the start of the part', () => {
    const clipboard = copyMusicXmlMeasures(tie, load(tie), 0, 0);
    const bare = { ...clipboard, measures: ['<measure number="1"><note><rest/><duration>4</duration><voice>1</voice><type>whole</type><staff>1</staff></note></measure>'] };
    const pasted = pasteMusicXmlMeasures(tie, load(tie), bare, 0, 'insert', 'frets');
    expect(readMusicXml(pasted, 'x.musicxml').score.masterBars).toHaveLength(3);
  });
});
