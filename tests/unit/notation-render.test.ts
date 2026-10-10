import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import './editor/support';

// What alphaTab draws, and from where. The notation staff is the TAB staff's
// notes, so a mark must be on a TAB-staff note (see docs/design/notation-editing.md).
const head = `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>
  <clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>5</staff-lines>
  <staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
  <staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
  <staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes>`;
const note = (before: string, notations: string, step = 'G', fret = 0) =>
  `<note><pitch><step>${step}</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${before}<staff>1</staff><notations><technical><string>3</string><fret>${fret}</fret></technical>${notations}</notations></note>`;
const rest = '<note><rest/><duration>2</duration><voice>1</voice><type>half</type><staff>1</staff></note>';

function beatsOf(body: string, pre = '') {
  const source = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1"><measure number="1">${head}${pre}${body}</measure></part></score-partwise>`;
  const preview = readMusicXml(source, 'probe.musicxml');
  return preview.score.tracks[0].staves[0].bars[0].voices.flatMap(voice => voice.beats).filter(beat => beat.notes.length);
}

describe('alphaTab notation from a TAB-staff note', () => {
  it('draws articulations', () => {
    const beats = beatsOf(note('', '<articulations><staccato/></articulations>') + note('', '<articulations><accent/></articulations>', 'A', 2)
      + note('', '<articulations><strong-accent/></articulations>', 'B', 4) + note('', '<articulations><tenuto/></articulations>', 'C', 5) + rest);
    expect(beats[0].notes[0].isStaccato).toBe(true);
    expect(beats.slice(1).map(beat => beat.notes[0].accentuated)).toEqual([model.AccentuationType.Normal, model.AccentuationType.Heavy, model.AccentuationType.Tenuto]);
  });

  it('draws ornaments, tremolo, fermata and arpeggio', () => {
    const beats = beatsOf(note('', '<ornaments><turn/></ornaments>') + note('', '<ornaments><inverted-turn/></ornaments>', 'A', 2)
      + note('', '<ornaments><mordent/></ornaments>', 'B', 4) + note('', '<ornaments><inverted-mordent/></ornaments>', 'C', 5) + rest);
    expect(beats.map(beat => beat.notes[0].ornament)).toEqual([model.NoteOrnament.Turn, model.NoteOrnament.InvertedTurn, model.NoteOrnament.LowerMordent, model.NoteOrnament.UpperMordent]);
    expect(beatsOf(note('', '<ornaments><tremolo type="single">3</tremolo></ornaments>') + rest)[0].tremoloSpeed).toBe(model.Duration.ThirtySecond);
    expect(beatsOf(note('', '<fermata/>') + rest)[0].fermata?.type).toBe(model.FermataType.Medium);
    expect(beatsOf(note('', '<arpeggiate direction="up"/>') + rest)[0].brushType).toBe(model.BrushType.ArpeggioUp);
  });

  it('draws slurs, glissandi and bowing', () => {
    const slurred = beatsOf(note('', '<slur type="start" number="1"/>') + note('', '<slur type="stop" number="1"/>', 'A', 2) + rest);
    expect(slurred[0].notes[0].slurDestination).toBe(slurred[1].notes[0]);
    const glissando = beatsOf(note('', '<glissando type="start" number="1" line-type="wavy"/>') + note('', '<glissando type="stop" number="1"/>', 'A', 2) + rest);
    expect(glissando[0].notes[0].slideTarget).toBe(glissando[1].notes[0]);
    expect(beatsOf(note('', '').replace('</technical>', '<up-bow/></technical>') + rest)[0].pickStroke).toBe(model.PickStroke.Up);
  });

  it('draws dynamics, hairpins and ottava lines from directions', () => {
    const dynamic = '<direction placement="below"><direction-type><dynamics><pp/></dynamics></direction-type><staff>1</staff></direction>';
    expect(beatsOf(note('', '') + rest, dynamic).map(beat => beat.dynamics)).toEqual([model.DynamicValue.PP]);
    expect(beatsOf(note('', '<dynamics><ff/></dynamics>') + rest)[0].dynamics).toBe(model.DynamicValue.FF);
    const wedge = '<direction><direction-type><wedge type="crescendo"/></direction-type><staff>1</staff></direction>';
    expect(beatsOf(note('', '') + note('', '', 'A', 2) + rest, wedge).map(beat => beat.crescendo)).toEqual([model.CrescendoType.Crescendo, model.CrescendoType.Crescendo]);
    const ottava = '<direction><direction-type><octave-shift type="up" size="8"/></direction-type><staff>1</staff></direction>';
    // MusicXML's "up" shift is written below the sound: an 8vb line.
    expect(beatsOf(note('', '') + rest, ottava)[0].ottava).toBe(model.Ottavia._8vb);
  });

  it('ignores a mark that is only on the notation staff', () => {
    const paired = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1"><measure number="1">
      ${head.replace('<staff-details>', '<staves>2</staves><staff-details number="2">').replace('<clef><sign>TAB</sign><line>5</line></clef>', '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>TAB</sign><line>5</line></clef>')}
      <note><pitch><step>G</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><staff>1</staff><notations><articulations><staccato/></articulations></notations></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>G</step><octave>3</octave></pitch><duration>4</duration><voice>2</voice><type>whole</type><staff>2</staff><notations><technical><string>3</string><fret>0</fret></technical></notations></note>
    </measure></part></score-partwise>`;
    const beats = readMusicXml(paired, 'paired.musicxml').score.tracks[0].staves[0].bars[0].voices.flatMap(voice => voice.beats).filter(beat => beat.notes.length);
    expect(beats[0].notes[0].isStaccato).toBe(false);
  });
});
