import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Player } from './Player';
import { Icon } from './ui/icons';
import { demo } from './music/score';
import { colorModeLabels, defaultAppearance, prefersDarkColourScheme, resolveColorMode, scoreFaces, scoreFontFamilies, type AppearanceSettings, type ColorMode, type ScoreFaceId } from './appearance';

export type AppearancePanelHandle = { open: () => void };

// The keys of a Record keyed by ScoreFaceId are exactly the ScoreFaceIds.
const faceIds = (Object.keys(scoreFaces) as ScoreFaceId[]).sort((a, b) => scoreFaces[a].label.localeCompare(scoreFaces[b].label));
const faceGroups = [
  { id: 'sans', label: 'Sans serif' },
  { id: 'serif', label: 'Serif' },
] as const;
const colorModes = Object.keys(colorModeLabels) as ColorMode[];

/**
 * The appearance page: the score's typeface and text size, with the real
 * player as the preview so the choices are judged on a score, not on a sample
 * of text. The preview mounts only while the page is open, so a closed page
 * costs no renderer instance.
 */
export const AppearancePanel = forwardRef<AppearancePanelHandle, {
  appearance: AppearanceSettings;
  onChange: (settings: AppearanceSettings) => void;
}>(function AppearancePanel({ appearance, onChange }, ref) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [prefersDark, setPrefersDark] = useState(prefersDarkColourScheme);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    // `showModal` fires no `open` event in Chromium, so the state is set where
    // the dialog is opened; only the close side needs the element's event.
    const hide = () => setOpen(false);
    node.addEventListener('close', hide);
    return () => { node.removeEventListener('close', hide); };
  }, []);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const follow = () => setPrefersDark(query.matches);
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);
  useImperativeHandle(ref, () => ({
    open: () => {
      // jsdom has no showModal; every browser does.
      dialog.current?.showModal?.();
      setOpen(true);
    },
  }), []);
  return (
    <dialog ref={dialog} className="appearance-panel" aria-labelledby="appearance-heading">
      <form method="dialog">
        <header className="appearance-head">
          <h2 id="appearance-heading">Appearance</h2>
          <button type="submit" className="dialog-close" aria-label="Close appearance settings"><Icon name="clear" size={12} strokeWidth={1.6} /></button>
        </header>
        <label className="appearance-row">
          <span>Score typeface</span>
          <select aria-label="Score typeface" value={appearance.scoreFace}
            onChange={event => onChange({ ...appearance, scoreFace: event.target.value as ScoreFaceId })}>
            {faceGroups.map(group => (
              <optgroup key={group.id} label={group.label}>
                {faceIds.filter(id => scoreFaces[id].group === group.id).map(id => (
                  <option key={id} value={id}>{scoreFaces[id].note ? `${scoreFaces[id].label} — ${scoreFaces[id].note}` : scoreFaces[id].label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="appearance-row">
          <span>Score text size</span>
          <input type="range" min={70} max={150} step={5} value={Math.round(appearance.scoreScale * 100)} aria-label="Score text size"
            onChange={event => onChange({ ...appearance, scoreScale: Number(event.target.value) / 100 })} />
          <span className="appearance-value">{Math.round(appearance.scoreScale * 100)}%</span>
        </label>
        <fieldset className="appearance-row">
          <legend>Colour mode</legend>
          <div className="appearance-chips">
            {colorModes.map(mode => (
              <label className="appearance-chip" key={mode}>
                <input type="radio" name="color-mode" value={mode} checked={appearance.colorMode === mode}
                  onChange={() => onChange({ ...appearance, colorMode: mode })} />
                <span>{colorModeLabels[mode]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="appearance-note">
          {appearance.colorMode === 'system'
            ? `Following the system, which is ${resolveColorMode('system', prefersDark)} now.`
            : `The interface and the score in ${resolveColorMode(appearance.colorMode, prefersDark)}.`}
          {' '}Text size scales the TAB numbers, lyrics, fingering and dynamics; staves keep the score's zoom.
        </p>
        <button type="button" className="appearance-reset" onClick={() => onChange(defaultAppearance)}>Reset to defaults</button>
        {open && <section className="appearance-preview" aria-label="Score preview">
          <Player score={demo} preview={null} appearance={appearance} />
        </section>}
      </form>
    </dialog>
  );
});
