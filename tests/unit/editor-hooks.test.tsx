// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEditorShortcuts } from '../../app/frontend/editor/useEditorShortcuts';

afterEach(cleanup);

describe('editor shortcut target boundaries', () => {
  it('handles document-level history events without assuming an element target', () => {
    const history = vi.fn();
    const copy = vi.fn(() => true);
    function Workspace() {
      useEditorShortcuts(true, { save: vi.fn(), history, clipboard: copy });
      return <main><dialog open><button>Dialog action</button></dialog></main>;
    }
    const { unmount, getByRole } = render(<Workspace />);
    const inDialog = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true });
    getByRole('button', { name: 'Dialog action' }).dispatchEvent(inDialog);
    expect(inDialog.defaultPrevented).toBe(false);
    expect(copy).not.toHaveBeenCalled();
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(history).toHaveBeenCalledWith('undo');
    const clipboard = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, cancelable: true });
    document.dispatchEvent(clipboard);
    expect(clipboard.defaultPrevented).toBe(true);
    unmount();
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
    expect(history).toHaveBeenCalledTimes(1);
  });
});
