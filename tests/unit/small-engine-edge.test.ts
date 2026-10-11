// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { DURATION_DENOMINATORS, durationTime, planDurationChange, rationalTime } from '../../app/frontend/editor/rhythm';
import { documentKey, emptyHistory, record, sameDocument } from '../../app/frontend/editor/history';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../app/frontend/music/musicxml';
import { parseMeasure } from '../../app/frontend/music/editor/xml';
import { setMusicXmlTwoNoteTremolo } from '../../app/frontend/music/editor/twoNoteTremolo';
import './editor/support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const wide = readMusicXml(tie, 'tie.musicxml').score;

describe('rhythm arithmetic', () => {
  it('refuses a zero denominator and an unknown duration, and leaves an unchanged duration alone', () => {
    expect(() => rationalTime(1n, 0n)).toThrow('Rhythm denominator must be positive.');
    expect(() => durationTime(3 as never)).toThrow('Unsupported note duration.');
    expect(DURATION_DENOMINATORS).toContain(4);
    const quarter = durationTime(4);
    expect(planDurationChange(quarter, quarter, [])).toEqual({ insertRests: [], consumeRests: 0, leaveRests: [] });
  });
});

describe('document history', () => {
  const document = (title: string, source = ''): Record<string, unknown> => ({ version: 1, title, measures: [], tempo: 90, source });
  const entry = (before: unknown, after: unknown, group?: string) => ({ before: { document: before, selection: null }, after: { document: after, selection: null }, description: 'Edit', group }) as never;

  it('remembers only a few long sources when keying, and drops a grouped edit that ends where it began', () => {
    // Long sources are escaped once and remembered; asking about more than eight forgets the oldest.
    for (let index = 0; index < 10; index++) documentKey({ ...document('t'), source: `${'x'.repeat(10_000)}${index}` } as never);
    expect(documentKey({ ...document('t'), source: 'x'.repeat(10_000) + '9' } as never)).toContain('x'.repeat(100));
    expect(sameDocument(document('a') as never, document('a') as never)).toBe(true);
    expect(sameDocument({ ...document('a'), source: 'one' } as never, { ...document('a'), source: 'two' } as never)).toBe(false);
    // Two edits in one group that undo each other leave no step.
    const first = record(emptyHistory(), entry(document('a'), document('b'), 'typing'));
    const back = record(first, entry(document('b'), document('a'), 'typing'));
    expect(back.undo).toHaveLength(0);
  });
});

describe('blank scores and measures', () => {
  const options = { title: 'Blank', tempo: 96, numerator: 4, denominator: 4, measures: 2, tuning: OPEN_G_TUNING };

  it('refuses a sound that is not on the list and a 5th string that starts nowhere sensible', () => {
    expect(() => createBlankMusicXml({ ...options, part: { name: 'Lead', program: 400, tuning: OPEN_G_TUNING } } as never)).toThrow('Choose a sound from the list.');
    expect(() => createBlankMusicXml({ ...options, fifthNut: 7 })).toThrow('The 5th string starts at fret 5');
  });

  it('refuses text that is not a measure', () => {
    expect(() => parseMeasure('<note/>')).toThrow('not a measure');
    expect(() => parseMeasure('<measure')).toThrow();
  });
});

describe('a two-note tremolo', () => {
  const first = { measure: 0, beat: 0, voice: 0 };
  it('needs two notes of the same length, not a rest after the first', () => {
    // The whole note is followed by a quarter note: not the same length.
    expect(() => setMusicXmlTwoNoteTremolo(tie, wide, first, 2)).toThrow('must last the same time');
    // The quarter note is followed by a rest.
    expect(() => setMusicXmlTwoNoteTremolo(tie, wide, { measure: 1, beat: 0, voice: 0 }, 2)).toThrow('joins two notes');
  });
});
