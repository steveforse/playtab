import { describe, expect, it } from 'vitest';
import { midi, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import './editor/support';

const note = (fret: number) => `<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><notations><technical><string>3</string><fret>${fret}</fret></technical></notations></note>`;
const tempo = (bpm: number, extra = '', offset = 0) => `<direction placement="above"${extra}><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type>${offset ? `<offset>${offset}</offset>` : ''}</direction>`;
const source = (change: string) => `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>5</staff-lines>
  <staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
  <staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
  <staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes>${tempo(120)}${note(0)}${note(1)}${note(2)}${note(3)}</measure>
  <measure number="2">${change}${note(0)}${note(1)}${note(2)}${note(3)}</measure>
  <measure number="3">${note(0)}${note(1)}${note(2)}${note(3)}</measure></part></score-partwise>`;
const tempos = (xml: string) => {
  const score = readMusicXml(xml, 'tempo.musicxml').score;
  const file = new midi.MidiFile();
  new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
  return { score, events: file.events.filter((event): event is midi.TempoChangeEvent => event instanceof midi.TempoChangeEvent).map(event => Math.round(event.beatsPerMinute)) };
};

describe('gradual tempo changes', () => {
  it('ramps from the tempo before over the given quarter notes', () => {
    const { score, events } = tempos(source(tempo(180, ' data-playtab-tempo-duration="4"', 2)));
    expect(events[0]).toBe(120);
    expect(events.at(-1)).toBe(180);
    expect(events.length).toBe(1 + 16 + 1);
    expect(events.slice(1)).toEqual([...events.slice(1)].sort((left, right) => left - right));
    const visible = score.masterBars.flatMap(bar => bar.tempoAutomations.filter(item => item.isVisible).map(item => [bar.index, Math.round(item.ratioPosition * 4), item.value, item.text]));
    expect(visible).toEqual([[0, 0, 120, ''], [1, 2, 120, 'accel.'], [2, 2, 180, '']]);
  });

  it('plays an immediate change as before and slows down with rit.', () => {
    expect(tempos(source(tempo(180))).events).toEqual([120, 180]);
    const slower = tempos(source(tempo(60, ' data-playtab-tempo-duration="2"')));
    expect(slower.events.at(-1)).toBe(60);
    expect(slower.score.masterBars[1].tempoAutomations[0].text).toBe('rit.');
  });
});
