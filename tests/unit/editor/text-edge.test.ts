import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { readChord, removeAnchored } from '../../../app/frontend/music/editor/text';

const element = (xml: string) => new DOMParser().parseFromString(`<measure>${xml}</measure>`, 'application/xml').documentElement!.firstChild! as unknown as Element;

describe('chords written in a way the dialog cannot rewrite', () => {
  it('keeps a root it cannot spell, a bass it cannot read and a kind with its own attributes, saying so', () => {
    expect(readChord(element('<harmony><root><root-step>C</root-step><root-alter>0</root-alter></root><kind>major</kind></harmony>')).chord).toMatchObject({ step: 'C', quality: 'major' });
    // A root with something other than a step and an alter.
    expect(readChord(element('<harmony><root><root-step>C</root-step><root-octave>3</root-octave></root><kind>major</kind></harmony>')).reason).toContain('cannot rewrite faithfully');
    // A step that is not a note name, or an alter that is not a semitone.
    expect(readChord(element('<harmony><root><root-step>H</root-step></root><kind>major</kind></harmony>')).reason).toBeTruthy();
    expect(readChord(element('<harmony><root><root-step>C</root-step><root-alter>2</root-alter></root><kind>major</kind></harmony>')).reason).toBeTruthy();
    // A bass that cannot be read, a kind with an attribute, extra content.
    expect(readChord(element('<harmony><root><root-step>C</root-step></root><kind>major</kind><bass><bass-step>Q</bass-step></bass></harmony>')).reason).toBeTruthy();
    expect(readChord(element('<harmony><root><root-step>C</root-step></root><kind use-symbols="yes">major</kind></harmony>')).reason).toBeTruthy();
    expect(readChord(element('<harmony><root><root-step>C</root-step></root><kind>major</kind><degree/></harmony>')).reason).toBeTruthy();
    expect(readChord(element('<harmony><kind>major</kind></harmony>')).text).toBeTruthy();
  });
});

describe('taking an annotation out', () => {
  it('leaves a direction that still holds something, and takes out one that does not', () => {
    const twoTypes = element('<direction><direction-type><words>a</words></direction-type><direction-type><words>b</words></direction-type></direction>');
    const first = twoTypes.getElementsByTagName('words')[0];
    removeAnchored(first);
    expect(twoTypes.getElementsByTagName('direction-type')).toHaveLength(1);
    // Two words in one direction-type: the type stays, with the other one.
    const oneType = element('<direction><direction-type><words>a</words><words>b</words></direction-type></direction>');
    removeAnchored(oneType.getElementsByTagName('words')[0]);
    expect(oneType.getElementsByTagName('words')).toHaveLength(1);
    // The last words of a direction that carries a tempo are emptied, not removed.
    const tempo = element('<direction><direction-type><words>a</words></direction-type><sound tempo="90"/></direction>');
    removeAnchored(tempo.getElementsByTagName('words')[0]);
    expect(tempo.getElementsByTagName('words')[0].textContent).toBe('');
    // A direction with nothing else in it goes with its words.
    const measure = new DOMParser().parseFromString('<measure><direction><direction-type><words>a</words></direction-type></direction></measure>', 'application/xml').documentElement as unknown as Element;
    removeAnchored(measure.getElementsByTagName('words')[0]);
    expect(measure.getElementsByTagName('direction')).toHaveLength(0);
    const harmony = new DOMParser().parseFromString('<measure><harmony><root><root-step>C</root-step></root><kind>major</kind></harmony></measure>', 'application/xml').documentElement as unknown as Element;
    removeAnchored(harmony.getElementsByTagName('harmony')[0]);
    expect(harmony.getElementsByTagName('harmony')).toHaveLength(0);
  });
});
