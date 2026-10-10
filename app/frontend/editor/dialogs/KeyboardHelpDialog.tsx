import type { RefObject } from 'react';
import { useModalDialog } from '../useModalDialog';

// Lists only the shortcuts the editor implements.
export function KeyboardHelpDialog({ open, onClose, returnFocus }: { open: boolean; onClose: () => void; returnFocus?: RefObject<HTMLElement | null> }) {
  const ref = useModalDialog(open, returnFocus);
  return <dialog ref={ref} className="duplicate-dialog keyboard-help" aria-label="Keyboard help" onCancel={event => { event.preventDefault(); onClose(); }}>
    <h2>Keyboard help</h2>
    <p>With the score focused in edit mode:</p>
    <dl>
      <dt>Arrow keys</dt><dd>Move between beats (Left/Right) and strings (Up/Down). The first arrow selects the first beat.</dd>
      <dt>0–9</dt><dd>Replace the fret at once. A second digit typed quickly makes a two-digit fret (up to 36); both digits are one undo step. Other letters are ignored.</dd>
      <dt>Enter</dt><dd>Finish typing a fret, so the next digit starts a new one.</dd>
      <dt>Escape</dt><dd>Finish typing a fret, clear the selected range, or close a dialog.</dd>
      <dt>Backspace</dt><dd>Just after a two-digit fret, go back to its first digit; otherwise remove the selected note.</dd>
      <dt>Delete</dt><dd>Remove the selected note.</dd>
      <dt>Space</dt><dd>Play or pause.</dd>
      <dt>Shift-click</dt><dd>Extend the passage to the clicked beat.</dd>
      <dt>Shift+Left/Right</dt><dd>Extend the range by one beat.</dd>
      <dt>Ctrl/Cmd+Shift+Left/Right</dt><dd>Extend the range by a measure.</dd>
      <dt>Ctrl/Cmd+A</dt><dd>Select every beat in the voice.</dd>
      <dt>Ctrl/Cmd+C, X, V</dt><dd>Copy, cut or paste whole measures of the selected range.</dd>
      <dt>Delete with a range</dt><dd>Clear the range to rests after confirming.</dd>
      <dt>Click above the staff</dt><dd>Select the whole measure; Shift-click there extends by measures.</dd>
      <dt>Double-click an empty spot</dt><dd>Select the whole measure the spot is in.</dd>
      <dt>Ctrl/Cmd+Z</dt><dd>Undo. Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y: redo.</dd>
      <dt>Ctrl/Cmd+S</dt><dd>Save the score.</dd>
    </dl>
    <h3>Standard notation</h3>
    <p>Turn on Notation beside the playback controls to edit from the staff as well as the tablature.</p>
    <dl>
      <dt>Click a notehead</dt><dd>Select that note, as its fret number does.</dd>
      <dt>Click an empty line or space of the staff</dt><dd>Name that pitch: the inspector offers the note on the string and fret that play it most easily. Add it, or fret a string yourself.</dd>
      <dt>Drag a notehead up or down</dt><dd>Move the note to the pitch you drop it on.</dd>
      <dt>Alt+drag a note onto another beat</dt><dd>Move the note there, keeping its string and fret.</dd>
      <dt>Alt+S, A, M, T, R, F</dt><dd>Staccato, accent, marcato, tenuto, trill, fermata on the selected beat or range; Alt+U and D: up and down bow; Alt+L slur, Alt+G glissando, Alt+H and J crescendo and diminuendo.</dd>
      <dt>Note input (Score menu)</dt><dd>With the mode on, A–G enters that note at the selected empty beat (the octave nearest the last note, the key's accidental, on the string and fret that play it most easily) and moves to the next beat; R makes a rest. Type + or - first for a sharp or flat, ' or , for an octave up or down. The digits 1–7 set the selected beat's duration (64th to whole) and . toggles the dot.</dd>
      <dt>Notation menu and palette</dt><dd>Articulations, ornaments, dynamics, hairpins, slurs, accidentals, clefs, key changes, stems, noteheads and navigation marks apply to the selected beat or range.</dd>
    </dl>
    <h3>Commands</h3>
    <p>Every editing command is in the ribbon above the score; the Properties panel shows and edits what is selected.</p>
    <dl>
      <dt>Right-click, Shift+F10 or the Menu key</dt><dd>Open the common actions for the selected note, rest, measure or range.</dd>
      <dt>Tab to the ribbon</dt><dd>Left/Right move between its buttons and menus; Down opens a menu.</dd>
      <dt>In a menu</dt><dd>Up/Down move, Right opens a submenu, Enter runs, Escape closes. Type a letter to jump to an item.</dd>
    </dl>
    <div className="duplicate-dialog-actions"><button type="button" data-dialog-first="" onClick={onClose}>Close</button></div>
  </dialog>;
}
