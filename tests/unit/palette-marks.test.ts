import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import './editor/support';

const mark = (offset: number, bytes: string) => `<direction data-playtab-string="0"><direction-type><other-direction>TEF mark ${bytes}</other-direction></direction-type>${offset ? `<offset>${offset}</offset>` : ''}<staff>1</staff></direction>`;
const note = (fret: number) => `<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><notations><technical><string>3</string><fret>${fret}</fret></technical></notations></note>`;

// One measure of quarter notes with the marks a TEF3 import writes at the
// start of the measure, each with an absolute offset.
const source = (marks: string) => `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1"><measure number="1">
  <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>5</staff-lines>
  <staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
  <staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
  <staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes>
  ${marks}${note(0)}${note(1)}${note(2)}${note(3)}</measure></part></score-partwise>`;

describe('TablEdit palette marks', () => {
  it('draws fermatas, accents and crescendos on the beat at their position', () => {
    const preview = readMusicXml(source([
      mark(0, 'B6 6B 00 FE 00 00 00 02'), mark(1, '37 20 04 D6 00 00 00 02'), mark(2, '38 00 3F 00 00 00 10 02'),
      mark(3, 'BD 00 00 00 00 00 00 00'), mark(3, 'F5 41 10 00 00 00 00 00'), mark(3, '36 99 00 00 00 00 00 00'),
    ].join('')), 'marks.musicxml');
    const beats = preview.score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect([...(preview.score.masterBars[0].fermata?.keys() ?? [])]).toEqual([beats[0].playbackStart]);
    expect(beats.map(beat => beat.notes[0].accentuated)).toEqual([0, 1, 0, 0].map(value => value ? model.AccentuationType.Normal : model.AccentuationType.None));
    expect(beats.map(beat => beat.crescendo)).toEqual([0, 0, 1, 0].map(value => value ? model.CrescendoType.Crescendo : model.CrescendoType.None));
    expect(beats[3].text).toBe('A');
  });

  it('leaves a mark with no beat under it undrawn', () => {
    const preview = readMusicXml(source(mark(9, '37 20 04 D6 00 00 00 02') + '<direction><direction-type><other-direction>Unrelated</other-direction></direction-type></direction>'), 'marks.musicxml');
    expect(preview.score.tracks[0].staves[0].bars[0].voices[0].beats.every(beat => beat.notes.every(item => item.accentuated === model.AccentuationType.None))).toBe(true);
  });
});
