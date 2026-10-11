import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import { copyMusicXmlMeasures, cutMusicXmlMeasures, pasteMusicXmlMeasures } from '../../../app/frontend/music/musicxml-editor';
import './support';
import { rich } from './support';

const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
const score = (source: string) => readMusicXml(source, 'clip.musicxml').score;
const measureTwo = '<measure number="2">';

describe('copying measures', () => {
  it('leaves out later clef changes, print hints and unfamiliar span markers, and says so', () => {
    const decorated = tie.replace(measureTwo, `${measureTwo}<print new-system="yes"/><attributes><clef><sign>TAB</sign><line>5</line></clef></attributes>`)
      .replace('<notations><technical><string>4</string><fret>0</fret></technical></notations></note>\n    </measure>', '<notations><technical><string>4</string><fret>0</fret></technical><tied type="continue"/></notations></note>\n    </measure>');
    const clip = copyMusicXmlMeasures(decorated, score(decorated), 0, 1);
    expect(JSON.stringify(clip)).toContain('clef changes');
    expect(clip.measures).toHaveLength(2);
    expect(clip.measures[1]).not.toContain('<print');
    expect(clip.measures[1]).not.toContain('<attributes');
  });
});

describe('pasting measures', () => {
  it('takes the destination\'s attributes at the start when the clip carries none, and restates timing the clip changed', () => {
    const wide = score(tie);
    // A clip of the second measure has no attributes of its own: the first measure's are inherited.
    const bare = copyMusicXmlMeasures(tie, wide, 1, 1);
    const atStart = pasteMusicXmlMeasures(tie, wide, bare, 0, 'insert', 'frets');
    expect(atStart.match(/<measure /g)).toHaveLength(3);
    expect(atStart.indexOf('<attributes>')).toBeLessThan(atStart.indexOf('<note>'));
    // A clip with its own attributes is merged into them.
    const own = copyMusicXmlMeasures(tie, wide, 0, 0);
    const merged = pasteMusicXmlMeasures(tie, wide, own, 0, 'insert', 'frets');
    expect(merged.match(/<divisions>/g)?.length).toBeGreaterThanOrEqual(1);
    // A clip in 3/4 pasted before a measure in 4/4 restates 4/4 after it.
    const threeFour = tie.replace('<beats>4</beats>', '<beats>3</beats>').replace('<duration>4</duration><voice>1</voice><type>whole</type>', '<duration>3</duration><voice>1</voice><type>half</type><dot/>');
    const clip = copyMusicXmlMeasures(threeFour, score(threeFour), 0, 0);
    const restated = pasteMusicXmlMeasures(tie, wide, clip, 1, 'insert', 'frets');
    expect(restated).toContain('<beats>3</beats>');
    const following = restated.slice(restated.lastIndexOf('<measure '));
    expect(following).toContain('<beats>4</beats>');
  });

  it('refuses a replacement in another staff layout or meter, and over a direction it would move', () => {
    const wide = score(tie);
    const fromRich = copyMusicXmlMeasures(rich, score(rich), 0, 0);
    expect(() => pasteMusicXmlMeasures(tie, wide, fromRich, 0, 'replace', 'frets')).toThrow(/staves|meter|tablature/);
    const threeFour = tie.replace('<beats>4</beats>', '<beats>3</beats>');
    expect(() => pasteMusicXmlMeasures(tie, wide, copyMusicXmlMeasures(threeFour, score(threeFour), 0, 0), 0, 'replace', 'frets')).toThrow('Replace needs matching meters');
    expect(() => pasteMusicXmlMeasures(tie, wide, copyMusicXmlMeasures(tie, wide, 0, 1), 1, 'replace', 'frets')).toThrow('Replacing needs 2 measures from measure 2');
    // A tempo inside the bar would move when its notes are replaced.
    const moving = tie.replace('<note><pitch><step>D</step><octave>3</octave></pitch><duration>1</duration>', '<direction placement="above"><direction-type><words>x</words></direction-type><sound tempo="80"/></direction><note><pitch><step>D</step><octave>3</octave></pitch><duration>1</duration>')
      .replace(measureTwo, `${measureTwo}`);
    const withLate = moving.replace('<note><rest/><duration>3</duration>', '<direction><direction-type><words>late</words></direction-type><sound tempo="70"/></direction><note><rest/><duration>3</duration>');
    expect(() => pasteMusicXmlMeasures(withLate, score(withLate), copyMusicXmlMeasures(withLate, score(withLate), 1, 1), 1, 'replace', 'frets')).toThrow(/tempo or playback direction|cannot be replaced/);
  });

  it('clears the lyrics from a rest that is cut', () => {
    const sung = tie.replace('<type>half</type><dot/><staff>1</staff>', '<type>half</type><dot/><staff>1</staff><lyric><text>la</text></lyric>');
    expect(sung).not.toBe(tie);
    const cut = cutMusicXmlMeasures(sung, score(sung), 1, 1);
    expect(cut.source).not.toContain('<text>la</text>');
  });
});
