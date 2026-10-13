// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { inspectMusicXmlNoteStyle, setMusicXmlCues, setMusicXmlStems } from '../../../app/frontend/music/musicxml-editor';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const position = { measure: 0, beat: 0, voice: 0 };
const score = () => readMusicXml(tie, 'tie.musicxml').score;
const sourceWith = (notes: string) => tie.replace(/<note>[\s\S]*?<\/note>/, notes);
const pitch = '<pitch><step>D</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type>';

describe('note styles with native XML attribute semantics', () => {
  it('defaults an unnumbered primary beam and an absent colour attribute', () => {
    const source = sourceWith(`<note>${pitch}<beam>begin</beam></note>`);
    expect(inspectMusicXmlNoteStyle(source, score(), position)).toMatchObject({ beam: 'join', color: 'auto' });
  });

  it('reports mixed beam, stem and colour values in a chord', () => {
    const source = sourceWith(`<note color="#D32F2F">${pitch}<stem>up</stem><beam>end</beam></note><note><chord/>${pitch}<stem>down</stem></note>`);
    expect(inspectMusicXmlNoteStyle(source, score(), position)).toMatchObject({ beam: null, stem: null, color: null });
  });

  it('appends a stem after the last existing child and puts a cue after a grace marker', () => {
    const bare = sourceWith(`<note>${pitch}</note>`);
    const up = setMusicXmlStems(bare, score(), [position], 'up');
    expect(up).toContain('<type>whole</type><stem>up</stem></note>');
    const graced = sourceWith(`<note><grace/>${pitch}</note>`);
    const cue = setMusicXmlCues(graced, score(), [position], true);
    expect(cue).toContain('<grace/><cue/><pitch>');
  });
});
