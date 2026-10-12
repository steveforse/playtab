import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { midi, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { buildSelectionTargets } from '../../app/frontend/Player';
import { addMusicXmlNote } from '../../app/frontend/music/musicxml-editor';
import './editor/support';

// A score with another instrument's part before the banjo's.
const source = fs.readFileSync('tests/fixtures/multi-part.musicxml', 'utf8');

describe('multi-part MusicXML', () => {
  it('puts the banjo part first and keeps the other instruments as tablature', () => {
    const { score } = readMusicXml(source, 'two.musicxml');
    expect(score.tracks.map(track => [track.name, track.index])).toEqual([['Banjo', 0], ['Guitar', 1]]);
    const [banjo, guitar] = score.tracks;
    expect(banjo.staves.map(staff => staff.tuning.length)).toEqual([5]);
    expect(guitar.staves.map(staff => [staff.tuning.length, staff.showTablature, staff.showStandardNotation])).toEqual([[6, true, false]]);
    // The guitar's own marks are placed on its track.
    const [from, to] = guitar.staves[0].bars[0].voices[0].beats.map(beat => beat.notes[0]);
    expect(from.hammerPullDestination).toBe(to);
    expect(guitar.playbackInfo.program).toBe(25);
    expect(banjo.playbackInfo.program).toBe(105);
  });

  it('opens a score with no five-string part for editing its first fretted part', () => {
    const guitarOnly = source.replace(/<score-part id="P2">[\s\S]*?<\/score-part>/, '').replace(/<part id="P2">[\s\S]*?<\/part>/, '');
    const preview = readMusicXml(guitarOnly, 'guitar.musicxml');
    expect(preview.score.tracks.map(track => track.staves.find(staff => staff.tuning.length)!.tuning.length)).toEqual([6]);
    expect(preview.readOnlyReason).toBeUndefined();
    expect(readMusicXml(source, 'two.musicxml').readOnlyReason).toBeUndefined();
  });

  it('plays a percussion part on the drum channel', () => {
    // Two drum lines tuned C#4 and G2: fret 0 on the lower plays key 43.
    const drums = source
      .replace('</part-list>', '<score-part id="P3"><part-name>Percussion</part-name><score-instrument id="P3-I1"><instrument-name>Percussion</instrument-name></score-instrument><midi-instrument id="P3-I1"><midi-channel>10</midi-channel></midi-instrument></score-part></part-list>')
      .replace('</score-partwise>', `<part id="P3"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>2</staff-lines><staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>2</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>C</tuning-step><tuning-alter>1</tuning-alter><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes><note><pitch><step>G</step><octave>2</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><notations><technical><string>2</string><fret>0</fret></technical></notations></note></measure></part></score-partwise>`);
    const { score } = readMusicXml(drums, 'drums.musicxml');
    // A drum part is edited only when chosen, or when it is the only part.
    expect(score.tracks.map(track => track.staves.find(staff => staff.tuning.length)!.tuning.length)).toEqual([5, 6, 2]);
    const drumsOnly = drums.replace(/<score-part id="P[12]">[\s\S]*?<\/score-part>/g, '').replace(/<part id="P[12]">[\s\S]*?<\/part>/g, '');
    const drumsAlone = readMusicXml(drumsOnly, 'drums.musicxml');
    expect([drumsAlone.readOnlyReason, drumsAlone.partIds]).toEqual([undefined, ['P3']]);
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
    const hits = file.tracks.flatMap(track => track.events).filter((event): event is midi.NoteOnEvent => event instanceof midi.NoteOnEvent && event.channel === 9);
    expect(hits.map(event => event.noteKey)).toEqual([43]);
  });

  it('selects only banjo notes and plays every part', () => {
    const { score } = readMusicXml(source, 'two.musicxml');
    expect(new Set(buildSelectionTargets(score).map(target => target.beat.voice.bar.staff.track.index))).toEqual(new Set([0]));
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
    const keys = file.tracks.flatMap(track => track.events).filter((event): event is midi.NoteOnEvent => event instanceof midi.NoteOnEvent).map(event => event.noteKey);
    // Banjo D4 and B3, and the guitar's C3 (its D3 is hammered, no new pick).
    expect(keys.sort()).toEqual([48, 59, 62]);
  });
});

describe('multi-part MusicXML from other programs', () => {
  // A voice part with no tablature, a banjo with notation and tab staves,
  // and a bass tab, grouped with a bracket (as MuseScore exports).
  const band = fs.readFileSync('tests/fixtures/other-program-band.musicxml', 'utf8');

  it('finds the banjo part and keeps the other parts to show and play', () => {
    const preview = readMusicXml(band, 'band.musicxml');
    expect(preview.readOnlyReason).toBeUndefined();
    expect(preview.partIds).toEqual(['P2', 'P1', 'P3']);
    const [banjo, voice, bass] = preview.score.tracks;
    expect(banjo.staves.map(staff => staff.tuning.length)).toEqual([5]);
    expect(voice.staves.every(staff => staff.tuning.length === 0)).toBe(true);
    expect(bass.staves.map(staff => staff.tuning.length)).toEqual([4]);
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(preview.score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
    const keys = file.tracks.flatMap(track => track.events).filter((event): event is midi.NoteOnEvent => event instanceof midi.NoteOnEvent).map(event => event.noteKey);
    // Voice G4 B4 D5, banjo D4 B3 twice, bass G2 D2.
    expect(keys.sort((a, b) => a - b)).toEqual([38, 43, 59, 59, 62, 62, 67, 71, 74]);
  });

  it('edits the banjo part only', () => {
    const preview = readMusicXml(band, 'band.musicxml');
    // The tab staff's notes are in its voice 2 (alphaTab voice index 1).
    const edited = addMusicXmlNote(band, preview.score, { measure: 0, beat: 0, voice: 1, string: 3, fret: 0 });
    const parts = (source: string) => [...source.matchAll(/<part id="(P\d)">([\s\S]*?)<\/part>/g)].map(match => [match[1], match[2]]);
    const before = Object.fromEntries(parts(band));
    const after = Object.fromEntries(parts(edited));
    expect(after.P2).not.toBe(before.P2);
    expect([after.P1, after.P3]).toEqual([before.P1, before.P3]);
  });

  it('still draws another instrument whose marks cannot be placed, without the marks', () => {
    // The guitar's first note is struck twice on one string and fret, so its bend belongs to neither.
    const guitarNote = /<note><pitch>((?:(?!<\/note>)[\s\S])*?)<\/note>/;
    const end = source.indexOf('<part id="P2">');
    const part = source.slice(source.indexOf('<part id="P1">'), end);
    const first = part.match(guitarNote)![0];
    const bent = first.replace('</technical>', '<bend><bend-alter>2</bend-alter></bend></technical>');
    const twice = source.replace(part, part.replace(first, bent + first.replace('<note>', '<note><chord/>')));
    expect(twice).not.toBe(source);
    const { score } = readMusicXml(twice, 'two.musicxml');
    expect(score.tracks.map(track => track.name)).toEqual(['Banjo', 'Guitar']);
  });
});
