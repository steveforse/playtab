import { describe, expect, it } from 'vitest';
import { child, parseDocument, parseMeasure, pitchMidi, readDocument, scorePart, setPitch, tabFretOf, tabStringOf, tuningMidi } from '../../../app/frontend/music/editor/xml';
import './support';

const element = (source: string) => new DOMParser().parseFromString(source, 'application/xml').documentElement;

describe('MusicXML boundary helpers', () => {
  it('returns an unassigned position for rests without technical string or fret data', () => {
    const rest = element('<note><rest/><duration>4</duration></note>');
    expect(tabStringOf(rest)).toBe(0);
    expect(tabFretOf(rest)).toBe(0);
  });
  it('rejects parser errors and wrong document or clipboard roots', () => {
    expect(() => readDocument('<score-partwise><parsererror/></score-partwise>')).toThrow('Invalid MusicXML');
    expect(() => parseDocument('<measure/>')).toThrow('Invalid MusicXML');
    expect(() => parseMeasure('<score-partwise/>')).toThrow('not a measure');
    expect(() => parseMeasure('<measure><parsererror/></measure>')).toThrow('not a measure');
  });

  it('falls back to a fretted part when the saved edited part is no longer editable', () => {
    const document = parseDocument(`<score-partwise><identification><miscellaneous>
      <miscellaneous-field name="playtab-edited-part">P2</miscellaneous-field>
      </miscellaneous></identification><part id="P1"><measure><attributes><staff-details><staff-lines>5</staff-lines></staff-details></attributes></measure></part>
      <part id="P2"><measure/></part></score-partwise>`);
    expect(scorePart(document)?.getAttribute('id')).toBe('P1');
  });

  it('reports absent or invalid note pitches without inventing a MIDI value', () => {
    expect(pitchMidi(undefined)).toBeNull();
    for (const body of ['<step>H</step><octave>4</octave>', '<step>C</step><octave>4.5</octave>', '<step>C</step><octave>4</octave><alter>0.5</alter>']) {
      expect(pitchMidi(element(`<pitch>${body}</pitch>`))).toBeNull();
    }
    expect(pitchMidi(element('<pitch><step>C</step><octave>4</octave><alter>1</alter></pitch>'))).toBe(61);
  });

  it('reports invalid tuning pitches and preserves explicit chromatic tuning', () => {
    for (const body of ['<tuning-step>H</tuning-step><tuning-octave>4</tuning-octave>', '<tuning-step>C</tuning-step><tuning-octave>4.5</tuning-octave>', '<tuning-step>C</tuning-step><tuning-octave>4</tuning-octave><tuning-alter>0.5</tuning-alter>']) {
      expect(tuningMidi(element(`<staff-tuning>${body}</staff-tuning>`))).toBeNull();
    }
    expect(tuningMidi(element('<staff-tuning><tuning-step>C</tuning-step><tuning-octave>4</tuning-octave><tuning-alter>1</tuning-alter></staff-tuning>'))).toBe(61);
  });

  it('creates a sharp pitch in MusicXML order when the original pitch has no octave', () => {
    const note = element('<note><pitch><step>D</step></pitch></note>');
    setPitch(note, 61);
    const pitch = child(note, 'pitch')!;
    expect(Array.from(pitch.childNodes).filter(node => node.nodeType === 1).map(node => node.nodeName)).toEqual(['step', 'alter', 'octave']);
    expect(pitchMidi(pitch)).toBe(61);
  });
});
