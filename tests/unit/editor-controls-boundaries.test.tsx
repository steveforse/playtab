// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TuningPicker } from '../../app/frontend/editor/TuningPicker';
import { PianoKeyboard } from '../../app/frontend/editor/PianoKeyboard';
import { SelectionInspector } from '../../app/frontend/editor/sidebar/SelectionInspector';
import { TechniqueTools } from '../../app/frontend/editor/sidebar/TechniqueTools';
import type { ScoreSelection } from '../../app/frontend/Player';
import type { EditorCommands } from '../../app/frontend/editor/commands';

afterEach(cleanup);
const selection: ScoreSelection = { track: 1, staff: 1, measure: 1, beat: 1, voice: 1, string: 2, fret: null,
  kind: 'rest', noteId: null, graceIndex: null, graceGroupId: null };
const commands = new Proxy({}, { get: () => ({ label: 'Command', hidden: true, run: vi.fn() }) }) as EditorCommands;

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

it('can navigate to the notation staff and shows why an imported selection cannot be mapped', () => {
  const onNavigate = vi.fn();
  render(<SelectionInspector selection={{ ...selection, mappingReason: 'The imported note could not be matched.' }} details={null}
    measureCount={1} beatCount={1} onNavigate={onNavigate} fretDraft="" onFretDraft={vi.fn()} onMoveTo={vi.fn()}
    moveMode="fret" onMoveMode={vi.fn()} commands={commands} strings={3} />);
  expect(screen.getByText('The imported note could not be matched.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Selection string'), { target: { value: '' } });
  expect(onNavigate).toHaveBeenCalledWith({ string: null });
});

it('leaves a drum rest unchanged when the placeholder is selected', () => {
  const onDrum = vi.fn();
  render(<SelectionInspector selection={selection} details={{ offset: 'Offset 0', pitch: null, grace: null,
    drums: true, tuning: [42, 38, 36], pitchValue: null }} measureCount={1} beatCount={1} onNavigate={vi.fn()}
    fretDraft="" onFretDraft={vi.fn()} onMoveTo={vi.fn()} moveMode="fret" onMoveMode={vi.fn()} commands={commands} strings={3} onDrum={onDrum} />);
  const drum = screen.getByLabelText<HTMLSelectElement>('Drum');
  expect(drum.value).toBe('');
  fireEvent.change(drum, { target: { value: '' } });
  expect(onDrum).not.toHaveBeenCalled();
});

it('does not write an unchanged hand annotation again', () => {
  const onHand = vi.fn();
  render(<TechniqueTools selection={selection} techniques={{ picking: 'T', fretting: 'none', bend: null }} onHand={onHand}
    transitions={[]} onRemoveTransition={vi.fn()} pendingTransition={null} onCompleteTransition={vi.fn()} onCancelTransition={vi.fn()} commands={commands} />);
  fireEvent.click(screen.getByRole('button', { name: 'Picking hand: T' }));
  expect(onHand).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Picking hand: I' }));
  expect(onHand).toHaveBeenCalledWith('picking', 'I');
});
