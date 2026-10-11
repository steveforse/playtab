import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlPart } from '../../../app/frontend/music/editor/parts';
import { changeMusicXmlPickup, insertMusicXmlMeasure, duplicateMusicXmlMeasure } from '../../../app/frontend/music/musicxml-editor';
import { MAX_MEASURES } from '../../../app/frontend/music/score';
import './support';

const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('measure limits and pickups across parts', () => {
  it('refuses another measure at the limit, for an insertion and a duplication', () => {
    const full = createBlankMusicXml({ title: 'Full', tempo: 96, numerator: 4, denominator: 4, measures: MAX_MEASURES, tuning: OPEN_G_TUNING });
    const score = load(full);
    expect(() => insertMusicXmlMeasure(full, score, 0, 'after')).toThrow(`more than ${MAX_MEASURES} measures`);
    expect(() => duplicateMusicXmlMeasure(full, score, 0)).toThrow(`more than ${MAX_MEASURES} measures`);
  });

  it('resizes the pickup in every part of a band', () => {
    const pickup = fs.readFileSync('tests/fixtures/editor-pickup.musicxml', 'utf8');
    const { source } = addMusicXmlPart(pickup, load(pickup), { name: 'Mandolin', tuning: [76, 69, 62, 55], program: 25 });
    const current = readMusicXml(source, 'band.musicxml').score;
    const first = current.masterBars[0].calculateDuration();
    const written = changeMusicXmlPickup(source, current, first > 960 ? 1 : 3, 4);
    expect(written.match(/implicit="yes"/g)!.length).toBeGreaterThanOrEqual(2);
  });
});
