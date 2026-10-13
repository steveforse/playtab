import { afterEach, describe, expect, it, vi } from 'vitest';
import { importer, model } from '@coderline/alphatab';
import { configureChordDiagrams, createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../app/frontend/music/musicxml';
import './editor/support';

afterEach(() => vi.restoreAllMocks());
const blank = () => createBlankMusicXml({ title: 'Import', tempo: 96, numerator: 4, denominator: 4, measures: 1, tuning: OPEN_G_TUNING });

describe('MusicXML import dependency boundaries', () => {
  it('keeps a tuned track playable when the importer returns no initial beat or matching chord bar', () => {
    const score = new model.Score(); const track = new model.Track(); score.addTrack(track);
    const staff = new model.Staff(); track.addStaff(staff);
    staff.stringTuning = new model.Tuning('Banjo', OPEN_G_TUNING, false);
    vi.spyOn(importer.ScoreLoader, 'loadScoreFromBytes').mockReturnValueOnce(score);
    const source = blank().replace('</attributes>', '</attributes><harmony data-playtab-strings="0,0,0,0,0"><root><root-step>C</root-step></root><kind>major</kind></harmony>');
    const result = readMusicXml(source, 'empty-import.musicxml');
    expect(result.score.tracks[0].playbackInfo.program).toBe(105);
    expect(result.score.tracks[0].staves[0].bars).toEqual([]);
    expect(result.chordDiagrams).toEqual([]);
    expect(result.source).toBe(source);
  });

  it('imports valid single-quoted part identifiers without assuming the raw id matcher found them', () => {
    const source = blank().replaceAll('id="P1"', "id='P1'");
    const result = readMusicXml(source, 'single-quotes.musicxml');
    expect(result.score.tracks[0].staves[0].tuning).toEqual(OPEN_G_TUNING);
    expect(result.partIds).toHaveLength(1);
    expect(result.partOrder).toEqual([0]);
  });

  it('preserves non-tab reference parts and recovers an unpaired technique on another part', () => {
    const base = blank();
    const body = /<part id="P1">([\s\S]*)<\/part>/.exec(base)![1];
    const secondary = body.replace('<rest/>', '<pitch><step>D</step><octave>4</octave></pitch>')
      .replace('</note>', '<notations><technical><string>1</string><fret>0</fret><hammer-on type="start">H</hammer-on></technical></notations></note>');
    const notation = body.replace('<sign>TAB</sign>', '<sign>G</sign>').replace(/<staff-details>[\s\S]*?<\/staff-details>/, '');
    const source = base.replace('</part-list>', '<score-part id="P2"><part-name>Second banjo</part-name></score-part><score-part id="P3"><part-name>Reference</part-name></score-part></part-list>')
      .replace('</score-partwise>', `<part id="P2">${secondary}</part><part id="P3">${notation}</part></score-partwise>`);
    const result = readMusicXml(source, 'reference-parts.musicxml');
    expect(result.partIds).toEqual(['P1', 'P2', 'P3']);
    expect(result.score.tracks[1].staves[0].bars[0].voices[0].beats[0].notes[0].fret).toBe(0);
    expect(result.score.tracks[2].staves[0].tuning).toEqual([]);
  });

  it('carries source identities through a title-only import change', () => {
    const original = readMusicXml(blank(), 'original.musicxml');
    const edited = original.source.replace('<work-title>Import</work-title>', '<work-title>Renamed</work-title>');
    const next = readMusicXml(edited, 'renamed.musicxml', 'musicxml', { source: original.source, map: original.sourceIdentity! });
    expect(next.score.title).toBe('Renamed');
    expect(next.sourceIdentity?.measureIds).toEqual(original.sourceIdentity?.measureIds);
    expect(next.sourceBeatIdByAddress).toEqual(original.sourceBeatIdByAddress);
  });

  it('leaves an unavailable stylesheet alone and tolerates a score without tracks', () => {
    expect(() => configureChordDiagrams({} as model.Score, true)).not.toThrow();
    const score = { stylesheet: {} } as model.Score;
    configureChordDiagrams(score, false);
    expect(score.stylesheet.globalDisplayChordDiagramsOnTop).toBe(false);
  });
});
