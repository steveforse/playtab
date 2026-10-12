import { describe, expect, it, vi } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import fs from 'node:fs';
import { midi, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { removeMusicXmlGrace, addMusicXmlGraceGroup, addMusicXmlHairpin, connectMusicXmlTie, copyMusicXmlMeasures, inspectMusicXmlDynamics, applyMusicXmlScoreSettings, inspectMusicXmlScoreSettings, setMusicXmlClef, pasteMusicXmlMeasures } from '../../app/frontend/music/musicxml-editor';
import { inspectSelection, suggestFret } from '../../app/frontend/editor/selectionInfo';
import { demo } from '../../app/frontend/music/score';
import { createBlankMusicXml, OPEN_G_TUNING } from '../../app/frontend/music/musicxml';
import { changeMusicXmlMeter } from '../../app/frontend/music/musicxml-editor';
import { measureTimeline } from '../../app/frontend/music/editor/time';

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

describe('a clef change on a measure that had no attributes', () => {
  it('leaves no empty attributes behind when the change is taken off', () => {
    const attributes = paired.match(/<attributes>[\s\S]*?<\/attributes>/)![0];
    const g3 = (voice: number, staff: number, tab: boolean) => `<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>${voice}</voice><type>quarter</type><staff>${staff}</staff>${tab ? '<notations><technical><string>3</string><fret>0</fret></technical></notations>' : ''}</note>`.repeat(4);
    const header = paired.slice(0, paired.indexOf('<part id="P1">'));
    const bar = (number: number, extra: string) => `<measure number="${number}">${extra}${g3(1, 1, false)}<backup><duration>4</duration></backup>${g3(2, 2, true)}</measure>`;
    const source = `${header}<part id="P1">${bar(1, attributes)}${bar(2, '')}</part></score-partwise>`;
    const changed = setMusicXmlClef(source, 1, 'bass');
    expect(changed.match(/<attributes>/g)).toHaveLength(2);
    const back = setMusicXmlClef(changed, 1, 'auto');
    expect(back.match(/<attributes>/g)).toHaveLength(1);
  });
});

describe('settings written against a source that lost its staff details', () => {
  it('creates numbered staff details when the part has two staves', () => {
    const score = load(paired);
    const info = inspectMusicXmlScoreSettings(paired, score);
    const details = paired.match(/<staff-details number="2">[\s\S]*?<\/staff-details>/)![0];
    const lost = paired.replace(details, '');
    expect(lost).not.toBe(paired);
    const written = applyMusicXmlScoreSettings(lost, score, { ...info, mode: 'frets', tuning: [62, 59, 55, 50, 66], capo: 2 } as never).source;
    // With two staves in the part the details it writes carry a staff number.
    expect(written).toMatch(/<staff-details number="\d">/);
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

// Checks removed because something earlier makes them impossible. These pin what that something guarantees.
describe('what the removed checks relied on', () => {
  it('a 5th-string suggestion on a neck banjo is always above the nut', () => {
    for (let pitch = 67; pitch <= 91; pitch++) {
      const suggestion = suggestFret(pitch, [62, 59, 55, 50, 67], true, 5);
      if (suggestion?.string === 5) expect(suggestion.fret === 0 || suggestion.fret > 5).toBe(true);
    }
  });

  it('a meter change writes whole-number durations whatever the divisions were', () => {
    const blank = createBlankMusicXml({ title: 'Meter', tempo: 96, numerator: 4, denominator: 4, measures: 2, tuning: OPEN_G_TUNING });
    const divisionsOf = (source: string) => Number(source.match(/<divisions>(\d+)<\/divisions>/)![1]);
    const base = divisionsOf(blank);
    for (const divisions of [1, 3, 7, 960]) {
      const scaled = blank.replace(/<divisions>\d+<\/divisions>/, `<divisions>${divisions}</divisions>`)
        .replace(/<duration>(\d+)<\/duration>/g, (_, ticks) => `<duration>${Math.round(Number(ticks) * divisions / base)}</duration>`);
      for (const [numerator, denominator] of [[5, 16], [7, 8], [3, 4], [9, 16]] as const) {
        const changed = changeMusicXmlMeter(scaled, load(scaled), 0, numerator, denominator, 'this').source;
        expect(changed).not.toMatch(/<duration>[^<]*[^\d<][^<]*<\/duration>/);
        expect(load(changed).masterBars[0].timeSignatureNumerator).toBe(numerator);
      }
    }
  });

  it('every note of a measure is given an onset, so a beat can always be placed', () => {
    const document = new DOMParser().parseFromString(paired, 'application/xml') as unknown as Document;
    const part = document.getElementsByTagName('part')[0];
    const { measure, onsets } = measureTimeline(part, 0);
    for (const note of Array.from(measure.getElementsByTagName('note'))) expect(onsets.get(note)).toBeDefined();
  });
});
