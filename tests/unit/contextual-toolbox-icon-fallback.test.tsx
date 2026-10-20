// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextualToolbox } from '../../app/frontend/editor/ContextualToolbox';
import type { EditorCommands } from '../../app/frontend/editor/commands';

// A command with no icon, alias or notation glyph still gets a button,
// marked with the generic notation icon.
vi.mock('../../app/frontend/editor/commands', async importOriginal => ({
  ...await importOriginal<typeof import('../../app/frontend/editor/commands')>(),
  commandIcon: () => undefined,
}));

afterEach(cleanup);

describe('ContextualToolbox without a dedicated symbol', () => {
  it('falls back to the notation icon for every command', () => {
    const commands = new Proxy({}, { get: (_, id) => ({ label: String(id), run: vi.fn() }) }) as EditorCommands;
    render(<ContextualToolbox surface="notation" commands={commands} instrument={{ kind: 'piano', hasTabStaff: true }} />);
    const button = screen.getByRole('button', { name: 'chord' });
    expect(button.querySelector('.contextual-toolbox-glyph-content')).toBeTruthy();
  });
});
