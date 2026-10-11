import { useEffect, useRef } from 'react';
import { bindingOf } from './keymap';

export type ShortcutHandlers = {
  save: () => void;
  history: (direction: 'undo' | 'redo') => void;
  // Returns whether the clipboard shortcut was handled; unhandled keys keep
  // the browser's own copy, cut and paste.
  clipboard: (key: 'c' | 'x' | 'v') => boolean;
};

// Workspace keyboard shortcuts. Ctrl/Cmd+S always saves instead of opening
// the browser's save-page dialog; in edit mode Ctrl/Cmd+Z/Y and C/X/V act on
// the score unless focus is in a text field (or, for the clipboard, a dialog).
export function useEditorShortcuts(editMode: boolean, handlers: ShortcutHandlers) {
  const current = useRef(handlers);
  current.current = handlers;
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (bindingOf(event)?.id !== 'save') return;
      event.preventDefault();
      current.current.save();
    };
    document.addEventListener('keydown', keydown, true);
    return () => document.removeEventListener('keydown', keydown, true);
  }, []);
  useEffect(() => {
    if (!editMode) return;
    const keydown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const binding = bindingOf(event);
      if (!binding) return;
      if (binding.id === 'clipboard') {
        if (target instanceof HTMLElement && target.closest('dialog')) return;
        if (current.current.clipboard(event.key.toLowerCase() as 'c' | 'x' | 'v')) event.preventDefault();
        return;
      }
      if (binding.id !== 'undo' && binding.id !== 'redo') return;
      event.preventDefault();
      current.current.history(binding.id === 'redo' ? 'redo' : 'undo');
    };
    document.addEventListener('keydown', keydown, true);
    return () => document.removeEventListener('keydown', keydown, true);
  }, [editMode]);
}
