import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createSourceIdentityMap, reconcileSourceIdentityMap, sourceBeatCount, sourceBeatIdsByAddress } from '../../../app/frontend/music/source-identity';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const map = createSourceIdentityMap(tie);
// The second note's fret changes, which keeps its place in the score.
const changed = tie.replace(/(<measure number="2">[\s\S]*?<string>4<\/string><fret>)0(<\/fret>)/, '$11$2');

describe('source identities', () => {
  it('numbers the notes, measures and beats of a source, and counts the beats of a voice', () => {
    expect(map.noteIds).toEqual(['n1', 'n2']);
    expect(map.measureIds).toHaveLength(2);
    expect(sourceBeatCount(tie, 1, 1)).toBeGreaterThanOrEqual(0);
    expect(sourceBeatIdsByAddress(tie, map).size).toBe(map.beatIds.length);
    expect(() => sourceBeatIdsByAddress(tie, { ...map, beatIds: [] })).toThrow('beat identity map no longer matches');
  });

  it('refuses a source that is not a score', () => {
    expect(() => createSourceIdentityMap('<note/>')).toThrow('Invalid MusicXML for source identity mapping.');
    expect(() => createSourceIdentityMap('not xml at all <')).toThrow();
  });

  it('keeps identities across an edit, and refuses a map or carry that does not fit', () => {
    const kept = reconcileSourceIdentityMap(tie, map, changed);
    expect(kept.noteIds[0]).toBe('n1');
    // A map for another number of notes, or one that repeats an id.
    expect(() => reconcileSourceIdentityMap(tie, { ...map, noteIds: ['n1'] }, changed)).toThrow('Reopen the score before editing');
    expect(() => reconcileSourceIdentityMap(tie, { ...map, noteIds: ['n1', 'n1'] }, changed)).toThrow('Reopen the score before editing');
    expect(() => reconcileSourceIdentityMap(tie, { ...map, measureIds: ['m1'] }, changed)).toThrow('measure identity map no longer matches');
    // A carried note that is not there, or two carries to one place.
    expect(() => reconcileSourceIdentityMap(tie, map, changed, [{ id: 'n9', address: '0:1:0:main:main:4' }])).toThrow('cannot be identified uniquely');
    expect(() => reconcileSourceIdentityMap(tie, map, changed, [{ id: 'n1', kind: 'measure', address: '5' }])).toThrow('cannot be identified uniquely');
    const address = (index: number) => `${index}`;
    expect(() => reconcileSourceIdentityMap(tie, map, changed, [{ id: 'm1', kind: 'measure', address: address(0) }, { id: 'm2', kind: 'measure', address: address(0) }])).toThrow('carry is ambiguous');
  });
});
