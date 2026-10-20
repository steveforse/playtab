// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TuningPicker } from '../../app/frontend/editor/TuningPicker';
import { PianoKeyboard } from '../../app/frontend/editor/PianoKeyboard';

afterEach(cleanup);

it('preserves an unfamiliar imported drum and ignores the Custom preset placeholder', () => {
  const onChange = vi.fn();
  const { rerender } = render(<TuningPicker tuning={[42, 33, 36]} drums onChange={onChange} />);
  const drum = screen.getByLabelText<HTMLSelectElement>('Lane 2 drum');
  expect(drum.value).toBe('33');
  expect(drum.selectedOptions[0].textContent).toBe('Drum 33');
  rerender(<TuningPicker tuning={[62, 59, 55, 50, 66]} capo={0} onChange={onChange} />);
  const preset = screen.getByLabelText<HTMLSelectElement>('Tuning preset');
  expect(preset.value).toBe('');
  fireEvent.change(preset, { target: { value: '' } });
  expect(onChange).not.toHaveBeenCalled();
});
it('renders and plays a keyboard range that does not include middle C', () => {
  const onPress = vi.fn();
  const { container } = render(<PianoKeyboard pitches={[72, 73, 74]} playable={() => true} onPress={onPress} />);
  expect(container.querySelector('[data-pitch="60"]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Enter C5' }));
  expect(onPress).toHaveBeenCalledWith(72);
});

