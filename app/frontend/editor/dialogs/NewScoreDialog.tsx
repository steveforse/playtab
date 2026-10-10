import { useEffect, useState, type RefObject } from 'react';
import { OPEN_G_TUNING } from '../../music/musicxml';
import { INSTRUMENT_PRESETS } from '../../music/instruments';
import { MAX_MEASURES } from '../../music/score';
import { TuningPicker } from '../TuningPicker';
import { useModalDialog } from '../useModalDialog';

// The first instrument is the part edited; the others are added as parts.
export type NewScoreDraft = { title: string; tempo: string; numerator: string; denominator: string; measures: string; tuning: number[];
  // Where a banjo's 5th string starts: fret 5, or a long neck's 8.
  fifthNut: number; instrument: string; others: string[] };
const defaults = (): NewScoreDraft => ({ title: 'Untitled', tempo: '96', numerator: '4', denominator: '4', measures: '8', tuning: [...OPEN_G_TUNING],
  fifthNut: 5, instrument: 'banjo', others: [] });

// A blank score's title, tempo, meter, length and tuning. onCreate returns
// a validation error, or null once the App takes over (unsaved-work guard).
export function NewScoreDialog({ open, onCreate, onClose, returnFocus }: {
  open: boolean; onCreate: (draft: NewScoreDraft) => string | null; onClose: () => void; returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(open, returnFocus);
  const [newScoreDraft, setNewScoreDraft] = useState<NewScoreDraft>(defaults);
  const [newScoreError, setNewScoreError] = useState('');
  useEffect(() => { if (open) { setNewScoreDraft(defaults()); setNewScoreError(''); } }, [open]);
  return (
  <dialog ref={ref} className="duplicate-dialog settings-dialog" aria-label="New score" onCancel={event => { event.preventDefault(); onClose(); }}>
    {open && <>
    <h2>New score</h2>
    <label className="anchor-text">Title<input aria-label="New score title" data-dialog-first="" maxLength={160} value={newScoreDraft.title}
      onChange={event => { setNewScoreError(''); setNewScoreDraft(draft => ({ ...draft, title: event.target.value })); }} /></label>
    <div className="insert-dialog-fields">
      <label>Tempo (BPM)<input aria-label="New score tempo" type="number" inputMode="numeric" min={30} max={240} value={newScoreDraft.tempo}
        onChange={event => { setNewScoreError(''); setNewScoreDraft(draft => ({ ...draft, tempo: event.target.value })); }} /></label>
      <label>Measures<input aria-label="New score measures" type="number" inputMode="numeric" min={1} max={MAX_MEASURES} value={newScoreDraft.measures}
        onChange={event => { setNewScoreError(''); setNewScoreDraft(draft => ({ ...draft, measures: event.target.value })); }} /></label>
      <label>Beats<select aria-label="New score beats" value={newScoreDraft.numerator} onChange={event => setNewScoreDraft(draft => ({ ...draft, numerator: event.target.value }))}>
        {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
      <label>Beat unit<select aria-label="New score beat unit" value={newScoreDraft.denominator} onChange={event => setNewScoreDraft(draft => ({ ...draft, denominator: event.target.value }))}>
        {[2, 4, 8, 16].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
    </div>
    <fieldset className="settings-section new-score-band"><legend>Band</legend>
      <label className="anchor-text">Instrument<select aria-label="New score instrument" value={newScoreDraft.instrument}
        onChange={event => { const chosen = INSTRUMENT_PRESETS.find(item => item.id === event.target.value); if (chosen) { setNewScoreError(''); setNewScoreDraft(draft => ({ ...draft, instrument: chosen.id, tuning: [...chosen.tuning], fifthNut: 5 })); } }}>
        {INSTRUMENT_PRESETS.filter(item => !item.drums).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <div className="new-score-others" role="group" aria-label="Other parts">
        <span>Other parts</span>
        {INSTRUMENT_PRESETS.map(item => <label key={item.id}><input type="checkbox" checked={newScoreDraft.others.includes(item.id)}
          onChange={event => { const checked = event.target.checked; setNewScoreDraft(draft => ({ ...draft, others: checked ? [...draft.others, item.id] : draft.others.filter(id => id !== item.id) })); }} />{item.name}</label>)}
      </div>
    </fieldset>
    <fieldset className="settings-section settings-tuning"><legend>Tuning</legend>
      <TuningPicker label="new score" tuning={newScoreDraft.tuning} nut={newScoreDraft.instrument === 'banjo' ? newScoreDraft.fifthNut : undefined}
        onChange={(tuning, _capo, nut) => { setNewScoreError(''); setNewScoreDraft(draft => ({ ...draft, tuning, fifthNut: nut ?? draft.fifthNut })); }} />
    </fieldset>
    {newScoreError && <p className="alert" role="alert">{newScoreError}</p>}
    <div className="duplicate-dialog-actions">
      <button type="button" onClick={() => onClose()}>Cancel</button>
      <button type="button" onClick={() => setNewScoreError(onCreate(newScoreDraft) ?? '')}>Create score</button>
    </div>
    </>}
  </dialog>
  );
}
