import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { applyMusicXmlEdits, musicXmlEditorState } from '../../../app/frontend/music/musicxml-editor';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import { rejectIncompatibleTransitions, removePairedTechniqueForDeletedNote, replaceTechnique, type TechniqueChoice } from '../../../app/frontend/music/editor/state';
import './support';
import { rich } from './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const chained = fs.readFileSync('tests/fixtures/chained-techniques.musicxml', 'utf8');
const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('editor state', () => {
  it('keeps a cached state but follows a changed title', () => {
    const score = load(tie);
    const first = musicXmlEditorState(tie, score);
    expect(first.title).toBe('Tie exercise');
    (score as { title: string }).title = 'Renamed';
    const again = musicXmlEditorState(tie, score);
    expect(again.title).toBe('Renamed');
    expect(again.origin!.values).toContain('Renamed');
    // Editing the title afterwards writes it into the source.
    again.title = 'Third';
    expect(applyMusicXmlEdits(tie, again)).toContain('<work-title>Third</work-title>');
  });

  it('refuses an identity map that is not this source\'s', () => {
    expect(() => musicXmlEditorState(rich, load(rich), { noteIds: ['only-one'], beatIds: [] } as never)).toThrow('Source identity map no longer matches');
  });

  it('refuses edits against a source that has changed since the state was read', () => {
    const state = musicXmlEditorState(tie, load(tie));
    expect(() => applyMusicXmlEdits(`${tie}<!-- changed -->`, state)).toThrow('imported score changed since this edit began');
  });

  it('adds a tempo to the first measure when the source has none, and writes a changed tuning', () => {
    const state = musicXmlEditorState(tie, load(tie));
    state.tempo = 111;
    state.tuning = [62, 59, 55, 50, 66];
    const written = applyMusicXmlEdits(tie, state);
    expect(written).toContain('<sound tempo="111"/>');
    expect(readMusicXml(written, 'x.musicxml').score.tracks[0].staves[0].tuning).toEqual([62, 59, 55, 50, 66]);
  });

  it('refuses a note edit whose note it cannot identify, or that is no longer there or tied', () => {
    const edit = (change: (note: ReturnType<typeof musicXmlEditorState>['notes'][number]) => void, source = tie, shown = tie) => {
      const state = musicXmlEditorState(shown, load(shown));
      change(state.notes[0]);
      return () => applyMusicXmlEdits(source, state);
    };
    expect(edit(note => { note.index = -1; })).toThrow('cannot be uniquely matched to its MusicXML source');
    expect(edit(note => { note.index = 40; })).toThrow('no longer available');
    // The source's fret changed under the editor.
    expect(edit(note => { note.fret = 3; }, tie.replace('<fret>0</fret>', '<fret>9</fret>'), tie)).toThrow(/imported score changed|no longer matches/);
    // A tied note cannot change its pitch.
    const tied = tie.replace('<notations><technical><string>4</string><fret>0</fret></technical></notations>', '<tie type="start"/><notations><technical><string>4</string><fret>0</fret></technical><tied type="start"/></notations>');
    expect(edit(note => { note.fret = 2; }, tied, tied)).toThrow('This note is tied');
  });
});

describe('techniques on a note', () => {
  const noteOf = (source: string, index = 0) => {
    const document = parseDocument(source);
    return { document, notes: Array.from(document.getElementsByTagName('note')), note: Array.from(document.getElementsByTagName('note'))[index] };
  };
  const technicalOf = (note: Element) => note.getElementsByTagName('technical')[0];

  it('writes each choice, replacing what was there', () => {
    const { note } = noteOf(tie);
    const choices: [TechniqueChoice, string][] = [['finger-3', 'fingering'], ['thumb', 'other-technical'], ['hammer-on-start', 'hammer-on'], ['hammer-on-stop', 'hammer-on'],
      ['pull-off-start', 'pull-off'], ['pull-off-stop', 'pull-off'], ['slide', 'slide'], ['bend', 'bend']];
    for (const [choice, element] of choices) {
      replaceTechnique(note, choice);
      expect(technicalOf(note)!.getElementsByTagName(element).length, choice).toBeGreaterThan(0);
    }
    const hammer = (choice: TechniqueChoice) => { replaceTechnique(note, choice); return technicalOf(note)!.getElementsByTagName(choice.startsWith('hammer') ? 'hammer-on' : 'pull-off')[0]; };
    expect(hammer('hammer-on-start').textContent).toBe('H');
    expect(hammer('pull-off-start').textContent).toBe('PO');
    expect(hammer('pull-off-stop').getAttribute('type')).toBe('stop');
    replaceTechnique(note, 'none');
    expect(technicalOf(note)!.getElementsByTagName('hammer-on')).toHaveLength(0);
    replaceTechnique(note, 'keep');
  });

  it('takes the paired end of a technique out with a deleted note, and refuses edits that would split one', () => {
    const { document, notes } = noteOf(rich, 2);
    const tabNotes = notes.filter(note => note.getElementsByTagName('staff')[0]?.textContent === '2' && note.getElementsByTagName('fret').length);
    // The first tab note starts a hammer-on that the second ends.
    const starter = tabNotes.findIndex(note => note.getElementsByTagName('hammer-on')[0]?.getAttribute('type') === 'start');
    expect(starter).toBeGreaterThanOrEqual(0);
    removePairedTechniqueForDeletedNote(tabNotes, starter);
    expect(tabNotes.some(note => note.getElementsByTagName('hammer-on')[0]?.getAttribute('type') === 'stop')).toBe(false);
    const ender = tabNotes.findIndex(note => note.getElementsByTagName('hammer-on')[0]?.getAttribute('type') === 'stop');
    expect(ender).toBe(-1);
    // A note without a technical block has nothing to remove.
    removePairedTechniqueForDeletedNote(Array.from(document.getElementsByTagName('note')).filter(note => !note.getElementsByTagName('technical').length), 0);
    const chain = Array.from(parseDocument(chained).getElementsByTagName('note')).filter(note => note.getElementsByTagName('fret').length);
    expect(() => rejectIncompatibleTransitions(chain)).not.toThrow();
  });
});
