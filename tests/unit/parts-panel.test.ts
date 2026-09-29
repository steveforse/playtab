import { describe, expect, it } from 'vitest';
import { partInstrument } from '../../app/frontend/PartsPanel';

describe('part instruments', () => {
  it('names the instrument from the part name, then its General MIDI program', () => {
    expect(partInstrument({ name: 'Banjo open G' }, 1)).toBe('instrument-banjo');
    expect(partInstrument({ name: 'Mandolin' }, 1)).toBe('instrument-mandolin');
    expect(partInstrument({ name: 'Fiddle' }, 1)).toBe('instrument-fiddle');
    expect(partInstrument({ name: 'Upright Bass' }, 1)).toBe('instrument-bass');
    expect(partInstrument({ name: 'Dobro' }, 1)).toBe('instrument-guitar');
    expect(partInstrument({ name: 'Rhythm', playbackInfo: { primaryChannel: 9 } } as never, 2)).toBe('instrument-drums');
    expect(partInstrument({ name: 'Part 2', playbackInfo: { program: 33 } } as never, 1)).toBe('instrument-bass');
    expect(partInstrument({ name: 'Part 3', playbackInfo: { program: 40 } } as never, 2)).toBe('instrument-fiddle');
    expect(partInstrument({ name: 'Part 4', playbackInfo: { program: 25 } } as never, 3)).toBe('instrument-guitar');
    expect(partInstrument({ name: 'Harmonica', playbackInfo: { program: 22 } } as never, 1)).toBe('instrument-other');
    expect(partInstrument({ name: 'Harmonica', staves: [{ tuning: [62, 59, 55, 50, 67] }] } as never, 1)).toBe('instrument-other');
    expect(partInstrument({ name: '' }, 0)).toBe('instrument-banjo');
    expect(partInstrument(undefined, 1)).toBe('instrument-other');
  });
});
