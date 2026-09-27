import { useEffect, useState, type RefObject } from 'react';
import type { Feel, FeelInfo } from '../../music/musicxml-editor';
import { useModalDialog } from '../useModalDialog';

export type FeelDialogTarget = { measure: number; info: FeelInfo };

const FEELS: [Feel, string][] = [['straight', 'Straight eighths'], ['swing', 'Swung eighths (2:1)'], ['dotted', 'Dotted eighths (3:1)']];
const feelName = (feel: Feel) => ({ straight: 'straight eighths', swing: 'swung eighths', dotted: 'dotted eighths' })[feel];

// onApply returns an error message to show, or null once the feel is set.
export function FeelDialog({ target, onApply, onClose, returnFocus }: {
  target: FeelDialogTarget | null; onApply: (feel: Feel | null) => string | null; onClose: () => void; returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(target !== null, returnFocus);
  const [draft, setDraft] = useState<Feel>('straight');
  const [error, setError] = useState('');
  useEffect(() => { if (target) { setDraft(target.info.feel); setError(''); } }, [target]);
  const apply = (feel: Feel | null) => setError(onApply(feel) ?? '');
  return <dialog ref={ref} className="duplicate-dialog" aria-label="Change feel" onCancel={event => { event.preventDefault(); onClose(); }}>
    {target && <>
      <h2>Change feel</h2>
      {target.info.opening ? <p>Measure 1 uses the opening feel ({feelName(target.info.feel)}). Change it in Score settings.</p> : <>
        <p>From measure {target.measure} on. {target.info.local
          ? `The feel changes to ${feelName(target.info.feel)} here; without the change, ${feelName(target.info.inherited)} continue.`
          : `${feelName(target.info.inherited)[0].toUpperCase()}${feelName(target.info.inherited).slice(1)} continue here from earlier in the score.`}</p>
        <label className="anchor-text">Feel<select aria-label="Feel from this measure" data-dialog-first="" value={draft}
          onChange={event => { setError(''); setDraft(event.target.value as Feel); }}>
          {FEELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </>}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="duplicate-dialog-actions">
        <button type="button" data-dialog-first={target.info.opening ? '' : undefined} onClick={onClose}>Cancel</button>
        {!target.info.opening && target.info.local && <button type="button" onClick={() => apply(null)}>Remove feel change</button>}
        {!target.info.opening && <button type="button" onClick={() => apply(draft)}>Apply feel</button>}
      </div>
    </>}
  </dialog>;
}
