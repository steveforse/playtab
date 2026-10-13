import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { DOMParser } from '@xmldom/xmldom';
import { applyFifthStringCapo, documentFifthStringNeck, fifthStringNeck, markFifthStringNeck, neckFretError, openTabTuning, writtenFret, writtenFretPitch } from '../../../app/frontend/music/editor/tuning';

const document = (contents: string) => new DOMParser().parseFromString(contents, 'application/xml') as unknown as Document;
const tunings = Array.from({ length: 5 }, (_, index) => `<staff-tuning line="${index + 1}"/>`).join('');
const source = (field: string, attributes = '', listed = '') => `<score-partwise><identification><miscellaneous>${field}</miscellaneous></identification>${listed}<part id="P1"><measure><attributes>${attributes}${tunings}</attributes></measure></part></score-partwise>`;

describe('fifth-string tuning boundaries', () => {
  it('leaves implicit or invalid capo settings alone', () => {
    const score = new model.Score();
    const staff = new model.Staff();
    staff.stringTuning = new model.Tuning('Open G', [67, 50, 55, 59, 62], false);
    staff.capo = 2;
    applyFifthStringCapo(score, staff, '');
    expect(staff.tuning).toEqual([67, 50, 55, 59, 62]);
    applyFifthStringCapo(score, staff, '<miscellaneous-field name="playtab-fifth-string-capo">7.5</miscellaneous-field>');
    expect(staff.tuning).toEqual([67, 50, 55, 59, 62]);
    markFifthStringNeck(score, staff, '<miscellaneous-field name="playtab-fifth-string-capo">7</miscellaneous-field>');
    applyFifthStringCapo(score, staff, '<miscellaneous-field name="playtab-fifth-string-capo">7</miscellaneous-field>');
    expect(staff.tuning).toEqual([67, 50, 55, 59, 62]);
    expect((score as model.Score & { playtabFifthStringNeck?: boolean }).playtabFifthStringNeck).toBeUndefined();
    expect(fifthStringNeck(score)).toBe(false);
    markFifthStringNeck(score, staff, '<miscellaneous-field name="playtab-fifth-string-capo">none</miscellaneous-field>');
    expect(fifthStringNeck(score)).toBe(true);
    expect(openTabTuning(score)).toEqual([]);
  });

  it('rejects only the fretted range below a neck-numbered fifth string nut', () => {
    expect(neckFretError(5, 1, true)).toContain('6 or higher');
    expect(neckFretError(5, 5, true)).toContain('6 or higher');
    expect(neckFretError(5, 0, true)).toBeNull();
    expect(neckFretError(5, 6, true)).toBeNull();
    expect(neckFretError(5, 1, false)).toBeNull();
    expect(neckFretError(1, 1, true)).toBeNull();
    expect(writtenFret(5, 2, true)).toBe(7);
    expect(writtenFretPitch([62, 59, 55, 50, 67], 5, writtenFret(5, 2, true), true)).toBe(69);
    expect(writtenFret(5, 0, true)).toBe(0);
    expect(writtenFret(5, 2, false)).toBe(2);
    expect(writtenFret(1, 2, true)).toBe(2);
  });

  it('requires a tuned part and distinguishes default numeric and absent fifth-string capos', () => {
    expect(documentFifthStringNeck(document('<score-partwise/>'))).toBe(false);
    expect(documentFifthStringNeck(document('<score-partwise><part><measure/></part></score-partwise>'))).toBe(false);
    expect(documentFifthStringNeck(document(source('')))).toBe(true);
    expect(documentFifthStringNeck(document(source('', '<capo>2</capo>')))).toBe(false);
    expect(documentFifthStringNeck(document(source('<miscellaneous-field name="playtab-fifth-string-capo">none</miscellaneous-field>', '<capo>2</capo>')))).toBe(true);
    expect(documentFifthStringNeck(document(source('<miscellaneous-field name="playtab-fifth-string-capo">7</miscellaneous-field>')))).toBe(false);
    const drums = '<part-list><score-part id="P1"><midi-instrument><midi-channel>10</midi-channel></midi-instrument></score-part></part-list>';
    expect(documentFifthStringNeck(document(source('', '', drums)))).toBe(false);
  });
});
