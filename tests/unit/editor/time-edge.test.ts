import { describe, expect, it } from 'vitest';
import './support';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import { beatTime, makeRest, measureTimeline, musicXmlTimingBoundary, rational, rescaleDivisions, setMeasureDivisions, sourceDivisions, timingBoundary, writeDuration } from '../../../app/frontend/music/editor/time';
import { directMeasures, scorePart } from '../../../app/frontend/music/editor/xml';

const wrap = (measures: string, partList = '<part-list><score-part id="P1"/></part-list>') => `<?xml version="1.0"?><score-partwise version="4.0">${partList}<part id="P1">${measures}</part></score-partwise>`;
const note = (extra = '', duration = '4') => `<note><pitch><step>C</step><octave>4</octave></pitch><duration>${duration}</duration>${extra}</note>`;
const documentOf = (measures: string, partList?: string) => parseDocument(wrap(measures, partList));
const partOf = (measures: string) => scorePart(documentOf(measures))!;

describe('timing helpers on unusual sources', () => {
  it('refuses a zero denominator, and reduces a fraction', () => {
    expect(() => rational(1n, 0n)).toThrow('invalid timing divisions');
    expect(rational(6n, 8n)).toEqual([3n, 4n]);
    expect(rational(-6n, 8n)).toEqual([-3n, 4n]);
    expect(rational(0n, 8n)).toEqual([0n, 1n]);
  });

  it('reports missing parts and measures even when no beat is supplied', () => {
    const position = { measure: 0, staff: 1, voice: '1' };
    expect(musicXmlTimingBoundary('<score-partwise/>', position)).toContain('no playable part');
    expect(musicXmlTimingBoundary(wrap('<measure/>'), { ...position, measure: 4 })).toContain('cannot be found');
    expect(musicXmlTimingBoundary(wrap('<measure/>'), position)).toBeNull();
  });

  it('unreadable note forward and backup durations do not invent elapsed time', () => {
    const part = partOf(`<measure>${note('', 'bad')}<forward><duration>bad</duration></forward><backup><duration>bad</duration></backup>${note('', '4')}<direction><direction-type><words>End</words></direction-type></direction></measure>`);
    const { onsets } = measureTimeline(part, 0);
    const notes = Array.from(part.getElementsByTagName('note'));
    expect(onsets.get(notes[0])).toEqual([0n, 1n]);
    expect(onsets.get(notes[1])).toEqual([0n, 1n]);
    expect(onsets.get(part.getElementsByTagName('direction')[0])).toEqual([4n, 1n]);
  });

  it('says why a measure cannot be edited structurally', () => {
    expect(timingBoundary(parseDocument('<?xml version="1.0"?><score-partwise version="4.0"><part-list/></score-partwise>'), 0, 1, '1')).toContain('no playable part');
    expect(timingBoundary(documentOf(`<measure number="1">${note()}</measure>`), 3, 1, '1')).toContain('cannot be found');
    expect(timingBoundary(documentOf('<measure number="1"><attributes><divisions>x</divisions></attributes></measure>'), 0, 1, '1')).toContain('invalid timing divisions');
    expect(timingBoundary(documentOf('<measure number="1"><attributes><divisions>0</divisions></attributes></measure>'), 0, 1, '1')).toContain('invalid timing divisions');
    expect(timingBoundary(documentOf('<measure number="1"><attributes><time><beats>3+2</beats><beat-type>8</beat-type></time></attributes></measure>'), 0, 1, '1')).toContain('time signature is not supported');
    // A forward moves the position on like a note does, so a voice that runs past the bar is found.
    const long = `<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><forward><duration>3</duration></forward>${note('', '3')}</measure>`;
    expect(timingBoundary(documentOf(long), 0, 1, '1')).toContain('extends past the measure boundary');
  });

  it('reads and rewrites divisions, refusing the ones that cannot be rescaled', () => {
    const part = partOf('<measure number="1"><attributes><divisions>2</divisions></attributes>' + note() + '</measure><measure number="2">' + note() + '</measure>');
    expect(sourceDivisions(part, 1)).toBe(2n);
    const twice = partOf('<measure number="1"><attributes><divisions>2</divisions></attributes><attributes><divisions>4</divisions></attributes>' + note() + '</measure>');
    expect(() => sourceDivisions(twice, 0)).toThrow('changes divisions internally');
    const bad = partOf('<measure number="1"><attributes><divisions>0</divisions></attributes>' + note() + '</measure>');
    expect(() => sourceDivisions(bad, 0)).toThrow('invalid timing divisions');
    expect(() => rescaleDivisions(part, 0, 2n, 3n)).toThrow('unsupported MusicXML timing precision');
    expect(() => rescaleDivisions(part, 0, 2n, 2_000_000n)).toThrow('unsupported MusicXML timing precision');
    rescaleDivisions(part, 0, 2n, 2n);
    // The offset of a direction scales with the notes, and a measure without an attribute block gets one.
    const scaled = partOf(`<measure number="1">${note()}<direction><direction-type><words>x</words></direction-type><offset>2</offset></direction></measure>`);
    rescaleDivisions(scaled, 0, 1n, 4n);
    const measure = directMeasures(scaled)[0];
    expect(measure.getElementsByTagName('duration')[0].textContent).toBe('16');
    expect(measure.getElementsByTagName('offset')[0].textContent).toBe('8');
    expect(measure.getElementsByTagName('divisions')[0].textContent).toBe('4');
    setMeasureDivisions(measure, 8n);
    expect(measure.getElementsByTagName('divisions')[0].textContent).toBe('8');
  });

  it('refuses a measure whose timed elements it cannot scale', () => {
    const odd = partOf(`<measure number="1">${note()}<direction><direction-type><words>x</words></direction-type><offset>half</offset></direction></measure>`);
    expect(() => rescaleDivisions(odd, 0, 1n, 2n)).toThrow('unsupported direction offset');
    const document = documentOf(`<measure number="1">${note()}</measure>`);
    const duration = document.getElementsByTagName('duration')[0];
    duration.textContent = 'long';
    expect(() => rescaleDivisions(scorePart(document)!, 0, 1n, 2n)).toThrow('invalid source duration');
    const strange = documentOf(`<measure number="1">${note()}<harmony><duration>1</duration></harmony></measure>`);
    expect(() => rescaleDivisions(scorePart(strange)!, 0, 1n, 2n)).toThrow('unsupported timed source element');
  });

  it('refuses beats whose durations are unreadable or disagree, and writes a type where a note has none', () => {
    const document = documentOf(`<measure number="1">${note('', '4')}${note('<chord/>', '2')}</measure>`);
    const group = Array.from(document.getElementsByTagName('note'));
    expect(() => beatTime(group, 4n)).toThrow('inconsistent member durations');
    group[1].getElementsByTagName('duration')[0].textContent = 'x';
    expect(() => beatTime(group, 4n)).toThrow('unsupported source duration');
    // A note with no type gets one, in MusicXML's place for it, and a dot goes after it.
    writeDuration([group[0]], 8, true, 3n);
    const written = group[0];
    expect(written.getElementsByTagName('type')[0].textContent).toBe('eighth');
    expect(written.getElementsByTagName('dot')).toHaveLength(1);
    expect(written.getElementsByTagName('duration')[0].textContent).toBe('3');
    const rest = makeRest(document, '1', 1, 4, 4n);
    expect(rest.getElementsByTagName('rest')).toHaveLength(1);
  });
});
