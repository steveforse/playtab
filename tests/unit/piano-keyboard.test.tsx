// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PianoKeyboard } from '../../app/frontend/editor/PianoKeyboard';

describe('piano keyboard', () => {
  afterEach(cleanup);
  // An octave from middle C: seven white keys and five black ones.
  const octave = Array.from({ length: 13 }, (_, index) => 60 + index);

  it('draws a key for each pitch, disables the ones the instrument cannot sound, and enters the pitch pressed', () => {
    const onPress = vi.fn();
    const { container } = render(<PianoKeyboard pitches={octave} playable={pitch => pitch !== 62 && pitch !== 61} onPress={onPress} />);
    expect(container.querySelectorAll('.piano-key-white')).toHaveLength(8);
    expect(container.querySelectorAll('.piano-key-black')).toHaveLength(5);
    // The scroll opens centred on middle C.
    expect(container.querySelector('[data-pitch="60"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enter C4' }));
    expect(onPress).toHaveBeenLastCalledWith(60);
    // A key the instrument cannot sound is disabled and says so; a black key is disabled the same way.
    const white = container.querySelector<HTMLButtonElement>('[data-pitch="62"]')!;
    expect(white.disabled).toBe(true);
    expect(white.title).toContain("outside this instrument's range");
    const black = container.querySelector<HTMLButtonElement>('[data-pitch="61"]')!;
    expect(black.disabled).toBe(true);
    fireEvent.click(container.querySelector('[data-pitch="63"]')!);
    expect(onPress).toHaveBeenLastCalledWith(63);
  });
});
