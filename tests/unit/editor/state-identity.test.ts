import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { applyMusicXmlEdits, musicXmlEditorState } from '../../../app/frontend/music/musicxml-editor';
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
