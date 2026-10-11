import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlEndings, addMusicXmlRepeat, applyMusicXmlEdits, changeMusicXmlDuration, createMusicXmlTriplet, insertMusicXmlBeat, inspectMusicXmlDuration, musicXmlEditorState,
  removeMusicXmlTriplet, setMusicXmlMark, transposeMusicXmlBeats } from '../../../app/frontend/music/musicxml-editor';
import { copyRepeatBarlines, setPartInstrument } from '../../../app/frontend/music/editor/parts';
import { parseDocument, pitchMidi } from '../../../app/frontend/music/editor/xml';
import { durationText } from '../../../app/frontend/editor/sidebar/RhythmTools';
import './support';
import { rich } from './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const wide = readMusicXml(tie, 'tie.musicxml').score;
const first = { measure: 0, beat: 0, voice: 0 };
const quarter = { measure: 1, beat: 0, voice: 0 };

describe('small helpers', () => {
  it('reads no pitch from nothing, and says how many dots a rhythm has', () => {
    expect(pitchMidi(undefined)).toBeNull();
    expect(durationText({ denominator: 4, dots: 2, rest: false }, null)).toBe('1/4, 2 dots');
    expect(durationText({ denominator: 4, dots: 1, rest: true }, null)).toContain('dotted');
  });
});

describe('rhythm edits in unusual bars', () => {
  it('names a grace beat, a voice that runs past its bar, and a bar with no rest to give', () => {
    const after = fs.readFileSync('tests/fixtures/editor-after-grace.musicxml', 'utf8');
    expect(inspectMusicXmlDuration(after, { measure: 0, beat: 2, voice: 0 }).reason).toBe('Grace durations are edited with their group.');
    // The second bar holds a quarter and a rest a beat too long.
    const overrun = tie.replace('<duration>3</duration><voice>1</voice><type>half</type><dot/>', '<duration>4</duration><voice>1</voice><type>half</type><dot/>');
    expect(overrun).not.toBe(tie);
    expect(() => changeMusicXmlDuration(overrun, wide, quarter, 8)).toThrow('extends past the measure boundary');
    expect(() => insertMusicXmlBeat(overrun, wide, { ...quarter, placement: 'after', kind: 'rest', denominator: 4, dotted: false })).toThrow('extends past the measure boundary');
    expect(() => createMusicXmlTriplet(overrun, wide, quarter)).toThrow('extends past the measure boundary');
    // Nothing after a bar's last note is rest to give to a new beat.
    expect(() => insertMusicXmlBeat(tie, wide, { ...first, placement: 'after', kind: 'rest', denominator: 4, dotted: false })).toThrow('Not enough rest space');
  });

  it('refuses a tuplet whose source duration is not the one its notation shows', () => {
    const wrong = tie.replace('<duration>1</duration><voice>1</voice><type>quarter</type>', '<duration>2</duration><voice>1</voice><type>quarter</type>')
      .replace('<duration>3</duration><voice>1</voice><type>half</type><dot/>', '<duration>2</duration><voice>1</voice><type>half</type>');
    expect(wrong).not.toBe(tie);
    expect(() => createMusicXmlTriplet(wrong, wide, quarter)).toThrow('does not match its notation');
    const triplet = createMusicXmlTriplet(tie, wide, quarter);
    const odd = triplet.replace(/(<duration>)(\d+)(<\/duration>(?:(?!<note>)[\s\S])*?<time-modification>)/, (_, open, ticks, rest) => `${open}${Number(ticks) + 1}${rest}`);
    expect(() => removeMusicXmlTriplet(odd, wide, quarter)).toThrow();
  });
});

describe('parts, tempo, repeats, marks and tied spelling', () => {
  it('copies repeat barlines only when there is a banjo part with matching others, and sets a sound with its bank', () => {
    expect(() => copyRepeatBarlines(parseDocument('<score-partwise><part-list/></score-partwise>'))).not.toThrow();
    const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
    const lopsided = parseDocument(band.replace(/(<part id="P2">[\s\S]*?)<measure number="3">[\s\S]*?<\/measure>/, '$1'));
    expect(() => copyRepeatBarlines(lopsided)).not.toThrow();
    const withBank = band.replace('</score-part>', '<midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-bank>5</midi-bank><midi-program>1</midi-program></midi-instrument></score-part>');
    expect(setPartInstrument(withBank, 'P1', { program: 25 })).toContain('<midi-bank>1</midi-bank>');
  });

  it('writes a changed tempo into the sounds that are there', () => {
    const state = musicXmlEditorState(rich, readMusicXml(rich, 'rich.musicxml').score);
    state.tempo = 120;
    const written = applyMusicXmlEdits(rich, state);
    expect(written).toContain('<sound tempo="120"/>');
  });

  it('leaves no empty notations behind when the only mark is taken off', () => {
    const richScore = readMusicXml(rich, 'rich.musicxml').score;
    const on = setMusicXmlMark(rich, richScore, { measure: 0, beat: 1, voice: 1 }, 'staccato', true);
    const off = setMusicXmlMark(on, readMusicXml(on, 'rich.musicxml').score, { measure: 0, beat: 1, voice: 1 }, 'staccato', false);
    expect(off).not.toContain('<notations/>');
    expect(off).not.toMatch(/<notations>\s*<\/notations>/);
  });

  it('moves a note whose tie has no earlier end', () => {
    const lonely = tie.replace('<voice>1</voice><type>quarter</type>', '<tie type="stop"/><voice>1</voice><type>quarter</type>')
      .replace(/(<measure number="2">[\s\S]*?<step>)D(<\/step>)/, '$1E$2');
    expect(() => transposeMusicXmlBeats(lonely, wide, [quarter], 2)).not.toThrow();
  });

  it('puts the next repeat after the last one when endings are added to the first', () => {
    const blank = createBlankMusicXml({ title: 'Repeats', tempo: 96, numerator: 4, denominator: 4, measures: 8, tuning: OPEN_G_TUNING });
    const score = (source: string) => readMusicXml(source, 'r.musicxml').score;
    let source = addMusicXmlRepeat(blank, score(blank), 0, 1, 2);
    source = addMusicXmlRepeat(source, score(source), 4, 5, 2);
    expect(() => addMusicXmlEndings(source, score(source), 0, 1, 1, 2)).not.toThrow();
  });
});
