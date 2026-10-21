import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { midi, model, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlGraceGroup, inspectMusicXmlNoteStyle, setMusicXmlBeams, setMusicXmlColors, setMusicXmlCues, setMusicXmlNoteheads, setMusicXmlStems } from '../../../app/frontend/music/musicxml-editor';
import './support';
import { rich } from './support';

const score = (source = rich) => readMusicXml(source, 'rich.musicxml').score;
const d3 = { measure: 0, beat: 1, voice: 1 };
const e3 = { measure: 0, beat: 2, voice: 1 };
const lastRest = { measure: 1, beat: 2, voice: 1 };

const tabBeats = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats)).filter(beat => beat.notes.length && !beat.graceType);
const noteChildren = (source: string, name: string) => Array.from(new DOMParser().parseFromString(source, 'application/xml').getElementsByTagName(name))
  .map(item => `${(item.parentNode as unknown as Element).getElementsByTagName('staff')[0]?.textContent}:${item.textContent}`);

describe('stem direction', () => {
  it('sets a stem on the beat in both staves, and alphaTab draws it that way', () => {
    expect(inspectMusicXmlNoteStyle(rich, score(), d3)).toEqual({ stem: 'auto', notehead: 'normal', beam: 'auto', cue: false, color: 'auto', stemShift: 0, ghost: false, rest: false });
    const down = setMusicXmlStems(rich, score(), [d3], 'down');
    expect(noteChildren(down, 'stem')).toEqual(['1:down', '2:down']);
    expect(inspectMusicXmlNoteStyle(down, score(down), d3).stem).toBe('down');
    expect(tabBeats(down)[0].preferredBeamDirection).toBe(1 /* BeamDirection.Down */);
    const up = setMusicXmlStems(down, score(down), [d3], 'up');
    expect(noteChildren(up, 'stem')).toEqual(['1:up', '2:up']);
    expect(tabBeats(up)[0].preferredBeamDirection).toBe(0 /* BeamDirection.Up */);
    const auto = setMusicXmlStems(up, score(up), [d3], 'auto');
    expect(noteChildren(auto, 'stem')).toEqual([]);
    expect(inspectMusicXmlNoteStyle(auto, score(auto), d3).stem).toBe('auto');
  });

  it('puts the stem where MusicXML expects it among a note\'s children', () => {
    const down = setMusicXmlStems(rich, score(), [d3], 'down');
    expect(down).toMatch(/<type>quarter<\/type><stem>down<\/stem>(<staff>|<lyric>)/);
  });

  it('covers every beat of a range, and refuses a rest', () => {
    const marked = setMusicXmlStems(rich, score(), [d3, e3], 'up');
    expect(noteChildren(marked, 'stem')).toHaveLength(4);
    expect(() => setMusicXmlStems(rich, score(), [lastRest], 'up')).toThrow('Select a note');
    expect(() => setMusicXmlStems(rich, score(), [d3], 'sideways' as 'up')).toThrow('Choose automatic');
    expect(inspectMusicXmlNoteStyle(rich, score(), lastRest)).toEqual({ stem: null, notehead: null, beam: null, cue: null, color: null, stemShift: null, ghost: null, rest: true });
  });
});

describe('notehead shape', () => {
  it('sets a shape on the beat in both staves, and alphaTab draws it', () => {
    const x = setMusicXmlNoteheads(rich, score(), [d3], 'x');
    expect(noteChildren(x, 'notehead')).toEqual(['1:x', '2:x']);
    expect(inspectMusicXmlNoteStyle(x, score(x), d3).notehead).toBe('x');
    expect(tabBeats(x)[0].notes[0].style?.noteHead).toBe(model.MusicFontSymbol.NoteheadXBlack);
    const diamond = setMusicXmlNoteheads(x, score(x), [d3], 'diamond');
    expect(tabBeats(diamond)[0].notes[0].style?.noteHead).toBe(model.MusicFontSymbol.NoteheadDiamondBlack);
    const normal = setMusicXmlNoteheads(diamond, score(diamond), [d3], 'normal');
    expect(noteChildren(normal, 'notehead')).toEqual([]);
    expect(() => setMusicXmlNoteheads(rich, score(), [d3], 'star' as 'x')).toThrow('Choose a notehead');
    expect(() => setMusicXmlNoteheads(rich, score(), [lastRest], 'x')).toThrow('Select a note');
  });

  it('keeps a stem and a notehead in order', () => {
    const both = setMusicXmlNoteheads(setMusicXmlStems(rich, score(), [d3], 'up'), score(setMusicXmlStems(rich, score(), [d3], 'up')), [d3], 'square');
    expect(both).toMatch(/<stem>up<\/stem><notehead>square<\/notehead><staff>/);
  });
});

describe('beam control', () => {
  it('breaks or joins the beam after a beat, in both staves, and alphaTab follows', () => {
    expect(inspectMusicXmlNoteStyle(rich, score(), d3).beam).toBe('auto');
    const split = setMusicXmlBeams(rich, score(), [d3], 'split');
    expect(noteChildren(split, 'beam')).toEqual(['1:end', '2:end']);
    expect(split).toMatch(/<staff>\d<\/staff><beam number="1">end<\/beam>/);
    expect(inspectMusicXmlNoteStyle(split, score(split), d3).beam).toBe('split');
    expect(tabBeats(split)[0].beamingMode).toBe(model.BeatBeamingMode.ForceSplitToNext);
    const join = setMusicXmlBeams(split, score(split), [d3], 'join');
    expect(noteChildren(join, 'beam')).toEqual(['1:continue', '2:continue']);
    expect(tabBeats(join)[0].beamingMode).toBe(model.BeatBeamingMode.ForceMergeWithNext);
    const auto = setMusicXmlBeams(join, score(join), [d3], 'auto');
    expect(noteChildren(auto, 'beam')).toEqual([]);
    expect(() => setMusicXmlBeams(rich, score(), [d3], 'fan' as 'join')).toThrow('Choose automatic');
    expect(() => setMusicXmlBeams(rich, score(), [lastRest], 'split')).toThrow('Select a note');
  });
});

describe('cue notes', () => {
  it('marks the beat in both staves, and alphaTab keeps it as a small, silent beat instead of dropping it', () => {
    const cued = setMusicXmlCues(rich, score(), [d3], true);
    expect(noteChildren(cued, 'cue').length).toBe(2);
    expect(inspectMusicXmlNoteStyle(cued, score(cued), d3).cue).toBe(true);
    // Upstream alphaTab drops a cue note; the patched importer keeps the beat and flags it.
    const flagged = tabBeats(cued).filter(beat => (beat as unknown as { playtabCue?: boolean }).playtabCue);
    expect(flagged).toHaveLength(1);
    expect(tabBeats(cued)).toHaveLength(tabBeats(rich).length);
    const plain = setMusicXmlCues(cued, score(cued), [d3], false);
    expect(noteChildren(plain, 'cue')).toEqual([]);
    expect(tabBeats(plain).filter(beat => (beat as unknown as { playtabCue?: boolean }).playtabCue)).toHaveLength(0);
  });

  it('writes <cue/> after <grace/> and before the pitch', () => {
    const cued = setMusicXmlCues(rich, score(), [d3], true);
    const note = Array.from(new DOMParser().parseFromString(cued, 'application/xml').getElementsByTagName('cue'))[0].parentNode as unknown as Element;
    const names = Array.from(note.childNodes).filter(node => node.nodeType === 1).map(node => (node as Element).localName);
    expect(names.indexOf('cue')).toBeLessThan(names.indexOf('pitch') === -1 ? names.indexOf('unpitched') : names.indexOf('pitch'));
    expect(names[0]).toBe('cue');
  });

  it('stays silent when played', () => {
    const noteOns = (source: string) => {
      const file = new midi.MidiFile();
      new midi.MidiFileGenerator(score(source), new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
      return file.tracks.flatMap(track => track.events).filter(event => /NoteOn/.test(event.constructor.name)).length;
    };
    const cued = setMusicXmlCues(rich, score(), [d3], true);
    expect(noteOns(cued)).toBeLessThan(noteOns(rich));
  });

  it('refuses a rest', () => {
    expect(() => setMusicXmlCues(rich, score(), [lastRest], true)).toThrow('rest');
  });
});

describe('beams on a grace note', () => {
  it('writes the beam on the grace note and alphaTab reads it as the grace beat’s beaming', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const original = readMusicXml(tie, 'grace.musicxml');
    const withGrace = addMusicXmlGraceGroup(tie, original.score, { measure: 0, beat: 0, voice: 0 }, [{ string: 3, fret: 0 }], 16);
    const loaded = readMusicXml(withGrace, 'grace.musicxml');
    const grace = { measure: 0, beat: 0, voice: 0 };
    const graceBeat = (source: string) => readMusicXml(source, 'grace.musicxml').score.tracks[0].staves[0].bars[0].voices[0].beats[0];
    expect(graceBeat(withGrace).graceType).toBeTruthy();
    const split = setMusicXmlBeams(withGrace, loaded.score, [grace], 'split');
    expect(inspectMusicXmlNoteStyle(split, readMusicXml(split, 'grace.musicxml').score, grace).beam).toBe('split');
    expect(graceBeat(split).beamingMode).toBe(model.BeatBeamingMode.ForceSplitToNext);
    const join = setMusicXmlBeams(split, readMusicXml(split, 'grace.musicxml').score, [grace], 'join');
    expect(graceBeat(join).beamingMode).toBe(model.BeatBeamingMode.ForceMergeWithNext);
  });
});

describe('note colours', () => {
  const colourOf = (source: string) => tabBeats(source).flatMap(beat => beat.notes).filter(item => item.style?.colors.size)
    .map(item => item.style!.colors.get(model.NoteSubElement.StandardNotationNoteHead)?.rgba);

  it('writes a colour on the notes in both staves, and alphaTab colours the head', () => {
    const red = setMusicXmlColors(rich, score(), [d3], 'red');
    expect(red.match(/color="#D32F2F"/g)).toHaveLength(2);
    expect(inspectMusicXmlNoteStyle(red, score(red), d3).color).toBe('#D32F2F');
    expect(colourOf(red)).toHaveLength(1);
    const other = setMusicXmlColors(red, score(red), [d3], 'blue');
    expect(other).not.toContain('#D32F2F');
    expect(other).toContain('#1976D2');
    const plain = setMusicXmlColors(other, score(other), [d3], 'auto');
    expect(plain).not.toContain('color="');
    expect(inspectMusicXmlNoteStyle(plain, score(plain), d3).color).toBe('auto');
  });

  it('keeps a notehead shape chosen for the same note', () => {
    const both = setMusicXmlColors(setMusicXmlNoteheads(rich, score(), [d3], 'diamond'), score(setMusicXmlNoteheads(rich, score(), [d3], 'diamond')), [d3], 'green');
    const note = tabBeats(both).flatMap(beat => beat.notes).find(item => item.style?.colors.size)!;
    expect(note.style!.noteHead).toBeDefined();
    expect(note.style!.colors.size).toBeGreaterThan(0);
  });

  it('refuses a rest and an unknown colour', () => {
    expect(() => setMusicXmlColors(rich, score(), [lastRest], 'red')).toThrow('rest');
    expect(() => setMusicXmlColors(rich, score(), [d3], 'pink' as never)).toThrow('Choose a colour');
  });
});


describe('stem length and beam slant', () => {
  const positionOf = d3;
  it('moves the stem end in steps, along the stem or raw, and puts it back', async () => {
    const { setMusicXmlStemShift, setMusicXmlStems, inspectMusicXmlNoteStyle } = await import('../../../app/frontend/music/musicxml-editor');
    const base = setMusicXmlStems(rich, score(), [positionOf], 'up');
    const longer = setMusicXmlStemShift(base, score(base), [positionOf], 'longer');
    expect(longer).toContain('relative-y="5"');
    expect(inspectMusicXmlNoteStyle(longer, score(longer), positionOf).stemShift).toBe(5);
    // On a down stem "longer" is downward.
    const down = setMusicXmlStems(rich, score(), [positionOf], 'down');
    expect(setMusicXmlStemShift(down, score(down), [positionOf], 'longer')).toContain('relative-y="-5"');
    // Raw raise/lower, back to nothing, and a limit.
    const raised = setMusicXmlStemShift(longer, score(longer), [positionOf], 'up');
    expect(raised).toContain('relative-y="10"');
    expect(setMusicXmlStemShift(raised, score(raised), [positionOf], 'reset')).not.toContain('relative-y');
    expect(setMusicXmlStemShift(longer, score(longer), [positionOf], 'down')).not.toContain('relative-y');
    let many = base;
    for (let index = 0; index < 20; index++) many = setMusicXmlStemShift(many, score(many), [positionOf], 'up');
    expect(many).toContain('relative-y="40"');
    // The shift survives a change of direction, and the staff needs a direction first.
    expect(setMusicXmlStems(longer, score(longer), [positionOf], 'down')).toContain('relative-y="5"');
    expect(() => setMusicXmlStemShift(rich, score(), [positionOf], 'longer')).toThrow('direction');
  });

  it('is read by alphaTab onto the beat, ready for the renderer', async () => {
    const { setMusicXmlStemShift, setMusicXmlStems } = await import('../../../app/frontend/music/musicxml-editor');
    const base = setMusicXmlStems(rich, score(), [positionOf], 'up');
    const longer = setMusicXmlStemShift(base, score(base), [positionOf], 'longer');
    const shifts = (source: string) => tabBeats(source).map(beat => (beat as { playtabStemShift?: number }).playtabStemShift ?? 0);
    expect(shifts(longer).filter(value => value === 5)).toHaveLength(1);
    expect(shifts(base).every(value => value === 0)).toBe(true);
  });

  it('sets the stem length in one edit, and fixes an automatic direction as the staff drew it', async () => {
    const { setMusicXmlStemLength, inspectMusicXmlNoteStyle } = await import('../../../app/frontend/music/musicxml-editor');
    // An automatic stem takes the direction the staff drew it in (here: up) and keeps the length.
    const drawnUp = setMusicXmlStemLength(rich, score(), [positionOf], 15, true);
    expect(inspectMusicXmlNoteStyle(drawnUp, score(drawnUp), positionOf)).toMatchObject({ stem: 'up', stemShift: 15 });
    const drawnDown = setMusicXmlStemLength(rich, score(), [positionOf], -10, false);
    expect(inspectMusicXmlNoteStyle(drawnDown, score(drawnDown), positionOf)).toMatchObject({ stem: 'down', stemShift: -10 });
    // An explicit direction stays, and a length of 0 is the staff's own.
    const down = setMusicXmlStems(rich, score(), [positionOf], 'down');
    expect(setMusicXmlStemLength(down, score(down), [positionOf], 20, true)).toContain('relative-y="20"');
    expect(inspectMusicXmlNoteStyle(setMusicXmlStemLength(drawnUp, score(drawnUp), [positionOf], 0, false), score(drawnUp), positionOf)).toMatchObject({ stem: 'up', stemShift: 0 });
    // Only the limit and whole half spaces are accepted.
    expect(() => setMusicXmlStemLength(rich, score(), [positionOf], 45, true)).toThrow('half staff spaces');
    expect(() => setMusicXmlStemLength(rich, score(), [positionOf], 7, true)).toThrow('half staff spaces');
    expect(() => setMusicXmlStemLength(rich, score(), [lastRest], 5, true)).toThrow('Select a note');
  });
});
