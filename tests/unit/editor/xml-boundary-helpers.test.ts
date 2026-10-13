import { describe, expect, it } from 'vitest';
import './support';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import { rhythmLanes } from '../../../app/frontend/music/editor/time';
import { repeatBarline, sourceRepeatRegions } from '../../../app/frontend/music/editor/repeats';
import { writeChord, readChord } from '../../../app/frontend/music/editor/text';
import { removeMarking } from '../../../app/frontend/music/editor/rangeDirections';
import { inspectMusicXmlMarks } from '../../../app/frontend/music/editor/notation';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import fs from 'node:fs';

describe('XML helpers at imported-data boundaries', () => {
  it('matches an implicit voice and staff against a numbered TAB lane', () => {
    const pitch = '<pitch><step>D</step><octave>3</octave></pitch><duration>1</duration><type>quarter</type>';
    const document = parseDocument(`<score-partwise><part id="P1"><measure><attributes><divisions>1</divisions><staves>2</staves><staff-details number="2"><staff-lines>5</staff-lines></staff-details></attributes><note>${pitch}</note><backup><duration>1</duration></backup><note>${pitch}<voice>2</voice><staff>2</staff><notations><technical><string>4</string><fret>0</fret></technical></notations></note></measure></part></score-partwise>`);
    const lanes = rhythmLanes(document, document.getElementsByTagName('measure')[0], 2, '2', 0);
    expect(lanes.map(lane => [lane.staff, lane.voice])).toEqual([[2, '2'], [1, '1']]);
  });

  it('defaults an omitted repeat count and appends a left barline to an empty measure', () => {
    const document = parseDocument('<score-partwise><part id="P1"><measure><barline><repeat direction="forward"/></barline></measure><measure><barline><repeat direction="backward"/></barline></measure><measure/></part></score-partwise>');
    const measures = Array.from(document.getElementsByTagName('measure'));
    expect(sourceRepeatRegions(measures.slice(0, 2))).toEqual([{ start: 0, end: 1, count: 2 }]);
    const barline = repeatBarline(document, measures[2], 'left');
    expect(measures[2].firstChild).toBe(barline);
    expect(barline.getAttribute('location')).toBe('left');
  });

  it('writes a natural slash bass without an alter element', () => {
    const document = parseDocument('<score-partwise><part id="P1"><measure><harmony/></measure></part></score-partwise>');
    const harmony = document.getElementsByTagName('harmony')[0];
    const chord = { step: 'C' as const, alter: 0 as const, quality: 'major' as const, bass: { step: 'G' as const, alter: 0 as const } };
    writeChord(harmony, chord);
    expect(harmony.getElementsByTagName('bass-alter')).toHaveLength(0);
    expect(readChord(harmony).chord).toEqual(chord);
  });

  it('keeps another direction type when removing the last mark in the first type', () => {
    const document = parseDocument('<score-partwise><part id="P1"><measure><direction><direction-type><pedal type="start"/></direction-type><direction-type><words>Keep</words></direction-type></direction></measure></part></score-partwise>');
    removeMarking(document.getElementsByTagName('pedal')[0]);
    expect(document.getElementsByTagName('direction')).toHaveLength(1);
    expect(document.getElementsByTagName('direction-type')).toHaveLength(1);
    expect(document.getElementsByTagName('words')[0].textContent).toBe('Keep');
  });

  it('recognizes an empty fermata as the normal fermata', () => {
    const source = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8').replace('<notations><technical>', '<notations><fermata/><technical>');
    const score = readMusicXml(source, 'fermata.musicxml').score;
    expect(inspectMusicXmlMarks(source, score, { measure: 0, beat: 0, voice: 0 }).marks).toContain('fermata');
  });
});
