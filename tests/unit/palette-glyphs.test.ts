import { describe, expect, it } from 'vitest';
import { NOTATION_GROUPS } from '../../app/frontend/editor/notationEntries';

// The palette glyphs are SMuFL code points drawn with Bravura. These pin the
// ones that were wrong (checked against the SMuFL glyph names), and the two
// clefs that share cClef.
const commandOf = (id: string) => {
  const command = NOTATION_GROUPS.flatMap(group => group.commands).find(item => item.id === id);
  if (!command) throw new Error(`no palette command ${id}`);
  return command;
};
const codePointOf = (id: string) => `U+${commandOf(id).glyph.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0')}`;

describe('palette SMuFL glyphs', () => {
  it.each([
    ['mark-soft-accent', 'U+ED40'], // articSoftAccentAbove
    ['mark-mordent', 'U+E56D'], // ornamentMordent
    ['mark-inverted-mordent', 'U+E56C'], // ornamentShortTrill, the upper (inverted) mordent
    ['mark-up-bow', 'U+E612'], // stringsUpBow
    ['mark-down-bow', 'U+E610'], // stringsDownBow
    ['notehead-inverted-triangle', 'U+E0C7'], // noteheadTriangleDownBlack
    ['notehead-slash', 'U+E100'], // noteheadSlashVerticalEnds
    ['glissando', 'U+EAAF'], // wiggleGlissando
    ['mark-trill', 'U+E566'], // ornamentTrill, unchanged
  ])('draws %s with %s', (id, codePoint) => {
    expect(codePointOf(id)).toBe(codePoint);
  });

  it('draws the alto and tenor clefs with cClef, told apart by a caption', () => {
    expect(codePointOf('clef-alto')).toBe('U+E05C');
    expect(codePointOf('clef-tenor')).toBe('U+E05C');
    expect(commandOf('clef-alto').caption).toBe('alto');
    expect(commandOf('clef-tenor').caption).toBe('tenor');
    expect(commandOf('clef-bass').caption).toBeUndefined();
  });
});
