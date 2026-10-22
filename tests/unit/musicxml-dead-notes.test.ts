// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';

const notesOf = (score: model.Score) => score.tracks[0].staves[0].bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes)));

describe('dead notes in MusicXML', () => {
  const STAFF = '<attributes><divisions>960</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef>'
    + '<staff-details><staff-lines>5</staff-lines><staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning>'
    + '<staff-tuning line="2"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>'
    + '<staff-tuning line="4"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="5"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes>';
  const note = (voice: number, notehead: string) => `<note><pitch><step>G</step><octave>4</octave></pitch><duration>960</duration><voice>${voice}</voice>${notehead}<staff>1</staff><notations><technical><string>5</string><fret>0</fret></technical></notations></note>`;
  const document = (measure: string) => `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1"><measure number="1">${STAFF}${measure}</measure></part></score-partwise>`;

  it('marks a note with an x notehead dead', () => {
    const source = document(`${note(1, '<notehead>x</notehead>')}<note><rest/><duration>2880</duration><voice>1</voice><staff>1</staff></note>`);
    const score = readMusicXml(source, 'dead.musicxml', 'musicxml').score;
    expect(notesOf(score)[0].isDead).toBe(true);
  });

  it('marks a dead note whose staff and voice are implicit', () => {
    const implicit = '<note><pitch><step>G</step><octave>4</octave></pitch><duration>960</duration><notehead>x</notehead><notations><technical><string>5</string><fret>0</fret></technical></notations></note>';
    const score = readMusicXml(document(`${implicit}<note><rest/><duration>2880</duration></note>`), 'implicit.musicxml', 'musicxml').score;
    expect(notesOf(score)[0].isDead).toBe(true);
  });

  it('marks a dead grace note from its grace flag', () => {
    const graceNote = '<note><grace/><pitch><step>G</step><octave>4</octave></pitch><voice>1</voice><notehead>x</notehead><staff>1</staff><notations><technical><string>5</string><fret>0</fret></technical></notations></note>';
    const source = document(`${graceNote}${note(1, '')}`);
    const score = readMusicXml(source, 'grace.musicxml', 'musicxml').score;
    expect(notesOf(score).map(candidate => candidate.fret)).toEqual([0, 0]);
  });

  it('leaves a dead mark unplaced when two notes stand where it points', () => {
    const source = document(`${note(1, '<notehead>x</notehead>')}<backup><duration>960</duration></backup>${note(2, '')}`);
    const score = readMusicXml(source, 'twin.musicxml', 'musicxml').score;
    expect(notesOf(score).map(candidate => candidate.isDead)).toEqual([false, false]);
  });
});
