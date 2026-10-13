import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlSpelling, setMusicXmlSpelling, transposeMusicXmlBeats } from '../../../app/frontend/music/editor/pitchSpelling';
import './support';
import { parseDocument, serializeDocument } from '../../../app/frontend/music/editor/xml';

const source = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const read = (value = source) => readMusicXml(value, 'pitch.musicxml').score;
const first = { measure: 0, beat: 0, voice: 0 };

describe('pitch editing at imported-score boundaries', () => {
  it('refuses a malformed pitch without offering spellings or changing a fret', () => {
    const damaged = source.replace('<step>D</step>', '<step>unknown</step>');
    expect(inspectMusicXmlSpelling(damaged, read(), first).available).toEqual([]);
    expect(() => setMusicXmlSpelling(damaged, read(), [first], 'sharp')).toThrow('cannot be spelled that way');
    expect(() => transposeMusicXmlBeats(damaged, read(), [first], 1)).toThrow('no string and fret');
  });

  it('rejects raising a note above the last fret with the proposed fret in the message', () => {
    const high = source.replace('<octave>3</octave></pitch>', '<octave>6</octave></pitch>').replace('<fret>0</fret>', '<fret>36</fret>');
    expect(() => transposeMusicXmlBeats(high, read(high), [first], 1)).toThrow('Raising by 1 would put a note on string 4 at fret 37, off the neck.');
  });

  it('reports mixed courtesy accidentals across a chord', () => {
    const second = '<note><chord/><pitch><step>G</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type>'
      + '<accidental>natural</accidental><staff>1</staff><notations><technical><string>3</string><fret>0</fret></technical></notations></note>';
    const chord = source.replace('<type>whole</type>', '<type>whole</type><accidental parentheses="yes">natural</accidental>').replace('</note>', `</note>${second}`);
    expect(inspectMusicXmlSpelling(chord, read(chord), first)).toMatchObject({ spelling: 'natural', courtesy: null });
    const mixed = chord.replace('<accidental parentheses="yes">natural</accidental>', '<accidental parentheses="yes">quarter-sharp</accidental>');
    expect(inspectMusicXmlSpelling(mixed, read(mixed), first)).toMatchObject({ spelling: null, quarter: null });
  });

  it('moves a fretted fifth string using its written neck fret', () => {
    const fifth = source.replace('<pitch><step>D</step><octave>3</octave></pitch>', '<pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch>')
      .replace('<string>4</string><fret>0</fret>', '<string>5</string><fret>8</fret>');
    const moved = transposeMusicXmlBeats(fifth, read(fifth), [first], 1);
    expect(moved).toContain('<string>5</string><fret>9</fret>');
    expect(read(moved).tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].realValue).toBe(71);
  });

  it.each([{ type: 'start', measure: 1 }, { type: 'stop', measure: 0 }])('preserves a dangling $type transition marker when it has no partner to move', ({ type, measure }) => {
    const document = parseDocument(source);
    const technical = document.getElementsByTagName('technical')[measure];
    const marker = document.createElement('hammer-on');
    marker.setAttribute('type', type);
    marker.textContent = 'H';
    technical.appendChild(marker);
    const dangling = serializeDocument(document);
    const moved = transposeMusicXmlBeats(dangling, read(), [{ measure, beat: 0, voice: 0 }], 1);
    expect(moved).toContain(`<hammer-on type="${type}">H</hammer-on>`);
    expect(moved).toContain('<fret>1</fret>');
  });

  it('spells a pitch-only note with no later elements and completes an omitted octave', () => {
    const bare = source.replace('<staff>1</staff><notations><technical><string>4</string><fret>0</fret></technical></notations>', '');
    const spelled = setMusicXmlSpelling(bare, read(), [first], 'natural');
    const note = parseDocument(spelled).getElementsByTagName('note')[0];
    expect(note.lastChild!.nodeName).toBe('accidental');
    const incomplete = bare.replace('<octave>3</octave></pitch>', '</pitch>');
    const completed = setMusicXmlSpelling(incomplete, read(), [first], 'double-sharp');
    expect(parseDocument(completed).getElementsByTagName('pitch')[0].textContent).toBe('C20');
  });

  it('moves grace pitches without attaching them to an ordinary transition sequence', () => {
    const grace = fs.readFileSync('tests/fixtures/editor-rich.musicxml', 'utf8');
    const moved = transposeMusicXmlBeats(grace, read(grace), [{ measure: 0, beat: 0, voice: 1 }], 1);
    const notes = Array.from(parseDocument(moved).getElementsByTagName('note'));
    const frets = notes.filter(note => note.getElementsByTagName('grace').length && note.getElementsByTagName('fret').length)
      .map(note => note.getElementsByTagName('fret')[0].textContent);
    expect(frets).toEqual(['1', '1']);
  });
});
