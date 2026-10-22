// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { exporter, importer, model } from '@coderline/alphatab';
import { GUITAR_PRO_EXTENSIONS, GUITAR_PRO_MAX_BYTES, guitarProToMusicXml, readGuitarPro } from '../../app/frontend/music/guitarPro';
import { readMusicXml } from '../../app/frontend/music/musicxml';

// Synthetic scores only: alphaTex written here, or Guitar Pro bytes written by alphaTab's own exporter.
const BANJO = '\\tuning (g4 d4 g3 b3 d4)\n\\track "Banjo"\n.\n';
const TEX = `\\title "Synthetic"
\\tempo (100)
\\tuning (g4 d4 g3 b3 d4)
\\capo 2
\\track "Banjo"
.
3.1.4 2.2.8 0.3.8 (1.4 2.4) |
0.1.4 0.2.8 0.5 |`;

const load = (tex = TEX) => importer.ScoreLoader.loadAlphaTex(tex);
const convert = (score: model.Score) => guitarProToMusicXml(score);
const read = (musicxml: string) => readMusicXml(musicxml, 'synthetic.musicxml', 'gp').score;
const staffOf = (score: model.Score) => score.tracks[0].staves[0];
const beatsOf = (score: model.Score) => staffOf(score).bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats));
const notesOf = (score: model.Score) => beatsOf(score).flatMap(beat => beat.notes);

// Two notes on one string a fret apart, then a note at a higher fret, then the same fret.
const LEGATO = `${BANJO}0.1.4 2.1.4 4.1.4 4.1.4 |\n`;

describe('Guitar Pro conversion', () => {
  it('converts a score to MusicXML that reads back with the same tablature', () => {
    const score = load();
    const { musicxml, warnings } = convert(score);
    expect(warnings).toEqual([]);
    expect(musicxml).toContain('<work-title>Synthetic</work-title>');
    expect(musicxml).toContain('<capo>2</capo>');
    const back = read(musicxml);
    const frets = (candidate: model.Score) => notesOf(candidate).map(note => `${note.string}:${note.fret}`);
    expect(frets(back)).toEqual(frets(score));
    expect(back.masterBars.length).toBe(score.masterBars.length);
    expect(back.tempo).toBe(100);
  });

  it('exposes the Guitar Pro extensions and the size limit', () => {
    expect(GUITAR_PRO_EXTENSIONS).toEqual(['gp3', 'gp4', 'gp5', 'gpx', 'gp', 'gtp']);
    expect(GUITAR_PRO_MAX_BYTES).toBe(2_000_000);
  });

  it('reads Guitar Pro bytes, and reports bytes it cannot read', () => {
    const bytes = new exporter.Gp7Exporter().export(load());
    expect(read(readGuitarPro(bytes).musicxml).masterBars.length).toBe(2);
    expect(() => readGuitarPro(new Uint8Array([1, 2, 3]))).toThrow('Could not read this Guitar Pro file.');
  });

  it('keeps the title, subtitle and artist, and drops empty ones', () => {
    const score = load();
    score.subTitle = ' Sub ';
    score.artist = ' Player ';
    const filled = convert(score).musicxml;
    expect(filled).toContain('<credit-words>Sub</credit-words>');
    expect(filled).toContain('<creator type="composer">Player</creator>');
    score.title = '  ';
    score.subTitle = '';
    score.artist = '';
    const bare = convert(score).musicxml;
    expect(bare).not.toContain('<work>');
    expect(bare).not.toContain('subtitle');
    expect(bare).not.toContain('<identification>');
  });

  it('maps Guitar Pro credits, album and instructions into MusicXML metadata', () => {
    const score = load();
    score.music = ' Composer Name ';
    score.tab = 'Tab Person';
    score.words = 'Lyric Writer';
    score.copyright = '2026 Someone';
    score.notices = 'Used with permission';
    score.artist = 'Performer';
    score.album = 'Album';
    score.instructions = 'Use the capo on fret 2.';
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toContain('<creator type="composer">Composer Name</creator>');
    expect(musicxml).toContain('<creator type="arranger">Tab Person</creator>');
    expect(musicxml).toContain('<creator type="lyricist">Lyric Writer</creator>');
    expect(musicxml).toContain('<rights>2026 Someone</rights>');
    expect(musicxml).toContain('Composer: Composer Name\r\nArranged by: Tab Person\r\nWords by: Lyric Writer\r\nArtist: Performer\r\nUsed with permission');
    expect(musicxml).toContain('<miscellaneous-field name="playtab-gp-album">Album</miscellaneous-field>');
    expect(musicxml).toContain('<miscellaneous-field name="playtab-gp-instructions">Use the capo on fret 2.</miscellaneous-field>');
    expect(warnings).toEqual([]);
    const preview = readMusicXml(musicxml, 'synthetic.musicxml', 'gp');
    expect(preview.score.masterBars.length).toBe(2);
    expect(preview.source).toContain('<miscellaneous-field name="playtab-gp-album">Album</miscellaneous-field>');
    score.music = '';
    expect(convert(score).musicxml).toContain('<creator type="composer">Performer</creator>');
  });

  it('puts the five-string banjo first, even when a six-string part comes first in the file', () => {
    const six = load('\\tuning (e5 b4 g4 d4 a3 e3)\n\\track ""\n.\n0.1.4 |\n');
    const score = load();
    score.tracks.unshift(six.tracks[0]);
    const { musicxml } = convert(score);
    expect(musicxml).toContain('<part-name>Banjo</part-name>');
    expect(musicxml.indexOf('<part id="P1">')).toBeLessThan(musicxml.indexOf('<staff-tuning line="6">'));
    expect(musicxml).toContain('<part id="P2">');
  });

  it('names an unnamed part Banjo and gives each part its own MIDI channel, skipping the drum channel', () => {
    const score = load();
    const extra = load(`${BANJO.replace('"Banjo"', '""')}0.1.4 |\n`);
    for (let index = 0; index < 9; index++) score.tracks.push(extra.tracks[0]);
    const musicxml = convert(score).musicxml;
    expect(musicxml).toContain('<score-part id="P2"><part-name>Banjo</part-name>');
    expect(musicxml).toContain('<midi-channel>9</midi-channel>');
    expect(musicxml).toContain('<midi-channel>11</midi-channel>');
    expect(musicxml).not.toContain('<midi-channel>10</midi-channel>');
  });

  it('skips percussion, parts with no tablature and extra staves, and reports them', () => {
    const score = load();
    const drums = load();
    drums.tracks[0].staves[0].isPercussion = true;
    const silent = load();
    silent.tracks[0].staves[0].stringTuning.tunings = [];
    score.tracks.push(drums.tracks[0], silent.tracks[0]);
    staffOf(score).track.staves.push(new model.Staff());
    const { warnings } = convert(score);
    expect(warnings).toEqual(expect.arrayContaining([
      '1 percussion tracks with no drum hits not imported', '1 tracks with no tablature not imported', '1 additional staves of a track not imported',
    ]));
  });

  it('writes a drum track as a part on MIDI channel 10, each drum on its own lane at its key', () => {
    const score = load();
    const drums = load(`${BANJO}0.1.4 0.2.4 0.3.4 |\n`);
    drums.tracks[0].staves[0].isPercussion = true;
    const [kick, snare, hat] = beatsOf(drums);
    kick.notes[0].percussionArticulation = 36;
    snare.notes[0].percussionArticulation = 38;
    hat.notes[0].percussionArticulation = 42;
    score.tracks.push(drums.tracks[0]);
    const { musicxml, warnings } = convert(score);
    expect(warnings).toEqual([]);
    expect(musicxml).toContain('<midi-channel>10</midi-channel>');
    expect(musicxml).toContain('<staff-lines>3</staff-lines>');
    const back = read(musicxml);
    expect(back.tracks[1].playbackInfo.primaryChannel).toBe(9);
    // Playtab adds a percussion staff ahead of the tablature when it reads a drum part.
    const drumStaff = back.tracks[1].staves.find(staff => staff.tuning.length > 0)!;
    expect(drumStaff.tuningName).toBe('Drum lanes: Closed Hi-Hat / Acoustic Snare / Bass Drum');
    const hits = drumStaff.bars[0].voices[0].beats.map(beat => drumStaff.tuning[drumStaff.tuning.length - beat.notes[0].string] + beat.notes[0].fret);
    expect(hits).toEqual([36, 38, 42]);
    const lone = load();
    const bare = load(`${BANJO}0.1.4 |\n`);
    bare.tracks[0].staves[0].isPercussion = true;
    lone.tracks.push(bare.tracks[0]);
    expect(convert(lone).warnings).toEqual(['1 percussion tracks with no drum hits not imported']);
  });

  it('counts a drum hit with no drum sound', () => {
    const drums = load(`${BANJO}0.1.4 0.2.4 |\n`);
    drums.tracks[0].staves[0].isPercussion = true;
    const [hit] = beatsOf(drums);
    hit.notes[0].percussionArticulation = 38;
    const score = load();
    score.tracks.push(drums.tracks[0]);
    expect(convert(score).warnings).toEqual(['1 drum hits with no drum sound not imported']);
  });

  it('refuses a file with no tablature', () => {
    const score = load();
    staffOf(score).stringTuning.tunings = [];
    expect(() => convert(score)).toThrow('This file does not contain tablature with explicit tuning.');
  });

  it('writes a capo only when there is one', () => {
    expect(convert(load(BANJO + '0.1.4 |\n')).musicxml).not.toContain('<capo>');
    expect(convert(load()).musicxml).toContain('<capo>2</capo>');
  });

  it('writes key, time and mode changes, and common time', () => {
    const score = load();
    score.masterBars[0].keySignatureType = model.KeySignatureType.Minor;
    score.masterBars[1].timeSignatureNumerator = 3;
    score.masterBars[1].keySignature = 2;
    score.masterBars[1].keySignatureType = model.KeySignatureType.Minor;
    const musicxml = convert(score).musicxml;
    expect(musicxml).toContain('<mode>minor</mode>');
    expect(musicxml).toContain('<attributes><key><fifths>2</fifths><mode>minor</mode></key><time><beats>3</beats><beat-type>4</beat-type></time></attributes>');
    score.masterBars[1].timeSignatureCommon = true;
    expect(convert(score).musicxml).toContain('<time symbol="common"><beats>3</beats>');
    score.masterBars[1].timeSignatureDenominator = 8;
    expect(convert(score).musicxml).toContain('<beat-type>8</beat-type>');
  });

  it('writes the tempo, a tempo change at its offset, and a section name', () => {
    const score = load();
    score.masterBars[0].tempoAutomations = [];
    expect(convert(score).musicxml).toContain('<per-minute>120</per-minute>');
    score.masterBars[0].tempoAutomations = [{ value: 90, ratioPosition: 0 } as model.Automation];
    score.masterBars[1].tempoAutomations = [{ value: 120, ratioPosition: 0.5 } as model.Automation];
    const musicxml = convert(score).musicxml;
    expect(musicxml).toContain('<per-minute>90</per-minute>');
    expect(musicxml).toContain(`<offset>${Math.round(0.5 * score.masterBars[1].calculateDuration())}</offset>`);
    score.masterBars[1].section = new model.Section();
    score.masterBars[1].section.marker = 'A';
    expect(convert(score).musicxml).toContain('<rehearsal>A</rehearsal>');
  });

  it('writes repeats, endings and double bars', () => {
    const score = load();
    score.masterBars[0].isRepeatStart = true;
    score.masterBars[0].alternateEndings = 1;
    score.masterBars[1].repeatCount = 1;
    score.masterBars[1].alternateEndings = 2;
    const musicxml = convert(score).musicxml;
    expect(musicxml).toContain('<repeat direction="forward"/>');
    expect(musicxml).toContain('<ending number="1" type="start"/>');
    expect(musicxml).toContain('<repeat direction="backward" times="1"/>');
    expect(musicxml).toContain('<ending number="2" type="stop"/>');
    expect(musicxml).toContain('<bar-style>light-heavy</bar-style>');
    expect(musicxml).toContain('<ending number="2" type="start"/>');
    // Two endings on one measure, and a double bar where the measure does not repeat.
    score.masterBars[0].alternateEndings = 3;
    score.masterBars[0].isRepeatStart = false;
    score.masterBars[1].repeatCount = 0;
    score.masterBars[1].alternateEndings = 0;
    score.masterBars[0].isDoubleBar = true;
    const endings = convert(score).musicxml;
    expect(endings).toContain('<ending number="1,2" type="start"/>');
    expect(endings).toContain('<ending number="1,2" type="stop"/>');
    expect(endings).toContain('<bar-style>light-light</bar-style>');
  });

  it('writes each jump as its sound and each target as a mark, and reports the rest', () => {
    const sounds: [model.Direction, string][] = [
      [model.Direction.JumpDaCapo, '<sound dacapo="yes"/>'],
      [model.Direction.JumpDaCapoAlCoda, '<sound dacapo="yes" tocoda="coda"/>'],
      [model.Direction.JumpDaCapoAlFine, '<sound dacapo="yes" fine="yes"/>'],
      [model.Direction.JumpDalSegno, '<sound dalsegno="segno"/>'],
      [model.Direction.JumpDalSegnoAlCoda, '<sound dalsegno="segno" tocoda="coda"/>'],
      [model.Direction.JumpDalSegnoAlFine, '<sound dalsegno="segno" fine="yes"/>'],
      [model.Direction.JumpDaCoda, '<sound tocoda="coda"/>'],
      [model.Direction.TargetFine, '<sound fine="yes"/>'],
      [model.Direction.TargetSegno, '<segno/>'],
      [model.Direction.TargetCoda, '<coda/>'],
    ];
    for (const [direction, xml] of sounds) {
      const score = load();
      score.masterBars[0].directions = new Set([direction]);
      expect(convert(score).musicxml).toContain(xml);
    }
    const shared = load();
    shared.masterBars[0].directions = new Set([model.Direction.JumpDaCapo, model.Direction.JumpDaCapoAlFine]);
    expect(convert(shared).musicxml).toContain('<sound dacapo="yes" fine="yes"/>');
    const other = load();
    other.masterBars[0].directions = new Set([model.Direction.JumpDaDoubleCoda]);
    expect(convert(other).warnings).toEqual(['1 repeat and jump markings (segno, D.S. variants) not imported']);
  });

  it('does not start an ending again in a measure that continues the same ending', () => {
    const score = load();
    score.masterBars[0].alternateEndings = 1;
    score.masterBars[1].alternateEndings = 1;
    score.masterBars[1].isRepeatStart = true;
    const musicxml = convert(score).musicxml;
    expect(musicxml).toContain('<repeat direction="forward"/>');
    expect(musicxml.match(/type="start"/g)).toHaveLength(1);
  });

  it('reports fermatas and pedal marks that cannot be written', () => {
    const score = load();
    score.masterBars[0].fermata = new Map([[0, new model.Fermata()]]);
    staffOf(score).bars[0].sustainPedals.push(new model.SustainPedalMarker());
    expect(convert(score).warnings).toEqual(expect.arrayContaining(['1 fermatas not imported', '1 pedal markings not imported']));
  });

  it('writes a measure a track is missing as rests', () => {
    const score = load(`${BANJO}0.1.4 |\n0.2.4 |\n0.3.4 |\n`);
    staffOf(score).bars.pop();
    score.masterBars[1].timeSignatureNumerator = 3;
    const { musicxml } = convert(score);
    expect(musicxml.slice(musicxml.indexOf('<measure number="2">'))).toContain('<attributes><key><fifths>0</fifths></key><time><beats>3</beats>');
    expect(musicxml.slice(musicxml.indexOf('<measure number="3">'))).toContain('<rest/>');
  });

  it('writes a measure with no beats as one rest of the measure length', () => {
    const score = load(`${BANJO}0.1.4 |\n`);
    staffOf(score).bars[0].voices[0].beats = [];
    expect(convert(score).musicxml).toContain('<note><rest/><duration>3840</duration><voice>1</voice><type>whole</type>');
  });

  it('writes a tuplet with its time modification, and fills gaps with rests or a forward', () => {
    const score = load(`${BANJO}0.1.8 0.2.8 0.3.8 |\n`);
    const [first] = beatsOf(score);
    first.playbackDuration = 320;
    expect(convert(score).musicxml).toContain('<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>');
    const gapped = load(`${BANJO}0.1.4 0.2.4 |\n`);
    beatsOf(gapped)[1].playbackStart = 1920;
    expect(convert(gapped).musicxml).toContain('<rest/><duration>960</duration>');
    const odd = load(`${BANJO}0.1.4 0.2.4 |\n`);
    beatsOf(odd)[1].playbackStart += 37;
    expect(convert(odd).musicxml).toContain('<forward><duration>37</duration>');
  });

  it('writes a breve, a long and an unusual value by their own names', () => {
    const score = load(`${BANJO}0.1.1 |\n`);
    const [only] = beatsOf(score);
    only.duration = -2 as model.Duration;
    expect(convert(score).musicxml).toContain('<type>breve</type>');
    only.duration = -4 as model.Duration;
    expect(convert(score).musicxml).toContain('<type>long</type>');
    only.duration = 512 as model.Duration;
    expect(convert(score).musicxml).toContain('<type>64th</type>');
  });

  it('writes a second voice after a backup to the start of the measure', () => {
    const score = load(`${BANJO}0.1.4 |\n`);
    const voice = new model.Voice();
    const beat = new model.Beat();
    beat.duration = model.Duration.Quarter;
    beat.playbackDuration = 960;
    const note = new model.Note();
    note.string = 1;
    note.fret = 2;
    beat.addNote(note);
    voice.addBeat(beat);
    staffOf(score).bars[0].addVoice(voice);
    expect(convert(score).musicxml).toContain('<backup><duration>960</duration></backup>');
  });

  it('writes chord names as harmonies, and reports a name with no root', () => {
    const score = load();
    const beats = beatsOf(score);
    const staff = staffOf(score);
    const chord = (name: string, strings: number[], firstFret = 0) => Object.assign(new model.Chord(), { name, strings, firstFret });
    staff.addChord('a', chord('C#m7', [0, 1, 2, 3, 4], 3));
    staff.addChord('b', chord('Bb', [0, 0, 0, 0]));
    staff.addChord('c', chord('Fmaj7', [0, 0, 0, 0, 0]));
    staff.addChord('d', chord('D♭9', [0, 0, 0, 0, 0]));
    staff.addChord('e', chord('Am/G', [0, 0, 0, 0, 0]));
    staff.addChord('f', chord('X', [0, 0, 0, 0, 0]));
    beats[0].chordId = 'c';
    beats[1].chordId = 'a';
    beats[2].chordId = 'b';
    beats[4].chordId = 'e';
    beats[5].chordId = 'f';
    beats[6].chordId = 'd';
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toContain('<root-step>C</root-step><root-alter>1</root-alter></root><kind>minor-seventh</kind>');
    expect(musicxml).toContain('data-playtab-strings="0,1,2,3,4" data-playtab-first-fret="3"');
    expect(musicxml).toContain('<root-step>B</root-step><root-alter>-1</root-alter></root><kind>major</kind>');
    expect(musicxml).toContain('<kind>major-seventh</kind>');
    expect(musicxml).toContain('<kind>m/G</kind>');
    expect(musicxml).toContain('<root-alter>-1</root-alter></root><kind>9</kind>');
    expect(warnings).toEqual(['1 chord names with no root not imported']);
  });

  it('keeps words, let ring, palm mute, dynamics and lyrics', () => {
    const score = load();
    const [first, second, third] = beatsOf(score);
    first.text = 'Verse';
    first.dynamics = model.DynamicValue.P;
    second.isLetRing = true;
    second.isPalmMute = true;
    second.dynamics = model.DynamicValue.FF;
    third.isLetRing = false;
    third.isPalmMute = false;
    third.lyrics = ['la', 'da'];
    const musicxml = convert(score).musicxml;
    expect(musicxml).toContain('<words>Verse</words>');
    expect(musicxml).toContain('<dynamics><p/></dynamics>');
    expect(musicxml).toContain('<dynamics><ff/></dynamics>');
    expect(musicxml).toContain('<words>LetRing</words>');
    expect(musicxml).toContain('<dashes type="start"/>');
    expect(musicxml).toContain('<dashes type="stop"/>');
    expect(musicxml).toContain('<words>P.M.</words>');
    expect(musicxml).toContain('<lyric number="2"><text>da</text></lyric>');
  });

  it('writes a pick stroke on the first note of a beat, and reads it back', () => {
    const score = load(`${BANJO}(0.1 2.2) 0.3.4 |\n`);
    const [chord, plain] = beatsOf(score);
    chord.pickStroke = model.PickStroke.Up;
    plain.pickStroke = model.PickStroke.Down;
    const { musicxml, warnings } = convert(score);
    expect(musicxml.match(/<up-bow\/>/g)).toHaveLength(1);
    expect(musicxml).toContain('<down-bow/>');
    expect(warnings).toEqual([]);
    const back = beatsOf(read(musicxml));
    expect(back.map(beat => beat.pickStroke)).toEqual([model.PickStroke.Up, model.PickStroke.Down]);
    const rest = load(`${BANJO}0.1.4 |\n`);
    staffOf(rest).bars[0].voices[0].beats = [];
    const empty = new model.Beat();
    empty.duration = model.Duration.Quarter;
    empty.playbackDuration = 960;
    empty.pickStroke = model.PickStroke.Up;
    staffOf(rest).bars[0].voices[0].addBeat(empty);
    expect(convert(rest).warnings).toEqual(['1 pick strokes on rests not imported']);
  });

  it('writes a strum on the first note of a beat, and reports an arpeggio', () => {
    const score = load(`${BANJO}(0.1 2.2) |\n`);
    const [beat] = beatsOf(score);
    beat.brushType = model.BrushType.BrushDown;
    expect(convert(score).musicxml).toContain('<other-technical>TEF strum up</other-technical>');
    beat.brushType = model.BrushType.BrushUp;
    expect(convert(score).musicxml).toContain('<other-technical>TEF strum down</other-technical>');
    beat.brushType = model.BrushType.ArpeggioUp;
    expect(convert(score).warnings).toEqual(['1 arpeggio strums not imported']);
  });

  it('reports the beat marks MusicXML cannot hold', () => {
    const score = load();
    const [beat] = beatsOf(score);
    beat.whammyBarType = model.WhammyType.Dive;
    beat.whammyBarPoints = [new model.BendPoint(0, 0), new model.BendPoint(60, 4)];
    beat.slap = true;
    beat.crescendo = model.CrescendoType.Crescendo;
    beat.golpe = model.GolpeType.Thumb;
    expect(convert(score).warnings).toEqual(expect.arrayContaining([
      '1 tremolo bar movements not imported', '1 slap and pop marks not imported',
      '1 crescendo and decrescendo wedges not imported', '1 golpe marks not imported',
    ]));
    const pop = load();
    beatsOf(pop)[0].pop = true;
    expect(convert(pop).warnings).toEqual(['1 slap and pop marks not imported']);
  });

  it('writes note marks: ties, vibrato, tremolo, accents, staccato, dead and ghost notes, harmonics and fingers', () => {
    const score = load();
    const [a, b, c, d] = notesOf(score);
    b.isTieDestination = true;
    a.tieDestination = b;
    a.vibrato = model.VibratoType.Slight;
    b.vibrato = model.VibratoType.Wide;
    a.accentuated = model.AccentuationType.Normal;
    b.accentuated = model.AccentuationType.Heavy;
    c.accentuated = model.AccentuationType.Tenuto;
    d.isStaccato = true;
    a.isDead = true;
    b.isGhost = true;
    c.harmonicType = model.HarmonicType.Natural;
    d.harmonicType = model.HarmonicType.Artificial;
    b.harmonicType = model.HarmonicType.Pinch;
    beatsOf(score)[0].tremoloPicking = Object.assign(new model.TremoloPickingEffect(), { marks: 3 });
    beatsOf(score)[0].tap = true;
    b.trillValue = 3;
    c.ornament = model.NoteOrnament.Turn;
    a.leftHandFinger = model.Fingers.IndexFinger;
    b.leftHandFinger = model.Fingers.Thumb;
    c.leftHandFinger = model.Fingers.NoOrDead;
    a.rightHandFinger = model.Fingers.Thumb;
    b.rightHandFinger = model.Fingers.Unknown;
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toContain('<wavy-line type="start"/>');
    expect(musicxml).toContain('<tremolo>3</tremolo>');
    expect(musicxml).toContain('<tap/>');
    expect(musicxml).toContain('<accent/>');
    expect(musicxml).toContain('<strong-accent/>');
    expect(musicxml).toContain('<tenuto/>');
    expect(musicxml).toContain('<staccato/>');
    expect(musicxml).toContain('<notehead>x</notehead>');
    expect(musicxml).toContain('<notehead parentheses="yes">normal</notehead>');
    expect(musicxml).toContain('<harmonic><natural/></harmonic>');
    expect(musicxml).toContain('<harmonic><artificial/></harmonic>');
    expect(musicxml).toContain('<fingering>1</fingering>');
    expect(musicxml).toContain('<pluck>p</pluck>');
    expect(musicxml).toContain('<tied type="stop"/>');
    expect(warnings).toEqual(expect.arrayContaining([
      '1 wide vibratos were imported as slight vibrato', '1 pinch, tap and semi harmonics not imported', '1 trills not imported',
      '1 turns, mordents and shakes not imported', '1 thumb fingerings on the fretting hand not imported',
    ]));
    expect(read(musicxml).masterBars.length).toBe(2);
  });

  it('writes a bend as rises and releases, and reads a lone bend back as a held bend', () => {
    const score = load();
    const [a, b] = notesOf(score);
    a.bendPoints = [new model.BendPoint(0, 0), new model.BendPoint(30, 4)];
    b.bendPoints = [new model.BendPoint(0, 0), new model.BendPoint(30, 4), new model.BendPoint(45, 4), new model.BendPoint(60, 0)];
    const musicxml = convert(score).musicxml;
    expect(musicxml).toContain('<bend><bend-alter>2</bend-alter></bend>');
    expect(musicxml).toContain('<bend><bend-alter>2</bend-alter><release/></bend>');
    expect(notesOf(read(musicxml))[0].bendPoints?.map(point => point.value)).toEqual([0, 4, 4]);
  });

  it('writes a slide from a note to the next on its string, and reports the marks it cannot place', () => {
    const score = load();
    const [a, b, c] = notesOf(score);
    a.slideOutType = model.SlideOutType.Shift;
    b.slideOutType = model.SlideOutType.OutUp;
    c.slideInType = model.SlideInType.IntoFromBelow;
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toMatch(/<slide type="start" number="\d"\/>/);
    expect(musicxml).toMatch(/<slide type="stop" number="\d"\/>/);
    expect(warnings).toEqual([]);
    expect(musicxml).toContain('<other-technical>Playtab slide out up</other-technical>');
    // The slide out up has no MusicXML slide, so it reaches no note on the string.
    expect(musicxml.match(/<slide type="start"/g)).toHaveLength(1);
    expect(notesOf(read(musicxml)).slice(0, 2).map(note => note.slideOutType)).toEqual([model.SlideOutType.Legato, model.SlideOutType.OutUp]);
  });

  it('writes a slide out down, and reads it back', () => {
    const score = load();
    const [a] = notesOf(score);
    a.slideOutType = model.SlideOutType.OutDown;
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toContain('<other-technical>Playtab slide out down</other-technical>');
    expect(warnings).toEqual([]);
    expect(notesOf(read(musicxml))[0].slideOutType).toBe(model.SlideOutType.OutDown);
  });

  it('writes a slide into a note from below or above as Playtab\'s slide mark, and reads it back', () => {
    const score = load();
    const [a, b] = notesOf(score);
    a.slideInType = model.SlideInType.IntoFromBelow;
    b.slideInType = model.SlideInType.IntoFromAbove;
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toContain('<other-technical>TEF slide /</other-technical>');
    expect(musicxml).toContain('<other-technical>TEF slide \\</other-technical>');
    expect(warnings).toEqual([]);
    const back = notesOf(read(musicxml));
    expect(back.slice(0, 2).map(note => note.slideInType)).toEqual([model.SlideInType.IntoFromBelow, model.SlideInType.IntoFromAbove]);
  });

  it('writes hammer-ons from a note to the next note on its string, and drops one that stays on the same fret', () => {
    const score = load(LEGATO);
    const [first, second, third] = notesOf(score);
    first.isHammerPullOrigin = true;
    second.isHammerPullOrigin = true;
    third.isHammerPullOrigin = true;
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toContain('<hammer-on type="start" number="1">H</hammer-on>');
    expect(musicxml).toContain('<hammer-on type="stop" number="1">H</hammer-on>');
    expect(warnings).toEqual(['1 hammer-ons and pull-offs with no note to reach were not imported']);
    expect(notesOf(read(musicxml)).slice(0, 2).map(note => note.isHammerPullOrigin)).toEqual([true, true]);
  });

  it('writes a pull-off to a lower note, and drops a mark with no note after it on its string', () => {
    const score = load(`${BANJO}2.1.4 0.1.4 |\n`);
    const [high, low] = notesOf(score);
    high.isHammerPullOrigin = true;
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toContain('<pull-off type="start" number="1">P</pull-off>');
    expect(musicxml).toContain('<pull-off type="stop" number="1">P</pull-off>');
    expect(warnings).toEqual([]);
    low.isHammerPullOrigin = true;
    expect(convert(score).warnings).toEqual(['1 hammer-ons and pull-offs with no note to reach were not imported']);
  });

  it('keeps a grace note to its pitch and string, and counts the marks it loses', () => {
    const score = load(`${BANJO}(1.4 2.4) 0.1.4 |\n`);
    const [grace] = beatsOf(score);
    grace.graceType = model.GraceType.OnBeat;
    grace.notes[0].bendPoints = [new model.BendPoint(0, 0), new model.BendPoint(30, 2)];
    grace.notes[1].isHammerPullOrigin = true;
    const { musicxml, warnings } = convert(score);
    expect(musicxml).toContain('<grace/><pitch>');
    expect(musicxml).toContain('<grace/><chord/>');
    expect(warnings).toEqual(['2 grace notes with marks (slides, bends, hammer-ons) imported without their marks']);
    expect(musicxml).not.toContain('<bend-alter>');
    const plain = load(`${BANJO}(1.4) 0.1.4 |\n`);
    beatsOf(plain)[0].graceType = model.GraceType.OnBeat;
    expect(convert(plain).warnings).toEqual([]);
  });

  it('writes a grace before a measure at the end of the measure before it', () => {
    const score = load(`${BANJO}0.1.4 |\n0.2.4 |\n`);
    const second = staffOf(score).bars[1].voices[0];
    const lead = new model.Beat();
    lead.graceType = model.GraceType.BeforeBeat;
    lead.duration = model.Duration.ThirtySecond;
    lead.addNote(Object.assign(new model.Note(), { string: 1, fret: 5 }));
    lead.addNote(Object.assign(new model.Note(), { string: 2, fret: 5 }));
    lead.playbackStart = -120;
    second.beats.unshift(lead);
    const musicxml = convert(score).musicxml;
    const first = musicxml.slice(musicxml.indexOf('<measure number="1">'), musicxml.indexOf('<measure number="2">'));
    expect(first).toContain('<grace/>');
    expect(musicxml.slice(musicxml.indexOf('<measure number="2">'))).not.toContain('<grace/>');
  });

  it('writes a grace before the first measure inside that measure', () => {
    const score = load(`${BANJO}0.1.4 |\n`);
    const first = staffOf(score).bars[0].voices[0];
    const lead = new model.Beat();
    lead.graceType = model.GraceType.BeforeBeat;
    lead.duration = model.Duration.ThirtySecond;
    lead.addNote(Object.assign(new model.Note(), { string: 1, fret: 5 }));
    lead.playbackStart = -120;
    first.beats.unshift(lead);
    const { musicxml } = convert(score);
    expect(musicxml).toContain('<grace make-time="0"/>');
    // The piece's first beat stays on the first beat when the grace is read back.
    const back = beatsOf(read(musicxml));
    expect(back.find(beat => !beat.graceType)?.playbackStart).toBe(0);
    expect(back[0].graceType).toBe(model.GraceType.BeforeBeat);
  });
});

describe('Guitar Pro conversion edge cases', () => {
  it('writes a beat with no notes as a rest', () => {
    const score = load(`${BANJO}0.1.4 0.2.4 |\n`);
    beatsOf(score)[0].notes = [];
    expect(convert(score).musicxml).toContain('<rest/><duration>960</duration>');
  });

  it('writes a tuning with an accidental', () => {
    const score = load(`${BANJO}0.1.4 |\n`);
    staffOf(score).stringTuning.tunings[0] = 66;
    expect(convert(score).musicxml).toContain('<tuning-step>F</tuning-step><tuning-alter>1</tuning-alter>');
  });

  it('writes a hammer-on to the next note on its string when another string sits between', () => {
    const score = load(`${BANJO}0.1.4 0.2.4 2.1.4 |\n`);
    const [first, , third] = notesOf(score);
    first.isHammerPullOrigin = true;
    const musicxml = convert(score).musicxml;
    expect(musicxml).toContain('<hammer-on type="start" number="1">H</hammer-on>');
    expect(musicxml.indexOf('<hammer-on type="stop"')).toBeGreaterThan(musicxml.indexOf('<hammer-on type="start"'));
    expect(third.fret).toBe(2);
  });
});
