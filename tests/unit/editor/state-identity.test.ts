import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote, applyMusicXmlEdits, musicXmlEditorState } from '../../../app/frontend/music/musicxml-editor';
import { rejectIncompatibleTransitions } from '../../../app/frontend/music/editor/state';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('a note edit checks the source note it was made against', () => {
  const identified = () => {
    const preview = readMusicXml(tie, 'x.musicxml');
    const state = musicXmlEditorState(tie, preview.score, preview.sourceIdentity);
    expect(state.notes[0].sourceIdentity).toBeTruthy();
    return state;
  };

  it('refuses an identity that changed, or one that no longer finds exactly one source note', () => {
    const changed = identified();
    changed.notes[0].fret = 2;
    changed.notes[0].sourceIdentity = { ...changed.notes[0].sourceIdentity!, id: 'another-note' };
    expect(() => applyMusicXmlEdits(tie, changed)).toThrow('source note identity changed');
    const lost = identified();
    lost.notes[0].fret = 2;
    lost.origin!.values = lost.origin!.values.replace(/"address":"[^"]*"/, '"address":"nowhere"');
    expect(() => applyMusicXmlEdits(tie, lost)).toThrow('identity is ambiguous');
  });

  it('refuses a source whose string and fret are no longer the ones that were selected', () => {
    const moved = tie.replace('<fret>0</fret>', '<fret>9</fret>');
    const state = musicXmlEditorState(tie, load(tie));
    state.notes[0].fret = 3;
    state.origin!.source = moved;
    expect(() => applyMusicXmlEdits(moved, state)).toThrow('no longer matches the selected fret');
  });
});

describe('applying an edit to a state with no record of the original', () => {
  it('writes the string and fret into a note that has no technical element yet', () => {
    const state = musicXmlEditorState(tie, load(tie));
    state.origin = undefined;
    state.notes[0].fret = 3;
    const bare = tie.replace(/<notations><technical><string>4<\/string><fret>0<\/fret><\/technical><\/notations>/, '');
    expect(bare).not.toBe(tie);
    expect(applyMusicXmlEdits(bare, state, [0])).toContain('<fret>3</fret>');
  });

  it('writes a changed fret into a note whose technical element sits directly under it', () => {
    const state = musicXmlEditorState(tie, load(tie));
    state.origin = undefined;
    state.notes[0].fret = 3;
    const loose = tie.replace(/<notations>(<technical><string>4<\/string><fret>0<\/fret><\/technical>)<\/notations>/, '$1');
    expect(loose).not.toBe(tie);
    const written = applyMusicXmlEdits(loose, state, [0]);
    expect(written).toContain('<fret>3</fret>');
    expect(written).toMatch(/<notations><technical><string>4<\/string><fret>3<\/fret><\/technical><\/notations>/);
  });

  it('refuses a fret the 5th string cannot play', () => {
    const blank = createBlankMusicXml({ title: 'Fifth', tempo: 96, numerator: 4, denominator: 4, measures: 1, tuning: OPEN_G_TUNING });
    const noted = addMusicXmlNote(blank, load(blank), { measure: 0, beat: 0, voice: 0, string: 3, fret: 0 });
    const state = musicXmlEditorState(noted, load(noted));
    state.origin = undefined;
    state.notes[0].string = 5;
    state.notes[0].fret = 3;
    expect(() => applyMusicXmlEdits(noted, state, [0])).toThrow('The 5th string starts at the 5th fret');
  });

  it('lets a note with no technical element go through the transition check', () => {
    const document = parseDocument(tie);
    const plain = document.createElement('note');
    document.documentElement.appendChild(plain);
    expect(() => rejectIncompatibleTransitions([plain])).not.toThrow();
  });
});
