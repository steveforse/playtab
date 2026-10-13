import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { model } from '@coderline/alphatab';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { setMusicXmlTrillLine, trillLineExtent } from '../../../app/frontend/music/editor/trillLine';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const load = (source = tie) => readMusicXml(source, 'trill.musicxml').score;
const first = { measure: 0, beat: 0, voice: 0 };
const second = { measure: 1, beat: 0, voice: 0 };

describe('imported trill-line boundaries', () => {
  it('returns no extent for an unavailable score or voice and refuses stale edits', () => {
    const absent = new model.Score();
    expect(trillLineExtent(tie, absent, first)).toEqual([]);
    expect(trillLineExtent(tie, load(), { ...first, voice: 9 })).toEqual([]);
    expect(() => setMusicXmlTrillLine(tie, absent, [first, second], false)).toThrow('ordinary beat');
  });

  it('rejects orphan continuation marks and ignores source rests under a stale model', () => {
    const source = tie.replace('<notations><technical>', '<notations><ornaments><wavy-line type="continue"/></ornaments><technical>');
    expect(trillLineExtent(source, load(), first)).toEqual([]);
    const rest = tie.replace('<pitch><step>D</step><octave>3</octave></pitch>', '<rest/>');
    expect(trillLineExtent(rest, load(), first)).toEqual([]);
    expect(trillLineExtent(tie, load(), { measure: 1, beat: 1, voice: 0 })).toEqual([]);
  });

  it('skips a measure that has no matching voice when finding a stop note', () => {
    const half = tie.replace('<duration>4</duration><voice>1</voice><type>whole</type>', '<duration>2</duration><voice>2</voice><type>half</type>');
    const firstNote = new XMLSerializer().serializeToString(parseDocument(half).getElementsByTagName('note')[0]);
    const source = half.replace('</measure>', `${firstNote}</measure>`);
    const imported = load(source);
    // A later bar need not expose an unused voice in a partially loaded model.
    imported.tracks[0].staves[0].bars[1].voices.splice(1);
    const result = setMusicXmlTrillLine(source, imported, [{ ...first, voice: 1 }, { ...first, beat: 1, voice: 1 }], true);
    expect(result).toContain('type="stop"');
  });
});
