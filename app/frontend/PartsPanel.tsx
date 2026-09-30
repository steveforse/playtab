import { useState, type FormEvent } from 'react';
import type { model } from '@coderline/alphatab';
import { COMMON_BAND_SOUNDS, GENERAL_MIDI_FAMILIES, GENERAL_MIDI_SOUNDS } from './music/general-midi';
import { Icon, type IconName } from './ui/icons';

export type PartMix = { mute: boolean; solo: boolean; volume: number };
export type PartChange = { name?: string; program?: number };

// The sound a part plays: its General MIDI program, or null for drums,
// which play General MIDI's drum kit.
export function partSound(track: Partial<model.Track> | undefined): number | null {
  if (!track || track.playbackInfo?.primaryChannel === 9) return null;
  return track.playbackInfo?.program ?? null;
}

function SoundOptions() {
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
function PartDetails({ name, sound, onSave, onCancel }: { name: string; sound: number | null; onSave: (change: PartChange) => void; onCancel: () => void }) {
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
      : <label>Sound <select aria-label="Part sound" value={draftSound ?? 0} onChange={e => setDraftSound(Number(e.target.value))}><SoundOptions /></select></label>}
    <div className="part-details-actions">
      <button type="button" onClick={onCancel}>Cancel</button>
      <button type="submit" className="primary">Save</button>
    </div>
  </form>;
}

// The instrument a part is played on, from its name or General MIDI program,
// for the icon beside it.
export function partInstrument(track: Partial<model.Track> | undefined, index: number): IconName {
  if (!track) return index === 0 ? 'instrument-banjo' : 'instrument-other';
  const channel = track.playbackInfo?.primaryChannel;
  if (channel === 9 || track.staves?.some(staff => staff.isPercussion)) return 'instrument-drums';
  const name = (track.name ?? '').toLowerCase();
  const program = track.playbackInfo?.program;
  // TablEdit writes harmonica and keyboard parts on banjo or guitar tuned
  // tracks, so the name comes before the tuning.
  if (/harmonica|harp|piano|keys|keyboard|organ|accordion|voice|vocal|flute|whistle|horn|sax/.test(name)) return 'instrument-other';
  if (/banjo|bjo/.test(name)) return 'instrument-banjo';
  if (/bass|contrabass/.test(name)) return 'instrument-bass';
  if (/mandolin|mando|bouzouki/.test(name)) return 'instrument-mandolin';
  if (/fiddle|violin|viola|cello/.test(name)) return 'instrument-fiddle';
  if (/drum|perc|snare|cajon|tom\b/.test(name)) return 'instrument-drums';
  if (/guitar|gtr|dobro|resonator|ukulele|uke/.test(name)) return 'instrument-guitar';
  if (program === 105) return 'instrument-banjo';
  if (program !== undefined && program >= 32 && program <= 39) return 'instrument-bass';
  if (program !== undefined && program >= 40 && program <= 43) return 'instrument-fiddle';
  if (program !== undefined && program >= 24 && program <= 31) return 'instrument-guitar';
  if (index === 0 || (track.staves?.[0]?.tuning?.length ?? 0) === 5) return 'instrument-banjo';
  return 'instrument-other';
}

// Every part of a score with other instruments: which are shown, and how
// each sounds. Clicking a part shows it alone; its eye adds it to the parts
// shown. While editing only the banjo part is shown, so only the mix changes.
export function PartsPanel({ names, tracks, shown, onShowChange, mix, onMixChange, onPartChange, editing, note }: {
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
}) {
  const setPart = (index: number, change: Partial<PartMix>) => onMixChange(mix.map((part, at) => at === index ? { ...part, ...change } : part));
  const toggleShown = (index: number) => {
    const next = shown.includes(index) ? shown.filter(item => item !== index) : [...shown, index].sort((a, b) => a - b);
    if (next.length) onShowChange(next);
  };
  const allShown = shown.length === names.length;
  const [detailsOpen, setDetailsOpen] = useState<number | null>(null);
  return <section className="parts-panel" aria-label="Parts">
    <div className="parts-heading">
      <span className="sidebar-section">PARTS</span>
      {!editing && <button type="button" className="parts-link" disabled={allShown} onClick={() => onShowChange(names.map((_, index) => index))}>Show all</button>}
    </div>
    <ul className="parts-list">
      {names.map((name, index) => {
        const visible = editing ? index === 0 : shown.includes(index);
        const part = mix[index] ?? { mute: false, solo: false, volume: 1 };
        return <li key={index} className={`part-row${visible ? ' part-row-shown' : ''}${part.mute ? ' part-row-muted' : ''}`}>
          {editing
            ? <span className="part-name"><Icon name={partInstrument(tracks[index], index)} size={22} /><span>{name}</span></span>
            : <button type="button" className="part-name" aria-pressed={visible && shown.length === 1} title={`Show only ${name}`} onClick={() => onShowChange([index])}>
              <Icon name={partInstrument(tracks[index], index)} size={22} /><span>{name}</span>
            </button>}
          <div className="part-tools">
            {onPartChange && <button type="button" className="part-edit" aria-label={`Rename or change the sound of ${name}`} title="Name and sound"
              aria-expanded={detailsOpen === index} onClick={() => setDetailsOpen(open => open === index ? null : index)}><Icon name="settings" size={15} /></button>}
            {!editing && <label className="part-eye" title={visible ? `Hide ${name}` : `Show ${name}`}>
              <input type="checkbox" aria-label={`Show ${name}`} checked={visible} disabled={visible && shown.length === 1} onChange={() => toggleShown(index)} />
              <Icon name={visible ? 'eye' : 'eye-off'} size={15} />
            </label>}
          </div>
          <div className="part-mix">
            <button type="button" className="part-mute" aria-label={`Mute ${name}`} aria-pressed={part.mute} onClick={() => setPart(index, { mute: !part.mute })}>M</button>
            <button type="button" className="part-solo" aria-label={`Solo ${name}`} aria-pressed={part.solo} onClick={() => setPart(index, { solo: !part.solo })}>S</button>
            <input type="range" aria-label={`${name} volume`} min="0" max="1" step="0.05" value={part.volume} onChange={e => setPart(index, { volume: Number(e.target.value) })} />
          </div>
          {detailsOpen === index && onPartChange && <PartDetails key={`${name}-${partSound(tracks[index])}`} name={name} sound={partSound(tracks[index])}
            onCancel={() => setDetailsOpen(null)}
            onSave={change => { if (!change.name && change.program === undefined) setDetailsOpen(null); else if (onPartChange(index, change)) setDetailsOpen(null); }} />}
        </li>;
      })}
    </ul>
    <div className="parts-actions">
      <button type="button" onClick={() => onMixChange(mix.map((part, index) => ({ ...part, mute: false, solo: index === 0 })))}>{names[0]} only</button>
      <button type="button" onClick={() => onMixChange(mix.map(part => ({ ...part, mute: false, solo: false })))}>Whole band</button>
    </div>
    {note && <p className="parts-note">{note}</p>}
  </section>;
}
