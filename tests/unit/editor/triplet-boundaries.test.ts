import { describe, expect, it } from 'vitest';
import { inspectMusicXmlTriplet, tupletSizeOf, removableTripletRest, setTripletRatio, shiftedBeatProtection, tripletStart } from '../../../app/frontend/music/editor/durations';
import { child, children, text } from '../../../app/frontend/music/editor/xml';
import './support';

const note = (body: string) => new DOMParser().parseFromString(`<note>${body}</note>`, 'application/xml').documentElement;
const ratio = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
const rest = (extra = '') => note(`<rest/><duration>1</duration><type>eighth</type>${ratio}${extra}`);

describe('triplet and shifted-beat boundaries', () => {
  it('preserves incomplete imported triplets without crashing the inspector', () => {
    const source = `<score-partwise><part id="P1"><measure><note><rest/><duration>1</duration><type>eighth</type>${ratio}<notations><tuplet type="start"/></notations></note></measure></part></score-partwise>`;
    expect(inspectMusicXmlTriplet(source, { measure: 0, beat: 0, voice: 0 })).toEqual({ triplet: false, canRemove: false });
    expect(tripletStart([[rest('<notations><tuplet type="start"/></notations>')]], 0)).toBeNull();
  });

  it('locates complete unmarked runs and rejects partial or mixed ratios', () => {
    const groups = Array.from({ length: 6 }, () => [rest()]);
    expect(tripletStart(groups, 0)).toBe(0);
    expect(tripletStart(groups, 2)).toBe(0);
    expect(tripletStart(groups, 4)).toBe(3);
    expect(tripletStart(groups.slice(0, 2), 1)).toBeNull();
    expect(tripletStart(groups, 20)).toBeNull();
    expect(tupletSizeOf([])).toBeNull();
    expect(tupletSizeOf([note('<rest/>')])).toBeNull();
    expect(tupletSizeOf([note(ratio.replace('<normal-notes>2', '<normal-notes>4'))])).toBeNull();
    expect(tupletSizeOf([note(ratio.replace('<actual-notes>3', '<actual-notes>5'))])).toBeNull();
  });

  it('removes only ordinary triplet rests whose attachments can be reconstructed', () => {
    expect(removableTripletRest([rest()])).toBe(true);
    expect(removableTripletRest([rest('<notations><tuplet type="stop"/></notations>')])).toBe(true);
    expect(removableTripletRest([rest(), rest()])).toBe(false);
    expect(removableTripletRest([note(`<pitch><step>C</step><octave>4</octave></pitch>${ratio}`)])).toBe(false);
    expect(removableTripletRest([note('<rest/>')])).toBe(false);
    expect(removableTripletRest([rest('<dot/>')])).toBe(false);
    expect(removableTripletRest([rest('<notations><articulations><accent/></articulations></notations>')])).toBe(false);
  });

  it('writes or replaces the ratio in MusicXML order before staff and notations', () => {
    for (const body of ['<rest/>', '<rest/><staff>1</staff>', '<rest/><notations/>', `<rest/>${ratio}`]) {
      const target = note(body);
      setTripletRatio(target, 16);
      const modification = child(target, 'time-modification')!;
      expect(text(child(modification, 'actual-notes'))).toBe('3');
      expect(text(child(modification, 'normal-notes'))).toBe('2');
      expect(text(child(modification, 'normal-type'))).toBe('16th');
      expect(children(target).filter(item => item.localName === 'time-modification')).toHaveLength(1);
      const names = children(target).map(item => item.localName);
      for (const after of ['staff', 'notations']) if (names.includes(after)) expect(names.indexOf('time-modification')).toBeLessThan(names.indexOf(after));
    }
  });

  it('refuses to shift grace, tuplet, span and unfamiliar annotation data', () => {
    expect(shiftedBeatProtection([note('<rest/>')])).toBeNull();
    for (const body of ['<grace/>', ratio]) expect(shiftedBeatProtection([note(body)])).toContain('grace or tuplet');
    for (const body of ['<tie/>', '<beam/>', '<lyric/>', '<notations><tied/></notations>', '<notations><slide/></notations>', '<notations><technical><hammer-on/></technical></notations>', '<notations><technical><pull-off/></technical></notations>']) {
      expect(shiftedBeatProtection([note(body)])).toContain('protected span or annotation');
    }
    expect(shiftedBeatProtection([note('<future-attachment/>')])).toContain('unsupported attachment');
  });
});
