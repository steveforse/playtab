import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { applyMusicXmlEdits, confirmMusicXmlFret, musicXmlEditorState } from '../../app/frontend/music/musicxml-editor';
import './editor/support';

const note = (fret: number, check = false) => `<note><pitch><step>A</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><notations><technical><string>3</string><fret>${fret}</fret>${check ? '<other-technical>Playtab check fret</other-technical>' : ''}</technical></notations></note>`;
const source = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1"><measure number="1">
  <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>5</staff-lines>
  <staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
  <staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
  <staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes>
  ${note(2, true)}${note(2)}${note(2)}${note(2)}</measure></part></score-partwise>`;
const notes = (xml: string) => readMusicXml(xml, 'scan.musicxml').score.tracks[0].staves[0].bars[0].voices[0].beats.map(beat => beat.notes[0]);

describe('scanned fret review', () => {
  it('draws a flagged fret in red until it is confirmed', () => {
    const [flagged, plain] = notes(source);
    const red = flagged.style?.colors.get(model.NoteSubElement.GuitarTabFretNumber);
    expect([red?.r, red?.g, red?.b]).toEqual([0xC6, 0x28, 0x28]);
    expect((flagged as model.Note & { playtabCheckFret?: boolean }).playtabCheckFret).toBe(true);
    expect(plain.style).toBeUndefined();
    const preview = readMusicXml(source, 'scan.musicxml');
    const confirmed = confirmMusicXmlFret(preview.source, preview.score, flagged.id);
    expect(confirmed).not.toContain('Playtab check fret');
    expect(notes(confirmed)[0].style).toBeUndefined();
    expect(confirmMusicXmlFret(confirmed, readMusicXml(confirmed, 'scan.musicxml').score, notes(confirmed)[1].id)).toBe(confirmed);
    expect(() => confirmMusicXmlFret(source, preview.score, 9999)).toThrow('cannot be matched');
  });

  it('settles the review when the fret is edited', () => {
    const preview = readMusicXml(source, 'scan.musicxml');
    const state = musicXmlEditorState(preview.source, preview.score);
    const edited = applyMusicXmlEdits(preview.source, { ...state, notes: state.notes.map((item, index) => index === 0 ? { ...item, fret: 3 } : item) });
    expect(edited).not.toContain('Playtab check fret');
  });
});
