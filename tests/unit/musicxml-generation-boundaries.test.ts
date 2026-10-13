import { describe, expect, it } from 'vitest';
import { createBlankMusicXml, OPEN_G_TUNING, promoteNativeScore, readMusicXml } from '../../app/frontend/music/musicxml';
import type { Score } from '../../app/frontend/music/score';
import './editor/support';

const options = { title: 'New tune', tempo: 96, numerator: 4, denominator: 4, measures: 1, tuning: OPEN_G_TUNING };

describe('MusicXML generation boundaries', () => {
  it('writes a movable fifth-string nut only for a five-string banjo', () => {
    const longNeck = createBlankMusicXml({ ...options, fifthNut: 8 });
    expect(longNeck).toContain('name="playtab-fifth-string-nut">8');
    expect(readMusicXml(longNeck, 'long-neck.musicxml').score.tracks[0].staves[0].tuning).toEqual(OPEN_G_TUNING);
    expect(createBlankMusicXml({ ...options, fifthNut: 5 })).not.toContain('playtab-fifth-string-nut');
    expect(createBlankMusicXml({ ...options, fifthNut: 8, tuning: OPEN_G_TUNING.slice(0, 4) })).not.toContain('playtab-fifth-string-nut');
    expect(createBlankMusicXml({ ...options, fifthNut: 8, part: { name: 'Lead', program: 0 } })).not.toContain('playtab-fifth-string-nut');
  });

  it('preserves a named instrument and chromatic tuning in a blank score', () => {
    const source = createBlankMusicXml({ ...options, tuning: [61, 59, 55, 50, 67], part: { name: 'Lead & "rhythm"', program: 24 } });
    expect(source).toContain('<instrument-name>Lead &amp; &quot;rhythm&quot;</instrument-name>');
    expect(source).toContain('<midi-program>25</midi-program>');
    expect(source).toContain('<tuning-alter>1</tuning-alter>');
    const preview = readMusicXml(source, 'lead.musicxml');
    expect(preview.score.tracks[0].staves[0].tuning).toEqual([61, 59, 55, 50, 67]);
  });

  it('promotes sixteenth notes and chromatic concert pitches without losing their frets', () => {
    const native: Score = { version: 1, title: 'Chromatic', tempo: 96, tuning: [61, 59, 55, 50, 67],
      fretConvention: 'relative-to-string-nut', measures: [{ beats: [
        { duration: 16, notes: [{ string: 1, fret: 0 }] },
        { duration: 8, notes: [{ string: 3, fret: 1 }] },
        { duration: 4, notes: [] },
      ] }, { beats: [{ duration: 4, notes: [] }] }] };
    const source = promoteNativeScore(native);
    expect(source).toContain('<type>16th</type>');
    expect(source).toContain('<alter>1</alter>');
    expect(source).toContain('<tuning-alter>1</tuning-alter>');
    expect(source.match(/<attributes>/g)).toHaveLength(1);
    expect(source.match(/<measure /g)).toHaveLength(2);
    const beats = readMusicXml(source, 'promoted.musicxml').score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect(beats.slice(0, 2).map(beat => [beat.duration, beat.notes[0].fret])).toEqual([[16, 0], [8, 1]]);
  });
});
