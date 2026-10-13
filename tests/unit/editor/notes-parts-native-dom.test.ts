// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { rememberSourceDocument } from '../../../app/frontend/music/xml-cache';
import { addMusicXmlPart, moveMusicXmlPart, setPartInstrument } from '../../../app/frontend/music/editor/parts';
import { deleteSourceNotes } from '../../../app/frontend/music/editor/notes';
import { parseDocument } from '../../../app/frontend/music/editor/xml';

const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
const imported = readMusicXml(band, 'band.musicxml').score;

// Production uses browser XML nodes, whose missing attributes return null.
function withBrowserXml(source: string, invoke: () => void) {
  const document = new DOMParser().parseFromString(source, 'application/xml');
  rememberSourceDocument(source, document);
  invoke();
}

describe('part edits using browser XML attribute semantics', () => {
  it('gives new parts sequential numbers when source measures are unnumbered', () => {
    const source = band.replace(/ number="\d+"/g, '');
    withBrowserXml(source, () => {
      const result = addMusicXmlPart(source, imported, { name: 'Fiddle', tuning: [76, 69, 62, 55], program: 40 });
      const part = Array.from(parseDocument(result.source).getElementsByTagName('part')).find(item => item.getAttribute('id') === result.partId)!;
      expect(Array.from(part.getElementsByTagName('measure')).map(item => item.getAttribute('number'))).toEqual(['1', '2', '3']);
    });
  });

  it('creates a MIDI identifier for an imported score instrument missing its ID', () => {
    const source = band.replace('<score-part id="P2"><part-name>Guitar</part-name></score-part>', '<score-part id="P2"><part-name>Guitar</part-name><score-instrument><instrument-name>Guitar</instrument-name></score-instrument></score-part>');
    withBrowserXml(source, () => {
      const result = setPartInstrument(source, 'P2', { program: 24 });
      const listed = Array.from(parseDocument(result).getElementsByTagName('score-part')).find(item => item.getAttribute('id') === 'P2')!;
      expect(listed.getElementsByTagName('midi-instrument')[0].getAttribute('id')).toBe('P2-I1');
    });
  });

  it('moves a part beside an unlisted neighbor with no ID', () => {
    const source = '<score-partwise><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1"/><part/></score-partwise>';
    withBrowserXml(source, () => {
      const result = moveMusicXmlPart(source, 'P1', 'down');
      expect(Array.from(parseDocument(result).getElementsByTagName('part')).map(item => item.getAttribute('id'))).toEqual([null, 'P1']);
    });
  });
});


describe('lyric promotion using browser XML nodes', () => {
  it('keeps an unnumbered lyric when deleting the first chord member', () => {
    const document = new DOMParser().parseFromString('<score-partwise><part><measure><note><pitch><step>C</step><octave>4</octave></pitch><lyric><text>la</text></lyric></note><note><chord/><pitch><step>E</step><octave>4</octave></pitch></note></measure></part></score-partwise>', 'application/xml');
    deleteSourceNotes(document, [document.getElementsByTagName('note')[0]]);
    expect(document.getElementsByTagName('note')).toHaveLength(1);
    expect(document.getElementsByTagName('lyric')[0].textContent).toBe('la');
  });
});
