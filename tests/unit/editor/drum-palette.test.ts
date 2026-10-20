// The drum palette's commands: a ghost note (parenthesised head), and the drum strokes (accent,
// open and closed hi-hat, tremolo strokes, buzz roll) written as the general marks are.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote, inspectMusicXmlMarks, inspectMusicXmlNoteStyle, setMusicXmlGhost, setMusicXmlMarks, setMusicXmlNoteheads } from '../../../app/frontend/music/musicxml-editor';
import { addMusicXmlPart, setEditedPart } from '../../../app/frontend/music/editor/parts';
import { tabStaffOf } from '../../../app/frontend/music/percussionStaff';
import './support';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const score = (source: string) => readMusicXml(source, 'band.musicxml').score;
const { source, partId } = addMusicXmlPart(band, score(band), { name: 'Drums', tuning: [49, 46, 42, 38, 36], program: 0, drums: true });
const drums = addMusicXmlNote(setEditedPart(source, partId), score(setEditedPart(source, partId)), { measure: 0, beat: 0, voice: 0, string: 4, fret: 0 });
const at = { measure: 0, beat: 0, voice: 0 };
// The drum hit as alphaTab draws it from the tab staff.
const hitOf = (xml: string) => tabStaffOf(score(xml).tracks[0])!.bars[0].voices[0].beats[0];

describe('drum ghost note', () => {
  it('draws the head in parentheses, and alphaTab reads it as a ghost note', () => {
    expect(hitOf(drums).notes[0].isGhost).toBe(false);
    const ghost = setMusicXmlGhost(drums, score(drums), [at], true);
    expect(ghost).toMatch(/<notehead parentheses="yes">normal<\/notehead>/);
    expect(inspectMusicXmlNoteStyle(ghost, score(ghost), at).ghost).toBe(true);
    expect(hitOf(ghost).notes[0].isGhost).toBe(true);
  });

  it('takes the parentheses off, and removes a plain head with nothing else on it', () => {
    const ghost = setMusicXmlGhost(drums, score(drums), [at], true);
    const plain = setMusicXmlGhost(ghost, score(ghost), [at], false);
    expect(plain).not.toMatch(/<notehead/);
    expect(inspectMusicXmlNoteStyle(plain, score(plain), at).ghost).toBe(false);
    expect(hitOf(plain).notes[0].isGhost).toBe(false);
    // Taking it off a hit that was never a ghost changes nothing.
    expect(setMusicXmlGhost(drums, score(drums), [at], false)).toBe(drums);
  });

  it('keeps the head shape both ways, and any other attribute on the head', () => {
    const x = setMusicXmlNoteheads(drums, score(drums), [at], 'x');
    const ghostX = setMusicXmlGhost(x, score(x), [at], true);
    expect(ghostX).toMatch(/<notehead parentheses="yes">x<\/notehead>/);
    expect(inspectMusicXmlNoteStyle(ghostX, score(ghostX), at).notehead).toBe('x');
    const back = setMusicXmlGhost(ghostX, score(ghostX), [at], false);
    expect(back).toMatch(/<notehead>x<\/notehead>/);
    const filled = setMusicXmlGhost(drums, score(drums), [at], true).replace('<notehead parentheses="yes">', '<notehead parentheses="yes" filled="yes">');
    expect(setMusicXmlGhost(filled, score(filled), [at], false)).toMatch(/<notehead filled="yes">normal<\/notehead>/);
  });
});

describe('drum strokes', () => {
  it('writes a buzz roll as an unmeasured tremolo, which alphaTab draws as a buzz roll', () => {
    const buzz = setMusicXmlMarks(drums, score(drums), [at], 'buzz-roll', true);
    expect(buzz).toMatch(/<ornaments><tremolo type="unmeasured">0<\/tremolo><\/ornaments>/);
    expect(inspectMusicXmlMarks(buzz, score(buzz), at).marks).toContain('buzz-roll');
    expect(hitOf(buzz).tremoloPicking?.style).toBe(1 /* TremoloPickingStyle.BuzzRoll */);
    expect(setMusicXmlMarks(buzz, score(buzz), [at], 'buzz-roll', false)).not.toMatch(/tremolo/);
  });

  it('replaces a single-note tremolo with a buzz roll (one tremolo at a time)', () => {
    const three = setMusicXmlMarks(drums, score(drums), [at], 'tremolo-3', true);
    const buzz = setMusicXmlMarks(three, score(three), [at], 'buzz-roll', true);
    expect(inspectMusicXmlMarks(buzz, score(buzz), at).marks).toEqual(['buzz-roll']);
  });

  it('writes the accent, the marcato and the tremolo strokes on a hit', () => {
    for (const mark of ['accent', 'marcato', 'tremolo-1', 'tremolo-2', 'tremolo-3'] as const) {
      const marked = setMusicXmlMarks(drums, score(drums), [at], mark, true);
      expect(inspectMusicXmlMarks(marked, score(marked), at).marks).toEqual([mark]);
    }
  });

  it('writes the open and the closed (stopped) hi-hat marks, one at a time', () => {
    const open = setMusicXmlMarks(drums, score(drums), [at], 'open', true);
    expect(open).toMatch(/<technical>.*<open\/><\/technical>/);
    expect(inspectMusicXmlMarks(open, score(open), at).marks).toEqual(['open']);
    const closed = setMusicXmlMarks(open, score(open), [at], 'stopped', true);
    expect(closed).toMatch(/<technical>.*<stopped\/><\/technical>/);
    expect(inspectMusicXmlMarks(closed, score(closed), at).marks).toEqual(['stopped']);
  });
});
