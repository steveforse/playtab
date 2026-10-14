import { useEffect, useState, type RefObject } from 'react';
import type { MusicXmlPreview } from '../../music/musicxml';
import { changeMusicXmlMeasureLength, restoreMusicXmlMeasureLength } from '../../music/musicxml-editor';
import { useModalDialog } from '../useModalDialog';

type PickupDraft = { numerator: number; denominator: 2 | 4 | 8 | 16 | 32 | 64 };

// The measure's actual length (measure is 1-based; measure 1 is the pickup); onApply returns an error or null.
// A length shorter than the time signature shortens the measure; exactly its time signature restores it.
export function PickupDialog({ target, onApply, onClose, returnFocus }: {
  target: { base: MusicXmlPreview; measure: number } | null; onApply: (source: string) => string | null; onClose: () => void; returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(target !== null, returnFocus);
  const [draft, setDraft] = useState<PickupDraft>({ numerator: 1, denominator: 8 });
  const [applyError, setApplyError] = useState('');
  useEffect(() => { if (target) { setDraft({ numerator: 1, denominator: 8 }); setApplyError(''); } }, [target]);
  const preview = (() => {
    if (!target) return null;
    const index = target.measure - 1;
    const master = target.base.score.masterBars[index];
    const full = draft.numerator * master.timeSignatureDenominator === master.timeSignatureNumerator * draft.denominator;
    try {
      return { source: full ? restoreMusicXmlMeasureLength(target.base.source, target.base.score, index)
        : changeMusicXmlMeasureLength(target.base.source, target.base.score, index, draft.numerator, draft.denominator), error: '' };
    } catch (failure) { return { source: null, error: (failure as Error).message }; }
  })();
  const pickup = target?.measure === 1;
  return <dialog ref={ref} className="duplicate-dialog" aria-label={pickup ? 'Pickup' : 'Measure length'} onCancel={event => { event.preventDefault(); onClose(); }}>
    {target && <>
      <h2>{pickup ? 'Pickup length' : `Measure ${target.measure} length`}</h2>
      <p>Set this measure’s actual length: shorter than its time signature shortens it, and the full time signature restores it.</p>
      <div className="insert-dialog-fields">
        <label>Numerator<input data-dialog-first type="number" min={1} step={1} value={draft.numerator}
          onChange={event => { setApplyError(''); setDraft(current => ({ ...current, numerator: Number(event.target.value) })); }} /></label>
        <label>Denominator<select value={draft.denominator}
          onChange={event => { setApplyError(''); setDraft(current => ({ ...current, denominator: Number(event.target.value) as PickupDraft['denominator'] })); }}>
          {[2, 4, 8, 16, 32, 64].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      </div>
      {preview?.error && <p className="alert" role="alert">{preview.error}</p>}
      {applyError && <p className="alert" role="alert">{applyError}</p>}
      <div className="duplicate-dialog-actions"><button type="button" onClick={onClose}>Cancel</button>
        {/* the block renders only with a target, so preview exists; disabled exactly when its source is null */}
        <button type="button" disabled={!preview?.source} onClick={() => setApplyError(onApply(preview!.source!) ?? '')}>Apply</button></div>
    </>}
  </dialog>;
}
