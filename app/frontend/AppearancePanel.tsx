import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Player } from './Player';
import { Icon } from './ui/icons';
import { demo } from './music/score';
import { colorModeLabels, prefersDarkColourScheme, resolveColorMode, type AppearanceSettings, type ColorMode } from './appearance';

export type AppearancePanelHandle = { open: () => void };

const colorModes = Object.keys(colorModeLabels) as ColorMode[];

/**
 * The app's appearance page: the colour mode, which applies to every score.
 * A score's typeface and text size are set in its Score settings. The preview
 * mounts only while the page is open, so a closed page costs no renderer instance.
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
        </p>
        {open && <section className="appearance-preview" aria-label="Score preview">
          <Player score={demo} preview={null} appearance={appearance} />
        </section>}
      </form>
    </dialog>
  );
});
