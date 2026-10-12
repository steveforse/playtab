import { useId } from 'react';
import { DRUM_KEYS, drumName } from '../../music/drums';
import type { ScoreSelection } from '../../Player';
import { CommandButton, type EditorCommands } from '../commands';

export type SelectionDetails = { offset: string; pitch: string; grace: { options: { label: string; beat: number }[] } | null;
  // A drum part: its lanes' open drums and the selected hit's drum.
  drums?: boolean; tuning?: number[]; pitchValue?: number | null };
export type MoveOutcome = { destination: number; fret: number; pitch: string; reason: string | null };
type Navigation = Partial<Pick<ScoreSelection, 'measure' | 'beat' | 'voice' | 'string'>>;

// What is selected and its editable values: the location (as the Go to
// fields), the fret, the string it is on, and for drums the drum. Other
// commands are in the ribbon and the right-click menu.
export function SelectionInspector({ selection, details, measureCount, beatCount, onNavigate, fretDraft, onFretDraft,
  onMoveTo, moveMode, onMoveMode, commands, strings = 5, onDrum, staffNote, onAddStaffNote, staffAlternatives, onAddStaffAlternative }: {
  selection: ScoreSelection; details: SelectionDetails | null; measureCount: number; beatCount: number; onNavigate: (changes: Navigation) => void;
  fretDraft: string; onFretDraft: (value: string) => void;
  // The edited part's string count.
  strings?: number;
  // A drum part: writes a hit of the chosen General MIDI drum.
  onDrum?: (key: number) => void;
  // The note a click on the notation staff offers, and adding it.
  staffNote?: { string: number; fret: number; pitch: string } | null; onAddStaffNote?: () => void;
  // Other drums on the clicked line of a percussion staff.
  staffAlternatives?: { string: number; fret: number; pitch: string }[]; onAddStaffAlternative?: (alternative: { string: number; fret: number }) => void;
  onMoveTo: (string: number) => void; moveMode: 'fret' | 'pitch'; onMoveMode: (value: 'fret' | 'pitch') => void;
  commands: EditorCommands;
}) {
  const fretId = useId();
  const drums = Boolean(details?.drums);
  const lane = drums ? 'Lane' : 'String';
  const kind = selection.graceIndex !== null ? 'Grace note' : selection.kind === 'note' ? (drums ? 'Drum hit' : 'Note') : selection.kind === 'rest' ? 'Rest' : `Empty ${lane.toLowerCase()}`;
  // The drums a lane can play: its own and those above it, up to fret 36.
  const open = drums && selection.string !== null ? details?.tuning?.[selection.string - 1] : undefined;
  const drumKeys = open === undefined ? null : DRUM_KEYS.filter(key => key >= open && key <= open + 36);
  const stringNumbers = Array.from({ length: strings }, (_, index) => index + 1);
  return <>
    <div className="properties-heading">
      <span className="properties-kind">{kind}</span>
      <span className="properties-where">{details && selection.string !== null ? details.pitch : `Measure ${selection.measure} · Beat ${selection.beat}`}</span>
    </div>
    <div className="editor-selection-summary visually-hidden" aria-live="polite">
      <span>Measure {selection.measure}</span>
      <span>Beat {selection.beat}</span>
      <span>{lane} {selection.string ?? '—'}</span>
      {details && <span>{details.pitch}</span>}
      {details && <span>{details.offset}</span>}
      {selection.fret !== null && <span>Fret {selection.fret}</span>}
    </div>
    <div className="editor-selection-fields" aria-label="Go to">
      <label>Measure<select aria-label="Selection measure" value={selection.measure} onChange={event => onNavigate({ measure: Number(event.target.value) })}>{Array.from({ length: Math.max(1, measureCount) }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
      <label>Beat<select aria-label="Selection beat" value={selection.beat} onChange={event => onNavigate({ beat: Number(event.target.value) })}>{Array.from({ length: Math.max(1, beatCount) }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
      <label>Voice<select aria-label="Selection voice" value={selection.voice} onChange={event => onNavigate({ voice: Number(event.target.value) })}>{[1, 2, 3, 4].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label>{lane}<select aria-label="Selection string" value={selection.string ?? ''} onChange={event => onNavigate({ string: event.target.value ? Number(event.target.value) : null })}><option value="">—</option>{stringNumbers.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      {details?.grace && <label>Grace<select aria-label="Selection grace" value={selection.beat}
        onChange={event => onNavigate({ beat: Number(event.target.value) })}>
        {details.grace.options.map(option => <option key={option.beat} value={option.beat}>{option.label}</option>)}</select></label>}
      {details && <span className="properties-offset">{details.offset}</span>}
    </div>
    {selection.mappingReason && <p className="editor-selection-reason">{selection.mappingReason}</p>}
    {selection.string !== null && <div className="editor-note-tools">
      {drumKeys && onDrum && <label className="properties-drum">Drum<select aria-label="Drum" value={details?.pitchValue ?? ''}
        onChange={event => { if (event.target.value) onDrum(Number(event.target.value)); }}>
        {selection.kind !== 'note' && <option value="">Choose a drum…</option>}
        {drumKeys.map(key => <option key={key} value={key}>{drumName(key)}</option>)}
      </select></label>}
      {staffNote && selection.kind !== 'note' && onAddStaffNote && <button type="button" className="properties-staff-note" onClick={onAddStaffNote}
        title={`Add the note clicked on the staff: ${staffNote.pitch} on string ${staffNote.string}, fret ${staffNote.fret}`}>Add {staffNote.pitch} · fret {staffNote.fret}</button>}
      {selection.kind !== 'note' && onAddStaffAlternative && staffAlternatives?.map(alternative => <button key={alternative.string} type="button" className="properties-staff-note"
        onClick={() => onAddStaffAlternative(alternative)} title={`Add ${alternative.pitch}, also written on this line: lane ${alternative.string}, fret ${alternative.fret}`}>Add {alternative.pitch} · fret {alternative.fret}</button>)}
      <div className="properties-fret"><label className="properties-field-label" htmlFor={fretId}>{selection.kind === 'note' ? 'Fret' : 'Add fret'}</label><span className="properties-stepper">
        <CommandButton id="fret-lower" command={commands['fret-lower']} />
        <input id={fretId} aria-label="Fret" inputMode="numeric" min={0} max={36} value={fretDraft} onChange={event => onFretDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!commands['apply-fret'].disabled) commands['apply-fret'].run(event.currentTarget); } }} />
        <CommandButton id="fret-higher" command={commands['fret-higher']} />
        <CommandButton id="apply-fret" command={commands['apply-fret']} />
      </span></div>
      {selection.kind === 'note' && !drums && <div className="properties-move">
        <span className="properties-field-label">Move to {lane.toLowerCase()}</span>
        <div className="wb-segmented properties-strings" role="group" aria-label={`Move to ${lane.toLowerCase()}`}>
          {stringNumbers.map(value => <button key={value} type="button" aria-label={`${lane} ${value}`} aria-pressed={value === selection.string}
            disabled={value === selection.string} title={value === selection.string ? `On ${lane.toLowerCase()} ${value}` : `Move to ${lane.toLowerCase()} ${value}`}
            onClick={() => onMoveTo(value)}>{value}</button>)}
        </div>
        <div className="wb-segmented" role="group" aria-label="When moving">
          <button type="button" aria-pressed={moveMode === 'fret'} onClick={() => onMoveMode('fret')}>Keep fret</button>
          <button type="button" aria-pressed={moveMode === 'pitch'} onClick={() => onMoveMode('pitch')}>Keep pitch</button>
        </div>
      </div>}
    </div>}
  </>;
}
