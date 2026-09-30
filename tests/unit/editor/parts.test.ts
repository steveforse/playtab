import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { changeMusicXmlMeter, deleteMusicXmlMeasure, duplicateMusicXmlMeasure, insertMusicXmlMeasure } from '../../../app/frontend/music/editor/measures';
import { addMusicXmlRepeat } from '../../../app/frontend/music/editor/repeats';
import { addMusicXmlPart, chosenSoundParts, moveMusicXmlPart, partNoteCount, removeMusicXmlPart, setEditedPart, setPartInstrument } from '../../../app/frontend/music/editor/parts';
import { parseDocument, sourceTabStaff } from '../../../app/frontend/music/editor/xml';
import { addMusicXmlNote } from '../../../app/frontend/music/musicxml-editor';
import { copyMusicXmlMeasures, pasteableParts, pasteMusicXmlMeasures } from '../../../app/frontend/music/editor/clipboard';
import './support';

// Banjo and guitar: bar 1 both play, bar 2 both rest, bar 3 only the guitar.
const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const score = (source: string) => readMusicXml(source, 'band.musicxml').score;
const part = (source: string, id: string) => Array.from(new DOMParser().parseFromString(source, 'application/xml')
  .getElementsByTagName('part')).find(item => item.getAttribute('id') === id)!;
const measures = (source: string, id: string) => Array.from(part(source, id).childNodes)
  .filter((item): item is Element => item.nodeType === 1 && (item as Element).localName === 'measure');
const serialized = (source: string, id: string) => new XMLSerializer().serializeToString(part(source, id));

describe('editing the banjo part of a band arrangement', () => {
  it('leaves the other parts untouched by a banjo edit', () => {
    const edited = addMusicXmlNote(band, score(band), { measure: 1, beat: 0, voice: 0, string: 2, fret: 0 });
    expect(serialized(edited, 'P1')).not.toBe(serialized(band, 'P1'));
    expect(serialized(edited, 'P2')).toBe(serialized(band, 'P2'));
  });

  it('adds, copies and removes a measure in every part', () => {
    const inserted = insertMusicXmlMeasure(band, score(band), 0, 'after');
    expect([measures(inserted, 'P1').length, measures(inserted, 'P2').length]).toEqual([4, 4]);
    expect(measures(inserted, 'P2')[1].getElementsByTagName('rest')).toHaveLength(1);
    expect(measures(inserted, 'P2').map(measure => measure.getAttribute('number'))).toEqual(['1', '2', '3', '4']);

    const copied = duplicateMusicXmlMeasure(band, score(band), 2).source;
    expect(measures(copied, 'P2')).toHaveLength(4);
    expect(measures(copied, 'P2')[3].getElementsByTagName('fret')).toHaveLength(4);

    const removed = deleteMusicXmlMeasure(band, score(band), 1).source;
    expect([measures(removed, 'P1').length, measures(removed, 'P2').length]).toEqual([2, 2]);
    expect(measures(removed, 'P2')[1].getElementsByTagName('fret')).toHaveLength(4);
  });

  it('changes the meter of every part, or names the part whose notes it would cut', () => {
    const resized = changeMusicXmlMeter(band, score(band), 1, 3, 4, 'this').source;
    expect(measures(resized, 'P2')[1].getElementsByTagName('beats')[0].textContent).toBe('3');
    expect(score(resized).masterBars.map(bar => bar.timeSignatureNumerator)).toEqual([4, 3, 4]);
    expect(() => changeMusicXmlMeter(band, score(band), 2, 3, 4, 'this')).toThrow(/^Guitar cannot follow this change/);
  });

  it('pastes measures into every part: the edited part alone, or all parts together', () => {
    const clipboard = copyMusicXmlMeasures(band, score(band), 0, 0);
    expect(clipboard.parts?.map(item => [item.id, item.name, item.tuning.length, item.measures.length])).toEqual([['P2', 'Guitar', 6, 1]]);
    expect(pasteableParts(band, clipboard, 1)).toEqual(['Guitar']);

    // Inserting only the banjo gives the guitar a rest of the same length.
    const inserted = pasteMusicXmlMeasures(band, score(band), clipboard, 1, 'insert', 'frets');
    expect([measures(inserted, 'P1').length, measures(inserted, 'P2').length]).toEqual([4, 4]);
    expect(measures(inserted, 'P1')[1].getElementsByTagName('fret')).toHaveLength(4);
    expect(measures(inserted, 'P2')[1].getElementsByTagName('rest')).toHaveLength(1);
    const insertedScore = score(inserted);
    expect(insertedScore.tracks[1].staves[0].bars[1].voices[0].beats.map(beat => [beat.isRest, beat.playbackDuration])).toEqual([[true, 3840]]);
    // Inserting all parts brings the guitar's own measure.
    const together = pasteMusicXmlMeasures(band, score(band), clipboard, 1, 'insert', 'frets', true);
    expect(measures(together, 'P2')[1].getElementsByTagName('fret')).toHaveLength(4);
    expect(score(together).tracks[1].staves[0].bars[1].voices[0].beats.map(beat => beat.notes.map(note => note.realValue))).toEqual([[48], [48], [48], [48]]);

    // Replacing: the banjo alone, or with the guitar too.
    const replaced = pasteMusicXmlMeasures(band, score(band), clipboard, 1, 'replace', 'frets');
    expect(measures(replaced, 'P1')[1].getElementsByTagName('fret')).toHaveLength(4);
    expect(serialized(replaced, 'P2')).toBe(serialized(band, 'P2'));
    const replacedTogether = pasteMusicXmlMeasures(band, score(band), clipboard, 1, 'replace', 'frets', true);
    expect(measures(replacedTogether, 'P2')[1].getElementsByTagName('fret')).toHaveLength(4);

    // Another score's parts are never pasted into a band's parts.
    const renamed = band.replace('<part-name>Guitar</part-name>', '<part-name>Rhythm guitar</part-name>');
    expect(pasteableParts(renamed, clipboard, 1)).toEqual([]);
    expect(measures(pasteMusicXmlMeasures(renamed, score(renamed), clipboard, 1, 'insert', 'frets', true), 'P2')[1].getElementsByTagName('rest')).toHaveLength(1);
  });

  it('gives every part the banjo part’s repeats', () => {
    const repeated = addMusicXmlRepeat(band, score(band), 0, 1, 2);
    expect(measures(repeated, 'P2')[0].getElementsByTagName('repeat')[0].getAttribute('direction')).toBe('forward');
    expect(measures(repeated, 'P2')[1].getElementsByTagName('repeat')[0].getAttribute('times')).toBe('2');
  });
});

describe('choosing which banjo part to edit', () => {
  // A backup banjo (P3) after the lead banjo and the guitar; TablEdit listed
  // the backup banjo first.
  const three = band
    .replace('<score-part id="P2"><part-name>Guitar</part-name></score-part>', '<score-part id="P2"><part-name>Guitar</part-name></score-part><score-part id="P3"><part-name>Backup banjo</part-name></score-part>')
    .replace('</score-partwise>', `${new XMLSerializer().serializeToString(part(band, 'P1')).replace('id="P1"', 'id="P3"').replace(/<fret>0<\/fret>/g, '<fret>2</fret>')}</score-partwise>`)
    .replace('<work>', '<identification><miscellaneous><miscellaneous-field name="playtab-tef-instrument-order">1,2,0</miscellaneous-field></miscellaneous></identification><work>');

  it('edits another part without changing the order of the parts', () => {
    const preview = readMusicXml(three, 'three.musicxml');
    expect(preview.partIds).toEqual(['P1', 'P2', 'P3']);
    const backup = setEditedPart(three, 'P3');
    const next = readMusicXml(backup, 'three.musicxml');
    expect(next.partIds).toEqual(['P3', 'P1', 'P2']);
    expect(next.score.tracks[0].name.replace(/\s+/g, ' ')).toBe('Backup banjo');
    // The file keeps its parts, and the TablEdit order, as they were.
    expect([...backup.matchAll(/<part id="(P\d)"/g)].map(match => match[1])).toEqual(['P1', 'P2', 'P3']);
    expect(backup).toContain('<miscellaneous-field name="playtab-tef-instrument-order">1,2,0</miscellaneous-field>');
    expect(backup).toContain('<miscellaneous-field name="playtab-edited-part">P3</miscellaneous-field>');
    // An edit now changes the backup banjo only.
    const edited = addMusicXmlNote(backup, next.score, { measure: 1, beat: 0, voice: 0, string: 2, fret: 3 });
    expect(serialized(edited, 'P1')).toBe(serialized(backup, 'P1'));
    expect(serialized(edited, 'P3')).not.toBe(serialized(backup, 'P3'));

    // A guitar can be edited too; choosing the edited part again changes nothing.
    const guitar = setEditedPart(backup, 'P2');
    expect(readMusicXml(guitar, 'three.musicxml').score.tracks[0].staves[0].tuning).toHaveLength(6);
    expect(setEditedPart(guitar, 'P2')).toBe(guitar);
    expect(() => setEditedPart(three, 'P9')).toThrow('no longer in the score');
    const drums = three.replace('<score-part id="P2"><part-name>Guitar</part-name></score-part>',
      '<score-part id="P2"><part-name>Guitar</part-name><midi-instrument id="P2-I1"><midi-channel>10</midi-channel></midi-instrument></score-part>');
    expect(readMusicXml(setEditedPart(drums, 'P2'), 'three.musicxml').partIds?.[0]).toBe('P2');
    const ownFifthCapo = three.replace('</miscellaneous>', '<miscellaneous-field name="playtab-fifth-string-capo">10</miscellaneous-field></miscellaneous>');
    expect(() => setEditedPart(ownFifthCapo, 'P3')).toThrow('own 5th-string capo');
    expect(() => setEditedPart(ownFifthCapo, 'P2')).not.toThrow();
  });

  it('renames a part and chooses its sound without touching its notes', () => {
    const named = setPartInstrument(band, 'P2', { name: '  Lead   guitar ' });
    const renamed = readMusicXml(named, 'band.musicxml');
    expect(renamed.score.tracks.map(track => track.name.replaceAll('\u00a0', ' '))).toEqual(['Banjo', 'Lead guitar']);
    expect(serialized(named, 'P2')).toBe(serialized(band, 'P2'));

    // A part with no MIDI instrument gets one on a free channel (never the
    // drums' channel 10); the banjo part's chosen sound is kept on reading.
    const sounded = setPartInstrument(setPartInstrument(named, 'P2', { program: 22 }), 'P1', { program: 22 });
    const document = new DOMParser().parseFromString(sounded, 'application/xml');
    expect(Array.from(document.getElementsByTagName('midi-instrument')).map(item => [item.getAttribute('id'), item.textContent]))
      .toEqual([['P1-I1', '223'], ['P2-I1', '123']]);
    expect(chosenSoundParts(document)).toEqual(['P2', 'P1']);
    // The new identification header sits in its MusicXML place.
    const headers = ['<work>', '<identification>', '<part-list>'].map(tag => sounded.indexOf(tag));
    expect(headers[0]).toBeGreaterThan(-1);
    expect(headers).toEqual([...headers].sort((a, b) => a - b));
    const { score: chosen } = readMusicXml(sounded, 'band.musicxml');
    expect(chosen.tracks.map(track => track.playbackInfo.program)).toEqual([22, 22]);
    // Without a chosen sound the banjo part plays the banjo.
    expect(readMusicXml(setPartInstrument(named, 'P2', { program: 22 }), 'band.musicxml').score.tracks[0].playbackInfo.program).toBe(105);
  });

  it('refuses an empty name, an unknown sound or part, and a new sound for drums', () => {
    expect(() => setPartInstrument(band, 'P2', { name: '  ' })).toThrow('Give the part a name');
    expect(() => setPartInstrument(band, 'P2', { name: 'x'.repeat(61) })).toThrow('at most 60');
    expect(() => setPartInstrument(band, 'P2', { program: 128 })).toThrow('Choose a sound');
    expect(() => setPartInstrument(band, 'P9', { name: 'Fiddle' })).toThrow('no longer in the score');
    const drums = band.replace('<score-part id="P2"><part-name>Guitar</part-name></score-part>',
      '<score-part id="P2"><part-name>Drums</part-name><score-instrument id="P2-I1"><instrument-name>Drums</instrument-name></score-instrument><midi-instrument id="P2-I1"><midi-channel>10</midi-channel><midi-bank>1</midi-bank><midi-program>1</midi-program></midi-instrument></score-part>');
    expect(() => setPartInstrument(drums, 'P2', { program: 24 })).toThrow('drum sounds');
    expect(setPartInstrument(drums, 'P2', { name: 'Kit' })).toContain('<instrument-name>Kit</instrument-name>');
  });
});

describe('adding a part', () => {
  const mandolin = { name: 'Mandolin', tuning: [76, 69, 62, 55], program: 25 };

  it('adds a part of rests after the others, with the score\'s meters and repeats', () => {
    // A 3/4 second measure and a repeat around measures 2–3.
    const meter = changeMusicXmlMeter(band, score(band), 1, 3, 4, 'this').source;
    const repeated = addMusicXmlRepeat(meter, score(meter), 1, 2, 2);
    const { source, partId } = addMusicXmlPart(repeated, score(repeated), mandolin);
    expect(partId).toBe('P3');
    const preview = readMusicXml(source, 'band.musicxml');
    expect(preview.partIds).toEqual(['P1', 'P2', 'P3']);
    const added = preview.score.tracks[2];
    expect(added.name.replaceAll('\u00a0', ' ')).toBe('Mandolin');
    expect(added.staves[0].tuning).toEqual([76, 69, 62, 55]);
    expect(added.playbackInfo.program).toBe(25);
    expect(added.playbackInfo.primaryChannel).not.toBe(9);
    // Rests fill each measure exactly: 4/4, 3/4, then 4/4.
    expect(added.staves[0].bars.map(bar => bar.voices[0].beats.every(beat => beat.isRest))).toEqual([true, true, true]);
    expect(added.staves[0].bars.map(bar => bar.voices[0].beats.reduce((sum, beat) => sum + beat.playbackDuration, 0))).toEqual([3840, 2880, 3840]);
    expect(measures(source, 'P3')[1].getElementsByTagName('repeat')).toHaveLength(1);
    expect(measures(source, 'P3')[2].getElementsByTagName('repeat')).toHaveLength(1);
    // The other parts are unchanged, and the new part can be edited.
    expect(serialized(source, 'P1')).toBe(serialized(repeated, 'P1'));
    const editing = setEditedPart(source, 'P3');
    const noted = addMusicXmlNote(editing, readMusicXml(editing, 'band.musicxml').score, { measure: 2, beat: 0, voice: 0, string: 4, fret: 2 });
    expect(readMusicXml(noted, 'band.musicxml').score.tracks[0].staves[0].bars[2].voices[0].beats.flatMap(beat => beat.notes.map(note => note.realValue))).toEqual([57]);
  });

  it('edits the added part on its own staff beside a banjo written on two staves', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    expect(sourceTabStaff(parseDocument(paired))).toBe(2);
    const { source, partId } = addMusicXmlPart(paired, score(paired), mandolin);
    const editing = setEditedPart(source, partId);
    expect(sourceTabStaff(parseDocument(editing))).toBe(1);
    const noted = addMusicXmlNote(editing, score(editing), { measure: 0, beat: 0, voice: 0, string: 1, fret: 2 });
    expect(score(noted).tracks[0].staves[0].bars[0].voices[0].beats[0].notes.map(note => note.realValue)).toEqual([78]);
  });

  it('adds a drum part on the drum channel and follows the TablEdit instrument order', () => {
    const ordered = band.replace('<work>', '<identification><miscellaneous><miscellaneous-field name="playtab-tef-instrument-order">1,0</miscellaneous-field></miscellaneous></identification><work>');
    const { source } = addMusicXmlPart(ordered, score(ordered), { name: 'Drums', tuning: [42, 38, 36], program: 0, drums: true });
    const preview = readMusicXml(source, 'band.musicxml');
    expect(preview.score.tracks[2].playbackInfo.primaryChannel).toBe(9);
    expect(source).toContain('<miscellaneous-field name="playtab-tef-instrument-order">1,0,2</miscellaneous-field>');
    expect(readMusicXml(setEditedPart(source, 'P3'), 'band.musicxml').score.tracks[0].playbackInfo.primaryChannel).toBe(9);
  });

  it('refuses a part without a name, strings or sound', () => {
    expect(() => addMusicXmlPart(band, score(band), { ...mandolin, name: ' ' })).toThrow('Give the part a name');
    expect(() => addMusicXmlPart(band, score(band), { ...mandolin, tuning: [] })).toThrow('one to twelve strings');
    expect(() => addMusicXmlPart(band, score(band), { ...mandolin, tuning: [20] })).toThrow('from B0 to C7');
    expect(() => addMusicXmlPart(band, score(band), { ...mandolin, program: 200 })).toThrow('Choose a sound');
    expect(() => addMusicXmlPart(band, score(band), { ...mandolin, capo: 13 })).toThrow('Capo must be');
  });
});

describe('removing and moving parts', () => {
  const ids = (source: string) => [...source.matchAll(/<part id="(P\d)"/g)].map(match => match[1]);
  const listedIds = (source: string) => [...source.matchAll(/<score-part id="(P\d)"/g)].map(match => match[1]);
  const ordered = band.replace('<work>', '<identification><miscellaneous><miscellaneous-field name="playtab-tef-instrument-order">1,0</miscellaneous-field><miscellaneous-field name="playtab-chosen-sounds">P2</miscellaneous-field></miscellaneous></identification><work>');

  it('removes a part and what refers to it, keeping one part to edit', () => {
    expect(partNoteCount(band, 'P2')).toBe(8);
    const removed = removeMusicXmlPart(ordered, 'P2');
    expect([ids(removed), listedIds(removed)]).toEqual([['P1'], ['P1']]);
    expect(removed).toContain('<miscellaneous-field name="playtab-tef-instrument-order">0</miscellaneous-field>');
    expect(removed).toContain('<miscellaneous-field name="playtab-chosen-sounds"/>');
    expect(() => removeMusicXmlPart(removed, 'P1')).toThrow('at least one part to edit');
    expect(() => removeMusicXmlPart(band, 'P7')).toThrow('no longer in the score');

    // Removing the edited part edits another.
    const guitar = setEditedPart(band, 'P2');
    const withoutGuitar = removeMusicXmlPart(guitar, 'P2');
    expect(withoutGuitar).not.toContain('playtab-edited-part');
    expect(readMusicXml(withoutGuitar, 'band.musicxml').partIds).toEqual(['P1']);
  });

  it('moves a part, which then shows and exports in its new place', () => {
    const moved = moveMusicXmlPart(ordered, 'P2', 'up');
    expect([ids(moved), listedIds(moved)]).toEqual([['P2', 'P1'], ['P2', 'P1']]);
    expect(moved).not.toContain('playtab-tef-instrument-order');
    // The banjo is still edited (first track); the guitar is shown first.
    const preview = readMusicXml(moved, 'band.musicxml');
    expect(preview.partIds).toEqual(['P1', 'P2']);
    expect(preview.partOrder).toEqual([1, 0]);
    expect(moveMusicXmlPart(moved, 'P2', 'up')).toBe(moved);
    expect(ids(moveMusicXmlPart(moved, 'P2', 'down'))).toEqual(['P1', 'P2']);
    expect(() => moveMusicXmlPart(band, 'P9', 'up')).toThrow('no longer in the score');
  });
});
