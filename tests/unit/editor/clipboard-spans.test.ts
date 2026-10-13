import { describe, expect, it } from 'vitest';
import { attributeValues, crossingSpans, effectiveTabTuning } from '../../../app/frontend/music/editor/clipboard';
import { parseDocument, serializeDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const measure = (body: string) => parseDocument(`<score-partwise><part id="P1"><measure number="1">${body}</measure></part></score-partwise>`).getElementsByTagName('measure')[0];
const note = (marker: string) => `<note><pitch><step>D</step><octave>3</octave></pitch><voice>1</voice><notations><technical><string>4</string><fret>0</fret>${marker}</technical></notations></note>`;

describe('clipboard passage edges', () => {
  it('removes crossing glissando and hammer-on endpoints and reports each excluded span', () => {
    for (const [name, description] of [['glissando', 'a slide that crosses the passage edge'], ['hammer-on', 'a hammer-on/pull-off that crosses the passage edge']] as const) {
      const original = measure(note(`<${name} type="stop" number="2"/>`));
      const copy = original.cloneNode(true) as Element;
      expect(crossingSpans([original], [copy])).toEqual([description]);
      expect(copy.getElementsByTagName(name)).toHaveLength(0);
      expect(original.getElementsByTagName(name)).toHaveLength(1);
    }
  });

  it('preserves a complete internal slide and ignores unsupported marker types', () => {
    const original = measure(note('<slide type="start"/>') + note('<slide type="stop"/>') + note('<slide type="continue"/>'));
    const copy = original.cloneNode(true) as Element;
    expect(crossingSpans([original], [copy])).toEqual([]);
    expect(copy.getElementsByTagName('slide')).toHaveLength(3);
  });

  it('handles a copied endpoint that has already been removed', () => {
    const original = measure(note('<pull-off type="start"/>'));
    const copy = measure(note(''));
    expect(crossingSpans([original], [copy])).toEqual(['a hammer-on/pull-off that crosses the passage edge']);
    expect(copy.getElementsByTagName('pitch')).toHaveLength(1);
  });

  it('ignores malformed and out-of-range tuning lines without changing the fallback array', () => {
    const original = measure('<attributes><staff-details><staff-tuning line="1"><tuning-step>E</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>'
      + '<staff-tuning line="0"><tuning-step>A</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>'
      + '<staff-tuning line="9"><tuning-step>A</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>'
      + '<staff-tuning line="2"><tuning-step>unknown</tuning-step></staff-tuning></staff-details></attributes>');
    const fallback = [62, 50];
    expect(effectiveTabTuning([original], 0, 1, fallback)).toEqual([62, 52]);
    expect(fallback).toEqual([62, 50]);
    expect(attributeValues(undefined).size).toBe(0);
    expect(serializeDocument(original.ownerDocument!)).toContain('<tuning-step>unknown</tuning-step>');
  });
});
