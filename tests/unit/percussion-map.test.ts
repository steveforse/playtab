import { describe, expect, it } from 'vitest';
import { DRUM_KEYS } from '../../app/frontend/music/drums';
import { PERCUSSION_HEADS, PERCUSSION_MAP, keyAt, keysAt, placementOf } from '../../app/frontend/music/percussionMap';

describe('percussion map', () => {
  it('places every General MIDI drum, with a known notehead', () => {
    for (const key of DRUM_KEYS) {
      expect(PERCUSSION_MAP[key], `key ${key}`).toBeDefined();
      expect(PERCUSSION_HEADS).toContain(PERCUSSION_MAP[key].head);
      expect(Number.isInteger(PERCUSSION_MAP[key].line)).toBe(true);
    }
  });

  it('keeps the usual kit layout: kick below snare below hi-hat below crash', () => {
    const line = (key: number) => placementOf(key).line;
    expect(line(36)).toBeLessThan(line(38));
    expect(line(38)).toBeLessThan(line(42));
    expect(line(42)).toBeLessThan(line(49));
    expect(placementOf(42).head).toBe('x');
    expect(placementOf(36).stem).toBe('down');
    expect(placementOf(49).stem).toBe('up');
  });

  it('gives an unnamed key the middle line', () => {
    expect(placementOf(99)).toEqual({ line: 4, head: 'normal', stem: 'up' });
  });

  it('finds the drum written at a position, telling shared positions apart by notehead', () => {
    expect(keyAt(5, [38, 37])).toBe(38);
    expect(keyAt(5, [37, 38], 'x')).toBe(37);
    expect(keyAt(5, [38, 37], 'x')).toBe(37);
    expect(keyAt(3, [38, 42])).toBeNull();
  });

  it('lists every drum on a line, plain heads first', () => {
    // Closed and open hi-hat share a line; a snare and a side stick share another.
    expect(keysAt(9, [42, 46, 38])).toEqual([42, 46]);
    expect(keysAt(5, [37, 38])).toEqual([38, 37]);
    expect(keysAt(3, [38, 42])).toEqual([]);
  });
});
