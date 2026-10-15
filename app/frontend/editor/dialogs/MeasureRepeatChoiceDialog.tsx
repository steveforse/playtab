import { useEffect, useState, type RefObject } from 'react';
import { useModalDialog } from '../useModalDialog';

export type MeasureRepeatChoice = 'after' | 'before-range' | 'replace';
export type MeasureRepeatChoiceTarget = {
  measure: number;
  range: { start: number; end: number } | null;
};

export function MeasureRepeatChoiceDialog({ target, onApply, onClose, returnFocus }: {
  target: MeasureRepeatChoiceTarget | null;
  onApply: (choice: MeasureRepeatChoice) => string | null;
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(target !== null, returnFocus);
  const rangeHasSeveralMeasures = Boolean(target?.range && target.range.end > target.range.start);
  const [choice, setChoice] = useState<MeasureRepeatChoice>('after');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!target) return;
    setChoice(rangeHasSeveralMeasures ? 'before-range' : 'after');
    setError('');
  }, [target, rangeHasSeveralMeasures]);
  const apply = () => {
    const failure = onApply(choice);
    setError(failure ?? '');
  };
  return <dialog ref={ref} className="duplicate-dialog" aria-label="Add measure repeat" onCancel={event => { event.preventDefault(); onClose(); }}>
    {target && <>
      <h2>Add measure repeat</h2>
      <p>Choose how to write the repeat for measure {target.measure}.</p>
      <fieldset className="measure-repeat-choices">
        <legend>Repeat placement</legend>
        <label><input type="radio" name="measure-repeat-choice" value="after" checked={choice === 'after'}
          onChange={() => { setChoice('after'); setError(''); }} />
          <span><strong>Insert a repeat measure after</strong><small>Add a new measure that repeats measure {target.measure}.</small></span></label>
        <label aria-disabled={!rangeHasSeveralMeasures || undefined}><input type="radio" name="measure-repeat-choice" value="before-range"
          checked={choice === 'before-range'} disabled={!rangeHasSeveralMeasures}
          onChange={() => { setChoice('before-range'); setError(''); }} />
          <span><strong>Insert repeats in the selected range</strong><small>{rangeHasSeveralMeasures && target.range
            ? `Keep measure ${target.range.start}, then insert a repeat before each following measure through ${target.range.end}.`
            : 'Select a range of at least two measures to use this option.'}</small></span></label>
        <label aria-disabled={target.measure === 1 || undefined}><input type="radio" name="measure-repeat-choice" value="replace" checked={choice === 'replace'}
          disabled={target.measure === 1} onChange={() => { setChoice('replace'); setError(''); }} />
          <span><strong>Show this measure as a repeat</strong><small>{target.measure === 1
            ? 'The first measure has nothing before it to repeat.'
            : `Write measure ${target.measure} as a repeat of measure ${target.measure - 1}.`}</small></span></label>
      </fieldset>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="duplicate-dialog-actions"><button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="primary" disabled={choice === 'replace' && target.measure === 1}
          onClick={apply}>Add repeat</button></div>
    </>}
  </dialog>;
}
