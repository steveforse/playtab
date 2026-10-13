import { describe, expect, it, vi } from 'vitest';
import { chordName, setChords, setLyrics, setMeasureCount, setWords, techniqueOf, updateChord,
  removePairedTechniqueForDeletedNote, rejectIncompatibleTransitions } from '../../../app/frontend/music/editor/state';
import { parseDocument, serializeDocument } from '../../../app/frontend/music/editor/xml';
import './support';
import fs from 'node:fs';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { applyMusicXmlEdits, applyScoreSettings, confirmMusicXmlFret, editorValues, musicXmlEditorState } from '../../../app/frontend/music/editor/state';

const source = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const read = () => readMusicXml(source, 'state.musicxml').score;

describe('imported editor metadata', () => {
  it('reads harmony without a root wrapper and preserves unfamiliar kinds', () => {
    const harmony = (body: string) => parseDocument(`<score-partwise><harmony>${body}</harmony></score-partwise>`).getElementsByTagName('harmony')[0];
    expect(chordName(harmony('<root-step>C</root-step><root-alter>1</root-alter><kind>major</kind>'))).toBe('C♯');
    expect(chordName(harmony('<root-step>B</root-step><root-alter>-1</root-alter><kind>quartal</kind>'))).toBe('B♭quartal');
    expect(chordName(harmony('<root><root-step>A</root-step></root><kind>minor</kind>'))).toBe('Am');
    const unknown = harmony('');
    expect(updateChord(unknown, 'Cadd9')).toBe(true);
    expect(chordName(unknown)).toBe('Cadd9');
    expect(updateChord(unknown, 'Bbmaj7')).toBe(true);
    expect(chordName(unknown)).toBe('B♭maj7');
  });

  it('defaults an untyped hammer-on to start and preserves unrecognized technique text', () => {
    const note = (technical: string) => parseDocument(`<score-partwise><note><notations><technical>${technical}</technical></notations></note></score-partwise>`).getElementsByTagName('note')[0];
    expect(techniqueOf(note('<hammer-on>H</hammer-on>'))).toBe('hammer-on-start');
    expect(techniqueOf(note('<other-technical>unsupported source marking</other-technical>'))).toBe('keep');
    expect(techniqueOf(note('<other-technical>TEF fingering Thumb</other-technical>'))).toBe('thumb');
  });

  it('ignores new words and chords when no destination measure exists', () => {
    for (const source of ['<score-partwise/>', '<score-partwise><part id="P1"/></score-partwise>']) {
      const document = parseDocument(source);
      setWords(document, ['Verse']);
      setChords(document, ['G']);
      setMeasureCount(document, 2);
      expect(serializeDocument(document)).toBe(source);
    }
  });

  it('keeps invalid chord additions out and replaces or removes existing metadata', () => {
    const document = parseDocument('<score-partwise><part id="P1"><measure number="1"><direction><direction-type><words>Old</words></direction-type></direction>'
      + '<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony></measure></part></score-partwise>');
    setWords(document, ['New', 'Chorus']);
    expect(Array.from(document.getElementsByTagName('words')).map(item => item.textContent)).toEqual(['New', 'Chorus']);
    setChords(document, ['G', 'not a chord']);
    expect(document.getElementsByTagName('harmony')).toHaveLength(1);
    expect(chordName(document.getElementsByTagName('harmony')[0])).toBe('G');
    setWords(document, []);
    setChords(document, []);
    expect(document.getElementsByTagName('words')).toHaveLength(0);
    expect(document.getElementsByTagName('harmony')).toHaveLength(0);
  });

  it('creates and clears lyrics without deleting other miscellaneous fields', () => {
    const document = parseDocument('<score-partwise><identification><miscellaneous><miscellaneous-field name="other">keep</miscellaneous-field></miscellaneous></identification></score-partwise>');
    setLyrics(document, '  Sing along  ');
    expect(document.getElementsByTagName('miscellaneous-field')[1].textContent).toBe('LYRICS & CHORDS\n\nSing along');
    setLyrics(document, ' ');
    expect(document.getElementsByTagName('miscellaneous-field')).toHaveLength(1);
    expect(document.getElementsByTagName('miscellaneous-field')[0].textContent).toBe('keep');
  });

  it('extends an unadorned measure using default divisions', () => {
    const document = parseDocument('<score-partwise><part id="P1"><measure number="1"><note><rest/><duration>4</duration></note></measure></part></score-partwise>');
    setMeasureCount(document, 2);
    const added = document.getElementsByTagName('measure')[1];
    expect(added.getAttribute('number')).toBe('2');
    expect(added.getElementsByTagName('duration')[0].textContent).toBe('4');
    expect(added.getElementsByTagName('type')[0].textContent).toBe('whole');
  });

  it('marks rendered notes without a unique source counterpart as uneditable', () => {
    const shown = read();
    const missing = source.replace('<string>4</string>', '');
    const state = musicXmlEditorState(missing, shown);
    expect(state.notes[0]).toMatchObject({ index: -1, technique: 'none', sourceIdentity: undefined });
    state.notes[0].fret = 2;
    expect(() => applyMusicXmlEdits(missing, state)).toThrow('cannot be uniquely matched');
    const unplayable = read();
    unplayable.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].string = 0;
    expect(musicXmlEditorState(source, unplayable).notes[0].string).toBe(1);
  });

  it('uses an identity without its optional address and keeps the original source immutable', () => {
    const state = musicXmlEditorState(source, read());
    delete state.notes[0].sourceIdentity!.address;
    state.origin!.values = JSON.stringify(editorValues(state));
    state.notes[0].fret = 2;
    expect(applyMusicXmlEdits(source, state)).toContain('<fret>2</fret>');
    expect(source).not.toContain('<fret>2</fret>');
  });

  it('skips unavailable legacy notes and uses the default tuning when none was supplied', () => {
    const state = musicXmlEditorState(source, read());
    state.origin = undefined;
    state.tuning = [];
    state.notes[0].fret = 2;
    state.notes.push({ ...state.notes[0], index: 99 });
    const result = applyMusicXmlEdits(source, state, [0, 99]);
    expect(result).toContain('<fret>2</fret>');
    expect(result).toContain('<step>E</step><octave>3</octave>');
  });

  it('reads an empty model without inventing a rendered tuning', () => {
    const state = musicXmlEditorState('<score-partwise/>', new model.Score());
    expect(state).toMatchObject({ notes: [], tuning: [], lyricsSection: '', annotations: [], chords: [] });
    const silent = read();
    vi.spyOn(silent, 'tempo', 'get').mockReturnValue(0);
    expect(musicXmlEditorState(source, silent).tempo).toBe(96);
    const fractional = read();
    vi.spyOn(fractional, 'tempo', 'get').mockReturnValue(90.5);
    expect(musicXmlEditorState(source, fractional).tempo).toBe(96);
  });

  it('writes header settings without inventing a missing part and leaves unusable tuning lines alone', () => {
    const document = parseDocument('<score-partwise/>');
    const state = musicXmlEditorState(source, read());
    applyScoreSettings(document, state, null);
    expect(document.getElementsByTagName('work-title')[0].textContent).toBe('Tie exercise');
    expect(document.getElementsByTagName('sound')).toHaveLength(0);
    const sparse = parseDocument('<score-partwise><part><measure><attributes><staff-details>'
      + '<staff-tuning><tuning-step>C</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>'
      + '<staff-tuning line="99"><tuning-step>C</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>'
      + '</staff-details></attributes></measure></part></score-partwise>');
    applyScoreSettings(sparse, { ...state, tuning: [52] }, null);
    expect(sparse.getElementsByTagName('tuning-step')[0].textContent).toBe('E');
    expect(sparse.getElementsByTagName('tuning-step')[1].textContent).toBe('C');
  });

  it('confirms a direct technical review mark and leaves an unmatched rendered note untouched', () => {
    const score = read();
    const id = score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].id;
    const marked = source.replace(/<notations>(<technical>[\s\S]*?<\/technical>)<\/notations>/, '$1')
      .replace('</technical>', '<other-technical>Playtab check fret</other-technical></technical>');
    expect(confirmMusicXmlFret(marked, score, id)).not.toContain('Playtab check fret');
    const unmatched = marked.replace('<string>4</string>', '');
    expect(confirmMusicXmlFret(unmatched, score, id)).toBe(unmatched);
  });
});

describe('incomplete technique endpoints', () => {
  const notes = (body: string) => Array.from(parseDocument(`<score-partwise>${body}</score-partwise>`).getElementsByTagName('note'));
  const note = (mark: string) => `<note><notations><technical><string>4</string><fret>2</fret>${mark}</technical></notations></note>`;

  it('validates nonstandard direct technical endpoints instead of silently accepting an invalid hammer-on', () => {
    const endpoint = (fret: number, type: string) => `<note><technical><string>4</string><fret>${fret}</fret><hammer-on type="${type}">H</hammer-on></technical></note>`;
    expect(() => rejectIncompatibleTransitions(notes(endpoint(2, 'start') + endpoint(1, 'stop')))).toThrow('would make the existing hammer-on invalid');
    expect(() => rejectIncompatibleTransitions(notes(endpoint(1, 'start') + endpoint(2, 'stop')))).not.toThrow();
  });

  it('stops searching at the next note on the same string when its marker is missing', () => {
    const source = notes(note('<hammer-on>H</hammer-on>') + note('') + note('<hammer-on type="stop"/>'));
    removePairedTechniqueForDeletedNote(source, 0);
    expect(source[2].getElementsByTagName('hammer-on')).toHaveLength(1);
    expect(() => rejectIncompatibleTransitions(source)).not.toThrow();
  });

  it('removes an untyped start before a deleted stop marker', () => {
    const source = notes(note('<pull-off>PO</pull-off>') + note('<pull-off type="stop"/>'));
    removePairedTechniqueForDeletedNote(source, 1);
    expect(source[0].getElementsByTagName('pull-off')).toHaveLength(0);
  });
});
