// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { isGuitarProLegacy, legacyToScore, parseGuitarProLegacy, readGuitarProLegacy } from '../../app/frontend/music/guitarProLegacy';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { BANJO, encode, note, type BeatSpec, type FileSpec } from './support/guitarProLegacyBytes';

const DAMAGED = 'This Guitar Pro file is damaged or incomplete.';
const song = (spec: FileSpec) => parseGuitarProLegacy(encode(spec));
const converted = (spec: FileSpec) => readGuitarProLegacy(encode(spec));
const scoreOf = (spec: FileSpec) => legacyToScore(song(spec));
const oneBar = (beats: BeatSpec[]): FileSpec => ({ bars: [{ voices: [beats] }] });
const GP2 = 'FICHIER GUITAR PRO v2.21';

describe('Guitar Pro 1 and 2 file reader', () => {
  it('recognises the version headers it reads, and no others', () => {
    expect(isGuitarProLegacy(encode({ bars: [] }))).toBe(true);
    expect(isGuitarProLegacy(encode({ version: 'FICHIER GUITARE PRO v1', bars: [] }))).toBe(true);
    expect(isGuitarProLegacy(encode({ version: GP2, bars: [] }))).toBe(true);
    expect(isGuitarProLegacy(encode({ version: 'FICHIER GUITAR PRO v5.00', bars: [] }))).toBe(false);
    expect(isGuitarProLegacy(new Uint8Array())).toBe(false);
    expect(isGuitarProLegacy(new Uint8Array([0x50, 0x4b, 3, 4]))).toBe(false);
  });

  it('reads the header, tempo, key, strings and tracks of a version 1.04 file', () => {
    const decoded = song({ title: 'Rotation', author: 'Ann', copyright: 'c', tempo: 150, key: 0, bars: [{ voices: [[{ duration: 0 }]] }] });
    expect(decoded.version).toBe('FICHIER GUITARE PRO v1.04');
    expect(decoded).toMatchObject({ title: 'Rotation', author: 'Ann', copyright: 'c', tempo: 150, key: 0 });
    expect(decoded.tracks).toHaveLength(8);
    expect(decoded.tracks[0]).toMatchObject({ strings: BANJO, name: 'Banjo', program: 105, offset: 0 });
    expect(decoded.bars).toHaveLength(1);
  });

  it('reads a version 1.0 file, which has one track of six strings and no name', () => {
    const decoded = song({ version: 'FICHIER GUITARE PRO v1', tracks: [{ strings: [64, 59, 55, 50, 45, 40] }], bars: [{ voices: [[{ duration: 0, notes: [note(5, 3)] }]] }] });
    expect(decoded.tracks).toHaveLength(1);
    expect(decoded.tracks[0]).toMatchObject({ strings: [64, 59, 55, 50, 45, 40], name: '' });
    expect(decoded.bars[0].voices[0][0].notes).toEqual([{ stringBit: 5, fret: 3, dynamic: 0, effect: null }]);
  });

  it('reads versions 1.01 and 1.03 with their old chords, and a version 1.02 file with its string count', () => {
    const at = (version: string) => song({ version, tracks: [{ strings: [64, 59, 55, 50, 45, 40] }], bars: [{ voices: [[{ duration: 0, chord: 'old', text: 'hi' }]] }] });
    expect(at('FICHIER GUITARE PRO v1.01').bars[0].voices[0][0]).toMatchObject({ chord: null, text: 'hi' });
    expect(at('FICHIER GUITARE PRO v1.02').tracks[0].strings).toEqual([64, 59, 55, 50, 45, 40]);
    expect(at('FICHIER GUITARE PRO v1.03').bars[0].voices[0][0].chord).toBeNull();
  });

  it('reads a version 2.21 file, with dynamics, grace notes, mix changes and a stroke', () => {
    const decoded = song({
      version: GP2,
      key: 3,
      tracks: [{ strings: BANJO, name: 'Lead', offset: 2, program: 33 }],
      bars: [{ voices: [[{ duration: 1, mix: { flags: 0x20, tempo: 175 }, stroke: true, notes: [note(4, 2, { dynamic: 6 }), note(0, 4, { grace: true })] }]] }],
    });
    expect(decoded.key).toBe(3);
    expect(decoded.tracks[0]).toMatchObject({ name: 'Lead', offset: 2, program: 33 });
    const beat = decoded.bars[0].voices[0][0];
    expect(beat.tempo).toBe(175);
    expect(beat.notes.map(candidate => [candidate.stringBit, candidate.fret, candidate.dynamic])).toEqual([[4, 2, 6], [0, 4, 0]]);
    expect(beat.graces).toBe(1);
  });

  it('reads every mix change field, and keeps the tempo of the last change in a bar', () => {
    const decoded = song({ version: GP2, bars: [{ voices: [[{ mix: { flags: 0x3f, tempo: 90 } }, { mix: { flags: 0x00 } }, { mix: { flags: 0x0f } }]] }] });
    expect(decoded.bars[0].voices[0].map(beat => beat.tempo)).toEqual([90, null, null]);
    expect(decoded.bars[0].tempo).toBe(90);
  });

  it('reads chord names with and without a diagram', () => {
    const decoded = song({ bars: [{ voices: [[{ chord: { name: 'Am7' } }, { chord: { name: 'G', first: 5, frets: [0, 1, 2, 3, 4, 5] } }]] }] });
    const [plain, framed] = decoded.bars[0].voices[0];
    expect(plain.chord).toEqual({ name: 'Am7', firstFret: 0, frets: [] });
    expect(framed.chord).toEqual({ name: 'G', firstFret: 5, frets: [0, 1, 2, 3, 4, 5] });
  });

  it('reads the beat effects, the note effects, dead notes, rests, ties and tuplets', () => {
    const decoded = song({
      bars: [{
        voices: [[
          { beatEffect: { kind: 1 }, notes: [note(4, 1)] },
          { beatEffect: { kind: 3, bend: 2 }, notes: [note(3, 2, { effect: { kind: 5, bend: 2 } })] },
          { beatEffect: { kind: 9 }, notes: [note(2, 3, { effect: { kind: 1 } }), note(1, 4, { effect: { kind: 3 } }), note(0, 200, { effect: { kind: 7 } })] },
          { rest: true },
          { tie: true },
          { tuplet: true, dotted: true, duration: 2, notes: [note(0, 0, { effect: { kind: 6, bend: 3 } })] },
        ]],
      }],
    });
    const beats = decoded.bars[0].voices[0];
    expect(beats[0].beatEffect).toEqual({ kind: 1, bend: 0 });
    expect(beats[1].beatEffect).toEqual({ kind: 3, bend: 2 });
    expect(beats[1].notes[0].effect).toEqual({ kind: 5, bend: 2 });
    expect(beats[2].notes.map(candidate => candidate.effect?.kind)).toEqual([1, 3, 7]);
    expect(beats[2].notes[2].fret).toBe(200);
    expect(beats[3]).toMatchObject({ rest: true, notes: [] });
    expect(beats[4]).toMatchObject({ tie: true, rest: false, notes: [] });
    expect(beats[5]).toMatchObject({ dotted: true, tuplet: true, duration: 2 });
    expect(beats[5].notes[0].effect).toEqual({ kind: 6, bend: 3 });
  });

  it('reads the repeats, the endings and the time signature of each bar', () => {
    const decoded = song({ bars: [{ repeatOpen: true, numerator: 3, denominator: 8, voices: [[{ duration: 1 }]] }, { repeatClose: 2, alternative: 1, voices: [[]] }, { alternative: 2 }, { alternative: 3 }] });
    expect(decoded.bars.map(bar => [bar.numerator, bar.denominator, bar.repeatOpen, bar.repeatClose, bar.alternative])).toEqual([[3, 8, true, null, 0], [4, 4, false, 2, 1], [4, 4, false, null, 2], [4, 4, false, null, 4]]);
  });

  it('keeps a bar of no beats for a track as an empty list, and reads a count over 127 as none', () => {
    const decoded = song({ bars: [{ voices: [[{ duration: 0 }], []] }, { beatCount: 200, voices: [] }] });
    expect(decoded.bars[0].voices.map(voice => voice.length)).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    expect(decoded.bars[1].voices[0]).toEqual([]);
  });

  it('reads a title whose length byte is longer than its block, and a string count that is negative', () => {
    expect(song({ title: 'Rotation', rawTitleLength: 12, bars: [{ voices: [[{ duration: 0 }]] }] }).title).toBe('Rotation');
    expect(() => parseGuitarProLegacy(encode({ tracks: [{ rawStringCount: -1 }], bars: [{}] }))).toThrow(DAMAGED);
    expect(() => parseGuitarProLegacy(encode({ rawBarCount: -1, bars: [] }))).toThrow(DAMAGED);
  });

  it('reports a file that is not Guitar Pro 1 or 2, a file that ends early, and one with counts that cannot be right', () => {
    expect(() => parseGuitarProLegacy(new Uint8Array([3, 0x46]))).toThrow('Not a Guitar Pro 1 or 2 file.');
    expect(() => readGuitarProLegacy(new Uint8Array([1, 2, 3]))).toThrow('Not a Guitar Pro 1 or 2 file.');
    const full = encode(oneBar([{ duration: 0, notes: [note(4, 1)] }]));
    expect(() => parseGuitarProLegacy(full.subarray(0, 60))).toThrow(DAMAGED);
    expect(() => parseGuitarProLegacy(encode({ tracks: [{ strings: [1, 2, 3, 4, 5, 6, 7, 8, 9] }], bars: [] }))).toThrow(DAMAGED);
    expect(() => parseGuitarProLegacy(encode({ rawBarCount: 5001, bars: [] }))).toThrow(DAMAGED);
    expect(() => parseGuitarProLegacy(encode({ bars: [{ numerator: 0 }] }))).toThrow(DAMAGED);
    expect(() => parseGuitarProLegacy(encode({ bars: [{ denominator: 0 }] }))).toThrow(DAMAGED);
    expect(() => parseGuitarProLegacy(encode({ bars: [] }))).toThrow('This Guitar Pro file has no measures.');
  });
});

describe('Guitar Pro 1 and 2 score', () => {
  it('builds each track with its tuning from the lowest string, and each bar with its time signature and key', () => {
    const score = scoreOf({ key: 2, bars: [{ numerator: 3, denominator: 4, voices: [[{ duration: 0, notes: [note(4, 2)] }]] }] });
    const staff = score.tracks[0].staves[0];
    expect(staff.tuning).toEqual([...BANJO].reverse());
    expect(staff.bars[0].keySignature).toBe(2);
    expect(score.masterBars[0]).toMatchObject({ timeSignatureNumerator: 3, timeSignatureDenominator: 4 });
  });

  it('sets a key outside the seven sharps and flats to C', () => {
    expect(scoreOf({ key: 9, bars: [{ voices: [[{ duration: 0 }]] }] }).tracks[0].staves[0].bars[0].keySignature).toBe(0);
  });

  it('maps note values, dots and tuplets, and the notes to their strings and frets', () => {
    const score = scoreOf(oneBar([
      { duration: -2, notes: [note(4, 2)] },
      { duration: -1, dotted: true, notes: [note(3, 0)] },
      { duration: 0, tuplet: true, notes: [note(2, 0)] },
      { duration: 1, notes: [note(0, 100)] },
      { duration: 2 },
      { duration: 3 },
      { duration: 4 },
      { duration: -3 },
      { duration: -4 },
    ]));
    const beats = score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect(beats.map(beat => beat.duration)).toEqual([model.Duration.Whole, model.Duration.Half, model.Duration.Quarter, model.Duration.Eighth, model.Duration.Sixteenth, model.Duration.ThirtySecond, model.Duration.SixtyFourth, model.Duration.DoubleWhole, model.Duration.QuadrupleWhole]);
    expect(beats[1].dots).toBe(1);
    expect(beats[2]).toMatchObject({ tupletNumerator: 3, tupletDenominator: 2 });
    expect(beats[0].notes[0]).toMatchObject({ string: 1, fret: 2 });
    expect(beats[3].notes[0]).toMatchObject({ fret: 0, isDead: true });
  });

  it('rejects a duration value that no note value has', () => {
    expect(() => scoreOf(oneBar([{ duration: 9 }]))).toThrow(DAMAGED);
  });

  it('fills a bar a track leaves empty with rests of the time signature, or one whole rest for a denominator with no note value', () => {
    const score = scoreOf({ bars: [{ numerator: 3, denominator: 4, voices: [[{ duration: 0, notes: [note(4, 1)] }]] }, { numerator: 3, denominator: 4 }, { numerator: 2, denominator: 3 }] });
    const staff = score.tracks[0].staves[0];
    expect(staff.bars[1].voices[0].beats.map(beat => beat.duration)).toEqual([model.Duration.Quarter, model.Duration.Quarter, model.Duration.Quarter]);
    expect(staff.bars[1].voices[0].beats.every(beat => beat.notes.length === 0)).toBe(true);
    expect(staff.bars[2].voices[0].beats.map(beat => beat.duration)).toEqual([model.Duration.Whole]);
  });

  it('marks the beat effects alphaTab holds, and counts the ones it cannot hold', () => {
    const conversion = converted({
      version: GP2,
      bars: [{
        voices: [[
          { beatEffect: { kind: 1 }, notes: [note(4, 1)] },
          { beatEffect: { kind: 4 }, notes: [note(4, 2)] },
          { beatEffect: { kind: 5 }, notes: [note(3, 0)] },
          { beatEffect: { kind: 6 }, notes: [note(3, 0)] },
          { beatEffect: { kind: 7 }, notes: [note(3, 0)] },
          { beatEffect: { kind: 8 }, notes: [note(2, 3)] },
          { beatEffect: { kind: 3 }, notes: [note(1, 3), note(0, 1, { effect: { kind: 5, bend: 3 } })] },
          { beatEffect: { kind: 0 }, notes: [note(0, 0)] },
        ]],
      }],
    });
    expect(conversion.warnings).toEqual(['1 fade-ins not imported', '2 slap and pop marks not imported']);
    expect(conversion.musicxml).toContain('<tap/>');
    expect(conversion.musicxml).toContain('<harmonic><natural/></harmonic>');
    expect(conversion.musicxml).toContain('<bend-alter>1</bend-alter>');
    expect(conversion.musicxml).toContain('<bend-alter>3</bend-alter>');
  });

  it('keeps the note effects: hammer-ons, slides, bends and artificial harmonics, and counts the unknown kind', () => {
    const conversion = converted({
      bars: [{
        voices: [[
          { notes: [note(4, 0, { effect: { kind: 1 } })] },
          { notes: [note(4, 2, { effect: { kind: 3 } })] },
          { notes: [note(4, 2, { effect: { kind: 6, bend: 2 } })] },
          { beatEffect: { kind: 9 }, notes: [note(4, 5)] },
          { notes: [note(4, 3, { effect: { kind: 7 } })] },
        ]],
      }],
    });
    expect(conversion.warnings).toEqual(['1 note effects of an unknown kind not imported']);
    expect(conversion.musicxml).toContain('<hammer-on type="start"');
    expect(conversion.musicxml).toContain('<slide type="start"');
    expect(conversion.musicxml).toContain('<bend-alter>2</bend-alter>');
    expect(conversion.musicxml).toContain('<harmonic><artificial/></harmonic>');
  });

  it('continues a tied beat with the notes of the beat before it, and has nothing to continue at the start', () => {
    const score = scoreOf(oneBar([{ tie: true }, { notes: [note(4, 2)] }, { tie: true }]));
    const beats = score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect(beats[0].notes).toEqual([]);
    expect(beats[1].notes).toHaveLength(1);
    expect(beats[2].notes).toHaveLength(1);
    expect(beats[2].notes[0].isTieDestination).toBe(true);
    expect(beats[1].notes[0].tieDestination).toBe(beats[2].notes[0]);
    expect(converted(oneBar([{ notes: [note(4, 2)] }, { tie: true }])).musicxml).toContain('<tied type="stop"/>');
  });

  it('adds a chord name, with the frets of a five-string diagram when the chord has a first fret', () => {
    const conversion = converted({ bars: [{ voices: [[{ chord: { name: 'G', first: 5, frets: [0, 0, 0, 0, 2, 0] }, notes: [note(4, 0)] }, { chord: { name: 'Am7' }, notes: [note(4, 0)] }]] }] });
    expect(conversion.musicxml).toContain('data-playtab-strings="0,0,0,0,2"');
    expect(conversion.musicxml).toContain('<root-step>A</root-step>');
    expect(conversion.warnings).toEqual([]);
  });

  it('counts the notes on strings a track does not have, the grace notes and the track transpositions', () => {
    const conversion = converted({ tracks: [{ offset: 2 }], bars: [{ voices: [[{ notes: [note(5, 1)] }, { notes: [note(0, 3)] }]] }] });
    expect(conversion.warnings).toEqual(['1 notes on strings the track does not have not imported']);
    expect(conversion.musicxml).toContain('<capo>2</capo>');
    expect(scoreOf({ tracks: [{ offset: -3 }], bars: [{ voices: [[{ duration: 0 }]] }] }).tracks[0].staves[0].capo).toBe(0);
    expect(converted({ version: GP2, bars: [{ voices: [[{ notes: [note(4, 2, { grace: true })] }]] }] }).warnings).toEqual(['1 grace notes not imported']);
  });

  it('keeps the text of a beat, and the first dynamic a beat has from 1 to 7, pianissimo to fortissimo', () => {
    const score = scoreOf({ version: GP2, bars: [{ voices: [[{ duration: 0, text: 'Intro', notes: [note(4, 1, { dynamic: 3 }), note(3, 0, { dynamic: 9 })] }, { duration: 0, notes: [note(4, 1, { dynamic: 9 })] }]] }] });
    const beats = score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect(beats[0]).toMatchObject({ text: 'Intro', dynamics: model.DynamicValue.P });
    expect(beats[1].dynamics).toBe(model.DynamicValue.F);
  });

  it('reads a tempo change into the bar it starts, and keeps the tempo for the bars after it', () => {
    const score = scoreOf({ version: GP2, tempo: 100, bars: [{ voices: [[{ duration: 0 }]] }, { voices: [[{ duration: 0, mix: { flags: 0x20, tempo: 140 } }]] }, { voices: [[{ duration: 0 }]] }] });
    expect(score.masterBars.map(bar => bar.tempoAutomations.map(automation => automation.value))).toEqual([[100], [140], []]);
  });

  it('sets the repeats and endings a bar starts or ends', () => {
    const score = scoreOf({ bars: [{ repeatOpen: true, voices: [[{ duration: 0 }]] }, { repeatClose: 1, alternative: 1, voices: [[{ duration: 0 }]] }, { alternative: 2, voices: [[{ duration: 0 }]] }] });
    expect(score.masterBars.map(bar => [bar.isRepeatStart, bar.isRepeatEnd, bar.repeatCount, bar.alternateEndings])).toEqual([[true, false, 0, 0], [false, true, 2, 1], [false, false, 0, 2]]);
  });

  it('reads the title, author and copyright into the score', () => {
    const score = scoreOf({ title: 'Blackberry', author: 'Ann', copyright: 'me', bars: [{ voices: [[{ duration: 0 }]] }] });
    expect(score).toMatchObject({ title: 'Blackberry', artist: 'Ann', copyright: 'me' });
  });

  it('leaves out the tracks with no notes, and a file with no tablature is reported by the MusicXML writer', () => {
    const empty = Array.from({ length: 8 }, () => ({ strings: [] }));
    expect(() => converted({ tracks: empty, bars: [{ voices: [[{ duration: 0 }]] }] })).toThrow('This file does not contain tablature with explicit tuning.');
    expect(converted({ bars: [{ voices: [[{ duration: 0, notes: [note(4, 1)] }]] }] }).musicxml).not.toContain('<part id="P2">');
  });
});

describe('Guitar Pro 1 and 2 to MusicXML', () => {
  it('writes tablature that reads back to the same strings and frets', () => {
    const file: FileSpec = { title: 'Round trip', tempo: 96, bars: [{ voices: [[{ duration: 1, notes: [note(4, 2), note(1, 5)] }, { duration: 0, notes: [note(0, 0)] }]] }, { voices: [[{ duration: 0, notes: [note(2, 3)] }]] }] };
    const { musicxml, warnings } = converted(file);
    expect(warnings).toEqual([]);
    expect(musicxml).toContain('<work-title>Round trip</work-title>');
    const back = readMusicXml(musicxml, 'round-trip.musicxml', 'gp').score;
    const frets = back.tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes.map(candidate => `${candidate.string}:${candidate.fret}`))));
    expect(frets).toEqual(['1:2', '4:5', '5:0', '3:3']);
  });

  it('puts the five-string banjo before a six-string part, as the Guitar Pro importer does', () => {
    const { musicxml } = converted({ tracks: [{ strings: [64, 59, 55, 50, 45, 40], name: 'Guitar' }, { name: 'Banjo', strings: BANJO }], bars: [{ voices: [[{ duration: 0, notes: [note(4, 1)] }], [{ duration: 0, notes: [note(4, 2)] }]] }] });
    expect(musicxml.indexOf('<part-name>Banjo</part-name>')).toBeLessThan(musicxml.indexOf('<part-name>Guitar</part-name>'));
  });
});
