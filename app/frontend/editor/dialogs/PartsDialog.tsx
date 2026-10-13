import { useEffect, useState, type RefObject } from 'react';
import type { MusicXmlPreview } from '../../music/musicxml';
import { applyMusicXmlScoreSettings, CAPO_LIMIT, defaultFifthCapo, type ScoreSettingsInfo, type TuningMode } from '../../music/musicxml-editor';
import { TuningPicker } from '../TuningPicker';
import { PART_NAME_LIMIT, setPartInstrument } from '../../music/editor/parts';
import { partSound, SoundOptions } from '../../PartsPanel';
import { useModalDialog } from '../useModalDialog';

// The edited part's name as the file has it.
const partNameOf = (base: MusicXmlPreview) => (base.score.tracks[0]?.name ?? '').replaceAll(' ', ' ').trim() || 'Banjo';

export type PartsDraft = { partName: string; sound: number | null; tuning: number[]; mode: TuningMode; capo: number; fifthCapo: number | null; fifthNut: number };
type Candidate = { source: string; tuningRange: { first: number; last: number } };

/**
 * The score's parts in one place: Add part at the top, a dropdown to choose
 * the part, and that part's name, sound, tuning and capo below. Choosing a
 * part makes it the edited part (as clicking it in the parts list does), so
 * its settings are the ones the editor already works on. Apply keeps the
 * dialog open, to go on to the next part.
 */
export function PartsDialog({ target, names, order, notice, onSelect, onAdd, onRemove, onApply, onClose, returnFocus }: {
  target: { base: MusicXmlPreview; info: ScoreSettingsInfo } | null;
  // Every part's name by track index (the edited part is track 0), and the
  // order the file lists them in, so the dropdown does not reshuffle.
  names: string[]; order: number[]; notice: string;
  // Remove asks for confirmation (in the App) before the chosen part goes.
  onSelect: (trackIndex: number) => void; onAdd: (opener: HTMLElement) => void; onRemove: (opener: HTMLElement) => void;
  onApply: (candidate: Candidate, draft: PartsDraft) => string | null; onClose: () => void; returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(target !== null, returnFocus);
  const [draft, setDraft] = useState<PartsDraft>({ partName: '', sound: null, tuning: [], mode: 'frets', capo: 0, fifthCapo: null, fifthNut: 5 });
  const [error, setError] = useState('');
  useEffect(() => {
    if (!target) return;
    const { base, info } = target;
    setDraft({ partName: partNameOf(base), sound: partSound(base.score.tracks[0]), tuning: [...info.tuning], mode: 'frets', capo: info.capo,
      fifthCapo: info.fifthCapo, fifthNut: info.fifthNut });
    setError('');
  }, [target]);
  const update = (changes: Partial<PartsDraft>) => { setError(''); setDraft(current => ({ ...current, ...changes })); };
  return (
  <dialog ref={ref} className="duplicate-dialog settings-dialog parts-dialog" aria-label="Parts" onCancel={event => { event.preventDefault(); onClose(); }}>
    {target && (() => {
      const { base, info } = target;
      const tuningChanged = draft.tuning.some((value, index) => value !== info.tuning[index]);
      // The 5th-string capo is a five-string banjo's; a drum part has lanes
      // of drums and no capo.
      const drums = base.score.tracks[0]?.playbackInfo?.primaryChannel === 9;
      const banjo = info.tuning.length === 5 && !drums;
      let candidate: Candidate | null = null;
      let problem = '';
      try {
        // Only this part's settings change; the score's own stay as they are.
        const settings = applyMusicXmlScoreSettings(base.source, base.score, { title: info.title, tempo: info.tempo, tuning: draft.tuning, mode: draft.mode,
          capo: draft.capo, fifthCapo: draft.fifthCapo, fifthNut: banjo ? draft.fifthNut : undefined });
        // The part's name and sound are in its part-list entry.
        const partId = base.partIds?.[0];
        const renamed = draft.partName.trim() !== partNameOf(base);
        const resounded = draft.sound !== null && draft.sound !== partSound(base.score.tracks[0]);
        candidate = partId && (renamed || resounded)
          ? { ...settings, source: setPartInstrument(settings.source, partId, { name: renamed ? draft.partName : undefined, program: resounded ? draft.sound! : undefined }) }
          : settings;
      } catch (failure) { problem = (failure as Error).message; }
      const last = info.tuningRange.last;
      const measures = base.score.masterBars.length;
      return <>
        <h2>Parts</h2>
        <div className="parts-dialog-head">
          <button type="button" className="parts-dialog-add" onClick={event => onAdd(event.currentTarget)}>＋ Add part…</button>
          <label className="anchor-text">Part<select aria-label="Part" data-dialog-first value={0} onChange={event => onSelect(Number(event.target.value))}>
            {order.map(index => <option key={index} value={index}>{names[index]}</option>)}
          </select></label>
          <button type="button" className="parts-dialog-remove" disabled={names.length < 2} title={names.length < 2 ? 'A score needs at least one part' : undefined}
            onClick={event => onRemove(event.currentTarget)}>Remove part…</button>
        </div>
        <fieldset className="settings-section settings-part"><legend>Name and sound</legend>
          <label className="anchor-text">Part name<input aria-label="Part name" maxLength={PART_NAME_LIMIT} value={draft.partName}
            onChange={event => update({ partName: event.target.value })} /></label>
          {draft.sound !== null && <label className="anchor-text">Sound<select aria-label="Part sound" value={draft.sound}
            onChange={event => update({ sound: Number(event.target.value) })}><SoundOptions /></select></label>}
        </fieldset>
        <fieldset className="settings-section settings-tuning"><legend>{drums ? 'Drum lanes' : 'Tuning'}</legend>
          <TuningPicker drums={drums} tuning={draft.tuning} capo={draft.capo} nut={banjo ? draft.fifthNut : undefined}
            onChange={(tuning, capo = draft.capo, nut = draft.fifthNut) => update(capo === draft.capo && nut === draft.fifthNut ? { tuning }
              : { tuning, capo, fifthNut: nut, fifthCapo: defaultFifthCapo(capo, nut) })}>
          <div className="settings-mode" role="radiogroup" aria-label="When tuning changes">
            <label><input type="radio" name="tuning-mode" checked={draft.mode === 'frets'} onChange={() => update({ mode: 'frets' })} />{drums ? 'Keep hits on their lanes (drums change)' : 'Keep frets (pitches change)'}</label>
            <label><input type="radio" name="tuning-mode" checked={draft.mode === 'pitches'} onChange={() => update({ mode: 'pitches' })} />{drums ? 'Keep each hit\'s drum' : 'Keep pitches (frets change)'}</label>
          </div>
          </TuningPicker>
          <p className="settings-hint">{tuningChanged ? 'Tuning applies to' : 'A tuning change would apply to'} measures 1–{last}{last < measures ? `; measure ${last + 1} changes tuning again and is not affected` : ''}.</p>
        </fieldset>
        {!drums && <fieldset className="settings-section settings-capo"><legend>Capo</legend>
          <label className="anchor-text">Capo<select aria-label="Capo" value={draft.capo}
            onChange={event => { const capo = Number(event.target.value); update({ capo, fifthCapo: defaultFifthCapo(capo, draft.fifthNut) }); }}>
            <option value={0}>None</option>
            {Array.from({ length: CAPO_LIMIT }, (_, index) => index + 1).map(fret => <option key={fret} value={fret}>Fret {fret}</option>)}
          </select></label>
          {banjo && <label className="anchor-text">5th-string capo<select aria-label="5th-string capo" value={draft.fifthCapo ?? ''}
            onChange={event => update({ fifthCapo: event.target.value ? Number(event.target.value) : null })}>
            <option value="">None</option>
            {Array.from({ length: 12 }, (_, index) => index + draft.fifthNut + 1).map(fret => <option key={fret} value={fret}>Fret {fret}</option>)}
          </select></label>}
          <p className="settings-hint">Frets are relative to the capo.{banjo ? ` The 5th-string capo follows at capo + ${draft.fifthNut}.` : ''}</p>
        </fieldset>}
        {problem && <p className="alert" role="alert">{problem}</p>}
        {error && <p className="alert" role="alert">{error}</p>}
        {notice && !problem && !error && <p className="settings-notice" role="status">{notice}</p>}
        <div className="duplicate-dialog-actions">
          <button type="button" onClick={() => onClose()}>Close</button>
          {/* disabled exactly when candidate is null, so the handler only runs with a candidate */}
          <button type="button" disabled={!candidate} onClick={() => setError(onApply(candidate!, draft) ?? '')}>Apply settings</button>
        </div>
      </>;
    })()}
  </dialog>
  );
}
