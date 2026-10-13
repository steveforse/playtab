import { model } from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import { computeLinkedStaffNotes, computeTabNoteRecords, modelNotes } from '../../../app/frontend/music/editor/records';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const note = (staff: number, extra = '') => `<note>${extra}<pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><staff>${staff}</staff><notations><technical><string>1</string><fret>0</fret></technical></notations></note>`;

describe('source records from incomplete imports', () => {
  it('keeps an orphan chord addressable as the first source beat', () => {
    const document = parseDocument(`<score-partwise><part><measure>${note(1, '<chord/>')}</measure></part></score-partwise>`);
    expect(computeTabNoteRecords(document)).toMatchObject([{ beat: 0, chordMember: 1, string: 1, fret: 0 }]);
    expect(computeLinkedStaffNotes(document)(document.getElementsByTagName('note')[0])).toEqual([]);
    const grace = parseDocument(`<score-partwise><part><measure>${note(1, '<chord/><grace/>')}</measure></part></score-partwise>`);
    expect(computeTabNoteRecords(grace)).toMatchObject([{ beat: 0, chordMember: 1, grace: true, graceGroup: 0, graceIndex: 0 }]);
  });

  it('returns no linked notes when no part exists', () => {
    const document = parseDocument('<score-partwise/>');
    expect(computeLinkedStaffNotes(document)(document.documentElement)).toEqual([]);
    expect(computeTabNoteRecords(document)).toEqual([]);
    expect(modelNotes(new model.Score())).toEqual([]);
  });

  it('matches pairs with forward timing and a prior empty attributes block', () => {
    const document = parseDocument(`<score-partwise><part><measure><attributes/></measure><measure><attributes><staff-details number="2"><staff-lines>1</staff-lines></staff-details></attributes><forward><duration>1</duration></forward>${note(1)}<backup><duration>2</duration></backup><forward><duration>1</duration></forward>${note(2)}</measure></part></score-partwise>`);
    const notes = Array.from(document.getElementsByTagName('note'));
    expect(computeLinkedStaffNotes(document)(notes[1])).toEqual([notes[0]]);
    const missingPitch = parseDocument(`<score-partwise><part><measure>${note(1).replace('<step>C</step>', '')}</measure></part></score-partwise>`);
    expect(computeLinkedStaffNotes(missingPitch)(missingPitch.getElementsByTagName('note')[0])).toEqual([]);
  });

  it('refuses unsafe paired timing when imported divisions overflow a numeric clock', () => {
    const document = parseDocument(`<score-partwise><part><measure><attributes><divisions>${'9'.repeat(400)}</divisions><staff-details number="2"><staff-lines>1</staff-lines></staff-details></attributes>${note(1)}<backup><duration>1</duration></backup>${note(2)}</measure></part></score-partwise>`);
    const notes = Array.from(document.getElementsByTagName('note'));
    expect(() => computeLinkedStaffNotes(document)(notes[1])).toThrow('cannot be uniquely matched');
  });
});
