import { describe, expect, it } from 'vitest';
import { pitchNoteMidi } from '../../../app/frontend/editor/audition';

describe('sounding a piano key', () => {
  it('plays one note of the pitch on the channel, then releases it after a quarter', () => {
    const file = pitchNoteMidi(62, 3);
    const [on, off] = file.events;
    expect(file.events).toHaveLength(2);
    expect(on.tick).toBe(0);
    expect(off.tick).toBe(file.division);
    for (const event of [on, off]) {
      const note = event as unknown as { channel: number; noteKey: number };
      expect(note.channel).toBe(3);
      expect(note.noteKey).toBe(62);
    }
  });
});
