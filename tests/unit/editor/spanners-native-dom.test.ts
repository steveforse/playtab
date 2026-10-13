// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlSlur, inspectMusicXmlSpanners, removeMusicXmlGraceSlur, removeMusicXmlSlur } from '../../../app/frontend/music/editor/spanners';
import { addMusicXmlGraceGroup, applyMusicXmlGraceGroup } from '../../../app/frontend/music/editor/grace';
import { parseDocument } from '../../../app/frontend/music/editor/xml';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const load = (source = tie) => readMusicXml(source, 'spanners.musicxml').score;
const first = { measure: 0, beat: 0, voice: 0 };
const second = { measure: 1, beat: 0, voice: 0 };

describe('spanners with omitted or damaged source metadata', () => {
  it('matches and removes unnumbered imported slur endpoints', () => {
    const marked = addMusicXmlSlur(tie, load(), first, second).replaceAll(' number="1"', '');
    expect(inspectMusicXmlSpanners(marked, load(), second).slur).toBe(true);
    expect(parseDocument(removeMusicXmlSlur(marked, load(), first)).getElementsByTagName('slur')).toHaveLength(0);
    const reversed = addMusicXmlSlur(tie, load(), second, first);
    expect(inspectMusicXmlSpanners(reversed, load(), first).slur).toBe(true);
  });

  it('uses default octave size and ignores an unsupported shift kind', () => {
    const direction = (type: string) => `<direction><direction-type><octave-shift type="${type}"/></direction-type><staff>1</staff></direction>`;
    const defaultSize = tie.replace('<note>', `${direction('up')}<note>`);
    expect(inspectMusicXmlSpanners(defaultSize, load(), first).ottava).toBe('8vb');
    const unknown = tie.replace('<note>', `${direction('sideways')}<note>`);
    expect(inspectMusicXmlSpanners(unknown, load(), first).ottava).toBeNull();
  });

  it('removes an orphan unnumbered grace slur without a remaining main endpoint', () => {
    const original = addMusicXmlGraceGroup(tie, load(), first, [{ string: 4, fret: 2 }], 16);
    const document = parseDocument(original);
    const notes = Array.from(document.getElementsByTagName('measure')[0].getElementsByTagName('note'));
    const slur = document.createElement('slur'); slur.setAttribute('type', 'start');
    notes[0].getElementsByTagName('notations')[0].appendChild(slur);
    notes[1].parentNode!.removeChild(notes[1]);
    const source = new XMLSerializer().serializeToString(document);
    const removed = removeMusicXmlGraceSlur(source, load(original), first);
    expect(parseDocument(removed).getElementsByTagName('slur')).toHaveLength(0);
  });

  it('reports no principal octave line for an after-grace at the end of a voice', () => {
    const source = applyMusicXmlGraceGroup(tie, load(), first, [{ denominator: 16, notes: [{ string: 4, fret: 2, transition: 'none' }] }], 'after');
    expect(inspectMusicXmlSpanners(source, load(source), { ...first, beat: 1 })).toEqual({ slur: false, glissando: false, ottava: null });
  });
});
