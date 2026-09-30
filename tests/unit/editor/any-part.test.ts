import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { buildSelectionTargets } from '../../../app/frontend/Player';
import { addMusicXmlNote, applyMusicXmlEdits, applyMusicXmlScoreSettings, changeMusicXmlDuration, insertMusicXmlBeat, inspectMusicXmlScoreSettings, musicXmlEditorState } from '../../../app/frontend/music/musicxml-editor';
import { validateGraceBeats } from '../../../app/frontend/music/editor/grace';
import { connectMusicXmlTransition } from '../../../app/frontend/music/editor/techniques';
import { copyMusicXmlMeasures, replaceMusicXmlMeasures } from '../../../app/frontend/music/editor/clipboard';
import './support';

// BW-02: a guitar (six strings) and a mandolin (four), with no banjo.
const band = fs.readFileSync('tests/fixtures/editor-guitar-mandolin.musicxml', 'utf8');
const read = (source: string) => readMusicXml(source, 'guitar-mandolin.musicxml');
const part = (source: string, id: string) => {
  const match = new RegExp(`<part id="${id}">[\\s\\S]*?</part>`).exec(source);
  return match![0];
};
const tabNotes = (source: string, id: string) => [...part(source, id).matchAll(/<step>(\w)<\/step>(?:<alter>1<\/alter>)?<octave>(\d)<\/octave>[\s\S]*?<string>(\d+)<\/string><fret>(\d+)<\/fret>/g)]
  .map(match => `${match[3]}:${match[4]}=${match[1]}${match[2]}`);

describe('editing a part that is not a five-string banjo', () => {
  it('edits the first fretted part of a score with no banjo, in its own sound', () => {
    const preview = read(band);
    expect(preview.readOnlyReason).toBeUndefined();
    const [guitar] = preview.score.tracks;
    expect(guitar.name.replaceAll(' ', ' ')).toBe('Guitar');
    expect(guitar.staves[0].tuning).toEqual([64, 59, 55, 50, 45, 40]);
    expect(guitar.playbackInfo.program).toBe(25);
    // Every beat offers all six strings.
    const firstBeat = buildSelectionTargets(preview.score).filter(target => target.selection.measure === 1 && target.selection.beat === 1);
    expect(firstBeat.map(target => [target.selection.string, target.selection.kind]).sort()).toEqual(
      [[1, 'empty'], [2, 'empty'], [3, 'empty'], [4, 'empty'], [5, 'empty'], [6, 'note']]);
  });

  it('adds and changes notes on the part\'s own strings, leaving the other part alone', () => {
    const preview = read(band);
    const added = addMusicXmlNote(band, preview.score, { measure: 0, beat: 0, voice: 0, string: 5, fret: 2 });
    expect(tabNotes(added, 'P1')).toContain('5:2=B2');
    expect(part(added, 'P2')).toBe(part(band, 'P2'));
    expect(() => addMusicXmlNote(band, preview.score, { measure: 0, beat: 0, voice: 0, string: 6, fret: 5 })).toThrow('already has a note');

    // A fret change on the lowest string keeps the pitch right.
    const state = musicXmlEditorState(band, preview.score);
    const low = state.notes.find(note => note.string === 6)!;
    low.fret = 5;
    expect(tabNotes(applyMusicXmlEdits(band, state, [low.index]), 'P1')[0]).toBe('6:5=A2');

    const inserted = insertMusicXmlBeat(band, preview.score, { measure: 1, beat: 0, voice: 0, placement: 'before', kind: 'note', denominator: 4, dotted: false, string: 6, fret: 0 } as never);
    expect(read(inserted).score.tracks[0].staves[0].bars[1].voices[0].beats[0].notes.map(note => note.realValue)).toEqual([40]);
    expect(() => insertMusicXmlBeat(band, preview.score, { measure: 1, beat: 0, voice: 0, placement: 'before', kind: 'note', denominator: 4, dotted: false, string: 7, fret: 0 } as never))
      .toThrow('valid string');
    const halved = changeMusicXmlDuration(band, preview.score, { measure: 0, beat: 0, voice: 0 }, 8, false);
    expect(read(halved).score.tracks[0].staves[0].bars[0].voices[0].beats.length).toBe(5);
  });

  it('allows grace chords across the part\'s strings', () => {
    const grace = (strings: number[]) => [{ denominator: 8 as const, notes: strings.map(string => ({ string, fret: 0, transition: 'none' as const })) }];
    expect(() => validateGraceBeats(grace([1, 2, 3, 4, 5, 6]) as never, 6)).not.toThrow();
    expect(() => validateGraceBeats(grace([6]) as never)).toThrow('one to 5 distinct strings');
  });

  it('reads and changes the tuning of the part\'s six strings only', () => {
    const preview = read(band);
    const settings = inspectMusicXmlScoreSettings(band, preview.score);
    expect(settings.tuning).toEqual([64, 59, 55, 50, 45, 40]);
    const dropped = applyMusicXmlScoreSettings(band, preview.score, { title: settings.title, tempo: settings.tempo, tuning: [64, 59, 55, 50, 45, 38], mode: 'pitches' }).source;
    expect(part(dropped, 'P1')).toContain('<staff-tuning line="1"><tuning-step>D</tuning-step><tuning-octave>2</tuning-octave></staff-tuning>');
    // Keeping pitches moves the low G to fret 5 on the dropped string.
    expect(tabNotes(dropped, 'P1')[0]).toBe('6:5=G2');
    expect(part(dropped, 'P2')).toBe(part(band, 'P2'));
    expect(() => applyMusicXmlScoreSettings(band, preview.score, { title: settings.title, tempo: settings.tempo, tuning: [62, 59, 55, 50, 67], mode: 'frets' })).toThrow('has 6 strings');
    // A capo on a guitar gets no 5th-string capo.
    const capoed = applyMusicXmlScoreSettings(band, preview.score, { title: settings.title, tempo: settings.tempo, tuning: settings.tuning, mode: 'frets', capo: 2 }).source;
    expect(part(capoed, 'P1')).toContain('<capo>2</capo>');
    expect(capoed).not.toContain('playtab-fifth-string-capo');
  });

  it('connects a hammer-on and pastes measures on the guitar\'s strings', () => {
    const preview = read(band);
    const withTarget = addMusicXmlNote(band, preview.score, { measure: 0, beat: 2, voice: 0, string: 4, fret: 4 });
    const hammer = connectMusicXmlTransition(withTarget, read(withTarget).score, 'hammer-on',
      { measure: 0, beat: 1, voice: 1, string: 4, fret: 2 }, { measure: 0, beat: 2, voice: 1, string: 4, fret: 4 });
    const [from, to] = read(hammer).score.tracks[0].staves[0].bars[0].voices[0].beats.slice(1, 3).map(beat => beat.notes.find(note => note.string === 3)!);
    expect(from.hammerPullDestination).toBe(to);

    const clipboard = copyMusicXmlMeasures(band, preview.score, 0, 0);
    const pasted = replaceMusicXmlMeasures(band, preview.score, clipboard, 1, 'frets');
    expect(read(pasted).score.tracks[0].staves[0].bars[1].voices[0].beats.map(beat => beat.notes.map(note => note.realValue))).toEqual([[43], [52], [60], [64]]);
  });
});
