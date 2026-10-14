import { expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { applyMusicXmlScoreSettings, inspectMusicXmlScoreSettings } from '../../../app/frontend/music/editor/settings';
import './support';
it('restores the standard nut when clearing a subtitle already removed its imported metadata', () => {
  const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
  const score = readMusicXml(tie, 'review.musicxml').score;
  const source = tie.replace('<work>', '<credit><credit-type>subtitle</credit-type><credit-words>Imported subtitle</credit-words><miscellaneous-field name="playtab-fifth-string-nut">8</miscellaneous-field></credit><work>');
  expect(inspectMusicXmlScoreSettings(source, score).fifthNut).toBe(8);
  const changed = applyMusicXmlScoreSettings(source, score, { ...inspectMusicXmlScoreSettings(source, score), mode: 'frets', subtitle: '', fifthNut: 5 });
  expect(inspectMusicXmlScoreSettings(changed.source, score)).toMatchObject({ subtitle: '', fifthNut: 5 });
  expect(changed.source).not.toContain('playtab-fifth-string-nut');
  expect(source).toContain('Imported subtitle');
});
