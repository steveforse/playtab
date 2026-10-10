import { useEffect, useState, type RefObject } from 'react';
import type { MusicXmlPreview } from '../../music/musicxml';
import { ANCHOR_TEXT_LIMIT, applyMusicXmlScoreSettings, CAPO_LIMIT, defaultFifthCapo, TEMPO_LIMITS,
  type Feel, type ScoreSettingsInfo, type TuningMode } from '../../music/musicxml-editor';
import { TuningPicker } from '../TuningPicker';
import { PART_NAME_LIMIT, setPartInstrument } from '../../music/editor/parts';
import { partSound, SoundOptions } from '../../PartsPanel';
import { defaultScoreDisplay, scoreFaces, scoreFontFamilies, type ScoreDisplay, type ScoreFaceId } from '../../appearance';

// The edited part's name as the file has it.
const partNameOf = (base: MusicXmlPreview) => (base.score.tracks[0]?.name ?? '').replaceAll('\u00a0', ' ').trim() || 'Banjo';
import { useModalDialog } from '../useModalDialog';

export type SettingsDraft = { title: string; subtitle: string; composer: string; arranger: string; tempo: string; feel: Feel; keyFifths: number;
  tuning: number[]; mode: TuningMode; capo: number; fifthCapo: number | null; fifthNut: number; partName: string; sound: number | null } & ScoreDisplay;

// The score's typefaces, sans first, each group alphabetical.
const faceIds = (Object.keys(scoreFaces) as ScoreFaceId[]).sort((a, b) => scoreFaces[a].label.localeCompare(scoreFaces[b].label));
const faceGroups = [{ id: 'sans', label: 'Sans serif' }, { id: 'serif', label: 'Serif' }] as const;
type Candidate = { source: string; tuningRange: { first: number; last: number } };

const KEYS = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];
const MAJOR = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
const MINOR = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'];
const keyName = (fifths: number) => `${MAJOR[fifths + 7]} major / ${MINOR[fifths + 7]} minor`;

// Title, credits, tempo, feel, key, tuning and capo as one transaction. The
// candidate is computed live so invalid input disables Apply; onApply
// returns an error.
export function SettingsDialog({ target, display = defaultScoreDisplay, onApply, onClose, returnFocus }: {
  target: { base: MusicXmlPreview; info: ScoreSettingsInfo } | null; display?: ScoreDisplay; onApply: (candidate: Candidate, draft: SettingsDraft) => string | null;
  onClose: () => void; returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useModalDialog(target !== null, returnFocus);
  const [draft, setDraft] = useState<SettingsDraft>({ title: '', subtitle: '', composer: '', arranger: '', tempo: '', feel: 'straight', keyFifths: 0,
    tuning: [], mode: 'frets', capo: 0, fifthCapo: null, fifthNut: 5, partName: '', sound: null, ...defaultScoreDisplay });
  const [settingsError, setSettingsError] = useState('');
  useEffect(() => {
    if (!target) return;
    const { info } = target;
    setDraft({ title: target.base.score.title, subtitle: info.subtitle, composer: info.composer, arranger: info.arranger, tempo: String(info.tempo),
      feel: info.feel, keyFifths: info.keyFifths, tuning: [...info.tuning], mode: 'frets', capo: info.capo, fifthCapo: info.fifthCapo, fifthNut: info.fifthNut,
      partName: partNameOf(target.base), sound: partSound(target.base.score.tracks[0]), scoreFace: display.scoreFace, scoreScale: display.scoreScale });
    setSettingsError('');
  }, [target]);
  const update = (changes: Partial<SettingsDraft>) => { setSettingsError(''); setDraft(current => ({ ...current, ...changes })); };
  const apply = (candidate: Candidate) => setSettingsError(onApply(candidate, draft) ?? '');
  const text = (field: 'title' | 'subtitle' | 'composer' | 'arranger', label: string, first = false) =>
    <label className="anchor-text">{label}<input aria-label={label} data-dialog-first={first ? '' : undefined} maxLength={ANCHOR_TEXT_LIMIT} value={draft[field]}
      onChange={event => update({ [field]: event.target.value })} /></label>;
  return (
  <dialog ref={ref} className="duplicate-dialog settings-dialog" aria-label="Score settings" onCancel={event => { event.preventDefault(); onClose(); }}>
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
        const settings = applyMusicXmlScoreSettings(base.source, base.score, { title: draft.title, tempo: Number(draft.tempo), tuning: draft.tuning, mode: draft.mode,
          subtitle: draft.subtitle, composer: draft.composer, arranger: draft.arranger, feel: draft.feel, keyFifths: draft.keyFifths,
          capo: draft.capo, fifthCapo: draft.fifthCapo, fifthNut: banjo ? draft.fifthNut : undefined });
        // The edited part's name and sound are in its part-list entry.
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
        <h2>Score settings</h2>
        <fieldset className="settings-section settings-credits"><legend>Score</legend>
          {text('title', 'Title', true)}
          {text('subtitle', 'Subtitle')}
          {text('composer', 'Composer')}
          {text('arranger', 'Arranger')}
        </fieldset>
        <fieldset className="settings-section settings-timing"><legend>Timing</legend>
          <label className="anchor-text">Opening tempo (BPM)<input aria-label="Opening tempo" type="number" inputMode="numeric" min={TEMPO_LIMITS.min} max={TEMPO_LIMITS.max}
            value={draft.tempo} onChange={event => update({ tempo: event.target.value })} /></label>
          <label className="anchor-text">Feel<select aria-label="Feel" value={draft.feel} onChange={event => update({ feel: event.target.value as Feel })}>
            <option value="straight">Straight eighths</option>
            <option value="swing">Swung eighths (2:1)</option>
            <option value="dotted">Dotted eighths (3:1)</option>
          </select></label>
          <label className="anchor-text">Key signature<select aria-label="Key signature" value={draft.keyFifths} onChange={event => update({ keyFifths: Number(event.target.value) })}>
            {KEYS.map(fifths => <option key={fifths} value={fifths}>{keyName(fifths)}</option>)}
          </select></label>
        </fieldset>
        <fieldset className="settings-section settings-display"><legend>Display</legend>
          <label className="anchor-text">Score typeface<select aria-label="Score typeface" value={draft.scoreFace}
            onChange={event => update({ scoreFace: event.target.value as ScoreFaceId })}>
            {faceGroups.map(group => (
              <optgroup key={group.id} label={group.label}>
                {faceIds.filter(id => scoreFaces[id].group === group.id).map(id => (
                  <option key={id} value={id}>{scoreFaces[id].note ? `${scoreFaces[id].label} — ${scoreFaces[id].note}` : scoreFaces[id].label}</option>
                ))}
              </optgroup>
            ))}
          </select></label>
          {/* A native option cannot show its own typeface, so the chosen face is sampled here. */}
          <p className="settings-face-sample" aria-hidden="true"
            style={{ fontFamily: scoreFontFamilies(draft.scoreFace).join(', '), fontSize: `${Math.round(16 * draft.scoreScale)}px` }}>
            0 2 3 5 7 12 · Lyrics and chords
          </p>
          <label className="anchor-text">Score text size<span className="settings-size">
            <input type="range" min={70} max={150} step={5} value={Math.round(draft.scoreScale * 100)} aria-label="Score text size"
              onChange={event => update({ scoreScale: Number(event.target.value) / 100 })} />
            <span className="appearance-value">{Math.round(draft.scoreScale * 100)}%</span></span></label>
          <p className="settings-hint">Text size scales the TAB numbers, lyrics, fingering and dynamics; staves keep the score's zoom.</p>
        </fieldset>
        <h3 className="settings-part-heading">Part: {partNameOf(base)}</h3>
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
        {settingsError && <p className="alert" role="alert">{settingsError}</p>}
        <div className="duplicate-dialog-actions">
          <button type="button" onClick={() => onClose()}>Cancel</button>
          <button type="button" disabled={!candidate} onClick={() => { if (candidate) apply(candidate); }}>Apply settings</button>
        </div>
      </>;
    })()}
  </dialog>
  );
}
