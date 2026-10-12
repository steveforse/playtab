import { describe, it, expect, vi } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { midi, Settings } from '@coderline/alphatab';
import fs from 'node:fs';
import { readMusicXml } from '../../app/frontend/music/musicxml';
vi.stubGlobal('DOMParser', DOMParser);
vi.stubGlobal('XMLSerializer', XMLSerializer);
const fixture = fs.readFileSync('tests/fixtures/techniques.musicxml', 'utf8');
const plain = fixture.replace(/<(hammer-on|pull-off)\b[^>]*(?:\/>|>[^<]*<\/\1>)/g, '');
function events(xml: string) {
  const { score } = readMusicXml(xml, 'test.xml');
  const file = new midi.MidiFile();
  new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
  return file.events;
}
describe('technique playback contract', () => {
  it('plays H/PO pairs as held-note pitch steps without destination reattacks', () => {
    const played = events(fixture).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    const picked = events(plain).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    expect(played).toHaveLength(2);
    expect(picked).toHaveLength(4);
    expect(played.map(n => n.noteKey)).toEqual([picked[0].noteKey, picked[2].noteKey]);

    const bends = events(fixture).filter((e): e is midi.NoteBendEvent => e instanceof midi.NoteBendEvent);
    expect(bends.filter(b => b.value !== 2_147_483_648).map(b => [b.tick, b.noteKey])).toEqual([
      [960, picked[0].noteKey], [2880, picked[2].noteKey],
    ]);
    const transitions = bends.filter(b => b.value !== 2_147_483_648);
    expect(transitions.map(b => (b as midi.NoteBendEvent & { isHammerPull?: boolean }).isHammerPull)).toEqual([true, true]);
    expect(transitions.map(b => (b as midi.NoteBendEvent & { hammerPullDestinationKey?: number }).hammerPullDestinationKey)).toEqual([
      picked[1].noteKey, picked[3].noteKey,
    ]);
    expect(transitions[0].value).toBeGreaterThan(2_147_483_648);
    expect(transitions[1].value).toBeLessThan(2_147_483_648);
  });
  it('plays a pull-off from a silent note as a left-hand pluck of the note it pulls off to', () => {
    const pluck = fixture.replace('<fret>3</fret><pull-off type="start">', '<fret>3</fret><other-technical>Playtab silent</other-technical><pull-off type="start">');
    const { score } = readMusicXml(pluck, 'test.xml');
    const silent = score.tracks[0].staves[0].bars[0].voices[0].beats[2].notes[0];
    expect(silent.isGhost).toBe(true);
    const played = events(pluck).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    const picked = events(plain).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    // The hammer-on still plays from its picked note; the silent 3 makes no
    // sound and the open string it pulls off to is struck.
    expect(played.map(n => [n.tick, n.noteKey])).toEqual([[picked[0].tick, picked[0].noteKey], [picked[3].tick, picked[3].noteKey]]);
  });
  it('holds a bend through the silent note it is tied to', () => {
    let index = 0;
    const held = plain.replace(/<\/technical>/g, end => {
      index++;
      if (index === 3) return '<bend><bend-alter>2</bend-alter></bend>' + end;
      if (index === 4) return '<other-technical>Playtab silent</other-technical>' + end;
      return end;
    });
    const events = (xml: string) => {
      const { score } = readMusicXml(xml, 'test.xml');
      const file = new midi.MidiFile();
      new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
      return file.tracks.flatMap(track => track.events);
    };
    const played = events(held).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    const picked = events(plain).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    expect(played.map(n => n.tick)).toEqual(picked.slice(0, 3).map(n => n.tick));
    // The bent note sounds to the end of the held note, and reaches its
    // bend within its own beat.
    const off = events(held).filter(e => /NoteOff/.test(e.constructor.name) && (e as midi.NoteOffEvent).noteKey === played[2].noteKey && e.tick > played[2].tick);
    expect(Math.min(...off.map(e => e.tick))).toBe(3840);
    const rise = events(held).filter((e): e is midi.NoteBendEvent => e instanceof midi.NoteBendEvent && e.noteKey === played[2].noteKey && e.value > 2_147_483_648);
    expect(Math.min(...rise.map(e => e.tick))).toBeLessThan(2880);
  });
  it('plays a bend on the last note of its string like any other bent note', () => {
    let index = 0;
    const last = plain.replace(/<\/technical>/g, end => (++index === 4 ? '<bend><bend-alter>2</bend-alter></bend>' + end : end));
    const { score } = readMusicXml(last, 'test.xml');
    expect(score.tracks[0].staves[0].bars[0].voices[0].beats[3].notes[0].hasBend).toBe(true);
    const played = events(last).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    expect(played).toHaveLength(4);
  });
  it('spreads a bend and release over the silent note it is tied to', () => {
    let index = 0;
    const held = plain.replace(/<\/technical>/g, end => {
      index++;
      if (index === 3) return '<bend><bend-alter>2</bend-alter></bend><bend><bend-alter>2</bend-alter><release/></bend>' + end;
      if (index === 4) return '<other-technical>Playtab silent</other-technical>' + end;
      return end;
    });
    const { score } = readMusicXml(held, 'test.xml');
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
    const events = file.tracks.flatMap(track => track.events);
    const on = events.filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    expect(on).toHaveLength(3);
    const bends = events.filter((e): e is midi.NoteBendEvent => e instanceof midi.NoteBendEvent && e.noteKey === on[2].noteKey && e.tick >= 1920);
    // The bend tops out around where the held note starts and is released by its end.
    const top = bends.reduce((best, e) => (e.value > best.value ? e : best));
    expect(top.tick).toBeGreaterThan(2400);
    expect(top.tick).toBeLessThan(3360);
    expect(bends.at(-1)!.value).toBeLessThan(top.value);
  });
  it('labels strings sliding together with one "sl."', () => {
    // Strings 4 and 3 slide together from beat 1 to beat 2.
    const note = (step: string, octave: number, string: number, fret: number, slide: string) =>
      `<note>${string === 3 ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><type>quarter</type>`
      + `<notations><slide type="${slide}" number="${string}"/><technical><string>${string}</string><fret>${fret}</fret></technical></notations></note>`;
    const together = fixture.replace(/<note>[\s\S]*<\/note>/, [
      note('C', 3, 4, 0, 'start'), note('A', 3, 3, 2, 'start'),
      note('D', 3, 4, 2, 'stop'), note('B', 3, 3, 4, 'stop'),
      '<note><rest/><duration>2</duration><type>half</type></note>',
    ].join(''));
    const { score } = readMusicXml(together, 'test.xml');
    const beat = score.tracks[0].staves[0].bars[0].voices[0].beats[0];
    type Segment = { kind: number; fromNote: { beat: unknown }; text: string | null };
    const segments = [...new Set(beat.notes.flatMap(item => (item as unknown as { effectSlur?: { segments: Segment[] } }).effectSlur?.segments ?? []))]
      .filter(segment => segment.fromNote.beat === beat);
    expect(segments).toHaveLength(2);
    expect(segments.map(segment => segment.text).sort()).toEqual(['', null]);
  });
  it('emits changing pitch beats for imported bends', () => {
    const bent = plain.replace('</technical>', '<bend><bend-alter>1</bend-alter></bend></technical>');
    const pitch = events(bent).filter((e): e is midi.NoteBendEvent => e instanceof midi.NoteBendEvent);
    expect(new Set(pitch.map(e => e.value)).size).toBeGreaterThan(2);
  });
  it('emits changing pitch beats for imported slides', () => {
    let index = 0;
    const slide = plain.replace(/<\/notations>/g, end => ++index === 1 ? '<slide type="start" number="1"/>' + end : index === 2 ? '<slide type="stop" number="1"/>' + end : end);
    const pitch = events(slide).filter((e): e is midi.NoteBendEvent => e instanceof midi.NoteBendEvent);
    expect(new Set(pitch.map(e => e.value)).size).toBeGreaterThan(2);
    expect(pitch.some(e => (e as midi.NoteBendEvent & { isHammerPull?: boolean }).isHammerPull)).toBe(false);
    // The note a slide arrives at is not picked again.
    const played = events(slide).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    const picked = events(plain).filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
    expect(played.map(n => n.tick)).toEqual(picked.filter((_, index) => index !== 1).map(n => n.tick));
  });
  it.skipIf(!process.env.PLAYTAB_SKELETON_DANCE_XML)('plays the Skeleton Dance measure 64 pull-off at the open-note onset', () => {
    const xml = fs.readFileSync(process.env.PLAYTAB_SKELETON_DANCE_XML!, 'utf8');
    const transitions = events(xml).filter((e): e is midi.NoteBendEvent => e instanceof midi.NoteBendEvent)
      .filter(e => (e as midi.NoteBendEvent & { isHammerPull?: boolean }).isHammerPull);

    expect(transitions).toContainEqual(expect.objectContaining({
      tick: 274560,
      noteKey: 64,
      hammerPullDestinationKey: 62,
    }));
  });
});
