import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import * as ed from '../../../app/frontend/music/musicxml-editor';
import './support';

const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
const score = readMusicXml(paired, 'p.musicxml').score;
const at = { measure: 0, beat: 0, voice: 1, string: 3, fret: 0 };
const pos = (beat: number) => ({ measure: 0, beat, voice: 1 });
const restAt = { measure: 0, beat: 2, voice: 1 };
const variants: Record<string, string> = {
  pitch: paired.replace('<step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff>', '<step>A</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff>'),
  noChord: paired.replace('<note><chord/><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>', ''),
  restToNote: paired.replace('<note><rest/><duration>2</duration><voice>1</voice><type>half</type><staff>1</staff></note>', '<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><type>half</type><staff>1</staff></note>'),
  noRest: paired.replace('<note><rest/><duration>2</duration><voice>1</voice><type>half</type><staff>1</staff></note>', '<note><rest/><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note><note><rest/><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>'),
  tabRestToNote: paired.replace('<note><rest/><duration>2</duration><voice>2</voice><type>half</type><staff>2</staff></note>', '<note><rest/><duration>1</duration><voice>2</voice><type>quarter</type><staff>2</staff></note><note><rest/><duration>1</duration><voice>2</voice><type>quarter</type><staff>2</staff></note>'),
};
const ops: Record<string, (source: string) => unknown> = {
  remove: source => ed.removeMusicXmlNotes(source, score, at),
  removeRest: source => ed.removeMusicXmlNotes(source, score, restAt as never),
  add: source => ed.addMusicXmlNote(source, score, { ...at, string: 2, fret: 2 }),
  addRest: source => ed.addMusicXmlNote(source, score, { ...restAt, string: 2, fret: 2 }),
  addOnQuarter: source => ed.addMusicXmlNote(source, score, { ...pos(1), string: 2, fret: 2 }),
  duration: source => ed.changeMusicXmlDuration(source, score, pos(1), 8),
  durationRest: source => ed.changeMusicXmlDuration(source, score, restAt, 8),
  insertAfter: source => ed.insertMusicXmlBeat(source, score, { ...pos(1), placement: 'after', kind: 'rest', denominator: 4, dotted: false }),
  insertInRest: source => ed.insertMusicXmlBeat(source, score, { ...restAt, placement: 'before', kind: 'note', denominator: 8, dotted: false, string: 2, fret: 1 } as never),
  insertAfterRest: source => ed.insertMusicXmlBeat(source, score, { ...restAt, placement: 'after', kind: 'rest', denominator: 8, dotted: false }),
  triplet: source => ed.createMusicXmlTriplet(source, score, pos(1)),
  mark: source => ed.setMusicXmlMark(source, score, pos(1), 'staccato', true),
  tie: source => ed.connectMusicXmlTie(source, score, at, { ...at, beat: 1 }),
  hammer: source => ed.connectMusicXmlTransition(source, score, 'hammer-on', at, { ...at, beat: 1, fret: 2 }),
  slur: source => ed.addMusicXmlSlur(source, score, pos(0), pos(1)),
  gliss: source => ed.addMusicXmlGlissando(source, score, pos(0)),
  anchor: source => ed.changeMusicXmlAnchor(source, score, pos(1), 'words' as never, null, 'hello'),
  lyric: source => ed.setMusicXmlLyric(source, score, pos(1), 1, { text: 'la', syllabic: 'single' }),
  grace: source => ed.addMusicXmlGraceGroup(source, score, pos(1), [{ string: 2, fret: 2, from: 'none' } as never], 16),
};

// Each row corrupts the notation staff the tab is paired with, or the tab itself, and
// asks for an edit that must stop instead of writing to the wrong notes.
const expected: [string, string, string][] = [
  ['pitch', 'remove', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['pitch', 'insertAfterRest', 'Not enough rest space in this measure. Shorten another beat or insert a measure.'],
  ['pitch', 'tie', 'The selected tie endpoint cannot be uniquely identified in the source.'],
  ['pitch', 'hammer', 'The selected note cannot be uniquely identified in the source.'],
  ['noChord', 'add', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'duration', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'durationRest', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'insertAfter', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'insertInRest', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'insertAfterRest', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'triplet', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'tie', 'The selected tie endpoint cannot be uniquely identified in the source.'],
  ['noChord', 'hammer', 'The selected note cannot be uniquely identified in the source.'],
  ['noChord', 'anchor', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'lyric', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['noChord', 'grace', 'This note cannot be uniquely matched to its paired notation staff.'],
  ['restToNote', 'addRest', 'The paired notation rest cannot be matched safely.'],
  ['restToNote', 'durationRest', 'The paired notation beat does not match the selected rhythm.'],
  ['restToNote', 'insertAfter', 'The paired notation beats do not align safely for insertion.'],
  ['restToNote', 'insertInRest', 'The paired notation beats do not align safely for insertion.'],
  ['restToNote', 'insertAfterRest', 'Not enough rest space in this measure. Shorten another beat or insert a measure.'],
  ['restToNote', 'tie', 'The selected tie endpoint cannot be uniquely identified in the source.'],
  ['restToNote', 'hammer', 'The selected note cannot be uniquely identified in the source.'],
  ['noRest', 'addRest', 'The paired notation rest cannot be matched safely.'],
  ['noRest', 'duration', 'The paired notation beats do not align safely for rhythm editing.'],
  ['noRest', 'durationRest', 'The paired notation beats do not align safely for rhythm editing.'],
  ['noRest', 'insertAfter', 'The paired notation beats do not align safely for rhythm editing.'],
  ['noRest', 'insertInRest', 'The paired notation beats do not align safely for rhythm editing.'],
  ['noRest', 'insertAfterRest', 'The paired notation beats do not align safely for rhythm editing.'],
  ['noRest', 'triplet', 'The paired notation beats do not align safely for rhythm editing.'],
  ['noRest', 'tie', 'The selected tie endpoint cannot be uniquely identified in the source.'],
  ['noRest', 'hammer', 'The selected note cannot be uniquely identified in the source.'],
  ['noRest', 'anchor', 'The paired notation beats do not align safely for rhythm editing.'],
  ['noRest', 'lyric', 'The paired notation beats do not align safely for rhythm editing.'],
  ['noRest', 'grace', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'addRest', 'The paired notation rest cannot be matched safely.'],
  ['tabRestToNote', 'duration', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'durationRest', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'insertAfter', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'insertInRest', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'insertAfterRest', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'triplet', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'tie', 'The selected tie endpoint cannot be uniquely identified in the source.'],
  ['tabRestToNote', 'hammer', 'The selected note cannot be uniquely identified in the source.'],
  ['tabRestToNote', 'anchor', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'lyric', 'The paired notation beats do not align safely for rhythm editing.'],
  ['tabRestToNote', 'grace', 'The paired notation beats do not align safely for rhythm editing.'],
];

describe('paired notation staff that does not match the tab', () => {
  it.each(expected)('%s: %s is refused', (variant, operation, message) => {
    expect(() => ops[operation](variants[variant])).toThrow(message);
  });
});
