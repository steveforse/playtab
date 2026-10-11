import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { midi, model, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlGraceGroup, inspectMusicXmlMarks, setMusicXmlMark, setMusicXmlMarks, MARK_IDS, MARKS } from '../../../app/frontend/music/musicxml-editor';
import fs from 'node:fs';
import { setMusicXmlStems, inspectMusicXmlNoteStyle } from '../../../app/frontend/music/musicxml-editor';
import './support';
import { rich } from './support';

const score = (source = rich) => readMusicXml(source, 'rich.musicxml').score;
const note = { measure: 0, beat: 1, voice: 1 };
const next = { measure: 0, beat: 2, voice: 1 };
const rest = { measure: 1, beat: 2, voice: 1 };

// The note elements of one beat on staff 1 (notation) and staff 2 (TAB), by their elements.
function carried(source: string, elementName: string) {
  const xml = new DOMParser().parseFromString(source, 'application/xml');
  return Array.from(xml.getElementsByTagName(elementName)).map(element => {
    let owner = element.parentNode as unknown as Element;
    while (owner && owner.localName !== 'note') owner = owner.parentNode as unknown as Element;
    return `${owner.getElementsByTagName('staff')[0].textContent}:${owner.getElementsByTagName('step')[0]?.textContent}`;
  });
}

describe('standard-notation marks', () => {
  it('lists the marks of a beat and of a rest', () => {
    expect(inspectMusicXmlMarks(rich, score(), note)).toEqual({ rest: false, marks: [] });
    expect(inspectMusicXmlMarks(rich, score(), rest)).toEqual({ rest: true, marks: [] });
  });

  it('writes a mark on the note in both staves, so the notation draws it', () => {
    const marked = setMusicXmlMark(rich, score(), note, 'staccato', true);
    expect(carried(marked, 'staccato')).toEqual(['1:D', '2:D']);
    expect(inspectMusicXmlMarks(marked, score(marked), note).marks).toEqual(['staccato']);
    const beat = score(marked).tracks[0].staves[0].bars[0].voices.flatMap(voice => voice.beats).filter(item => item.notes.length)
      .find(item => item.notes[0].isStaccato);
    expect(beat).toBeTruthy();
    // The tab string and fret and the other notes are untouched.
    expect(marked).toContain('<string>4</string><fret>0</fret>');
    expect(inspectMusicXmlMarks(marked, score(marked), next).marks).toEqual([]);
  });

  it('toggles a mark off and removes the containers it leaves empty', () => {
    const marked = setMusicXmlMark(rich, score(), note, 'accent', true);
    const cleared = setMusicXmlMark(marked, score(marked), note, 'accent', false);
    expect(carried(cleared, 'accent')).toEqual([]);
    expect(carried(cleared, 'articulations')).toEqual([]);
    expect(setMusicXmlMark(cleared, score(cleared), note, 'accent', false)).toBe(cleared);
    // Setting a mark that is already there changes nothing.
    expect(setMusicXmlMark(marked, score(marked), note, 'accent', true)).toBe(marked);
  });

  it('lets marks that exclude one another replace each other, and the rest combine', () => {
    let source = setMusicXmlMark(rich, score(), note, 'accent', true);
    source = setMusicXmlMark(source, score(source), note, 'staccato', true);
    source = setMusicXmlMark(source, score(source), note, 'tenuto', true);
    expect(inspectMusicXmlMarks(source, score(source), note).marks.sort()).toEqual(['staccato', 'tenuto']);
    source = setMusicXmlMark(source, score(source), note, 'turn', true);
    source = setMusicXmlMark(source, score(source), note, 'trill', true);
    expect(inspectMusicXmlMarks(source, score(source), note).marks.sort()).toEqual(['staccato', 'tenuto', 'trill']);
    source = setMusicXmlMark(source, score(source), note, 'tremolo-2', true);
    source = setMusicXmlMark(source, score(source), note, 'tremolo-3', true);
    expect(inspectMusicXmlMarks(source, score(source), note).marks.sort()).toEqual(['staccato', 'tenuto', 'tremolo-3', 'trill']);
    // Turning one off leaves the others.
    source = setMusicXmlMark(source, score(source), note, 'tremolo-3', false);
    expect(inspectMusicXmlMarks(source, score(source), note).marks.sort()).toEqual(['staccato', 'tenuto', 'trill']);
  });

  it('draws every mark in alphaTab', () => {
    const beatOf = (source: string) => score(source).tracks[0].staves[0].bars[0].voices.flatMap(voice => voice.beats).filter(item => item.notes.length)
      .find(item => item.notes[0].realValue === 50 && item.duration === model.Duration.Quarter && !item.graceType)!;
    const mark = (id: Parameters<typeof setMusicXmlMark>[3]) => beatOf(setMusicXmlMark(rich, score(), note, id, true));
    expect(mark('marcato').notes[0].accentuated).toBe(model.AccentuationType.Heavy);
    expect(mark('turn').notes[0].ornament).toBe(model.NoteOrnament.Turn);
    expect(mark('inverted-mordent').notes[0].ornament).toBe(model.NoteOrnament.UpperMordent);
    expect(mark('fermata-long').fermata?.type).toBe(model.FermataType.Long);
    expect(mark('arpeggio-down').brushType).toBe(model.BrushType.ArpeggioDown);
    expect(mark('tremolo-1').tremoloSpeed).toBe(model.Duration.Eighth);
    expect(mark('up-bow').pickStroke).toBe(model.PickStroke.Up);
    expect(mark('down-bow').pickStroke).toBe(model.PickStroke.Down);
  });

  it('puts a fermata on a rest but refuses a note mark there', () => {
    const marked = setMusicXmlMark(rich, score(), rest, 'fermata', true);
    expect(inspectMusicXmlMarks(marked, score(marked), rest)).toEqual({ rest: true, marks: ['fermata'] });
    expect(() => setMusicXmlMark(rich, score(), rest, 'staccato', true)).toThrow('needs a note');
    // A grace note takes the mark on its own.
    const grace = { measure: 0, beat: 0, voice: 1 };
    const accented = setMusicXmlMark(rich, score(), grace, 'accent', true);
    expect(inspectMusicXmlMarks(accented, score(accented), grace).marks).toEqual(['accent']);
  });

  it('marks several beats in one command, skipping rests for note marks', () => {
    const span = [note, next, rest];
    const marked = setMusicXmlMarks(rich, score(), span, 'accent', true);
    expect(inspectMusicXmlMarks(marked, score(marked), note).marks).toEqual(['accent']);
    expect(inspectMusicXmlMarks(marked, score(marked), next).marks).toEqual(['accent']);
    expect(inspectMusicXmlMarks(marked, score(marked), rest).marks).toEqual([]);
  });

  it('describes every mark', () => {
    for (const id of MARK_IDS) expect(MARKS[id].label).toBeTruthy();
  });

  it('marks and styles a grace note on its own', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const original = readMusicXml(tie, 'grace.musicxml');
    const withGrace = addMusicXmlGraceGroup(tie, original.score, { measure: 0, beat: 0, voice: 0 }, [{ string: 3, fret: 0 }], 16);
    const loaded = readMusicXml(withGrace, 'grace.musicxml');
    const grace = { measure: 0, beat: 0, voice: 0 };
    expect(loaded.score.tracks[0].staves[0].bars[0].voices[0].beats[0].graceType).toBeTruthy();
    expect(inspectMusicXmlMarks(withGrace, loaded.score, grace).marks).toEqual([]);
    const marked = setMusicXmlMark(withGrace, loaded.score, grace, 'accent', true);
    expect(inspectMusicXmlMarks(marked, readMusicXml(marked, 'grace.musicxml').score, grace).marks).toEqual(['accent']);
    // The ordinary beat after it is untouched.
    expect(inspectMusicXmlMarks(marked, readMusicXml(marked, 'grace.musicxml').score, { ...grace, beat: 1 }).marks).toEqual([]);
    // Stems and noteheads apply to the grace note too, and leave the ordinary beat alone.
    const stemmed = setMusicXmlStems(withGrace, loaded.score, [grace], 'up');
    const reread = readMusicXml(stemmed, 'grace.musicxml').score;
    expect(inspectMusicXmlNoteStyle(stemmed, reread, grace).stem).toBe('up');
    expect(inspectMusicXmlNoteStyle(stemmed, reread, { ...grace, beat: 1 }).stem).toBe('auto');
  });
});

describe('staccatissimo', () => {
  const tabNotes = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes)));
  it('replaces a staccato, in both staves, and alphaTab reads it as a staccato wedge', () => {
    const staccato = setMusicXmlMark(rich, score(), note, 'staccato', true);
    const wedge = setMusicXmlMark(staccato, score(staccato), note, 'staccatissimo', true);
    expect(inspectMusicXmlMarks(wedge, score(wedge), note).marks).toEqual(['staccatissimo']);
    expect(wedge.match(/<staccatissimo\/>/g)).toHaveLength(2);
    expect(wedge).not.toContain('<staccato/>');
    const notes = tabNotes(wedge) as (model.Note & { playtabStaccatissimo?: boolean })[];
    expect(notes.filter(item => item.playtabStaccatissimo)).toHaveLength(1);
    // It still shortens the note, as a staccato does.
    expect(notes.find(item => item.playtabStaccatissimo)!.isStaccato).toBe(true);
    const back = setMusicXmlMark(wedge, score(wedge), note, 'staccatissimo', false);
    expect(inspectMusicXmlMarks(back, score(back), note).marks).toEqual([]);
  });
});

describe('articulation signs (portato, snap pizzicato, stopped, open)', () => {
  const tabNotes = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes))) as (model.Note & { playtabArtic?: number })[];
  it.each([['portato', 'detached-legato', 0xE4B2], ['snap-pizzicato', 'snap-pizzicato', 0xE631], ['stopped', 'stopped', 0xE633], ['open', 'open', 0xE5E7]] as const)('%s is written in both staves, replaces a staccato, and alphaTab reads its sign', (mark, element, code) => {
    const staccato = setMusicXmlMark(rich, score(), note, 'staccato', true);
    const marked = setMusicXmlMark(staccato, score(staccato), note, mark, true);
    expect(marked.match(new RegExp(`<${element}/>`, 'g'))).toHaveLength(2);
    expect(marked).not.toContain('<staccato/>');
    expect(inspectMusicXmlMarks(marked, score(marked), note).marks).toEqual([mark]);
    expect(tabNotes(marked).filter(item => item.playtabArtic === code)).toHaveLength(1);
    const back = setMusicXmlMark(marked, score(marked), note, mark, false);
    expect(inspectMusicXmlMarks(back, score(back), note).marks).toEqual([]);
  });
});

describe('soft accent and jazz articulations', () => {
  const tabNotes = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes))) as (model.Note & { playtabArtic?: number; playtabJazz?: string })[];
  it('reads a soft accent as the tenuto-accent sign', () => {
    const marked = setMusicXmlMark(rich, score(), note, 'soft-accent', true);
    expect(marked.match(/<soft-accent\/>/g)).toHaveLength(2);
    expect(tabNotes(marked).filter(item => item.playtabArtic === 0xE4B4)).toHaveLength(1);
  });
  it.each(['scoop', 'plop', 'doit', 'falloff'] as const)('%s is written in both staves, one jazz mark at a time, and alphaTab reads it', mark => {
    const first = setMusicXmlMark(rich, score(), note, 'scoop', true);
    const marked = setMusicXmlMark(first, score(first), note, mark, true);
    expect(marked.match(new RegExp(`<${mark}/>`, 'g'))).toHaveLength(2);
    expect(marked.match(/<(scoop|plop|doit|falloff)\/>/g)).toHaveLength(2);
    expect(tabNotes(marked).filter(item => item.playtabJazz === mark)).toHaveLength(1);
    // Neither shortens the note or changes the playback.
    expect(tabNotes(marked).every(item => !item.isStaccato)).toBe(true);
    const back = setMusicXmlMark(marked, score(marked), note, mark, false);
    expect(inspectMusicXmlMarks(back, score(back), note).marks).toEqual([]);
  });
});

describe('breath marks and caesuras', () => {
  const beatsOf = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats)) as (model.Beat & { playtabBreath?: string })[];
  it('writes them in both staves, one at a time, and alphaTab flags the beat', () => {
    const breath = setMusicXmlMark(rich, score(), note, 'breath-mark', true);
    expect(breath.match(/<breath-mark\/>/g)).toHaveLength(2);
    expect(beatsOf(breath).filter(beat => beat.playtabBreath === 'breath')).toHaveLength(1);
    const caesura = setMusicXmlMark(breath, score(breath), note, 'caesura', true);
    expect(inspectMusicXmlMarks(caesura, score(caesura), note).marks).toEqual(['caesura']);
    expect(caesura).not.toContain('<breath-mark/>');
    expect(beatsOf(caesura).filter(beat => beat.playtabBreath === 'caesura')).toHaveLength(1);
    expect(beatsOf(caesura).filter(beat => beat.playtabBreath === 'breath')).toHaveLength(0);
  });
  it('can sit on a rest, where a breath is most often written', () => {
    const marked = setMusicXmlMark(rich, score(), rest, 'breath-mark', true);
    expect(inspectMusicXmlMarks(marked, score(marked), rest).marks).toEqual(['breath-mark']);
    expect(beatsOf(marked).filter(beat => beat.playtabBreath === 'breath' && beat.isRest)).toHaveLength(1);
  });
});

describe('harmonics', () => {
  const tabNotes = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes)));
  it('writes <harmonic> in both staves, one kind at a time, and alphaTab reads it as a harmonic', () => {
    const before = tabNotes(rich);
    const natural = setMarkOn(rich, 'harmonic-natural');
    expect(natural.match(/<harmonic><natural\/><\/harmonic>/g)).toHaveLength(2);
    expect(inspectMusicXmlMarks(natural, score(natural), note).marks).toEqual(['harmonic-natural']);
    const notes = tabNotes(natural);
    expect(notes.filter(item => item.harmonicType === model.HarmonicType.Natural)).toHaveLength(1);
    // The written pitch (string and fret) is unchanged; only the sounding pitch moves.
    const marked = notes.find(item => item.harmonicType === model.HarmonicType.Natural)!;
    const original = before[notes.indexOf(marked)];
    expect(marked.realValueWithoutHarmonic).toBe(original.realValueWithoutHarmonic);
    const artificial = setMarkOn(natural, 'harmonic-artificial');
    expect(artificial).not.toContain('<natural/>');
    expect(tabNotes(artificial).filter(item => item.harmonicType === model.HarmonicType.Artificial)).toHaveLength(1);
    const none = setMusicXmlMark(artificial, score(artificial), note, 'harmonic-artificial', false);
    expect(tabNotes(none).filter(item => item.harmonicType !== model.HarmonicType.None)).toHaveLength(0);
  });
  const setMarkOn = (source: string, mark: 'harmonic-natural' | 'harmonic-artificial') => setMusicXmlMark(source, score(source), note, mark, true);
});

describe('shake', () => {
  it('replaces another ornament in both staves, and alphaTab reads it as a shake', () => {
    const trill = setMusicXmlMark(rich, score(), note, 'trill', true);
    const shaken = setMusicXmlMark(trill, score(trill), note, 'shake', true);
    expect(shaken.match(/<shake\/>/g)).toHaveLength(2);
    expect(shaken).not.toContain('<trill-mark/>');
    expect(inspectMusicXmlMarks(shaken, score(shaken), note).marks).toEqual(['shake']);
    const ornaments = score(shaken).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes))).map(item => item.ornament);
    // alphaTab's ornament 5 is the patch's Shake.
    expect(ornaments.filter(value => (value as number) === 5)).toHaveLength(1);
  });

  it('plays as the plain note instead of failing', () => {
    const noteOns = (source: string) => {
      const file = new midi.MidiFile();
      new midi.MidiFileGenerator(score(source), new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
      return file.tracks.flatMap(item => item.events).filter(event => /NoteOn/.test(event.constructor.name)).length;
    };
    expect(noteOns(setMusicXmlMark(rich, score(), note, 'shake', true))).toBe(noteOns(rich));
  });
});

describe('schleifer', () => {
  const ornamentsOf = (source: string) => score(source).tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes))).map(item => item.ornament as number);
  it('replaces a shake, in both staves, and alphaTab reads it as a schleifer that plays plainly', () => {
    const shaken = setMusicXmlMark(rich, score(), note, 'shake', true);
    const slid = setMusicXmlMark(shaken, score(shaken), note, 'schleifer', true);
    expect(slid.match(/<schleifer\/>/g)).toHaveLength(2);
    expect(slid).not.toContain('<shake/>');
    expect(inspectMusicXmlMarks(slid, score(slid), note).marks).toEqual(['schleifer']);
    // alphaTab's ornament 6 is the patch's Schleifer.
    expect(ornamentsOf(slid).filter(value => value === 6)).toHaveLength(1);
    const noteOns = (source: string) => {
      const file = new midi.MidiFile();
      new midi.MidiFileGenerator(score(source), new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
      return file.tracks.flatMap(item => item.events).filter(event => /NoteOn/.test(event.constructor.name)).length;
    };
    expect(noteOns(slid)).toBe(noteOns(rich));
  });
});

