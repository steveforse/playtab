import { describe, expect, it } from 'vitest';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import './support';

// Words placed above the staff (a TablEdit text anchored above the tab) stay
// apart from the beat text drawn below the tablature with the fingerings.
describe('text placement', () => {
  const words = (text: string, placement?: string) => `<direction${placement ? ` placement="${placement}"` : ''}><direction-type><words>${text}</words></direction-type></direction>`;
  const note = '<note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><notations><technical><string>1</string><fret>0</fret></technical></notations></note>';
  const attributes = '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>5</staff-lines><staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes>';
  const beats = (measures: string[]) => readMusicXml(`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>`, 'text.musicxml')
    .score.tracks[0].staves[0].bars.map(bar => bar.voices[0].beats[0] as { text?: string | null; playtabTopText?: string });

  it('keeps words placed above apart from beat text', () => {
    const [above, below, plain] = beats([
      `<measure number="1">${attributes}${words('B part variation', 'above')}${note}</measure>`,
      `<measure number="2">${words('Vocal Backup', 'below')}${note}</measure>`,
      `<measure number="3">${words('Verse')}${note}</measure>`,
    ]);
    expect([above.playtabTopText, above.text ?? '']).toEqual(['B part variation', '']);
    expect([below.playtabTopText, below.text]).toEqual([undefined, 'Vocal Backup']);
    expect([plain.playtabTopText, plain.text]).toEqual([undefined, 'Verse']);
  });
});
