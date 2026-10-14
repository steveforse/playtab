import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote, deleteSourceNotes, removeLinkedMarkers, removeMusicXmlNotes, repairAndDeleteNotes, replaceRestWithNote } from '../../../app/frontend/music/editor/notes';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const imported = readMusicXml(tie, 'notes.musicxml').score;
const position = { measure: 0, beat: 0, voice: 0 };
const note = (body: string) => parseDocument(`<score-partwise><part><measure><note>${body}</note></measure></part></score-partwise>`).getElementsByTagName('note')[0];

describe('note editing on incomplete imports', () => {
  it('refuses a source chord missing string and fret annotations', () => {
    for (const source of [tie.replaceAll(/<notations>[\s\S]*?<\/notations>/g, ''), tie.replaceAll(/<technical>[\s\S]*?<\/technical>/g, '')]) {
      expect(() => removeMusicXmlNotes(source, imported, position)).toThrow('source chord does not match');
      expect(() => addMusicXmlNote(source, imported, { ...position, string: 3, fret: 2 })).toThrow('source chord does not match');
    }
    const misplaced = tie.replaceAll('<notations><technical>', '').replaceAll('</technical></notations>', '');
    expect(() => removeMusicXmlNotes(misplaced, imported, { ...position, string: 4 })).toThrow('protected string attachment');
  });

  it('cleans slide counterparts even when a note has no written pitch or technical block', () => {
    const start = note('<notations><slide type="start"/></notations>');
    const stop = note('<notations><slide type="stop"/></notations>');
    removeLinkedMarkers(start, [start, stop], new Set([start]));
    expect(stop.getElementsByTagName('slide')).toHaveLength(0);
    const fretted = note('<notations><technical><string>4</string><fret>0</fret><slide type="start"/></technical></notations>');
    const unfamiliar = note('<slide type="stop"/>');
    removeLinkedMarkers(fretted, [fretted, unfamiliar], new Set([fretted]));
    expect(unfamiliar.getElementsByTagName('slide')).toHaveLength(1);
  });

  it('preserves lyric numbering when promoting a chord member', () => {
    const document = parseDocument('<score-partwise><part><measure><note><pitch><step>C</step><octave>4</octave></pitch><lyric number="0"><text>la</text></lyric></note><note><chord/><pitch><step>E</step><octave>4</octave></pitch></note></measure></part></score-partwise>');
    const first = document.getElementsByTagName('note')[0];
    deleteSourceNotes(document, [first]);
    expect(document.getElementsByTagName('note')).toHaveLength(1);
    expect(document.getElementsByTagName('lyric')[0].getAttribute('number')).toBe('0');
  });

  it('handles detached source notes and duration-free rests without losing the new pitch', () => {
    const original = note('<pitch><step>C</step><octave>4</octave></pitch><type>quarter</type>');
    original.parentNode!.removeChild(original);
    deleteSourceNotes(original.ownerDocument!, [original]);
    expect(original.getElementsByTagName('rest')).toHaveLength(1);
    const rest = note('<rest/><type>quarter</type>');
    replaceRestWithNote(rest, 64);
    expect(rest.firstChild?.nodeName).toBe('pitch');
    expect(rest.getElementsByTagName('rest')).toHaveLength(0);
  });

  it('matches paired rest voices by order and refuses a missing counterpart voice', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const source = paired.replaceAll('<voice>2</voice>', '');
    const pairedScore = readMusicXml(source, 'paired.musicxml').score;
    const at = { measure: 0, beat: 2, voice: 0, string: 2, fret: 2 };
    const result = addMusicXmlNote(source, pairedScore, at);
    expect(parseDocument(result).getElementsByTagName('fret')).toHaveLength(4);
    const extraVoice = source.replace('<note><rest/><duration>2</duration><type>half</type><staff>2</staff></note>', '<note><rest/><duration>2</duration><type>half</type><staff>2</staff></note><backup><duration>4</duration></backup><note><rest/><duration>4</duration><voice>3</voice><type>whole</type><staff>2</staff></note>');
    expect(() => addMusicXmlNote(extraVoice, readMusicXml(extraVoice, 'extra.musicxml').score, { ...at, beat: 0, voice: 2 })).toThrow(/cannot be mapped|cannot be matched/);
  });

  it('removes grace rests on a source staff that has no pitched notes', () => {
    const document = parseDocument('<score-partwise><part><measure><note><grace/><rest/><type>eighth</type></note></measure></part></score-partwise>');
    repairAndDeleteNotes(document, document.getElementsByTagName('part')[0], [document.getElementsByTagName('note')[0]]);
    expect(document.getElementsByTagName('note')).toHaveLength(0);
  });

  it('removes an imported grace rest along with the ordinary note it precedes', () => {
    const source = tie.replace('<note>', '<note><grace/><rest/><type>eighth</type><voice>1</voice><staff>1</staff></note><note>');
    const result = removeMusicXmlNotes(source, imported, position)!;
    expect(result.dependencies).toContain('1 grace note');
    expect(parseDocument(result.source).getElementsByTagName('grace')).toHaveLength(0);
  });
});
