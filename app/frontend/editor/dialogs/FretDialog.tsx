import type { RefObject } from 'react';
import { useModalDialog } from '../useModalDialog';

export function FretDialog({ open, value, error, onChange, onApply, onClose, returnFocus }: {
  open: boolean; value: string; error: string; onChange: (value: string) => void; onApply: () => void;
  onClose: () => void; returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(open, returnFocus, '[data-dialog-first]');
  return <dialog ref={ref} className="fret-dialog" aria-label="Edit fret" onCancel={event => { event.preventDefault(); onClose(); }}>
    {open && <>
      <h2>Edit fret</h2>
      {error && <p className="alert" role="alert">{error}</p>}
      <form onSubmit={event => { event.preventDefault(); onApply(); }}>
        <label>Fret<input data-dialog-first aria-label="Fret" type="text" inputMode="numeric" autoComplete="off"
          value={value} onChange={event => onChange(event.currentTarget.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); onApply(); } }} /></label>
        <div className="fret-dialog-actions"><button type="button" onClick={onClose}>Cancel</button>
          <button type="submit">Apply</button></div>
      </form>
    </>}
  </dialog>;
}
