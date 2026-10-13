// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
vi.mock('playtab:soundfonts', () => ({ default: [] }));
import { availableSoundFonts, defaultPlayerPreferences } from '../../app/frontend/Player';

describe('player without optional soundfont banks', () => {
  it('keeps the bundled General MIDI bank available and selects it by default', () => {
    expect(availableSoundFonts).toEqual([expect.objectContaining({ id: 'musescore-general-lite', filename: 'musescore-general-lite.sf3' })]);
    expect(defaultPlayerPreferences().soundFontId).toBe('musescore-general-lite');
  });
});
