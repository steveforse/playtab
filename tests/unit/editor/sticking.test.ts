import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlNote } from '../../../app/frontend/music/musicxml-editor';
import { addMusicXmlPart, setEditedPart } from '../../../app/frontend/music/editor/parts';
import { inspectSticking, toggleSticking } from '../../../app/frontend/music/editor/sticking';
import './support';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const score = (source: string) => readMusicXml(source, 'band.musicxml').score;

describe('drum sticking', () => {
  const { source, partId } = addMusicXmlPart(band, score(band), { name: 'Drums', tuning: [49, 46, 42, 38, 36], program: 0, drums: true });
  const drums = addMusicXmlNote(setEditedPart(source, partId), score(setEditedPart(source, partId)), { measure: 0, beat: 0, voice: 0, string: 4, fret: 0 });
  const at = { measure: 0, beat: 0, voice: 0 };

  it('writes R over a hit, swaps it for L, and takes it off', () => {
    expect(inspectSticking(drums, score(drums), at)).toBeNull();
    const right = toggleSticking(drums, score(drums), at, 'R');
    expect(inspectSticking(right, score(right), at)).toBe('R');
    const left = toggleSticking(right, score(right), at, 'L');
    expect(inspectSticking(left, score(left), at)).toBe('L');
    // The right hand was replaced, not added beside it.
    expect(left.match(/<words>R<\/words>/g)).toBeNull();
    const none = toggleSticking(left, score(left), at, 'L');
    expect(inspectSticking(none, score(none), at)).toBeNull();
  });
});
