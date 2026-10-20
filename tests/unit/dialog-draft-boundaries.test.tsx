// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { BendDialog } from '../../app/frontend/editor/dialogs/BendDialog';
import { FretDialog } from '../../app/frontend/editor/dialogs/FretDialog';
import { MeasureRepeatChoiceDialog } from '../../app/frontend/editor/dialogs/MeasureRepeatChoiceDialog';
import { RemovalDialog } from '../../app/frontend/editor/dialogs/SessionDialogs';
import { LyricDialog } from '../../app/frontend/editor/dialogs/LyricDialog';
import { TempoDialog } from '../../app/frontend/editor/dialogs/TempoDialog';
import { AnchorDialog } from '../../app/frontend/editor/dialogs/AnchorDialog';
import { CutDialog } from '../../app/frontend/editor/dialogs/CutDialog';
import { PasteDialog } from '../../app/frontend/editor/dialogs/PasteDialog';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { copyMusicXmlMeasures } from '../../app/frontend/music/musicxml-editor';
import fs from 'node:fs';

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
});
afterEach(cleanup);
const position = { measure: 1, beat: 1, string: 3 };

it('loads an existing bend into its draft and applies or removes that curve', () => {
  const onApply = vi.fn();
  render(<BendDialog target={{ selection: position, existing: { amount: 3, shape: 'release' } }} onApply={onApply} onClose={vi.fn()} />);
  expect(screen.getByLabelText<HTMLSelectElement>('Amount').value).toBe('3');
  expect(screen.getByLabelText<HTMLSelectElement>('Shape').value).toBe('release');
  fireEvent.click(screen.getByRole('button', { name: 'Apply bend' }));
  expect(onApply).toHaveBeenLastCalledWith({ amount: 3, shape: 'release' });
  fireEvent.click(screen.getByRole('button', { name: 'Remove bend' }));
  expect(onApply).toHaveBeenLastCalledWith(null);
});

it('offers and applies a quarter-tone bend', () => {
  const onApply = vi.fn();
  render(<BendDialog target={{ selection: position, existing: 'none' }} onApply={onApply} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText<HTMLSelectElement>('Amount'), { target: { value: '0.5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply bend' }));
  expect(onApply).toHaveBeenCalledWith({ amount: 0.5, shape: 'bend' });
});

it('starts an empty lyric on verse one without offering removal', () => {
  const onApply = vi.fn();
  render(<LyricDialog target={{ selection: position, lyrics: [] }} onApply={onApply} onClose={vi.fn()} />);
  expect(screen.getByLabelText<HTMLSelectElement>('Verse').value).toBe('1');
  expect(screen.getByLabelText<HTMLInputElement>('Lyric text').value).toBe('');
  expect(screen.queryByRole('button', { name: 'Remove lyric' })).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Apply lyric' }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Lyric text'), { target: { value: 'Sing' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply lyric' }));
  expect(onApply).toHaveBeenCalledWith(1, { text: 'Sing', syllabic: 'single', placement: 'above' });
});

it('loads a persisted lyric placement into its draft', () => {
  render(<LyricDialog target={{ selection: position, lyrics: [{ verse: 1, text: 'Join', syllabic: 'middle', placement: 'below' }] }} onApply={() => null} onClose={vi.fn()} />);
  expect(screen.getByLabelText<HTMLSelectElement>('Lyric placement').value).toBe('below');
  expect(screen.getByLabelText<HTMLSelectElement>('Syllabic').value).toBe('middle');
});

it('loads and changes an annotation placement', () => {
  const onApply = vi.fn(() => null);
  render(<AnchorDialog target={{ kind: 'words', selection: position, items: [{ text: 'Solo', placement: 'above' }] }} onApply={onApply} onClose={vi.fn()} />);
  expect(screen.getByLabelText<HTMLSelectElement>('Annotation placement').value).toBe('above');
  fireEvent.change(screen.getByLabelText('Annotation placement'), { target: { value: 'below' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply annotation' }));
  expect(onApply).toHaveBeenCalledWith(0, 'Solo', 'below');
});

it('directs an opening tempo edit to score settings', () => {
  render(<TempoDialog target={{ selection: position, info: { local: null, inherited: 120, opening: true, duration: 0 } }} onApply={() => null} onClose={vi.fn()} />);
  expect(screen.getByText('The first beat uses the opening tempo (120 BPM). Change it in Score settings.')).toBeTruthy();
});

it('focuses new section text and requires a value before applying', () => {
  const onApply = vi.fn(() => null);
  render(<AnchorDialog target={{ kind: 'section', selection: position, items: [] }} onApply={onApply} onClose={vi.fn()} />);
  const input = screen.getByLabelText<HTMLInputElement>('Text');
  expect(document.activeElement).toBe(input);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Apply section' }).disabled).toBe(true);
  fireEvent.change(input, { target: { value: 'Chorus' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply section' }));
  expect(onApply).toHaveBeenCalledWith('new', 'Chorus');
});

it('describes a multi-measure cut before confirming it', () => {
  const onConfirm = vi.fn();
  render(<CutDialog target={{ first: 1, last: 2, cut: { notes: 2, lyrics: 0, labels: 0, spans: [] } }} onConfirm={onConfirm} onClose={vi.fn()} />);
  expect(screen.getByRole('heading').textContent).toBe('Cut measures 1–2?');
  fireEvent.click(screen.getByRole('button', { name: 'Cut', exact: true }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

it('describes plural copied measures and requires a matching range for replacement', () => {
  const source = fs.readFileSync('tests/fixtures/editor-guitar-mandolin.musicxml', 'utf8');
  const base = readMusicXml(source, 'band.musicxml');
  const clipboard = copyMusicXmlMeasures(source, base.score, 0, 1);
  const onApply = vi.fn(() => null);
  render(<PasteDialog target={{ base, measure: 1, replaceFrom: null, replaceCount: 0 }} clipboard={clipboard} onApply={onApply} onClose={vi.fn()} />);
  const dialog = screen.getByRole('dialog', { name: 'Paste passage' });
  expect(dialog.textContent).toContain('Source: 2 measures from');
  expect(dialog.textContent).toContain('The score will grow by 2 measures.');
  expect(dialog.textContent).toContain('To replace, select 2 whole measures as the passage first.');
  expect(within(dialog).getByLabelText<HTMLInputElement>('Replace selected measures').disabled).toBe(true);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Paste', exact: true }));
  expect(onApply).toHaveBeenCalledWith(expect.any(String), false);
});

it('places a lyric above or below the tab from its draft', () => {
  const onApply = vi.fn(() => null);
  render(<LyricDialog target={{ selection: position, lyrics: [] }} onApply={onApply} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Lyric placement'), { target: { value: 'below' } });
  fireEvent.change(screen.getByLabelText('Lyric text'), { target: { value: 'Sing' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply lyric' }));
  expect(onApply).toHaveBeenCalledWith(1, { text: 'Sing', syllabic: 'single', placement: 'below' });
});

it('offers the repeat placements that the range and first measure allow', () => {
  const onApply = vi.fn(() => null);
  const onClose = vi.fn();
  render(<MeasureRepeatChoiceDialog target={{ measure: 3, range: { start: 2, end: 4 } }} onApply={onApply} onClose={onClose} />);
  const choice = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name: new RegExp(name) });
  expect(choice('Insert repeats in the selected range').checked).toBe(true);
  fireEvent.click(choice('Insert a repeat measure after'));
  expect(choice('Insert a repeat measure after').checked).toBe(true);
  fireEvent.click(choice('Show this measure as a repeat'));
  expect(onApply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Add repeat' }));
  expect(onApply).toHaveBeenLastCalledWith('replace');
  fireEvent.click(choice('Insert repeats in the selected range'));
  expect(choice('Insert repeats in the selected range').checked).toBe(true);
  const dialog = document.querySelector('dialog')!;
  const cancel = new Event('cancel', { cancelable: true });
  dialog.dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('shows the reason an apply was refused, and clears it when the choice changes', () => {
  const onApply = vi.fn(() => 'Measure 3 already has a repeat.');
  render(<MeasureRepeatChoiceDialog target={{ measure: 3, range: null }} onApply={onApply} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add repeat' }));
  expect(screen.getByRole('alert').textContent).toBe('Measure 3 already has a repeat.');
  fireEvent.click(screen.getByRole('radio', { name: /Show this measure as a repeat/ }));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('explains a first-measure repeat and disables it there', () => {
  render(<MeasureRepeatChoiceDialog target={{ measure: 1, range: null }} onApply={() => null} onClose={vi.fn()} />);
  expect(screen.getByText('The first measure has nothing before it to repeat.')).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>('radio', { name: /Show this measure as a repeat/ }).disabled).toBe(true);
});

it('closes the fret dialog on Escape and applies on Enter', () => {
  const onClose = vi.fn();
  const onApply = vi.fn();
  const { container } = render(<FretDialog open value="7" error="" onChange={vi.fn()} onApply={onApply} onClose={onClose} />);
  const cancel = new Event('cancel', { cancelable: true });
  container.querySelector('dialog')!.dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(screen.getByLabelText('Fret'), { key: 'Enter' });
  expect(onApply).toHaveBeenCalledTimes(1);
});

it('names a removal by its mode when no action label is given', () => {
  const onConfirm = vi.fn();
  const { unmount } = render(<RemovalDialog pending={{ mode: 'rest', dependencies: ['Tie to bar 3'] }} onConfirm={onConfirm} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Make rest' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  unmount();
  render(<RemovalDialog pending={{ mode: 'grace', dependencies: [] }} onConfirm={onConfirm} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove grace' }));
  expect(onConfirm).toHaveBeenCalledTimes(2);
});
