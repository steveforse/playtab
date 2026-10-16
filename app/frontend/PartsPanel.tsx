import { useState, type FormEvent } from 'react';
import type { model } from '@coderline/alphatab';
import { COMMON_BAND_SOUNDS, GENERAL_MIDI_FAMILIES, GENERAL_MIDI_SOUNDS } from './music/general-midi';
import { Icon, type IconName } from './ui/icons';
import { tabStaffOf } from './music/percussionStaff';

export type PartMix = { mute: boolean; solo: boolean; volume: number };
export type PartChange = { name?: string; program?: number };
const COLLAPSED_KEY = 'playtab.partsCollapsed';

// The sound a part plays: its General MIDI program, or null for drums,
// which play General MIDI's drum kit.
export function partSound(track: Partial<model.Track> | undefined): number | null {
  if (!track || track.playbackInfo?.primaryChannel === 9) return null;
  return track.playbackInfo?.program ?? null;
}

export function SoundOptions() {
  return <>
    <optgroup label="Common in a band">
      {COMMON_BAND_SOUNDS.map(program => <option key={`common-${program}`} value={program}>{GENERAL_MIDI_SOUNDS[program]}</option>)}
    </optgroup>
    {GENERAL_MIDI_FAMILIES.map((family, group) => <optgroup key={family} label={family}>
      {GENERAL_MIDI_SOUNDS.slice(group * 8, group * 8 + 8).map((sound, offset) => <option key={sound} value={group * 8 + offset}>{sound}</option>)}
    </optgroup>)}
  </>;
}

// Renames a part and chooses its sound; a drum part keeps the drum kit.
function PartDetails({ name, sound, onSave, onCancel, onMove, onRemove }: {
  name: string; sound: number | null; onSave: (change: PartChange) => void; onCancel: () => void;
  onMove?: { up?: () => void; down?: () => void };
  onRemove?: (opener: HTMLElement) => void;
}) {
  const [draftName, setDraftName] = useState(name);
  const [draftSound, setDraftSound] = useState(sound);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const change: PartChange = {};
    if (draftName.trim() !== name) change.name = draftName;
    if (draftSound !== null && draftSound !== sound) change.program = draftSound;
    onSave(change);
  };
  return <form className="part-details" aria-label={`${name} details`} onSubmit={submit}>
    <label>Name <input type="text" aria-label="Part name" value={draftName} maxLength={60} required onChange={e => setDraftName(e.target.value)} /></label>
    {sound === null
      ? <p className="part-details-note">Drum parts play the drum kit.</p>
      : <label>Sound <select aria-label="Part sound" value={draftSound!} onChange={e => setDraftSound(Number(e.target.value))}><SoundOptions /></select></label>}
    <div className="part-details-actions">
      <button type="button" onClick={onCancel}>Cancel</button>
      <button type="submit" className="primary">Save</button>
    </div>
    {(onMove || onRemove) && <div className="part-details-order">
      {onMove && <>
        <button type="button" disabled={!onMove.up} onClick={() => onMove.up?.()} aria-label={`Move ${name} up`}>Move up</button>
        <button type="button" disabled={!onMove.down} onClick={() => onMove.down?.()} aria-label={`Move ${name} down`}>Move down</button>
      </>}
      {onRemove && <button type="button" className="part-remove" onClick={event => onRemove(event.currentTarget)} aria-label={`Remove ${name}…`}>Remove…</button>}
    </div>}
  </form>;
}

const programs = (icon: IconName, count: number): IconName[] => Array.from({ length: count }, () => icon);

// GM programs are zero-based. Related sounds share a glyph when they are
// variations of the same instrument; distinct instruments keep distinct art.
const GENERAL_MIDI_ICONS: readonly IconName[] = [
  ...programs('instrument-piano', 8),
  'instrument-bell', 'instrument-bell', 'instrument-music-box', 'instrument-mallets', 'instrument-mallets', 'instrument-mallets', 'instrument-bell', 'instrument-dulcimer',
  ...programs('instrument-organ', 5), 'instrument-accordion', 'instrument-harmonica', 'instrument-accordion',
  'instrument-guitar', 'instrument-steel-guitar', ...programs('instrument-electric-guitar', 6),
  ...programs('instrument-bass', 6), ...programs('instrument-synth-bass', 2),
  'instrument-fiddle', 'instrument-viola', 'instrument-cello', 'instrument-bass', 'instrument-strings', 'instrument-pizzicato', 'instrument-harp', 'instrument-timpani',
  ...programs('instrument-strings', 4), ...programs('instrument-choir', 3), 'instrument-orchestra',
  'instrument-trumpet', 'instrument-trombone', 'instrument-tuba', 'instrument-trumpet', 'instrument-horn', 'instrument-brass', 'instrument-synth', 'instrument-synth',
  ...programs('instrument-saxophone', 4), 'instrument-oboe', 'instrument-english-horn', 'instrument-bassoon', 'instrument-clarinet',
  'instrument-flute', 'instrument-flute', 'instrument-recorder', 'instrument-pan-flute', 'instrument-whistle', 'instrument-flute', 'instrument-whistle', 'instrument-ocarina',
  ...programs('instrument-synth', 8), ...programs('instrument-synth-pad', 8), ...programs('instrument-synth-fx', 8),
  'instrument-sitar', 'instrument-banjo', 'instrument-shamisen', 'instrument-koto', 'instrument-kalimba', 'instrument-bagpipe', 'instrument-fiddle', 'instrument-shanai',
  'instrument-bell', 'instrument-agogo', 'instrument-steel-drums', 'instrument-woodblock', 'instrument-taiko', 'instrument-melodic-tom', 'instrument-drums', 'instrument-cymbal',
  'instrument-electric-guitar', 'instrument-breath-noise', 'instrument-seashore', 'instrument-bird', 'instrument-telephone', 'instrument-helicopter', 'instrument-applause', 'instrument-gunshot',
];

if (GENERAL_MIDI_ICONS.length !== GENERAL_MIDI_SOUNDS.length) throw new Error('Each General MIDI program needs an instrument icon.');

function namedInstrumentIcon(track: Partial<model.Track> | undefined, index: number): IconName {
  if (!track) return index === 0 ? 'instrument-banjo' : 'instrument-other';
  const name = (track.name ?? '').toLowerCase();
  if (/banjo|bjo/.test(name)) return 'instrument-banjo';
  if (/bass|contrabass/.test(name)) return 'instrument-bass';
  if (/mandolin|mando|bouzouki/.test(name)) return 'instrument-mandolin';
  if (/dobro|resonator/.test(name)) return 'instrument-dobro';
  if (/ukulele|\buke\b/.test(name)) return 'instrument-ukulele';
  if (/fiddle|violin|viola/.test(name)) return name.includes('viola') ? 'instrument-viola' : 'instrument-fiddle';
  if (/cello/.test(name)) return 'instrument-cello';
  if (/drum|perc|snare|cajon|tom\b/.test(name)) return 'instrument-drums';
  if (/guitar|gtr/.test(name)) return 'instrument-guitar';
  if (/piano|keys|keyboard/.test(name)) return 'instrument-piano';
  if (/organ/.test(name)) return 'instrument-organ';
  if (/accordion/.test(name)) return 'instrument-accordion';
  if (/harmonica/.test(name)) return 'instrument-harmonica';
  if (/sax/.test(name)) return 'instrument-saxophone';
  if (/flute|whistle/.test(name)) return 'instrument-flute';
  if (index === 0 || (tabStaffOf(track)?.tuning?.length ?? 0) === 5) return 'instrument-banjo';
  return 'instrument-other';
}

// The MIDI program is the source of truth for the icon. Mandolin, dobro and
// ukulele have no dedicated GM programs, so recognize their built-in presets
// only when their aliased GM guitar program is still selected.
export function partInstrument(track: Partial<model.Track> | undefined, index: number): IconName {
  if (!track) return namedInstrumentIcon(track, index);
  const channel = track.playbackInfo?.primaryChannel;
  if (channel === 9 || track.staves?.some(staff => staff.isPercussion)) return 'instrument-drums';
  const program = track.playbackInfo?.program;
  if (Number.isInteger(program) && program! >= 0 && program! < GENERAL_MIDI_ICONS.length) {
    const name = (track.name ?? '').toLowerCase();
    if (program === 25 && /mandolin|mando|bouzouki/.test(name)) return 'instrument-mandolin';
    if (program === 25 && /dobro|resonator/.test(name)) return 'instrument-dobro';
    if (program === 24 && /ukulele|\buke\b/.test(name)) return 'instrument-ukulele';
    return GENERAL_MIDI_ICONS[program!];
  }
  return namedInstrumentIcon(track, index);
}

// Every part of a score with other instruments: which are shown, and how
// each sounds. Clicking a part shows it alone; its eye adds it to the parts
// shown. While editing, the edited part (the first) is always shown and the
// eyes add other parts, drawn in grey around it.
export function PartsPanel({ names, tracks, shown, onShowChange, mix, onMixChange, onPartChange, editing, note, collapsible = false, editable = [], onEditPart, onAddPart, order, onMovePart, onRemovePart }: {
  names: string[];
  tracks: Partial<model.Track>[];
  shown: number[];
  onShowChange: (shown: number[]) => void;
  mix: PartMix[];
  onMixChange: (mix: PartMix[]) => void;
  // Renames a part or changes its sound; true once the change is made.
  onPartChange?: (index: number, change: PartChange) => boolean;
  editing: boolean;
  note?: string;
  // The editor's parts column can fold to the parts' icons.
  collapsible?: boolean;
  // Which parts can be edited, and choosing one to edit.
  editable?: boolean[];
  onEditPart?: (index: number) => void;
  onAddPart?: (opener: HTMLElement) => void;
  // The order parts are listed in (the file's), and moving or removing one.
  order?: number[];
  onMovePart?: (index: number, direction: 'up' | 'down') => void;
  onRemovePart?: (index: number, opener: HTMLElement) => void;
}) {
  const setPart = (index: number, change: Partial<PartMix>) => onMixChange(mix.map((part, at) => at === index ? { ...part, ...change } : part));
  const toggleShown = (index: number) => {
    const next = shown.includes(index) ? shown.filter(item => item !== index) : [...shown, index].sort((a, b) => a - b);
    if (next.length) onShowChange(next);
  };
  const allShown = shown.length === names.length;
  const listed = order ?? names.map((_, index) => index);
  const [detailsOpen, setDetailsOpen] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState(() => {
    try { return collapsible && localStorage.getItem(COLLAPSED_KEY) === 'true'; } catch { return false; }
  });
  const fold = (value: boolean) => {
    setCollapsed(value);
    try { localStorage.setItem(COLLAPSED_KEY, String(value)); } catch { /* storage unavailable: the choice lasts this visit */ }
  };
  if (collapsible && collapsed) return <section className="parts-panel parts-panel-collapsed" aria-label="Parts">
    <button type="button" className="parts-fold" aria-label="Expand parts" title="Expand parts" aria-expanded={false} onClick={() => fold(false)}><Icon name="chevron" size={16} /></button>
    <ul className="parts-list">
      {listed.map(index => ({ name: names[index], index })).map(({ name, index }) => <li key={index} className={`part-row${shown.includes(index) ? ' part-row-shown' : ''}${editing && index === 0 ? ' part-row-edited' : ''}${mix[index]?.mute ? ' part-row-muted' : ''}`}
        title={`${name}${editing && index === 0 ? ' (editing)' : ''}${mix[index]?.mute ? ' (muted)' : ''}`}>
        <Icon name={partInstrument(tracks[index], index)} size={22} /><span className="visually-hidden">{name}</span>
      </li>)}
    </ul>
  </section>;
  return <section className="parts-panel" aria-label="Parts">
    <div className="parts-heading">
      <span className="sidebar-section">PARTS</span>
      {collapsible && <button type="button" className="parts-fold" aria-label="Collapse parts" title="Collapse parts" aria-expanded={true} onClick={() => fold(true)}><Icon name="chevron" size={16} /></button>}
      <button type="button" className="parts-link" disabled={allShown} onClick={() => onShowChange(names.map((_, index) => index))}>Show all</button>
    </div>
    <ul className="parts-list">
      {listed.map(index => {
        const name = names[index];
        const visible = shown.includes(index);
        const edited = editing && index === 0;
        const part = mix[index] ?? { mute: false, solo: false, volume: 1 };
        return <li key={index} className={`part-row${visible ? ' part-row-shown' : ''}${edited ? ' part-row-edited' : ''}${part.mute ? ' part-row-muted' : ''}`}
          aria-current={edited ? 'true' : undefined}>
          {editing && (edited || !editable[index] || !onEditPart)
            ? <span className="part-name" title={edited ? `Editing ${name}` : name}><Icon name={partInstrument(tracks[index], index)} size={22} /><span>{name}</span>{edited && <small className="part-badge">Editing</small>}</span>
            : editing
            ? <button type="button" className="part-name" aria-label={`Edit ${name}`} title={`Edit ${name}`} onClick={() => onEditPart!(index)}>
              <Icon name={partInstrument(tracks[index], index)} size={22} /><span>{name}</span>
            </button>
            : <button type="button" className="part-name" aria-pressed={visible && shown.length === 1} title={`Show only ${name}`} onClick={() => onShowChange([index])}>
              <Icon name={partInstrument(tracks[index], index)} size={22} /><span>{name}</span>
            </button>}
          <div className="part-tools">
            {!editing && editable[index] && onEditPart && <button type="button" className="part-edit" aria-label={`Edit ${name}`} title={`Edit ${name}`}
              onClick={() => onEditPart(index)}><Icon name="edit-tools" size={15} /></button>}
            {onPartChange && <button type="button" className="part-edit" aria-label={`Rename or change the sound of ${name}`} title="Name and sound"
              aria-expanded={detailsOpen === index} onClick={() => setDetailsOpen(open => open === index ? null : index)}><Icon name="settings" size={15} /></button>}
            <label className="part-eye" title={edited ? `${name} is being edited` : visible ? `Hide ${name}` : `Show ${name}`}>
              <input type="checkbox" aria-label={`Show ${name}`} checked={visible} disabled={edited || (visible && shown.length === 1)} onChange={() => toggleShown(index)} />
              <Icon name={visible ? 'eye' : 'eye-off'} size={15} />
            </label>
          </div>
          <div className="part-mix">
            <button type="button" className="part-mute" aria-label={`Mute ${name}`} aria-pressed={part.mute} onClick={() => setPart(index, { mute: !part.mute })}>M</button>
            <button type="button" className="part-solo" aria-label={`Solo ${name}`} aria-pressed={part.solo} onClick={() => setPart(index, { solo: !part.solo })}>S</button>
            <input type="range" aria-label={`${name} volume`} min="0" max="1" step="0.05" value={part.volume} onChange={e => setPart(index, { volume: Number(e.target.value) })} />
          </div>
          {detailsOpen === index && onPartChange && <PartDetails key={`${name}-${partSound(tracks[index])}`} name={name} sound={partSound(tracks[index])}
            onMove={onMovePart && {
              up: listed.indexOf(index) > 0 ? () => onMovePart(index, 'up') : undefined,
              down: listed.indexOf(index) < listed.length - 1 ? () => onMovePart(index, 'down') : undefined,
            }}
            onRemove={onRemovePart && (opener => onRemovePart(index, opener))}
            onCancel={() => setDetailsOpen(null)}
            onSave={change => { if (!change.name && change.program === undefined) setDetailsOpen(null); else if (onPartChange(index, change)) setDetailsOpen(null); }} />}
        </li>;
      })}
    </ul>
    <div className="parts-actions">
      <button type="button" onClick={() => onMixChange(mix.map((part, index) => ({ ...part, mute: false, solo: index === 0 })))}>{names[0]} only</button>
      <button type="button" onClick={() => onMixChange(mix.map(part => ({ ...part, mute: false, solo: false })))}>Whole band</button>
      {onAddPart && <button type="button" className="parts-add" onClick={event => onAddPart(event.currentTarget)}><Icon name="add-note" size={14} />Add part…</button>}
    </div>
    {note && <p className="parts-note">{note}</p>}
  </section>;
}
