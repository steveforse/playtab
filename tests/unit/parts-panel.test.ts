import { describe, expect, it } from 'vitest';
import { partInstrument } from '../../app/frontend/PartsPanel';
import { GENERAL_MIDI_SOUNDS } from '../../app/frontend/music/general-midi';

describe('part instruments', () => {
  it('uses MIDI sound icons before falling back to known part names', () => {
    expect(partInstrument({ name: 'Banjo open G' }, 1)).toBe('instrument-banjo');
    expect(partInstrument({ name: 'Mandolin' }, 1)).toBe('instrument-mandolin');
    expect(partInstrument({ name: 'Fiddle' }, 1)).toBe('instrument-fiddle');
    expect(partInstrument({ name: 'Upright Bass' }, 1)).toBe('instrument-bass');
    expect(partInstrument({ name: 'Dobro' }, 1)).toBe('instrument-dobro');
    expect(partInstrument({ name: 'Rhythm', playbackInfo: { primaryChannel: 9 } } as never, 2)).toBe('instrument-drums');
    expect(partInstrument({ name: 'Part 2', playbackInfo: { program: 33 } } as never, 1)).toBe('instrument-bass');
    expect(partInstrument({ name: 'Part 3', playbackInfo: { program: 40 } } as never, 2)).toBe('instrument-fiddle');
    expect(partInstrument({ name: 'Banjo', playbackInfo: { program: 25 } } as never, 3)).toBe('instrument-steel-guitar');
    expect(partInstrument({ name: 'Guitar', playbackInfo: { program: 105 } } as never, 3)).toBe('instrument-banjo');
    expect(partInstrument({ name: 'Harmonica', playbackInfo: { program: 22 } } as never, 1)).toBe('instrument-harmonica');
    expect(partInstrument({ name: 'Harmonica', staves: [{ tuning: [62, 59, 55, 50, 67] }] } as never, 1)).toBe('instrument-harmonica');
    expect(partInstrument({ name: '' }, 0)).toBe('instrument-banjo');
    expect(partInstrument(undefined, 1)).toBe('instrument-other');
  });

  it('assigns an icon to every General MIDI sound and distinguishes app instruments with shared programs', () => {
    for (let program = 0; program < GENERAL_MIDI_SOUNDS.length; program++) {
      expect(partInstrument({ name: 'Part', playbackInfo: { program } } as never, 1), GENERAL_MIDI_SOUNDS[program]).not.toBe('instrument-other');
    }
    expect(partInstrument({ name: 'Mandolin', playbackInfo: { program: 25 } } as never, 1)).toBe('instrument-mandolin');
    expect(partInstrument({ name: 'Dobro', playbackInfo: { program: 25 } } as never, 1)).toBe('instrument-dobro');
  });
});
