import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote, applyMusicXmlScoreSettings, inspectMusicXmlScoreSettings } from '../../../app/frontend/music/musicxml-editor';
import { addMusicXmlPart, setEditedPart } from '../../../app/frontend/music/editor/parts';
import { drumName } from '../../../app/frontend/music/drums';
import './support';

// BW-09: entering drum hits on a drum part's lanes.
const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const score = (source: string) => readMusicXml(source, 'band.musicxml').score;
// Five lanes: crash, open hi-hat, closed hi-hat, snare and bass drum.
const kit = { name: 'Drums', tuning: [49, 46, 42, 38, 36], program: 0, drums: true };

describe('drum parts', () => {
  it('edits a drum part\'s lanes, each hit playing its drum', () => {
    const { source, partId } = addMusicXmlPart(band, score(band), kit);
    // The banjo stays the edited part until the drums are chosen.
    expect(score(source).tracks[0].staves[0].tuning).toHaveLength(5);
    expect(score(source).tracks[0].playbackInfo.primaryChannel).not.toBe(9);
    const drums = setEditedPart(source, partId);
    const drumScore = score(drums);
    const [track] = drumScore.tracks;
    expect(track.playbackInfo.primaryChannel).toBe(9);
    // Five lanes are not a banjo: no banjo sound and no 5th-string frets.
    expect(track.playbackInfo.program).toBe(0);
    const snare = addMusicXmlNote(drums, drumScore, { measure: 0, beat: 0, voice: 0, string: 4, fret: 0 });
    // Lane 5 (bass drum, 36) at fret 7 plays key 43, the high floor tom.
    const tom = addMusicXmlNote(snare, score(snare), { measure: 1, beat: 0, voice: 0, string: 5, fret: 7 });
    const hits = score(tom).tracks[0].staves[0].bars.slice(0, 2).map(bar => bar.voices[0].beats[0].notes.map(note => drumName(note.realValue)));
    expect(hits).toEqual([['Acoustic Snare'], ['High Floor Tom']]);
    expect(drumName(99)).toBe('Drum 99');
  });

  it('is edited only when chosen, or when a score has nothing else', () => {
    const drumsFirst = band.replace('<part-list>', '<part-list><score-part id="P0"><part-name>Kit</part-name><score-instrument id="P0-I1"><instrument-name>Kit</instrument-name></score-instrument><midi-instrument id="P0-I1"><midi-channel>10</midi-channel></midi-instrument></score-part>')
      .replace('<part id="P1">', `<part id="P0">${band.match(/<part id="P1">([\s\S]*?)<\/part>/)![1]}</part><part id="P1">`);
    expect(readMusicXml(drumsFirst, 'band.musicxml').partIds?.[0]).toBe('P1');
    const onlyDrums = drumsFirst.replace(/<score-part id="P[12]">[\s\S]*?<\/score-part>/g, '').replace(/<part id="P[12]">[\s\S]*?<\/part>/g, '');
    const preview = readMusicXml(onlyDrums, 'band.musicxml');
    expect([preview.partIds?.[0], preview.readOnlyReason]).toEqual(['P0', undefined]);
  });

  it('chooses another drum for a lane in part settings, keeping each hit\'s drum', () => {
    const { source, partId } = addMusicXmlPart(band, score(band), kit);
    const drums = setEditedPart(source, partId);
    const snare = addMusicXmlNote(drums, score(drums), { measure: 0, beat: 0, voice: 0, string: 4, fret: 2 });
    const info = inspectMusicXmlScoreSettings(snare, score(snare));
    expect(info.tuning).toEqual([49, 46, 42, 38, 36]);
    // Lane 4 becomes the side stick (37); its hit keeps playing key 40.
    const changed = applyMusicXmlScoreSettings(snare, score(snare), { title: info.title, tempo: info.tempo, tuning: [49, 46, 42, 37, 36], mode: 'pitches' }).source;
    expect(changed).not.toContain('playtab-fifth-string-capo');
    const hit = score(changed).tracks[0].staves.find(staff => staff.tuning.length)!.bars[0].voices[0].beats[0].notes[0];
    expect([hit.fret, hit.realValue]).toEqual([3, 40]);
  });
});
