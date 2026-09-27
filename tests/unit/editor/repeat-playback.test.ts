import { describe, expect, it } from 'vitest';
import { midi, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import './support';

// Repeat playback in the patched alphaTab player, on synthetic one-note
// measures (measure N plays fret N on the first string).
describe('repeat and ending playback', () => {
  const note = (fret: number) => `<note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><notations><technical><string>1</string><fret>${fret}</fret></technical></notations></note>`;
  const attributes = `<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>5</staff-lines><staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes>`;
  const measure = (number: number, before: string, after = '') => `<measure number="${number}">${number === 1 ? attributes : ''}${before}${note(number)}${after}</measure>`;
  const forward = '<barline location="left"><repeat direction="forward"/></barline>';
  const endingStart = (number: string) => `<barline location="left"><ending number="${number}" type="start"/></barline>`;
  const endingStop = (number: string, times?: number) => `<barline location="right"><ending number="${number}" type="stop"/>${times ? `<repeat direction="backward" times="${times}"/>` : ''}</barline>`;
  const played = (measures: string[]) => {
    const source = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>`;
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(readMusicXml(source, 'repeats.musicxml').score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
    return file.tracks.flatMap(track => track.events)
      .filter((event): event is midi.NoteOnEvent => event instanceof midi.NoteOnEvent)
      .sort((a, b) => a.tick - b.tick)
      .map(event => event.noteKey - 62);
  };

  // After a D.S. the repeats are not taken: a first ending is skipped on the
  // way to the coda, as a player reading the page does.
  it('plays only the last ending after the D.S.', () => {
    expect(played([
      measure(1, `${forward}<direction><direction-type><segno/></direction-type><sound segno="segno"/></direction>`),
      measure(2, endingStart('1'), `${endingStop('1', 2)}`),
      measure(3, endingStart('2'), `${endingStop('2')}<sound tocoda="coda"/>`),
      measure(4, '', '<sound dalsegno="segno"/>'),
      measure(5, '<direction><direction-type><coda/></direction-type><sound coda="coda"/></direction>'),
    ])).toEqual([1, 2, 1, 3, 4, 1, 3, 5]);
  });

  // 1. :|| 2. :|| 3. — each ending plays on its own pass (Frosty the Snowman).
  it('plays numbered endings that each repeat back', () => {
    expect(played([
      measure(1, forward),
      measure(2, endingStart('1'), endingStop('1', 2)),
      measure(3, endingStart('2')),
      measure(4, '', endingStop('2', 3)),
      measure(5, endingStart('3'), '<barline location="right"><ending number="3" type="discontinue"/></barline>'),
      measure(6, ''),
    ])).toEqual([1, 2, 1, 3, 4, 1, 5, 6]);
  });

  it('keeps shared endings, repeat counts and a following repeat', () => {
    expect(played([
      measure(1, forward),
      measure(2, endingStart('1, 2'), endingStop('1, 2', 3)),
      measure(3, endingStart('3'), endingStop('3')),
      measure(4, ''),
    ])).toEqual([1, 2, 1, 2, 1, 3, 4]);
    expect(played([
      measure(1, forward),
      measure(2, endingStart('1'), endingStop('1', 2)),
      measure(3, endingStart('2'), endingStop('2')),
      measure(4, forward),
      measure(5, '', '<barline location="right"><repeat direction="backward"/></barline>'),
      measure(6, ''),
    ])).toEqual([1, 2, 1, 3, 4, 5, 4, 5, 6]);
    expect(played([
      measure(1, forward),
      measure(2, '', '<barline location="right"><repeat direction="backward" times="3"/></barline>'),
      measure(3, ''),
    ])).toEqual([1, 2, 1, 2, 1, 2, 3]);
  });
});
