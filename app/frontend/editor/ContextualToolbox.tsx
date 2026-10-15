import { useMemo, useState, type KeyboardEvent } from 'react';
import type { EditorCommand, EditorCommands } from './commands';
import { CommandButton } from './commands';
import { NOTATION_GROUPS } from './notationEntries';
import { DURATION_COMMANDS } from './sidebar/RhythmTools';

export type EditingSurface = 'notation' | 'tab';
export type ToolboxInstrumentCapability = {
  /** True only when this part has an actual tablature staff. */
  hasTabStaff: boolean;
  kind?: 'piano' | 'bowed-string' | 'percussion' | 'other';
};

/** Use the part's sound when known; a name is only a fallback for older sources. */
export function toolboxInstrumentKind(program: number | undefined, name: string, percussion: boolean): ToolboxInstrumentCapability['kind'] {
  if (percussion) return 'percussion';
  if (program !== undefined) {
    if (program >= 0 && program <= 7) return 'piano';
    if (program >= 40 && program <= 43) return 'bowed-string';
    return 'other';
  }
  if (/piano|keyboard/i.test(name)) return 'piano';
  if (/violin|viola|cello|fiddle/i.test(name)) return 'bowed-string';
  return 'other';
}

type ToolboxGroup = { label: string; ids: readonly string[]; notation?: boolean; tab?: boolean; capability?: ToolboxInstrumentCapability['kind'] };

const sharedGroups: ToolboxGroup[] = [
  { label: 'Note entry', ids: ['make-rest'] },
  { label: 'Rhythm', ids: [...DURATION_COMMANDS, 'dotted', 'triplet', 'tuplet-2', 'tuplet-4', 'tuplet-5', 'tuplet-6', 'tuplet-7', 'tuplet-9', 'remove-triplet'] },
  { label: 'Connections', ids: ['tie'] },
  { label: 'Grace notes', ids: ['grace', 'remove-grace'] },
  { label: 'Text', ids: ['chord', 'lyric', 'section', 'words', 'lyrics-chords'] },
];

const tabGroups: ToolboxGroup[] = [
  { label: 'Fret entry', ids: ['edit-fret', 'confirm-fret', 'fret-lower', 'fret-higher', 'apply-fret'], tab: true },
  { label: 'String techniques', ids: ['hammer-on', 'pull-off', 'slide', 'bend', 'tie'], tab: true },
];

const COMMON_NOTATION_LABELS = new Set(['Barline', 'Measure repeat', 'Dynamics', 'Hairpin', 'Lines']);

function visibleCommand(command: EditorCommand | undefined): command is EditorCommand {
  return Boolean(command && !command.hidden);
}

function GlyphCommand({ command, glyph, color }: { command: EditorCommand; glyph: string; color?: string }) {
  return <button type="button" className="contextual-toolbox-glyph" aria-label={command.ariaLabel ?? command.label}
    aria-pressed={command.pressed} disabled={command.disabled} title={command.disabled && command.reason ? `${command.label} — ${command.reason}` : command.title ?? command.label}
    onClick={event => command.run(event.currentTarget)}>
    <span aria-hidden="true" style={color ? { color } : undefined} className={/[-]/.test(glyph) || glyph === '⌒' ? 'notation-glyph' : 'notation-glyph notation-glyph-text'}>{glyph}</span>
  </button>;
}

/** Contextual editing palette. All actions are dispatched through the shared EditorCommands table. */
export function ContextualToolbox({ surface, commands, instrument }: {
  surface: EditingSurface;
  commands: EditorCommands;
  instrument: ToolboxInstrumentCapability;
}) {
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const groups = useMemo(() => {
    const commonNotation: ToolboxGroup[] = NOTATION_GROUPS.filter(group => COMMON_NOTATION_LABELS.has(group.label))
      .map(group => ({ label: group.label, ids: group.commands.map(command => command.id) }));
    const notation: ToolboxGroup[] = NOTATION_GROUPS.filter(group => !COMMON_NOTATION_LABELS.has(group.label))
      .filter(group => group.label !== 'Pedal' || instrument.kind === 'piano')
      .filter(group => group.label !== 'Bowing' || instrument.kind === 'bowed-string')
      .filter(group => group.label !== 'Sticking' || instrument.kind === 'percussion')
      .map(group => ({ label: group.label === 'Accidental' ? 'Accidentals' : group.label, ids: group.commands.map(command => command.id), notation: true }));
    const selected = surface === 'tab'
      ? [...sharedGroups.filter(group => group.label === 'Rhythm'), ...tabGroups,
          ...sharedGroups.filter(group => ['Note entry', 'Grace notes', 'Text'].includes(group.label))]
      : [...sharedGroups, ...commonNotation, ...notation];
    return selected.map(group => {
      const notationGroupLabel = group.label === 'Accidentals' ? 'Accidental' : group.label;
      const notationGlyphs = NOTATION_GROUPS.find(item => item.label === notationGroupLabel)?.commands;
      const entries = group.ids.map(id => ({ id, command: commands[id], glyph: notationGlyphs?.find(item => item.id === id) }));
      const available = entries.filter(entry => visibleCommand(entry.command));
      const filtered = normalizedQuery ? available.filter(({ id, command }) => `${command!.label} ${command!.ariaLabel ?? ''} ${command!.title ?? ''} ${group.label} ${id}`.toLocaleLowerCase().includes(normalizedQuery)) : available;
      return { ...group, entries: filtered };
    }).filter(group => group.entries.length > 0);
  }, [commands, instrument.kind, normalizedQuery, surface]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0 || !buttons.length) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
  };
  return <aside className="contextual-toolbox" aria-label="Editing tools" onKeyDown={onKeyDown}>
    <header className="contextual-toolbox-header"><span className="contextual-toolbox-eyebrow">TOOLBOX</span><h2>{surface === 'notation' ? 'Music notation' : 'Tablature'}</h2><p>Tools for the active staff</p></header>
    <label className="contextual-toolbox-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder="Find a tool…" aria-label={`Find a ${surface === 'notation' ? 'notation' : 'tablature'} tool`} /></label>
    {surface === 'tab' && !instrument.hasTabStaff
      ? <p className="contextual-toolbox-unavailable" role="note">Tablature tools are unavailable because this part has no tablature staff.</p>
      : <div className="contextual-toolbox-groups">{groups.map((group, index) => <details key={`${group.label}:${normalizedQuery}`} className="contextual-toolbox-group"
        open={Boolean(normalizedQuery) || (opened[group.label] ?? index < 4)}
        onToggle={event => { if (!normalizedQuery) { const value = event.currentTarget.open; setOpened(current => ({ ...current, [group.label]: value })); } }}>
        <summary>{group.label}</summary><div role="group" aria-label={group.label} className="contextual-toolbox-items">
          {group.entries.map(({ id, command, glyph }) => glyph
            ? <GlyphCommand key={id} command={command!} glyph={glyph.glyph} color={glyph.color} />
            : <CommandButton key={id} id={id} command={command!} />)}
        </div></details>)}{normalizedQuery && !groups.length && <p className="contextual-toolbox-empty">No tools match “{query}”.</p>}</div>}
    <footer className="contextual-toolbox-footer"><span aria-hidden="true" className="contextual-toolbox-dot" />{surface === 'notation' ? 'A–G to enter pitches' : 'Type a fret number to enter'}</footer>
  </aside>;
}
