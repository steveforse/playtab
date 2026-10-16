import type { ReactNode, RefObject } from 'react';
import { displayShortcut, KEY_BINDINGS, SCOPE_TITLES, type KeyScope } from '../keymap';
import { useModalDialog } from '../useModalDialog';

// Lists only the shortcuts the editor implements.
export function KeyboardHelpDialog({ open, onClose, returnFocus }: { open: boolean; onClose: () => void; returnFocus?: RefObject<HTMLElement | null> }) {
  const ref = useModalDialog(open, returnFocus);
  return <dialog ref={ref} className="duplicate-dialog keyboard-help" aria-label="Keyboard help" onCancel={event => { event.preventDefault(); onClose(); }}>
    {/* The list is long; it is built only while the dialog is open. */}
    {open && <>
    <h2>Keyboard help</h2>
    {(Object.keys(SCOPE_TITLES) as KeyScope[]).map(scope => <section key={scope}>
      <h3>{SCOPE_TITLES[scope]}</h3>
      <dl>
        {KEY_BINDINGS.filter(binding => binding.scope === scope).map(binding => <div key={binding.chords.join()}>
          <dt>{binding.chords.map(chord => <kbd key={chord}>{displayShortcut(chord)}</kbd>).reduce<ReactNode[]>((all, item, index) => index ? [...all, ' ', item] : [item], [])}</dt>
          <dd>{binding.description}</dd>
        </div>)}
      </dl>
    </section>)}
    <h3>With the mouse</h3>
    <dl>
      <dt>Shift-click</dt><dd>Extend the passage to the clicked beat.</dd>
      <dt>Click above the staff</dt><dd>Select the whole measure; Shift-click there extends by measures.</dd>
      <dt>Double-click an empty spot</dt><dd>Select the whole measure the spot is in.</dd>
    </dl>
    <h3>Notation and tablature</h3>
    <p>Keyboard entry follows the active surface: A–G enter pitches and 1–7 set durations on Music Notation; digits enter frets on Tablature.</p>
    <p>Turn on Notation beside the playback controls to edit from the staff as well as the tablature.</p>
    <dl>
      <dt>Click a notehead</dt><dd>Select that note, as its fret number does.</dd>
      <dt>Click an empty line or space of the staff</dt><dd>Select that pitch. Type A–G to add it on Music Notation, or choose Add a note from the context menu to enter a fret.</dd>
      <dt>Drag a notehead up or down</dt><dd>Move the note to the pitch you drop it on.</dd>
      <dt>Alt+drag a note onto another beat</dt><dd>Move the note there, keeping its string and fret.</dd>
      <dt>Notation menu and palette</dt><dd>Articulations, ornaments, dynamics, hairpins, slurs, accidentals, clefs, key changes, stems, noteheads and navigation marks apply to the selected beat or range.</dd>
    </dl>
    <h3>Commands</h3>
    <p>The bottom status line identifies the selection. Right-click a note for selection-specific actions, including voice and string movement.</p>
    <dl>
      <dt>Right-click, Shift+F10 or the Menu key</dt><dd>Open the common actions for the selected note, rest, measure or range.</dd>
      <dt>Move note</dt><dd>Choose Keep fret or Keep pitch, then choose the destination string.</dd>
      <dt>Voice</dt><dd>Choose the voice to edit at the selected position.</dd>
      <dt>Tab to the ribbon</dt><dd>Left/Right move between its buttons and menus; Down opens a menu.</dd>
      <dt>In a menu</dt><dd>Up/Down move, Right opens a submenu, Enter runs, Escape closes. Type a letter to jump to an item.</dd>
    </dl>
    <div className="duplicate-dialog-actions"><button type="button" data-dialog-first="" onClick={onClose}>Close</button></div>
    </>}
  </dialog>;
}
