import { describe, expect, it, vi } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import fs from 'node:fs';
import { midi, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { addMusicXmlGraceGroup, addMusicXmlHairpin, inspectMusicXmlDynamics } from '../../app/frontend/music/musicxml-editor';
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
