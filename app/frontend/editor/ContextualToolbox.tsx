import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { commandIcon, commandTitle, type EditorCommand, type EditorCommands } from './commands';
import { DURATION_COMMANDS } from './sidebar/RhythmTools';
import { NOTATION_GROUPS } from './notationEntries';
import { ContextMenu } from './ContextMenu';
import { useModalDialog } from './useModalDialog';
import { orderedLabels, readToolboxPreferences, withSurface, withoutSurface, writeToolboxPreferences, type ToolboxPreferences } from './toolboxPreferences';
import { Icon } from '../ui/icons';
import type { FrettingHand, NoteTechniqueInfo, PickingHand } from '../music/musicxml-editor';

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
type ToolboxGroup = { label: string; ids?: readonly string[]; sections?: readonly ToolboxSection[]; handTools?: boolean };
type ToolboxEntry = { id: string; command: EditorCommand; glyph: ReactNode; glyphKind: 'music' | 'icon' | 'tuplet' | 'text'; color?: string };
type RenderableSection = { label?: string; entries: ToolboxEntry[] };
type RenderableGroup = { label: string; sections: RenderableSection[]; handTools?: boolean };
type ToolboxHandChange = (hand: 'picking' | 'fretting', value: PickingHand | FrettingHand) => void;
type ContextualToolboxProps = {
  surface: EditingSurface; commands: EditorCommands; instrument: ToolboxInstrumentCapability;
  techniques?: NoteTechniqueInfo | null; onHand?: ToolboxHandChange;
};

const MARK_ID = (mark: string) => `mark-${mark}`;

const ARTICULATION_SECTIONS: readonly ToolboxSection[] = [
  { label: 'Note length', ids: [MARK_ID('staccato'), MARK_ID('staccatissimo'), MARK_ID('portato'), MARK_ID('tenuto')] },
  { label: 'Emphasis', ids: [MARK_ID('soft-accent'), MARK_ID('accent'), MARK_ID('marcato')] },
  { label: 'Jazz inflections', ids: [MARK_ID('scoop'), MARK_ID('plop'), MARK_ID('doit'), MARK_ID('falloff')] },
];
const STRING_MARK_IDS = [MARK_ID('snap-pizzicato'), MARK_ID('open'), MARK_ID('stopped')] as const;
const HAND_SEARCH_TERMS = ['hand', 'fingering', 'picking', 'fretting', 'timrp', 'pima', 'pimace', 'thumb', 'index', 'middle', 'ring', 'annular', 'pinky', 'little', 'clear', 'a', 'c', 'e', 't', 'i', 'm', 'r', 'p', '1', '2', '3', '4'];
const PICKING_HAND_SYSTEMS: { name: 'TIMRP' | 'PIMA'; options: { value: Exclude<PickingHand, 'none'>; glyph: string; name: string; title: string }[] }[] = [
  { name: 'TIMRP', options: [
    { value: 'T', glyph: 'T', name: 'T — thumb', title: 'Thumb' },
    { value: 'I', glyph: 'I', name: 'I — index finger', title: 'Index finger' },
    { value: 'M', glyph: 'M', name: 'M — middle finger', title: 'Middle finger' },
    { value: 'R', glyph: 'R', name: 'R — ring finger', title: 'Ring finger' },
    { value: 'P', glyph: 'P', name: 'P — pinky', title: 'Pinky' },
  ] },
  { name: 'PIMA', options: [
    { value: 'p', glyph: 'p', name: 'p — thumb', title: 'Thumb' },
    { value: 'i', glyph: 'i', name: 'i — index finger', title: 'Index finger' },
    { value: 'm', glyph: 'm', name: 'm — middle finger', title: 'Middle finger' },
    { value: 'a', glyph: 'a', name: 'a — ring finger', title: 'Ring finger' },
    { value: 'c', glyph: 'c', name: 'c — pinky', title: 'Pinky' },
    { value: 'e', glyph: 'e', name: 'e — pinky', title: 'Pinky' },
  ] },
];
const FRETTING_HANDS: { value: FrettingHand; glyph: string; name: string; title: string }[] = [
  { value: '1', glyph: '1', name: '1', title: 'Index finger' },
  { value: '2', glyph: '2', name: '2', title: 'Middle finger' },
  { value: '3', glyph: '3', name: '3', title: 'Ring finger' },
  { value: '4', glyph: '4', name: '4', title: 'Little finger' },
  { value: 'T', glyph: 'T', name: 'Thumb', title: 'Thumb' },
];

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

/** A right-click (or Shift+F10 / the menu key) on a tool asks for its favourite menu, at the pointer or beside the tool. */
type FavouriteRequest = (id: string, at: { x: number; y: number }, opener: HTMLElement) => void;

function ToolboxButton({ entry, onFavourite }: { entry: ToolboxEntry; onFavourite?: FavouriteRequest }) {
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
      // The unmount cleanup clears a pending timer, so the button is mounted when this runs.
      const rect = buttonRef.current!.getBoundingClientRect();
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
      onContextMenu={onFavourite && (event => {
        event.preventDefault();
        const box = event.currentTarget.getBoundingClientRect();
        // The keyboard's menu key and Shift+F10 give no pointer position, so the menu opens beside the tool.
        onFavourite(entry.id, { x: event.clientX || box.left, y: event.clientY || box.bottom }, event.currentTarget);
      })}
      onClick={event => entry.command.run(event.currentTarget)}>
      <span aria-hidden="true" style={entry.color ? { color: entry.color } : undefined}
        className={`contextual-toolbox-glyph-content ${entry.glyphKind === 'music' ? 'notation-glyph' : ''}`}>{entry.glyph}</span>
    </button>
    {tooltipNode}
  </span>;
}

function HandChoiceGroup({ label, system, hand, value, reason, options, onHand }: {
  label: string; hand: 'picking' | 'fretting'; value: PickingHand | FrettingHand | null; reason?: string;
  system?: string;
  options: readonly { value: PickingHand | FrettingHand; glyph: string; name: string; title: string }[];
  onHand: ToolboxHandChange;
}) {
  return <div className="contextual-toolbox-hand-picker">
    {/* A visual label, not a heading: the group below carries the name, and the
        Hand fingering summary above is not a heading, so an h4 here broke heading order. */}
    <p className="contextual-toolbox-hand-label" aria-hidden="true">{system ?? label}</p>
    <div role="group" aria-label={system ? `${label} ${system}` : label} className="contextual-toolbox-items">
      {options.map(option => {
        const selected = value === option.value;
        const command: EditorCommand = {
          label: option.name, ariaLabel: `${label}: ${option.name}`, title: selected ? `${option.title} · Click again to clear` : option.title,
          iconOnly: true, pressed: selected, disabled: value === null, reason,
          run: () => onHand(hand, selected ? 'none' : option.value),
        };
        return <ToolboxButton key={option.value} entry={{ id: `hand-${hand}-${option.value}`, command, glyph: option.glyph, glyphKind: 'text' }} />;
      })}
    </div>
    {reason && <p className="contextual-toolbox-hand-reason">{reason}</p>}
  </div>;
}

function HandTools({ techniques, onHand, open, onToggle }: {
  techniques: NoteTechniqueInfo | null; onHand: ToolboxHandChange; open: boolean; onToggle: (open: boolean) => void;
}) {
  const picking = techniques?.picking ?? null;
  const fretting = techniques?.fretting ?? null;
  const pickingReason = !techniques ? 'Select a note first.' : techniques.picking === null ? techniques.pickingReason : undefined;
  const frettingReason = !techniques ? 'Select a note first.' : techniques.fretting === null ? techniques.frettingReason : undefined;
  return <details className="contextual-toolbox-group contextual-toolbox-hand-tools" open={open}
    onToggle={event => onToggle(event.currentTarget.open)}>
    <summary>Hand fingering</summary>
    <div className="contextual-toolbox-hand-tools-content">
      {PICKING_HAND_SYSTEMS.map(system => <HandChoiceGroup key={system.name} label="Picking hand" system={system.name}
        hand="picking" value={picking} reason={pickingReason} options={system.options} onHand={onHand} />)}
      <HandChoiceGroup label="Fretting hand" hand="fretting" value={fretting} reason={frettingReason} options={FRETTING_HANDS} onHand={onHand} />
    </div>
  </details>;
}

function glyphFor(id: string, command: EditorCommand): Pick<ToolboxEntry, 'glyph' | 'glyphKind' | 'color'> {
  const notationGlyph = NOTATION_GLYPHS.find(item => item.id === id);
  if (notationGlyph) {
    const glyph = notationGlyph.caption ? <>{notationGlyph.glyph}<span className="contextual-toolbox-glyph-caption">{notationGlyph.caption}</span></> : notationGlyph.glyph;
    return { glyph, glyphKind: /[\uE000-\uF8FF]/.test(notationGlyph.glyph) || notationGlyph.glyph === '⌒' ? 'music' : 'text', color: notationGlyph.color };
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

const FAVOURITES_LABEL = 'Favourites';
const FAVOURITE_COMMAND = 'toolbox-favourite';
const FAVOURITE_ENTRIES = [FAVOURITE_COMMAND];
const NO_NAMES: string[] = [];

/** The surface's groups for this instrument, before any customisation or search, in their default order. */
function surfaceGroupsOf(surface: EditingSurface, kind: ToolboxInstrumentCapability['kind']): ToolboxGroup[] {
  const commonNotation: ToolboxGroup[] = NOTATION_GROUPS.filter(group => COMMON_NOTATION_LABELS.has(group.label))
    .map(group => ({ label: group.label, ids: group.commands.map(command => command.id) }));

  const notation: ToolboxGroup[] = NOTATION_GROUPS.filter(group => !COMMON_NOTATION_LABELS.has(group.label) && group.label !== 'Articulation')
    .filter(group => group.label !== 'Pedal' || kind === 'piano')
    .filter(group => group.label !== 'Bowing' || kind === 'bowed-string')
    .filter(group => group.label !== 'Sticking' || kind === 'percussion')
    .filter(group => group.label !== 'Drum' || kind === 'percussion')
    .map(group => ({ label: group.label === 'Accidental' ? 'Pitch spelling' : group.label, ids: group.commands.map(command => command.id) }));

  const artGroup: ToolboxGroup = { label: 'Articulation', sections: ARTICULATION_SECTIONS };
  const stringMarkGroup: ToolboxGroup = { label: 'String techniques', ids: STRING_MARK_IDS, handTools: true };
  const notationWithArticulation = [...commonNotation, artGroup, stringMarkGroup, ...notation];
  const sharedGroups: ToolboxGroup[] = [
    // This is useful for replacing a selected chord with a rest in one action.
    { label: 'Note entry', ids: ['make-rest'] },
    { label: 'Rhythm', ids: [...DURATION_COMMANDS, 'dotted', 'triplet', 'tuplet-2', 'tuplet-4', 'tuplet-5', 'tuplet-6', 'tuplet-7', 'tuplet-9', 'remove-triplet', 'grace', 'remove-grace'] },
    { label: 'Connections', ids: ['tie'] },
    { label: 'Text', ids: ['chord', 'lyric', 'section', 'words', 'lyrics-chords'] },
  ];
  const tabGroups: ToolboxGroup[] = [
    { label: 'String techniques', ids: ['hammer-on', 'pull-off', 'slide', 'bend', 'tie'], handTools: true },
  ];
  const tabDynamics = commonNotation.filter(group => group.label === 'Dynamics' || group.label === 'Hairpin');
  return surface === 'tab'
    ? [sharedGroups[1], ...tabGroups, sharedGroups[3], ...tabDynamics]
    : [...sharedGroups.slice(0, 3), sharedGroups[3], ...notationWithArticulation];
}

/**
 * The customise dialog: the surface's groups in the user's order, each shown or
 * hidden and movable, with Reset to default and Done. Changes apply to the toolbox behind it as they are made.
 */
function CustomiseDialog({ open, surface, labels, hidden, onShow, onMove, onReset, onClose, returnFocus }: {
  open: boolean; surface: EditingSurface; labels: readonly string[]; hidden: readonly string[];
  onShow: (label: string, show: boolean) => void; onMove: (from: number, to: number) => void; onReset: () => void; onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(open, returnFocus);
  return <dialog ref={ref} className="duplicate-dialog toolbox-customise" aria-label="Customise toolbox" onCancel={event => { event.preventDefault(); onClose(); }}>
    {open && <>
      <h2>{surface === 'notation' ? 'Music Notation tools' : 'Tablature tools'}</h2>
      <ol className="toolbox-customise-list">
        {labels.map((label, index) => <li key={label}>
          <label><input type="checkbox" data-dialog-first={index ? undefined : ''} checked={!hidden.includes(label)}
            onChange={event => onShow(label, event.currentTarget.checked)} /> Show {label}</label>
          <span className="toolbox-customise-move">
            <button type="button" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(index, index - 1)}>↑</button>
            <button type="button" aria-label={`Move ${label} down`} disabled={index === labels.length - 1} onClick={() => onMove(index, index + 1)}>↓</button>
          </span>
        </li>)}
      </ol>
      <div className="duplicate-dialog-actions">
        <button type="button" onClick={onReset}>Reset to default</button>
        <button type="button" onClick={onClose}>Done</button>
      </div>
    </>}
  </dialog>;
}

/** Contextual editing palette. All actions are dispatched through the shared EditorCommands table. */
export function ContextualToolbox({ surface, commands, instrument, techniques = null, onHand }: ContextualToolboxProps) {
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [prefs, setPrefs] = useState<ToolboxPreferences>(readToolboxPreferences);
  const [customising, setCustomising] = useState(false);
  const [favouriteMenu, setFavouriteMenu] = useState<{ id: string; at: { x: number; y: number }; opener: HTMLElement } | null>(null);
  const customiseButton = useRef<HTMLButtonElement>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const surfacePrefs = prefs[surface] ?? {};
  const hidden = surfacePrefs.hidden ?? NO_NAMES;
  // A favourite the app no longer has is skipped, and dropped the next time the favourites change.
  const favourites = useMemo(() => (surfacePrefs.favourites ?? NO_NAMES).filter(id => commands[id]), [commands, surfacePrefs.favourites]);
  const surfaceGroups = useMemo(() => surfaceGroupsOf(surface, instrument.kind), [instrument.kind, surface]);
  const labels = useMemo(() => orderedLabels(surfaceGroups.map(group => group.label), surfacePrefs.order), [surfaceGroups, surfacePrefs.order]);

  const update = (next: ToolboxPreferences) => {
    setPrefs(next);
    writeToolboxPreferences(next);
  };
  const toggleFavourite = (id: string) => {
    update(withSurface(prefs, surface, { favourites: favourites.includes(id) ? favourites.filter(item => item !== id) : [...favourites, id] }));
  };
  const favouriteMenuCommands: EditorCommands = favouriteMenu ? {
    [FAVOURITE_COMMAND]: {
      label: favourites.includes(favouriteMenu.id) ? 'Remove from Favourites' : 'Add to Favourites',
      run: () => toggleFavourite(favouriteMenu.id),
    },
  } : {};

  const groups = useMemo(() => {
    const byLabel = new Map(surfaceGroups.map(group => [group.label, group]));
    // A hidden group is left out of the list, but a search still finds its tools.
    const shown = labels.map(label => byLabel.get(label)!).filter(group => normalizedQuery || !hidden.includes(group.label));
    const ordered = favourites.length ? [{ label: FAVOURITES_LABEL, ids: favourites }, ...shown] : shown;
    return ordered.flatMap(group => {
      // Every group lists its commands either as sections or as ids.
      const sourceSections = group.sections ?? [{ ids: group.ids! }];
      const sections: RenderableSection[] = sourceSections.map(section => {
        const built = makeGroup(group.label, section.label, section.ids, commands, query);
        return { label: section.label, entries: built?.sections.flatMap(item => item.entries) ?? [] };
      }).filter(section => section.entries.length > 0);
      const handQueryMatches = Boolean(onHand) && group.handTools && (!normalizedQuery || HAND_SEARCH_TERMS.some(term => term.includes(normalizedQuery)));
      return sections.length || handQueryMatches ? [{ label: group.label, sections, handTools: group.handTools }] : [];
    });
  }, [commands, favourites, hidden, labels, normalizedQuery, onHand, query, surfaceGroups]);

  const showUnavailable = surface === 'tab' && !instrument.hasTabStaff;
  const hasMatchingTools = groups.length > 0;
  // The favourites group is first and open by default, so the default-open count starts after it.
  const firstDefaultPosition = groups[0]?.label === FAVOURITES_LABEL ? 1 : 0;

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

  // The toolbox's contextmenu events stop here, so no menu above it (the score's) opens too.
  return <>
    <aside className="contextual-toolbox" aria-label="Editing tools" onKeyDown={onKeyDown} onContextMenu={event => event.stopPropagation()}>
      <header className="contextual-toolbox-header"><h2>TOOLBOX — {surface === 'notation' ? 'Music Notation' : 'Tablature'}</h2>
        <button ref={customiseButton} type="button" className="contextual-toolbox-customise" aria-label="Customise toolbox"
          onClick={() => setCustomising(true)}><Icon name="settings" size={16} /></button></header>
      <label className="contextual-toolbox-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder="Find a tool…" aria-label={`Find a ${surface === 'notation' ? 'notation' : 'tablature'} tool`} /></label>
      {showUnavailable
        ? <p className="contextual-toolbox-unavailable" role="note">Tablature tools are unavailable because this part has no tablature staff.</p>
        : <div className="contextual-toolbox-groups">
          {groups.map((group, index) => <details key={`${group.label}:${normalizedQuery}`} className="contextual-toolbox-group"
          open={Boolean(normalizedQuery) || (opened[group.label] ?? (group.label === FAVOURITES_LABEL || index - firstDefaultPosition < 4 || Boolean(group.handTools && techniques)))}
          onToggle={event => { if (!normalizedQuery) { const value = event.currentTarget.open; setOpened(current => ({ ...current, [group.label]: value })); } }}>
          <summary>{group.label}</summary>
          {group.sections.map((section, sectionIndex) => <section key={`${group.label}:${section.label ?? sectionIndex}`} className="contextual-toolbox-subgroup">
            {section.label && <h3>{section.label}</h3>}
            <div role="group" aria-label={section.label ? `${group.label}: ${section.label}` : group.label} className="contextual-toolbox-items">
              {section.entries.map(entry => <ToolboxButton key={entry.id} entry={entry}
                onFavourite={(id, at, opener) => setFavouriteMenu({ id, at, opener })} />)}
            </div>
          </section>)}
          {group.handTools && onHand && <HandTools techniques={techniques} onHand={onHand}
            open={Boolean(normalizedQuery) || (opened['Hand fingering'] ?? Boolean(techniques))}
            onToggle={value => { if (!normalizedQuery) setOpened(current => ({ ...current, 'Hand fingering': value })); }} />}
        </details>)}{normalizedQuery && !hasMatchingTools && <p className="contextual-toolbox-empty">No tools match “{query}”.</p>}</div>}
      {surface === 'notation' && <footer className="contextual-toolbox-footer"><span aria-hidden="true" className="contextual-toolbox-dot" />A–G to enter pitches</footer>}
    </aside>
    <CustomiseDialog open={customising} surface={surface} labels={labels} hidden={hidden}
      onShow={(label, show) => update(withSurface(prefs, surface, { hidden: show ? hidden.filter(item => item !== label) : [...hidden, label] }))}
      onMove={(from, to) => {
        const order = [...labels];
        [order[from], order[to]] = [order[to], order[from]];
        update(withSurface(prefs, surface, { order }));
      }}
      onReset={() => update(withoutSurface(prefs, surface))}
      onClose={() => setCustomising(false)} returnFocus={customiseButton} />
    <ContextMenu at={favouriteMenu?.at ?? null} entries={FAVOURITE_ENTRIES} commands={favouriteMenuCommands} label="Tool actions"
      onClose={() => { const opener = favouriteMenu?.opener; setFavouriteMenu(null); if (opener?.isConnected) opener.focus({ preventScroll: true }); }} />
  </>;
}
