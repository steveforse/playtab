// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RemovalDialog, SaveCopyDialog, LeaveDialog, DiscardDialog, ConflictDialog } from '../../app/frontend/editor/dialogs/SessionDialogs';
import { DeleteMeasureDialog, DuplicateMeasureDialog, RepeatRemovalDialog } from '../../app/frontend/editor/dialogs/ConfirmMeasureDialogs';
import { KeyboardHelpDialog } from '../../app/frontend/editor/dialogs/KeyboardHelpDialog';
import { NewScoreDialog } from '../../app/frontend/editor/dialogs/NewScoreDialog';
import { InsertBeatDialog } from '../../app/frontend/editor/dialogs/InsertBeatDialog';
import { AddPartDialog, RemovePartDialog } from '../../app/frontend/editor/dialogs/AddPartDialog';

// Escape asks a modal dialog to cancel; each dialog turns that into its own close or keep action
// instead of letting the browser close it, so nothing is lost without the dialog's own buttons.
describe('dialogs handle the browser cancel request themselves', () => {
  beforeAll(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
  });
  afterEach(cleanup);

  const cancel = (container: HTMLElement) => {
    const dialog = container.querySelector('dialog')!;
    const event = new Event('cancel', { cancelable: true, bubbles: false });
    dialog.dispatchEvent(event);
    return event;
  };
  const noop = () => undefined;

  it.each([
    ['removal', (close: () => void) => <RemovalDialog pending={{ mode: 'note', dependencies: [] }} onConfirm={noop} onClose={close} />],
    ['save copy', (close: () => void) => <SaveCopyDialog open initialTitle="Tune" saving={false} onSave={noop} onClose={close} />],
    ['leave', (close: () => void) => <LeaveDialog open error="" saving={false} onCancel={close} onDiscard={noop} onSaveAndContinue={noop} />],
    ['discard', (close: () => void) => <DiscardDialog open onCancel={close} onDiscard={noop} />],
    ['conflict', (close: () => void) => <ConflictDialog open onKeep={close} onSaveCopy={noop} onReload={noop} />],
    ['delete measure', (close: () => void) => <DeleteMeasureDialog pending={{ measureIndex: 1, noteCount: 2, restCount: 0, labelCount: 0 }} onConfirm={noop} onClose={close} />],
    ['keyboard help', (close: () => void) => <KeyboardHelpDialog open onClose={close} />],
    ['new score', (close: () => void) => <NewScoreDialog open onCreate={() => null} onClose={close} />],
    ['insert beat', (close: () => void) => <InsertBeatDialog open initialString={1} error="" onInsert={noop} onClose={close} />],
    ['add part', (close: () => void) => <AddPartDialog open partNames={['Banjo']} onAdd={() => null} onClose={close} />],
    ['remove part', (close: () => void) => <RemovePartDialog pending={{ name: 'Guitar', notes: 3, edited: false }} onConfirm={noop} onClose={close} />],
  ])('%s: Escape closes it through its own handler', (_name, dialog) => {
    const close = vi.fn();
    const { container } = render(dialog(close));
    const event = cancel(container);
    expect(event.defaultPrevented).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('duplicate measure and repeat removal close the same way', () => {
    const close = vi.fn();
    const duplicate = render(<DuplicateMeasureDialog pending={{ measureIndex: 0, noteCount: 1, restCount: 0, excluded: [] }} onConfirm={noop} onClose={close} />);
    expect(cancel(duplicate.container).defaultPrevented).toBe(true);
    cleanup();
    const removal = render(<RepeatRemovalDialog removal={{ region: { start: 0, end: 1 }, endings: null }} error="" onConfirm={noop} onClose={close} />);
    expect(cancel(removal.container).defaultPrevented).toBe(true);
    expect(close).toHaveBeenCalledTimes(2);
  });
});
