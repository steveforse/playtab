import type { ScoreSelection } from '../../Player';
import type { FrettingHand, NoteTechniqueInfo, NoteTransition, PickingHand, TransitionKind } from '../../music/musicxml-editor';
import type { EditorCommands } from '../commands';
import { Icon } from '../../ui/icons';
import { capitalized, TRANSITION_NAMES } from '../labels';

export const TRANSITION_COMMANDS: readonly TransitionKind[] = ['hammer-on', 'pull-off', 'slide', 'tie'];

// The selected note's connections (removable), its hand annotations and a
// transition waiting for its destination. Techniques are added from the
// ribbon or the right-click menu.
export function TechniqueTools({ selection, techniques, onHand, transitions, onRemoveTransition, pendingTransition, onCompleteTransition, onCancelTransition, commands }: {
  selection: ScoreSelection; techniques: NoteTechniqueInfo | null;
  onHand: (hand: 'picking' | 'fretting', value: PickingHand | FrettingHand) => void;
  transitions: NoteTransition[]; onRemoveTransition: (transition: NoteTransition) => void;
  pendingTransition: { origin: ScoreSelection; kind: TransitionKind } | null;
  onCompleteTransition: () => void; onCancelTransition: () => void; commands: EditorCommands;
}) {
  const tie = commands['remove-tie'];
  const connections = transitions.length > 0 || !tie.hidden;
  if (!connections && !techniques && !pendingTransition) return null;
  return <div className="properties-section editor-technique-tools" aria-label="Techniques">
    {connections && <span className="properties-field-label">Connections</span>}
    {connections && <div className="properties-chips" aria-label="Connections">
      {!tie.hidden && <span className="properties-chip">Tie<button type="button" aria-label="Remove tie" title="Remove tie" onClick={event => tie.run(event.currentTarget)}><Icon name="clear" size={12} /></button></span>}
      {transitions.map(item => {
        const name = `Remove ${TRANSITION_NAMES[item.kind]} ${item.direction === 'outgoing' ? 'to' : 'from'} ${item.other ? `m${item.other.measure} e${item.other.beat}` : 'its other note'}`;
        return <span key={`${item.kind}:${item.direction}`} className="properties-chip">{capitalized(TRANSITION_NAMES[item.kind])} {item.direction === 'outgoing' ? '→' : '←'} {item.other ? `m${item.other.measure} e${item.other.beat}` : 'other note'}
          <button type="button" aria-label={name} title={name} onClick={() => onRemoveTransition(item)}><Icon name="clear" size={12} /></button></span>;
      })}
    </div>}
    {techniques && <div className="editor-hand-tools">
      <HandPicker label="Picking hand" value={techniques.picking} reason={techniques.pickingReason}
        options={[['none', '–', 'None'], ['T', 'T', 'T'], ['I', 'I', 'I'], ['M', 'M', 'M']]} onChange={value => onHand('picking', value as PickingHand)} />
      <HandPicker label="Fretting hand" value={techniques.fretting} reason={techniques.frettingReason}
        options={[['none', '–', 'None'], ['1', '1', '1'], ['2', '2', '2'], ['3', '3', '3'], ['4', '4', '4'], ['T', 'T', 'Thumb']]} onChange={value => onHand('fretting', value as FrettingHand)} />
    </div>}
    {pendingTransition && <div className="editor-tie-pending" role="status">
      <p>{pendingTransition.kind === 'tie' ? 'Origin' : `${capitalized(TRANSITION_NAMES[pendingTransition.kind])} origin`}: measure {pendingTransition.origin.measure}, beat {pendingTransition.origin.beat}, string {pendingTransition.origin.string}, fret {pendingTransition.origin.fret}. Select the destination note.</p>
      <button type="button" disabled={selection.kind !== 'note'} onClick={onCompleteTransition}>Use selected note</button>
      <button type="button" onClick={onCancelTransition}>Cancel {TRANSITION_NAMES[pendingTransition.kind]}</button>
    </div>}
  </div>;
}

// One click per choice; a note with several markings keeps them as written.
function HandPicker({ label, value, reason, options, onChange }: {
  // Each option: its value, its short text and its spoken name.
  label: string; value: string | null; reason?: string; options: [string, string, string][]; onChange: (value: string) => void;
}) {
  return <div className="properties-hand">
    <span className="properties-field-label">{label}</span>
    <div className="wb-segmented" role="group" aria-label={label}>
      {options.map(([option, text, name]) => <button key={option} type="button" aria-pressed={value === option} disabled={value === null}
        aria-label={`${label}: ${name}`} title={name} onClick={() => { if (value !== option) onChange(option); }}>{text}</button>)}
    </div>
    {value === null && <p className="editor-rhythm-reason">Kept as written.</p>}
    {reason && <p className="editor-rhythm-reason">{reason}</p>}
  </div>;
}
