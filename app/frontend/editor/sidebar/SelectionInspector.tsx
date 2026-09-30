import { useId } from 'react';
import type { ScoreSelection } from '../../Player';
import { CommandButton, type EditorCommands } from '../commands';

export type SelectionDetails = { offset: string; pitch: string; grace: { options: { label: string; beat: number }[] } | null };
export type MoveOutcome = { destination: number; fret: number; pitch: string; reason: string | null };
type Navigation = Partial<Pick<ScoreSelection, 'measure' | 'beat' | 'voice' | 'string'>>;

// Where the selection is, how to move it, and the fret and string edits
// for the selected position.
export function SelectionInspector({ selection, details, measureCount, beatCount, onNavigate, fretDraft, onFretDraft,
  moveString, onMoveString, moveMode, onMoveMode, moveOutcome, commands, strings = 5 }: {
  selection: ScoreSelection; details: SelectionDetails | null; measureCount: number; beatCount: number; onNavigate: (changes: Navigation) => void;
  fretDraft: string; onFretDraft: (value: string) => void;
  // The edited part's string count.
  strings?: number;
  moveString: string; onMoveString: (value: string) => void; moveMode: 'fret' | 'pitch'; onMoveMode: (value: 'fret' | 'pitch') => void;
  moveOutcome: MoveOutcome | null; commands: EditorCommands;
}) {
  const fretId = useId();
  const kind = selection.graceIndex !== null ? 'Grace note' : selection.kind === 'note' ? 'Note' : selection.kind === 'rest' ? 'Rest' : 'Empty string';
  return <>
    <div className="properties-heading">
      <span className="properties-kind">{kind}</span>
      <span className="properties-where">Measure {selection.measure} · Beat {selection.beat}</span>
    </div>
    <div className="editor-selection-summary" aria-live="polite">
      <span>Measure {selection.measure}</span>
      <span>Beat {selection.beat}</span>
      <span>String {selection.string ?? '—'}</span>
      {details && <span>{details.offset}</span>}
      {details && <span>{details.pitch}</span>}
      {selection.fret !== null && <span>Fret {selection.fret}</span>}
    </div>
    <div className="editor-selection-fields" aria-label="Go to">
      <label>Measure<select aria-label="Selection measure" value={selection.measure} onChange={event => onNavigate({ measure: Number(event.target.value) })}>{Array.from({ length: Math.max(1, measureCount) }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
      <label>Beat<select aria-label="Selection beat" value={selection.beat} onChange={event => onNavigate({ beat: Number(event.target.value) })}>{Array.from({ length: Math.max(1, beatCount) }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
      <label>Voice<select aria-label="Selection voice" value={selection.voice} onChange={event => onNavigate({ voice: Number(event.target.value) })}>{[1, 2, 3, 4].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label>String<select aria-label="Selection string" value={selection.string ?? ''} onChange={event => onNavigate({ string: event.target.value ? Number(event.target.value) : null })}><option value="">—</option>{Array.from({ length: strings }, (_, index) => index + 1).map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      {details?.grace && <label>Grace<select aria-label="Selection grace" value={selection.beat}
        onChange={event => onNavigate({ beat: Number(event.target.value) })}>
        {details.grace.options.map(option => <option key={option.beat} value={option.beat}>{option.label}</option>)}</select></label>}
    </div>
    {selection.mappingReason && <p className="editor-selection-reason">{selection.mappingReason}</p>}
    {selection.string !== null && <div className="editor-note-tools">
      <div className="properties-fret"><label className="properties-field-label" htmlFor={fretId}>{selection.kind === 'note' ? 'Fret' : 'Add fret'}</label><span className="properties-stepper">
        <CommandButton id="fret-lower" command={commands['fret-lower']} />
        <input id={fretId} aria-label="Fret" inputMode="numeric" min={0} max={36} value={fretDraft} onChange={event => onFretDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commands['apply-fret'].run(event.currentTarget); } }} />
        <CommandButton id="fret-higher" command={commands['fret-higher']} />
      </span></div>
      <CommandButton id="apply-fret" command={commands['apply-fret']} />
      {selection.kind === 'note' && <>
        <label>Move to string<select aria-label="Move to string" value={moveString} onChange={event => onMoveString(event.target.value)}>{Array.from({ length: strings }, (_, index) => index + 1).map(value => <option key={value} value={value} disabled={value === selection.string}>{value}</option>)}</select></label>
        <label>When moving<select aria-label="Move keeps" value={moveMode} onChange={event => onMoveMode(event.target.value as 'fret' | 'pitch')}>
          <option value="fret">Keep fret</option><option value="pitch">Keep pitch</option></select></label>
        {moveOutcome && <p className="editor-rhythm-reason" role="status">{moveOutcome.reason ?? `Result: string ${moveOutcome.destination}, fret ${moveOutcome.fret}, ${moveOutcome.pitch}.`}</p>}
        <CommandButton id="move-string" command={commands['move-string']} />
      </>}
    </div>}
    {selection.kind === 'note' && <div className="properties-actions"><CommandButton id="make-rest" command={commands['make-rest']} /><CommandButton id="remove-note" command={commands['remove-note']} /></div>}
  </>;
}
