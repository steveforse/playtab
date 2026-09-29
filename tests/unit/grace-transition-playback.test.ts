import { describe, it, expect, vi } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { midi, model, Settings } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
vi.stubGlobal('DOMParser', DOMParser);
vi.stubGlobal('XMLSerializer', XMLSerializer);

// Synthetic grace notes as the TablEdit import writes them: the grace's
// transition starts on the grace and stops on the note it leads into.
// A slide is a notation; hammer-ons and pull-offs are technical marks.
const grace = (fret: number, mark = '', slide = '') =>
  `<note><grace slash="yes"/><pitch><step>G</step><octave>3</octave></pitch><voice>1</voice><notations>${slide}<technical><string>3</string><fret>${fret}</fret>${mark}</technical></notations></note>`;
const main = (fret: number, mark = '', slide = '') =>
  `<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><notations>${slide}<technical><string>3</string><fret>${fret}</fret>${mark}</technical></notations></note>`;
const score = (notes: string) => `<?xml version="1.0"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>
      <clef><sign>TAB</sign><line>5</line></clef>
      <staff-details><staff-lines>5</staff-lines>
        <staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning>
        <staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
        <staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
        <staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
        <staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning>
      </staff-details>
    </attributes>
    ${notes}
  </measure></part>
</score-partwise>`;
const effect = (value: number) => `<other-technical>TEF grace effect ${value}</other-technical>`;
const joined = score([
  grace(0, `<hammer-on type="start" number="1"/>${effect(1)}`), main(2, '<hammer-on type="stop" number="1"/>'),
  grace(4, `<pull-off type="start" number="2"/>${effect(1)}`), main(2, '<pull-off type="stop" number="2"/>'),
  grace(0, effect(2), '<slide type="start" number="3"/>'), main(2, '', '<slide type="stop" number="3"/>'),
  grace(0, effect(3)), main(2),
].join(''));
const plain = joined.replace(/<(hammer-on|pull-off|slide) [^>]*\/>/g, '');

function noteOns(xml: string) {
  const { score } = readMusicXml(xml, 'grace.musicxml');
  const file = new midi.MidiFile();
  new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
  return file.events.filter((e): e is midi.NoteOnEvent => e instanceof midi.NoteOnEvent);
}

describe('TablEdit grace effects', () => {
  it('connects a slurred or sliding grace note to the note it leads into', () => {
    const beats = readMusicXml(joined, 'grace.musicxml').score.tracks[0].staves[0].bars[0].voices[0].beats;
    const [hammer, hammered, pull, pulled, slide, slid, bracket] = beats.map(beat => beat.notes[0]);
    expect(hammer.beat.graceType).not.toBe(model.GraceType.None);
    expect(hammer.hammerPullDestination).toBe(hammered);
    expect(pull.hammerPullDestination).toBe(pulled);
    expect(slide.slideTarget).toBe(slid);
    expect(slide.slideOutType).toBe(model.SlideOutType.Legato);
    // A bracketed grace (effect 3) stays an ordinary picked grace note.
    expect(bracket.isHammerPullOrigin).toBe(false);
    expect(bracket.slideOutType).toBe(model.SlideOutType.None);
  });

  it('plays the note after a slurred or sliding grace without a second pick', () => {
    const played = noteOns(joined);
    const picked = noteOns(plain);
    expect(picked).toHaveLength(8);
    // Each joined grace is picked; the note it leads into is not.
    expect(played.map(n => [n.tick, n.noteKey])).toEqual(picked.filter((_, index) => index !== 1 && index !== 3 && index !== 5).map(n => [n.tick, n.noteKey]));
  });
});
