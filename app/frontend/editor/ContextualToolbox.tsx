import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { commandIcon, commandTitle, type EditorCommand, type EditorCommands } from './commands';
import { DURATION_COMMANDS } from './sidebar/RhythmTools';
import { NOTATION_GROUPS } from './notationEntries';
import { Icon } from '../ui/icons';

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

export const TOOLBOX_TOOLTIP_DELAY_MS = 300;

type ToolboxSection = { label?: string; ids: readonly string[] };
type ToolboxGroup = { label: string; ids?: readonly string[]; sections?: readonly ToolboxSection[] };
type ToolboxEntry = { id: string; command: EditorCommand; glyph: ReactNode; glyphKind: 'music' | 'icon' | 'tuplet' | 'text'; color?: string };
type RenderableSection = { label?: string; entries: ToolboxEntry[] };
type RenderableGroup = { label: string; sections: RenderableSection[] };

const MARK_ID = (mark: string) => `mark-${mark}`;

const ARTICULATION_SECTIONS: readonly ToolboxSection[] = [
  { label: 'Note length', ids: [MARK_ID('staccato'), MARK_ID('staccatissimo'), MARK_ID('portato'), MARK_ID('tenuto')] },
  { label: 'Emphasis', ids: [MARK_ID('soft-accent'), MARK_ID('accent'), MARK_ID('marcato')] },
  { label: 'Jazz inflections', ids: [MARK_ID('scoop'), MARK_ID('plop'), MARK_ID('doit'), MARK_ID('falloff')] },
];
const STRING_MARK_IDS = [MARK_ID('snap-pizzicato'), MARK_ID('open'), MARK_ID('stopped')] as const;

const COMMON_NOTATION_LABELS = new Set(['Barline', 'Measure repeat', 'Dynamics', 'Hairpin', 'Lines']);
const TUPLET_RATIOS: Record<string, string> = {
  'tuplet-2': '2:1', 'tuplet-4': '4:3', 'tuplet-5': '5:4', 'tuplet-6': '6:4', 'tuplet-7': '7:4', 'tuplet-9': '9:8',
};
const NOTATION_GLYPHS = NOTATION_GROUPS.flatMap(group => group.commands);

function visibleCommand(command: EditorCommand | undefined): command is EditorCommand {
  return Boolean(command && !command.hidden);
}

function tooltipText(command: EditorCommand) {
  return commandTitle(command) ?? command.ariaLabel ?? command.label;
}

function ToolboxButton({ entry }: { entry: ToolboxEntry }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState<{ left: number; top: number } | null>(null);
  const tooltipId = `toolbox-tooltip-${entry.id}`;
  const tooltip = tooltipText(entry.command);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const hideTooltip = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    setTooltipPosition(null);
  };
  const showTooltip = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setTooltipPosition({ left: rect.right + 8, top: rect.top + rect.height / 2 });
    }, TOOLBOX_TOOLTIP_DELAY_MS);
  };

  const tooltipNode = tooltipPosition && typeof document !== 'undefined'
    ? createPortal(<span id={tooltipId} role="tooltip" className="contextual-toolbox-tooltip"
      style={{ left: tooltipPosition.left, top: tooltipPosition.top }}>{tooltip}</span>, document.body)
    : null;

  return <span className="contextual-toolbox-button-slot" onMouseEnter={showTooltip} onMouseLeave={hideTooltip}>
    <button ref={buttonRef} type="button" className="contextual-toolbox-glyph"
      aria-label={entry.command.ariaLabel ?? entry.command.label}
      aria-describedby={tooltipPosition ? tooltipId : undefined}
      aria-pressed={entry.command.pressed} disabled={entry.command.disabled}
      data-tooltip={tooltip} data-glyph-kind={entry.glyphKind}
      onFocus={showTooltip} onBlur={hideTooltip}
      onClick={event => entry.command.run(event.currentTarget)}>
      <span aria-hidden="true" style={entry.color ? { color: entry.color } : undefined}
        className={`contextual-toolbox-glyph-content ${entry.glyphKind === 'music' ? 'notation-glyph' : ''}`}>{entry.glyph}</span>
    </button>
    {tooltipNode}
  </span>;
}

function glyphFor(id: string, command: EditorCommand): Pick<ToolboxEntry, 'glyph' | 'glyphKind' | 'color'> {
  const notationGlyph = NOTATION_GLYPHS.find(item => item.id === id);
  if (notationGlyph) {
    return { glyph: notationGlyph.glyph, glyphKind: /[\uE000-\uF8FF]/.test(notationGlyph.glyph) || notationGlyph.glyph === '⌒' ? 'music' : 'text', color: notationGlyph.color };
  }
  if (TUPLET_RATIOS[id]) return { glyph: TUPLET_RATIOS[id], glyphKind: 'tuplet' };
  const icon = commandIcon(id, command);
  if (icon) return { glyph: <Icon name={icon} size={22} />, glyphKind: 'icon' };
  // Every palette entry remains identifiable if a future command has not yet
  // received a dedicated symbol. The first character is still an icon-like
  // mark, rather than a visible command label.
  return { glyph: <Icon name="notation" size={22} />, glyphKind: 'icon' };
}

function makeGroup(label: string, sectionLabel: string | undefined, ids: readonly string[], commands: EditorCommands, query: string): RenderableGroup | null {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const entries = ids.map(id => {
    const command = commands[id];
    const glyph = command && glyphFor(id, command);
    return command && glyph ? { id, command, ...glyph } : null;
  }).filter((entry): entry is ToolboxEntry => Boolean(entry && visibleCommand(entry.command)));
  const filtered = normalizedQuery
    ? entries.filter(({ id, command }) => `${command.label} ${command.ariaLabel ?? ''} ${command.title ?? ''} ${label} ${sectionLabel ?? ''} ${id}`.toLocaleLowerCase().includes(normalizedQuery))
    : entries;
  return filtered.length ? { label, sections: [{ entries: filtered }] } : null;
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

    const notation: ToolboxGroup[] = NOTATION_GROUPS.filter(group => !COMMON_NOTATION_LABELS.has(group.label) && group.label !== 'Articulation')
      .filter(group => group.label !== 'Pedal' || instrument.kind === 'piano')
      .filter(group => group.label !== 'Bowing' || instrument.kind === 'bowed-string')
      .filter(group => group.label !== 'Sticking' || instrument.kind === 'percussion')
      .map(group => ({ label: group.label === 'Accidental' ? 'Pitch spelling' : group.label, ids: group.commands.map(command => command.id) }));

    const artGroup: ToolboxGroup = { label: 'Articulation', sections: ARTICULATION_SECTIONS };
    const stringMarkGroup: ToolboxGroup = { label: 'String techniques', ids: STRING_MARK_IDS };
    const notationWithArticulation = [...commonNotation, artGroup, stringMarkGroup, ...notation];
    const sharedGroups: ToolboxGroup[] = [
      // This is useful for replacing a selected chord with a rest in one action.
      { label: 'Note entry', ids: ['make-rest'] },
      { label: 'Rhythm', ids: [...DURATION_COMMANDS, 'dotted', 'triplet', 'tuplet-2', 'tuplet-4', 'tuplet-5', 'tuplet-6', 'tuplet-7', 'tuplet-9', 'remove-triplet', 'grace', 'remove-grace'] },
      { label: 'Connections', ids: ['tie'] },
      { label: 'Text', ids: ['chord', 'lyric', 'section', 'words', 'lyrics-chords'] },
    ];
    const tabGroups: ToolboxGroup[] = [
      { label: 'String techniques', ids: ['hammer-on', 'pull-off', 'slide', 'bend', 'tie', ...STRING_MARK_IDS] },
    ];
    const tabDynamics = commonNotation.filter(group => group.label === 'Dynamics' || group.label === 'Hairpin');
    const selected = surface === 'tab'
      ? [sharedGroups[1], ...tabGroups, sharedGroups[0], sharedGroups[3], ...tabDynamics]
      : [...sharedGroups.slice(0, 3), sharedGroups[3], ...notationWithArticulation];

    return selected.flatMap(group => {
      const sourceSections = group.sections ?? [{ ids: group.ids ?? [] }];
      const sections: RenderableSection[] = sourceSections.map(section => {
        const built = makeGroup(group.label, section.label, section.ids, commands, query);
        return { label: section.label, entries: built?.sections.flatMap(item => item.entries) ?? [] };
      }).filter(section => section.entries.length > 0);
      return sections.length ? [{ label: group.label, sections }] : [];
    });
  }, [commands, instrument.kind, query, surface]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('details[open] button:not(:disabled)'));
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0 || !buttons.length) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
  };

  return <aside className="contextual-toolbox" aria-label="Editing tools" onKeyDown={onKeyDown}>
    <header className="contextual-toolbox-header"><h2>TOOLBOX — {surface === 'notation' ? 'Music Notation' : 'Tablature'}</h2></header>
    <label className="contextual-toolbox-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder="Find a tool…" aria-label={`Find a ${surface === 'notation' ? 'notation' : 'tablature'} tool`} /></label>
    {surface === 'tab' && !instrument.hasTabStaff
      ? <p className="contextual-toolbox-unavailable" role="note">Tablature tools are unavailable because this part has no tablature staff.</p>
      : <div className="contextual-toolbox-groups">{groups.map((group, index) => <details key={`${group.label}:${normalizedQuery}`} className="contextual-toolbox-group"
        open={Boolean(normalizedQuery) || (opened[group.label] ?? index < 4)}
        onToggle={event => { if (!normalizedQuery) { const value = event.currentTarget.open; setOpened(current => ({ ...current, [group.label]: value })); } }}>
        <summary>{group.label}</summary>
        {group.sections.map((section, sectionIndex) => <section key={`${group.label}:${section.label ?? sectionIndex}`} className="contextual-toolbox-subgroup">
          {section.label && <h3>{section.label}</h3>}
          <div role="group" aria-label={section.label ? `${group.label}: ${section.label}` : group.label} className="contextual-toolbox-items">
            {section.entries.map(entry => <ToolboxButton key={entry.id} entry={entry} />)}
          </div>
        </section>)}
      </details>)}{normalizedQuery && !groups.length && <p className="contextual-toolbox-empty">No tools match “{query}”.</p>}</div>}
    <footer className="contextual-toolbox-footer"><span aria-hidden="true" className="contextual-toolbox-dot" />{surface === 'notation' ? 'A–G to enter pitches' : 'Type a fret number to enter'}</footer>
  </aside>;
}
