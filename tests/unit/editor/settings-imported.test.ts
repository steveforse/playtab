import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { applyMusicXmlScoreSettings, inspectMusicXmlScoreSettings, inspectMusicXmlTempo, measureHasFeel, previewTuningConflicts, scoreTuningState, setMusicXmlLocalTempo } from '../../../app/frontend/music/editor/settings';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const score = (source: string) => readMusicXml(source, 'imported.musicxml').score;
const change = (source: string, values: object, imported = score(source)) => applyMusicXmlScoreSettings(source, imported, { ...inspectMusicXmlScoreSettings(source, imported), mode: 'frets', ...values }).source;

describe('settings on sparse imported scores', () => {
  it('falls back to the model title and default tempo when neither is written', () => {
    const source = tie.replace(/<work>[\s\S]*?<\/work>/, '');
    const imported = score(source); imported.title = 'Imported title'; Object.defineProperty(imported, 'tempo', { value: 0 });
    expect(inspectMusicXmlScoreSettings(source, imported)).toMatchObject({ title: 'Imported title', tempo: 120 });
    expect(inspectMusicXmlTempo(source, imported, { measure: 1, beat: 0, voice: 0 })).toMatchObject({ inherited: 120 });
    expect(change(source, { title: 'Updated title' }, imported)).toContain('<work-title>Updated title</work-title>');
  });

  it('ignores invalid and out-of-range staff tuning lines for configuration and preview', () => {
    const source = tie.replace('<staff-lines>5</staff-lines>', '<staff-lines>5</staff-lines><staff-tuning line="0"><tuning-step>C</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="6"><tuning-step>C</tuning-step><tuning-octave>4</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>unknown</tuning-step></staff-tuning>');
    const imported = score(tie);
    expect(scoreTuningState(parseDocument(source), imported).initial).toEqual([62, 59, 55, 50, 67]);
    expect(previewTuningConflicts(parseDocument(source), [62, 59, 55, 50, 67])).toHaveLength(0);
  });

  it('keeps the pitch of a tab note whose imported pitch is missing', () => {
    const source = tie.replaceAll('<pitch><step>D</step><octave>3</octave></pitch>', '');
    const result = change(source, { tuning: [62, 59, 55, 49, 67], mode: 'pitches' }, score(tie));
    expect(Array.from(parseDocument(result).getElementsByTagName('fret')).map(item => item.textContent)).toEqual(['1', '1']);
  });

  it('creates opening attributes and tempo in an empty measure without staff details', () => {
    const source = '<score-partwise><part id="P1"><measure number="1"/></part></score-partwise>';
    const imported = score(tie);
    const result = change(source, { title: 'Sparse', tempo: 90, keyFifths: 2, tuning: [63, 59, 55, 50, 67] }, imported);
    expect(result).toContain('<per-minute>90</per-minute>');
    expect(result).toContain('<key><fifths>2</fifths></key>');
    expect(result).toContain('<staff-lines>5</staff-lines>');
    expect(result).toContain('<tuning-alter>1</tuning-alter>');
  });

  it('writes tuning, credits and capo into empty measures and restores the standard nut', () => {
    const imported = score(tie);
    const source = '<score-partwise><part id="P1"><measure number="1"/></part></score-partwise>';
    const tuned = change(source, { tuning: [63, 59, 55, 50, 67] }, imported);
    expect(tuned).toContain('<staff-details><staff-lines>5</staff-lines>');
    const headed = change(source, { subtitle: 'New subtitle', capo: 2 }, imported);
    expect(headed).toContain('<credit-words>New subtitle</credit-words>');
    expect(headed).toContain('<capo>2</capo>');
    const paired = source.replace('<measure number="1"/>', '<measure number="1"><attributes><staves>2</staves><staff-details number="2"><staff-lines>5</staff-lines></staff-details></attributes></measure>');
    expect(change(paired, { tuning: [63, 59, 55, 50, 67] }, imported)).toContain('<staff-details number="2">');
    const longNeck = tie.replace('<work>', '<identification><miscellaneous><miscellaneous-field name="playtab-fifth-string-nut">8</miscellaneous-field></miscellaneous></identification><work>');
    expect(change(longNeck, { fifthNut: 5 })).not.toContain('<miscellaneous>');
  });

  it('updates an existing key and numbers a new capo staff when an import declares multiple staves', () => {
    const keyed = tie.replace('<divisions>1</divisions>', '<divisions>1</divisions><key><fifths>0</fifths></key>');
    expect(change(keyed, { keyFifths: -2 })).toContain('<key><fifths>-2</fifths></key>');
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const source = paired.replace(/<staff-details[^>]*>[\s\S]*?<\/staff-details>/g, '');
    const result = change(source, { capo: 2 }, score(paired));
    expect(result).toContain('<staff-details number="1">');
    expect(result).toContain('<capo>2</capo>');
  });

  it('removes a metronome without a sound and preserves other playback attributes', () => {
    const source = tie.replace('<measure number="2">', '<measure number="2"><direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>90</per-minute></metronome></direction-type></direction>');
    const result = setMusicXmlLocalTempo(source, score(tie), { measure: 1, beat: 0, voice: 0 }, null);
    expect(result).not.toContain('<metronome>');
    expect(measureHasFeel(parseDocument(result).getElementsByTagName('measure')[1])).toBe(false);
    const playback = source.replace('</direction-type></direction>', '</direction-type><sound tempo="90" dynamics="80"/></direction>');
    const kept = setMusicXmlLocalTempo(playback, score(tie), { measure: 1, beat: 0, voice: 0 }, null);
    expect(kept).toContain('<sound dynamics="80"/>');
    expect(kept).toContain('<direction-type><words/></direction-type>');
  });

  it('adds and removes metadata fields while retaining sibling metadata', () => {
    const source = tie.replace('<work>', '<identification><creator type="composer">Old</creator><miscellaneous><miscellaneous-field name="other">keep</miscellaneous-field><miscellaneous-field name="playtab-fifth-string-nut">8</miscellaneous-field><miscellaneous-field name="playtab-fifth-string-capo">none</miscellaneous-field></miscellaneous></identification><work>');
    const result = change(source, { composer: 'New', fifthNut: 5, fifthCapo: null });
    expect(result).toContain('<creator type="composer">New</creator>');
    expect(result).toContain('name="other">keep');
    expect(result).not.toContain('name="playtab-fifth-string-nut"');
    expect(result).not.toContain('name="playtab-fifth-string-capo"');
    const empty = change(tie, { composer: '' });
    expect(empty).not.toContain('<creator');
  });
});
