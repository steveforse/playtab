import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../ui/icons';
import { commandIcon, commandTitle, type EditorCommands } from './commands';
import { ContextMenu, type MenuEntry } from './ContextMenu';
import { NOTATION_MENUS } from './notationEntries';
import { DURATION_COMMANDS } from './sidebar/RhythmTools';

// Commands that belong to another control: fret entry's stepper and Apply,
// and moving a note to another string.
export const RIBBON_EXEMPT: readonly string[] = ['apply-fret', 'fret-lower', 'fret-higher'];

type RibbonItem = { command: string; name?: string } | { menu: string; entries: readonly MenuEntry[] };

// The ribbon keeps note entry one click away and gathers the less frequent
// commands into labelled menus, so it fits one row at 1080 px. It holds every
// editor command (see RIBBON_EXEMPT); the context menu offers additional
// selection-specific actions.
export const RIBBON_GROUPS: ReadonlyArray<{ label: string; items: readonly RibbonItem[] }> = [
  { label: 'Duration', items: [...DURATION_COMMANDS.map(command => ({ command })), { command: 'dotted' }, { command: 'triplet' },
    { command: 'make-rest', name: 'Replace chord with rest' }] },
  { label: 'Menus', items: [
    { menu: 'Note', entries: ['edit-fret', 'confirm-fret', 'insert-beat', 'make-rest', 'remove-note', '-', 'split-rest', 'tuplet-2', 'tuplet-4', 'tuplet-5', 'tuplet-6', 'tuplet-7', 'tuplet-9', 'remove-triplet', 'set-tempo'] },
    { menu: 'Techniques', entries: ['tie', 'hammer-on', 'pull-off', 'slide', '-', 'bend', 'grace', '-', 'remove-tie', 'remove-grace'] },
    { menu: 'Notation', entries: NOTATION_MENUS },
    { menu: 'Measure', entries: ['select-measure', 'insert-measure-before', 'insert-measure-after', 'duplicate-measure', 'delete-measure', '-', 'time-signature', 'feel', 'repeat', 'pickup', 'second-voice'] },
    { menu: 'Text', entries: ['chord', 'section', 'words', 'lyric', '-', 'lyrics-chords'] },
    { menu: 'Selection', entries: ['select-measure', 'range-start', 'range-end', 'clear-passage', '-', 'copy-passage', 'cut-passage', 'paste-passage', 'clear-range', '-', 'play-from-here', 'play-selection'] },
    { menu: 'Score', entries: ['score-settings', 'parts', 'lyrics-chords', 'piano-keyboard', 'fingerboard', '-', 'keyboard-help'] },
  ] },
  // Short names keep the clipboard buttons readable in the compact ribbon.
  { label: 'Clipboard', items: [{ command: 'copy-passage', name: 'Copy' }, { command: 'cut-passage', name: 'Cut' }, { command: 'paste-passage', name: 'Paste' }] },
  { label: 'History', items: [{ command: 'undo' }, { command: 'redo' }] },
];

// Editing ribbon above the score. It uses the shared command table and
// follows the ARIA toolbar pattern:
// one Tab stop, arrow keys move between controls.
// Every command id the ribbon offers, as a button or in a menu.
export function ribbonCommandIds(): Set<string> {
  const ids = new Set<string>();
  const add = (entries: readonly MenuEntry[]) => entries.forEach(entry => {
    if (entry === '-') return;
    if (typeof entry === 'string') ids.add(entry); else add(entry.items);
  });
  RIBBON_GROUPS.forEach(group => group.items.forEach(item => { if ('command' in item) ids.add(item.command); else add(item.entries); }));
  return ids;
}

export function EditorToolbar({ commands, fret, compact = false, fileMenuOpen = false, onOpenMenu }: {
  commands: EditorCommands; fret?: { value: string; typing: boolean }; compact?: boolean; fileMenuOpen?: boolean; onOpenMenu?: () => void;
}) {
  // The contextual edit workspace puts notation and technique actions in the
  // left palette. Keep the full inventory available for other toolbar users.
  const groups = compact ? RIBBON_GROUPS.filter(group => group.label !== 'Duration').map(group => group.label === 'Menus'
    ? { ...group, items: group.items.filter(item => 'menu' in item && !['Techniques', 'Notation'].includes(item.menu)) }
    : group) : RIBBON_GROUPS;
  const ref = useRef<HTMLDivElement>(null);
  const active = useRef<string | null>(null);
  const closed = useRef({ label: '', at: 0 });
  const [menu, setMenu] = useState<{ label: string; entries: readonly MenuEntry[]; x: number; y: number; trigger: HTMLElement } | null>(null);
  useLayoutEffect(() => { if (fileMenuOpen) setMenu(null); }, [fileMenuOpen]);
  // Keyboard events only run while the toolbar element and its ref are mounted.
  const buttons = () => Array.from(ref.current!.querySelectorAll<HTMLButtonElement>(':scope > .editor-toolbar-group button:not(:disabled)'));
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = buttons();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    const next = event.key === 'ArrowRight' ? (index + 1) % list.length : event.key === 'ArrowLeft' ? (index - 1 + list.length) % list.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    list[next].focus();
  };
  const keys = groups.flatMap(group => group.items.map(item => 'command' in item ? item.command : `menu:${item.menu}`));
  const enabled = keys.filter(key => key.startsWith('menu:') || (commands[key] && !commands[key].disabled && !commands[key].hidden));
  const stop = active.current && enabled.includes(active.current) ? active.current : enabled[0];
  const openMenu = (label: string, entries: readonly MenuEntry[], trigger: HTMLElement) => {
    onOpenMenu?.();
    // A press on the open menu's own button closes it (the outside press has
    // already done so) instead of reopening it.
    if (menu?.label === label || (closed.current.label === label && Date.now() - closed.current.at < 300)) { setMenu(null); return; }
    const box = trigger.getBoundingClientRect();
    setMenu({ label, entries, x: box.left, y: box.bottom + 4, trigger });
  };
  return <div ref={ref} role="toolbar" aria-label="Editing toolbar" className="editor-toolbar" onKeyDown={onKeyDown}>
    {fret && <div className="editor-toolbar-group ribbon-fret" title="Type 0–9 on a selected string; Enter applies">
      <span aria-hidden="true">Fret</span>
      <output aria-label="Fret entry" className={fret.typing ? 'ribbon-fret-value typing' : 'ribbon-fret-value'}>{fret.value}</output>
    </div>}
    {groups.map(group => <div key={group.label} role="group" aria-label={group.label} className="editor-toolbar-group">
      {group.items.map(item => {
        if ('menu' in item) {
          const key = `menu:${item.menu}`;
          return <button key={key} type="button" className="editor-toolbar-menu" aria-haspopup="menu" aria-expanded={menu?.label === item.menu}
            tabIndex={key === stop ? 0 : -1} onFocus={() => { active.current = key; }}
            onClick={event => openMenu(item.menu, item.entries, event.currentTarget)}
            onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); openMenu(item.menu, item.entries, event.currentTarget); } }}>
            {item.menu}<Icon name="chevron" size={12} />
          </button>;
        }
        const id = item.command;
        const command = commands[id];
        if (!command || command.hidden) return null;
        const icon = commandIcon(id, command);
        const disabled = Boolean(command.disabled);
        const name = item.name ?? command.ariaLabel ?? command.label;
        return <button key={id} type="button" className="editor-toolbar-button" aria-label={name}
          title={commandTitle({ ...command, iconOnly: true, disabled })!}
          aria-pressed={command.pressed} disabled={disabled}
          tabIndex={id === stop ? 0 : -1} onFocus={() => { active.current = id; }} onClick={event => command.run(event.currentTarget)}>
          {/* Every fixed ribbon button has an icon (checked with its command inventory). */}
          <Icon name={icon!} />
        </button>;
      })}
    </div>)}
    <ContextMenu at={menu && { x: menu.x, y: menu.y }} entries={menu?.entries ?? []} commands={commands} label={menu?.label ?? ''}
      onClose={ran => {
        // ContextMenu only dispatches actions while this menu is open.
        const trigger = menu!.trigger;
        if (!ran) closed.current = { label: menu!.label, at: Date.now() };
        setMenu(null);
        if (!ran) trigger.focus();
      }} />
  </div>;
}
