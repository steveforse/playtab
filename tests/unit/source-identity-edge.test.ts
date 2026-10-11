import { describe, expect, it, vi } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import fs from 'node:fs';
import { createSourceIdentityMap, reconcileSourceIdentityMap, sourceBeatCount } from '../../app/frontend/music/source-identity';

vi.stubGlobal('DOMParser', DOMParser);
vi.stubGlobal('XMLSerializer', XMLSerializer);

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');

describe('source identity on files it cannot map', () => {
  it('refuses a file that is not a partwise score', () => {
    expect(() => sourceBeatCount('<score-timewise version="4.0"/>', 0, 1)).toThrow('Invalid MusicXML for source identity mapping.');
  });

  it('refuses a carry that names the same old note for two new ones', () => {
    const before = createSourceIdentityMap(tie);
    const added = '<note><pitch><step>D</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice><type>quarter</type><staff>1</staff><notations><technical><string>4</string><fret>0</fret></technical></notations></note>';
    const after = tie.replace('</measure>\n    <measure number="2">', `${added}</measure>\n    <measure number="2">`);
    expect(after).not.toBe(tie);
    expect(() => reconcileSourceIdentityMap(tie, before, after, [
      { kind: 'note', id: before.noteIds[0], address: '0:1:0:main:main:4' },
      { kind: 'note', id: before.noteIds[0], address: '0:2:0:main:main:4' },
    ])).toThrow(/carried source note cannot be identified uniquely|Source identity carry is ambiguous/);
  });
});
