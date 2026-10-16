import type { ScoreSelection } from '../../Player';
import type { TransitionKind } from '../../music/musicxml-editor';
import { capitalized, TRANSITION_NAMES } from '../labels';

export const TRANSITION_COMMANDS: readonly TransitionKind[] = ['hammer-on', 'pull-off', 'slide', 'tie'];

// A connection waiting for its destination. Completed connections appear in
// the note hover card and are toggled from the contextual toolbox.
export function TechniqueTools({ selection, pendingTransition, onCompleteTransition, onCancelTransition }: {
  selection: ScoreSelection;
  pendingTransition: { origin: ScoreSelection; kind: TransitionKind } | null;
  onCompleteTransition: () => void; onCancelTransition: () => void;
}) {
  if (!pendingTransition) return null;
  return <div className="properties-section editor-technique-tools" aria-label="Pending connection">
    <div className="editor-tie-pending" role="status">
      <p>{pendingTransition.kind === 'tie' ? 'Origin' : `${capitalized(TRANSITION_NAMES[pendingTransition.kind])} origin`}: measure {pendingTransition.origin.measure}, beat {pendingTransition.origin.beat}, string {pendingTransition.origin.string}, fret {pendingTransition.origin.fret}. Select the destination note.</p>
      <button type="button" disabled={selection.kind !== 'note'} onClick={onCompleteTransition}>Use selected note</button>
      <button type="button" onClick={onCancelTransition}>Cancel {TRANSITION_NAMES[pendingTransition.kind]}</button>
    </div>
  </div>;
}
