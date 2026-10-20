import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addTieMarker, connectMusicXmlTransition, inspectMusicXmlTransitions, kindMarkers, pickingValue, readBend, readHands, removeMusicXmlTransition, removeTieMarker, samePitch, setMusicXmlHand, transitionMarkersOf } from '../../../app/frontend/music/editor/techniques';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const load = (source = tie) => readMusicXml(source, 'techniques.musicxml').score;
const note = (body: string) => parseDocument(`<score-partwise><part><measure><note>${body}</note></measure></part></score-partwise>`).getElementsByTagName('note')[0];
const from = { measure: 0, beat: 0, voice: 1, string: 4, fret: 0 };
const to = { measure: 1, beat: 0, voice: 1, string: 4, fret: 2 };

describe('techniques on incomplete imported metadata', () => {
  it('preserves missing pitch and absent hand or bend metadata', () => {
    expect(samePitch(note('<rest/>'), note('<pitch><step>C</step><octave>4</octave></pitch>'))).toBe(false);
    expect(readHands(note('<rest/>'))).toEqual({ picking: 'none', fretting: 'none' });
    expect(readBend(note('<rest/>'))).toEqual({ bend: 'none' });
    expect(transitionMarkersOf(note('<rest/>'))).toEqual([]);
    expect(pickingValue(note('<notations/>'))).toBeNull();
    expect(pickingValue(parseDocument('<score-partwise><other-technical>unrecognized imported finger</other-technical></score-partwise>').getElementsByTagName('other-technical')[0])).toBeNull();
    expect(readBend(note('<notations><technical><bend><bend-alter/></bend></technical></notations>')).bendReason).toContain('unspecified');
  });

  it('adds a tie to a note without following timing fields and removes only its selected endpoint', () => {
    const target = note('<pitch><step>C</step><octave>4</octave></pitch>');
    addTieMarker(target, 'start'); addTieMarker(target, 'stop');
    removeTieMarker(target, 'start');
    expect(Array.from(target.getElementsByTagName('tie')).map(marker => marker.getAttribute('type'))).toEqual(['stop']);
    expect(Array.from(target.getElementsByTagName('tied')).map(marker => marker.getAttribute('type'))).toEqual(['stop']);
  });

  it('defaults untyped transitions to starts but leaves untyped ties unclassified', () => {
    const target = note('<tie/><notations><technical><hammer-on>H</hammer-on></technical><slide/></notations>');
    expect(kindMarkers(target, 'tie', 'start')).toEqual([]);
    expect(kindMarkers(target, 'hammer-on', 'start')).toHaveLength(1);
    expect(kindMarkers(target, 'slide', 'start')).toHaveLength(1);
  });

  it('rejects unsupported fretting values and reports dangling transitions without an endpoint', () => {
    expect(() => setMusicXmlHand(tie, load(), from, 'fretting', 'I' as never)).toThrow('supported fretting-hand');
    const incoming = tie.replace('<notations><technical>', '<notations><slide type="stop"/><technical>');
    expect(inspectMusicXmlTransitions(incoming, load(), from)).toEqual([{ kind: 'slide', direction: 'incoming', other: null }]);
    const outgoing = tie.replace('<type>quarter</type><staff>1</staff><notations>', '<type>quarter</type><staff>1</staff><notations><slide type="start"/>');
    expect(() => removeMusicXmlTransition(outgoing, load(), { ...to, fret: 0 }, 'slide', 'outgoing')).toThrow('other slide endpoint');
  });

  it('preserves an untyped imported transition instead of adding a competing one', () => {
    const source = tie.replace('<string>4</string><fret>0</fret>', '<string>4</string><fret>0</fret><hammer-on>H</hammer-on>');
    expect(() => connectMusicXmlTransition(source, load(), 'slide', from, { ...to, fret: 0 })).toThrow('different fret');
    expect(() => connectMusicXmlTransition(source, load(), 'hammer-on', from, { ...to, fret: 0 })).toThrow('higher fret');
    const destination = source.replace('<type>quarter</type><staff>1</staff><notations><technical><string>4</string><fret>0</fret>', '<type>quarter</type><staff>1</staff><notations><technical><string>4</string><fret>2</fret>');
    expect(() => connectMusicXmlTransition(destination, load(), 'slide', from, to)).toThrow('already starts a tie or transition');
  });

  it('allocates around an unnumbered imported glissando and removes unnumbered slide endpoints', () => {
    const source = tie.replace('<notations><technical>', '<notations><glissando type="continue"/><technical>')
      .replace('<duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff><notations><technical><string>4</string><fret>0</fret>', '<duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff><notations><technical><string>4</string><fret>2</fret>');
    const connected = connectMusicXmlTransition(source, load(), 'slide', from, to);
    expect(connected).toContain('<slide type="start" number="2"/>');
    const unnumbered = connected.replaceAll(' number="2"', '');
    const removed = removeMusicXmlTransition(unnumbered, load(), from, 'slide', 'outgoing');
    expect(parseDocument(removed).getElementsByTagName('slide')).toHaveLength(0);
    expect(parseDocument(removed).getElementsByTagName('glissando')).toHaveLength(1);
  });
});

describe('pluck tokens the editor cannot read', () => {
  it('reads no picking hand from a pluck whose token is not a finger letter', () => {
    expect(pickingValue(parseDocument('<score-partwise><pluck>X</pluck></score-partwise>').getElementsByTagName('pluck')[0])).toBeNull();
  });
});
