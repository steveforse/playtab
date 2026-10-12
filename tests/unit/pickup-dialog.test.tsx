// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { changeMusicXmlMeasureLength, insertMusicXmlMeasure } from '../../app/frontend/music/musicxml-editor';
import { PickupDialog } from '../../app/frontend/editor/dialogs/PickupDialog';

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
afterEach(cleanup);

// Decision 60: any measure can be shortened, and its full time signature restores it.
const pickup = fs.readFileSync('tests/fixtures/editor-pickup.musicxml', 'utf8');
const threeMeasures = () => {
  const score = readMusicXml(pickup, 'pickup.musicxml').score;
  return insertMusicXmlMeasure(pickup, score, 1, 'before');
};
const secondMeasure = (source: string) => new DOMParser().parseFromString(source, 'application/xml').querySelectorAll('part > measure')[1];
const open = (source: string, measure: number, onApply = vi.fn((_source: string) => null)) => {
  const base = readMusicXml(source, 'pickup.musicxml');
  render(<PickupDialog target={{ base, measure }} onApply={onApply} onClose={() => undefined} />);
  return { dialog: screen.getByRole('dialog', { name: measure === 1 ? 'Pickup' : 'Measure length' }), onApply };
};
const setLength = (dialog: HTMLElement, numerator: number, denominator: number) => {
  fireEvent.change(within(dialog).getByLabelText('Numerator'), { target: { value: String(numerator) } });
  fireEvent.change(within(dialog).getByLabelText('Denominator'), { target: { value: String(denominator) } });
};

describe('the measure length dialog', () => {
  it('shortens a later measure and restores it with its full time signature', () => {
    const three = threeMeasures();
    const shortened = changeMusicXmlMeasureLength(three, readMusicXml(three, 'pickup.musicxml').score, 1, 1, 2);
    expect(secondMeasure(shortened).getAttribute('implicit')).toBe('yes');
    const { dialog, onApply } = open(shortened, 2);
    expect(within(dialog).getByRole('heading', { name: 'Measure 2 length' })).toBeTruthy();
    setLength(dialog, 4, 4);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(secondMeasure(onApply.mock.calls[0][0]).getAttribute('implicit')).toBeNull();
  });

  it('says a full-length measure is already full when its full length is entered', () => {
    const { dialog, onApply } = open(threeMeasures(), 2);
    setLength(dialog, 4, 4);
    expect(within(dialog).getByRole('alert').textContent).toContain('already full length');
    expect((within(dialog).getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(true);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('renders nothing inside while closed', () => {
    render(<PickupDialog target={null} onApply={() => null} onClose={() => undefined} />);
    expect(document.querySelector('dialog')!.childElementCount).toBe(0);
  });
});
