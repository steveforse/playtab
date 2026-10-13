import { describe, expect, it } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { model } from '@coderline/alphatab';
import { directiveTempo, ensureHeader, inspectScoreHeader, previewTuningConflicts, readFeel,
  scoreTuningState, setDirectiveTempo, writeFeel } from '../../../app/frontend/music/editor/settings';

const parse = (source: string) => new DOMParser().parseFromString(source, 'application/xml') as unknown as Document;
const serialize = (document: Document) => new XMLSerializer().serializeToString(document as unknown as Parameters<XMLSerializer['serializeToString']>[0]);

describe('score settings with incomplete imported metadata', () => {
  it('defaults malformed capo and key numbers and treats a zero spike as unset', () => {
    const document = parse('<score-partwise><identification><miscellaneous><miscellaneous-field name="playtab-fifth-string-capo">0</miscellaneous-field></miscellaneous></identification>'
      + '<part><measure><attributes><key><fifths>unknown</fifths></key><staff-details><capo>unknown</capo></staff-details></attributes></measure></part></score-partwise>');
    const header = inspectScoreHeader(document, document.getElementsByTagName('measure')[0], 1);
    expect(header).toMatchObject({ capo: 0, fifthCapo: null, keyFifths: 0, composer: '', arranger: '', subtitle: '' });
  });

  it('inserts headers into an empty root and reuses an existing header', () => {
    const document = parse('<score-partwise/>');
    const work = ensureHeader(document, 'work');
    expect(ensureHeader(document, 'work')).toBe(work);
    ensureHeader(document, 'identification');
    expect(serialize(document)).toBe('<score-partwise><work/><identification/></score-partwise>');
  });

  it('rejects tuning configuration without a part and returns no preview conflicts', () => {
    const document = parse('<score-partwise/>');
    expect(() => scoreTuningState(document, new model.Score())).toThrow('This score has no part to configure.');
    expect(previewTuningConflicts(document, [64, 59, 55, 50, 45, 40])).toHaveLength(0);
  });

  it('reads and updates a metronome without adding a missing sound element', () => {
    const document = parse('<direction><direction-type><metronome><per-minute>89.6</per-minute></metronome></direction-type></direction>');
    expect(directiveTempo(document.documentElement)).toBe(90);
    setDirectiveTempo(document.documentElement, 108);
    expect(directiveTempo(document.documentElement)).toBe(108);
    expect(document.getElementsByTagName('sound').length).toBe(0);
    expect(directiveTempo(parse('<direction><sound tempo="unknown"/></direction>').documentElement)).toBeNull();
    expect(directiveTempo(parse('<direction/>').documentElement)).toBeNull();
  });

  it('writes straight feel into an otherwise empty measure and removes it cleanly', () => {
    const document = parse('<measure/>');
    writeFeel(document, document.documentElement, 'straight');
    expect(serialize(document)).toContain('<sound><swing><straight/></swing></sound>');
    expect(readFeel(document.documentElement)).toBe('straight');
    writeFeel(document, document.documentElement, null);
    expect(serialize(document)).toBe('<measure/>');
  });

  it('defaults unknown swing ratios to straight and preserves other sound data', () => {
    const document = parse('<measure><sound tempo="100"><swing><first>4</first><second>1</second></swing><dynamics>80</dynamics></sound></measure>');
    expect(readFeel(document.documentElement)).toBe('straight');
    writeFeel(document, document.documentElement, null);
    expect(serialize(document)).toBe('<measure><sound tempo="100"><dynamics>80</dynamics></sound></measure>');
  });
});
