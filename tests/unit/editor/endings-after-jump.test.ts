import { describe, expect, it } from 'vitest';
import { midi, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import './support';

// After a D.S. the repeats are not taken: the patched alphaTab player skips a
// first ending on the way to the coda, as a player reading the page does.
describe('endings after a D.C. or D.S.', () => {
  const note = (fret: number) => `<note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><notations><technical><string>1</string><fret>${fret}</fret></technical></notations></note>`;
  const measures = [
    `<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>5</staff-lines><staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes><barline location="left"><repeat direction="forward"/></barline><direction><direction-type><segno/></direction-type><sound segno="segno"/></direction>${note(1)}</measure>`,
    `<measure number="2"><barline location="left"><ending number="1" type="start"/></barline>${note(2)}<barline location="right"><ending number="1" type="stop"/><repeat direction="backward" times="2"/></barline></measure>`,
    `<measure number="3"><barline location="left"><ending number="2" type="start"/></barline>${note(3)}<barline location="right"><ending number="2" type="stop"/></barline><sound tocoda="coda"/></measure>`,
    `<measure number="4">${note(4)}<sound dalsegno="segno"/></measure>`,
    `<measure number="5"><direction><direction-type><coda/></direction-type><sound coda="coda"/></direction>${note(5)}</measure>`,
  ];
  const source = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>`;

  it('plays only the last ending after the D.S.', () => {
    const score = readMusicXml(source, 'jump.musicxml').score;
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
    const frets = file.tracks.flatMap(track => track.events)
      .filter((event): event is midi.NoteOnEvent => event instanceof midi.NoteOnEvent)
      .sort((a, b) => a.tick - b.tick)
      .map(event => event.noteKey - 62);
    expect(frets).toEqual([1, 2, 1, 3, 4, 1, 3, 5]);
  });
});
