import { useEffect, useState, type RefObject } from 'react';
import { INSTRUMENT_PRESETS, type InstrumentPreset } from '../../music/instruments';
import { PART_NAME_LIMIT, type NewPart } from '../../music/editor/parts';
import { SoundOptions } from '../../PartsPanel';
import { TuningPicker } from '../TuningPicker';
import { useModalDialog } from '../useModalDialog';

type AddPartDraft = { instrument: string; name: string; tuning: number[]; capo: number; program: number };

// A name no other part has: "Guitar", then "Guitar 2".
export function unusedPartName(name: string, taken: string[]) {
  const names = new Set(taken.map(item => item.trim().toLowerCase()));
  if (!names.has(name.toLowerCase())) return name;
  let number = 2;
  while (names.has(`${name} ${number}`.toLowerCase())) number++;
  return `${name} ${number}`;
}

const draftFor = (preset: InstrumentPreset, taken: string[]): AddPartDraft =>
  ({ instrument: preset.id, name: unusedPartName(preset.name, taken), tuning: [...preset.tuning], capo: 0, program: preset.program });

// Adds another instrument's part: every measure a rest, ready to fill in.
export function AddPartDialog({ open, partNames, onAdd, onClose, returnFocus }: {
  open: boolean; partNames: string[]; onAdd: (part: NewPart) => string | null; onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(open, returnFocus);
  const [draft, setDraft] = useState<AddPartDraft>(() => draftFor(INSTRUMENT_PRESETS[1], partNames));
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setDraft(draftFor(INSTRUMENT_PRESETS[1], partNames)); setError(''); } }, [open]);
  const preset = INSTRUMENT_PRESETS.find(item => item.id === draft.instrument) ?? INSTRUMENT_PRESETS[1];
  const update = (changes: Partial<AddPartDraft>) => { setError(''); setDraft(current => ({ ...current, ...changes })); };
  const add = () => setError(onAdd({ name: draft.name, tuning: draft.tuning, program: draft.program, drums: preset.drums, capo: preset.drums ? 0 : draft.capo }) ?? '');
  return <dialog ref={ref} className="duplicate-dialog settings-dialog add-part-dialog" aria-label="Add part" onCancel={event => { event.preventDefault(); onClose(); }}>
    {open && <>
    <h2>Add part</h2>
    <p>The new part has a rest in every measure, with the score's time signatures and repeats.</p>
    <fieldset className="settings-section"><legend>Instrument</legend>
      <label className="anchor-text">Instrument<select aria-label="Instrument" data-dialog-first value={draft.instrument}
        onChange={event => { const chosen = INSTRUMENT_PRESETS.find(item => item.id === event.target.value); if (chosen) { setError(''); setDraft(draftFor(chosen, partNames)); } }}>
        {INSTRUMENT_PRESETS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label className="anchor-text">Part name<input aria-label="Part name" maxLength={PART_NAME_LIMIT} value={draft.name} onChange={event => update({ name: event.target.value })} /></label>
      {!preset.drums && <label className="anchor-text">Sound<select aria-label="Part sound" value={draft.program} onChange={event => update({ program: Number(event.target.value) })}><SoundOptions /></select></label>}
      {!preset.drums && <label className="anchor-text">Capo<select aria-label="Capo" value={draft.capo} onChange={event => update({ capo: Number(event.target.value) })}>
        <option value={0}>None</option>
        {Array.from({ length: 12 }, (_, index) => index + 1).map(fret => <option key={fret} value={fret}>Fret {fret}</option>)}
      </select></label>}
    </fieldset>
    {preset.drums
      ? <p className="settings-hint">A drum part has a lane each for the hi-hat, snare and bass drum. Choose other drums for its lanes in Score settings.</p>
      : <fieldset className="settings-section settings-tuning"><legend>Tuning</legend>
        <TuningPicker tuning={draft.tuning} onChange={tuning => update({ tuning })} />
      </fieldset>}
    {error && <p className="alert" role="alert">{error}</p>}
    <div className="duplicate-dialog-actions">
      <button type="button" onClick={onClose}>Cancel</button>
      <button type="button" onClick={add}>Add part</button>
    </div>
    </>}
  </dialog>;
}

// Removing a part: a destructive confirmation that focuses Cancel.
export function RemovePartDialog({ pending, onConfirm, onClose, returnFocus }: {
  pending: { name: string; notes: number; edited: boolean } | null; onConfirm: () => void; onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(pending !== null, returnFocus);
  return <dialog ref={ref} className="duplicate-dialog" aria-label="Remove part" onCancel={event => { event.preventDefault(); onClose(); }}>
    {pending && <>
      <h2>Remove {pending.name}?</h2>
      <p>This removes the part and its {pending.notes} {pending.notes === 1 ? 'note' : 'notes'} from the score. Undo can restore it during this editing session.</p>
      {pending.edited && <p>You are editing this part; another part will be edited instead.</p>}
      <div className="duplicate-dialog-actions"><button type="button" data-dialog-first onClick={onClose}>Cancel</button><button type="button" onClick={onConfirm}>Remove part</button></div>
    </>}
  </dialog>;
}
