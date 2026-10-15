import { useRef, useState } from 'react';
import type { model } from '@coderline/alphatab';
import { PartsPanel, type PartChange, type PartMix } from '../PartsPanel';
import { Icon } from '../ui/icons';
import '../styles/parts-workspace.css';

/** Part selection and the compact, expandable mixer used by the edit workspace. */
export function PartsWorkspace({
  names, tracks, activePart, onSelectPart, shown, onShowChange, mix, onMixChange,
  onPartChange, editable, onAddPart, order, onMovePart, onRemovePart, note,
}: {
  names: string[];
  tracks: Partial<model.Track>[];
  /** Index in names/tracks for the part currently being edited. */
  activePart: number;
  onSelectPart: (index: number) => void;
  shown: number[];
  onShowChange: (shown: number[]) => void;
  mix: PartMix[];
  onMixChange: (mix: PartMix[]) => void;
  onPartChange?: (index: number, change: PartChange) => boolean;
  editable?: boolean[];
  onAddPart?: (opener: HTMLElement) => void;
  order?: number[];
  onMovePart?: (index: number, direction: 'up' | 'down') => void;
  onRemovePart?: (index: number, opener: HTMLElement) => void;
  note?: string;
}) {
  // Closing the drawer unmounts its own button, so focus goes back to the
  // dock that opened it rather than to the top of the document.
  const dock = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const canEdit = editable ?? names.map(() => true);
  const selectedName = names[activePart] ?? names[0] ?? 'No part';
  const summary = mix.reduce((count, part) => count + (part.mute || part.solo ? 1 : 0), 0);
  const scoreOrder = (order ?? names.map((_, index) => index)).filter(index => index >= 0 && index < names.length);
  const tabOrder = scoreOrder;
  const panelIndexes = [activePart, ...names.map((_, index) => index).filter(index => index !== activePart)];
  const panelIndexOf = (partIndex: number) => panelIndexes.indexOf(partIndex);
  const panelShown = shown.map(panelIndexOf).filter(index => index >= 0);
  const panelMix = panelIndexes.map(index => mix[index] ?? { mute: false, solo: false, volume: 1 });
  const panelEditable = panelIndexes.map(index => canEdit[index] ?? false);
  const panelOrder = scoreOrder.map(index => panelIndexOf(index));
  const returnMix = (next: PartMix[]) => {
    const updated = [...mix];
    panelIndexes.forEach((partIndex, panelIndex) => { updated[partIndex] = next[panelIndex]; });
    onMixChange(updated);
  };
  const returnShown = (next: number[]) => onShowChange(next.map(index => panelIndexes[index]).filter(index => index !== undefined));

  return <section className={`parts-workspace${open ? ' is-open' : ''}`} aria-label="Parts workspace">
    <div className="parts-workspace-strip">
      <span className="parts-workspace-label">PARTS</span>
      <div className="parts-workspace-tabs" role="group" aria-label="Edit a part">
        {tabOrder.map(index => {
          const name = names[index];
          const part = mix[index] ?? { mute: false, solo: false, volume: 1 };
          return <button key={index} type="button" className="parts-workspace-tab"
            aria-pressed={activePart === index} aria-current={activePart === index ? 'true' : undefined}
            disabled={!canEdit[index]}
            title={!canEdit[index] ? `${name} cannot be edited` : `Edit ${name}`}
            aria-label={`Edit ${name}${part.mute ? ', muted' : ''}${part.solo ? ', solo' : ''}`}
            onClick={() => { if (activePart !== index) onSelectPart(index); }}>
            <span className="parts-workspace-tab-name">{name}</span>
            {(part.mute || part.solo) && <span className="parts-workspace-indicators" aria-hidden="true">
              {part.mute && <span className="is-muted">M</span>}{part.solo && <span className="is-solo">S</span>}
            </span>}
          </button>;
        })}
      </div>
      <button type="button" className="parts-workspace-manage" aria-expanded={open}
        aria-controls="parts-workspace-drawer" onClick={() => setOpen(value => !value)}>
        Manage <Icon name="chevron" size={13} />
      </button>
    </div>

    <div className="parts-workspace-dock">
      <button ref={dock} type="button" aria-expanded={open} aria-controls="parts-workspace-drawer"
        onClick={() => setOpen(value => !value)}>
        <Icon name="settings" size={14} /> <strong>Parts &amp; mixer</strong>
        <span className="parts-workspace-count">{names.length}</span>
        <span className="parts-workspace-dock-summary">{selectedName} selected{summary ? ` · ${summary} mix setting${summary === 1 ? '' : 's'}` : ' · all parts audible'}</span>
        <span className="parts-workspace-caret"><Icon name="chevron" size={14} /></span>
      </button>
    </div>

    <div id="parts-workspace-drawer" className="parts-workspace-drawer" role="region"
      aria-label="Parts and mixer" hidden={!open}>
      <header className="parts-workspace-drawer-head">
        <div><h2>Parts &amp; mixer</h2><span>{names.length} {names.length === 1 ? 'part' : 'parts'}</span></div>
        <button type="button" className="parts-workspace-close" aria-label="Close parts and mixer"
          onClick={() => { setOpen(false); dock.current?.focus(); }}><Icon name="chevron" size={15} /></button>
      </header>
      <div className="parts-workspace-drawer-body">
        <PartsPanel names={panelIndexes.map(index => names[index])} tracks={panelIndexes.map(index => tracks[index])}
          shown={panelShown} onShowChange={returnShown} mix={panelMix} onMixChange={returnMix}
          onPartChange={onPartChange && ((index, change) => onPartChange(panelIndexes[index], change))} editing={true}
          editable={panelEditable} onEditPart={index => onSelectPart(panelIndexes[index])} onAddPart={onAddPart}
          order={panelOrder} onMovePart={onMovePart && ((index, direction) => onMovePart(panelIndexes[index], direction))}
          onRemovePart={onRemovePart && ((index, opener) => onRemovePart(panelIndexes[index], opener))} note={note} />
      </div>
    </div>
  </section>;
}
