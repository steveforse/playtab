import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Player } from './Player';
import { demo } from './music/score';
import { defaultAppearance, scoreFontFamilies, type AppearanceSettings, type ScoreTypeface } from './appearance';

export type AppearancePanelHandle = { open: () => void };

/**
 * The appearance page: the score's typeface, with the real player as the
 * preview so the choice is judged on a score, not on a sample of text. The
 * preview mounts only while the page is open, so a closed page costs no
 * renderer instance.
 */
export const AppearancePanel = forwardRef<AppearancePanelHandle, {
  appearance: AppearanceSettings;
  onChange: (settings: AppearanceSettings) => void;
}>(function AppearancePanel({ appearance, onChange }, ref) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    // React's dialog props have no onOpen, so the events are bound directly.
    const show = () => setOpen(true);
    const hide = () => setOpen(false);
    node.addEventListener('open', show);
    node.addEventListener('close', hide);
    return () => { node.removeEventListener('open', show); node.removeEventListener('close', hide); };
  }, []);
  useImperativeHandle(ref, () => ({ open: () => dialog.current?.showModal() }), []);
  const choose = (scoreTypeface: ScoreTypeface) => onChange({ ...appearance, scoreTypeface });
  return (
    <dialog ref={dialog} className="appearance-panel">
      <form method="dialog">
        <header className="appearance-head">
          <h2>Appearance</h2>
          <button type="submit" aria-label="Close appearance settings">×</button>
        </header>
        <fieldset className="appearance-group">
          <legend>Score typeface</legend>
          <label className="appearance-choice"><input type="radio" name="score-typeface" value="sans" checked={appearance.scoreTypeface === 'sans'} onChange={() => choose('sans')} /> <span>Sans</span> <span className="appearance-face">IBM Plex Sans</span></label>
          <label className="appearance-choice"><input type="radio" name="score-typeface" value="serif" checked={appearance.scoreTypeface === 'serif'} onChange={() => choose('serif')} /> <span>Serif</span> <span className="appearance-face">Newsreader</span></label>
          <p className="appearance-note">Score text: {scoreFontFamilies(appearance.scoreTypeface).join(', ')}</p>
        </fieldset>
        <fieldset className="appearance-group">
          <legend>Score text size</legend>
          <label className="appearance-choice appearance-size"><input type="range" min={70} max={150} step={5} value={Math.round(appearance.scoreScale * 100)} aria-label="Score text size" onChange={event => onChange({ ...appearance, scoreScale: Number(event.target.value) / 100 })} /> <span className="appearance-face">{Math.round(appearance.scoreScale * 100)}%</span></label>
          <p className="appearance-note">TAB numbers, lyrics, fingering and dynamics, scaled from their own sizes. Staves keep the score's zoom.</p>
        </fieldset>
        <button type="button" className="appearance-reset" onClick={() => onChange(defaultAppearance)}>Reset to defaults</button>
        {open && <section className="appearance-preview" aria-label="Score preview">
          <Player score={demo} preview={null} appearance={appearance} />
        </section>}
      </form>
    </dialog>
  );
});
