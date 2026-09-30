import { describe, expect, it } from 'vitest';
import { protectedNoteAttachment } from '../../../app/frontend/music/editor/notes';
import './support';

const note = (labels: string[]) => new DOMParser().parseFromString(
  `<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><notations><technical><string>1</string><fret>0</fret>${labels.map(label => `<other-technical>${label}</other-technical>`).join('')}</technical></notations></note>`,
  'application/xml').documentElement;

describe('TEF fields kept on a note', () => {
  it('go with the note, so it can be edited or removed', () => {
    for (const label of ['TEF annotation 18', 'TEF fingering code 12', 'TEF duration code 9 of 256', 'TEF effect1 33', 'TEF effect2 4', 'TEF dynamic 3']) {
      expect(protectedNoteAttachment(note([label]))).toBeNull();
    }
    expect(protectedNoteAttachment(note(['Something else']))).toBe('other-technical');
  });
});
