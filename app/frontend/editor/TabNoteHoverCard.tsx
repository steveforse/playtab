import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MarkId, NoteTechniqueInfo, NoteTransition } from '../music/musicxml-editor';
import { MARKS } from '../music/editor/notation';
import type { TabNoteHoverTarget } from '../Player';
import { BEND_LABELS, capitalized, TRANSITION_NAMES } from './labels';

function pickingFinger(value: string) {
  const fingers: Record<string, string> = {
    T: 'thumb', I: 'index', M: 'middle', R: 'ring', P: 'pinky',
    p: 'thumb', i: 'index', m: 'middle', a: 'ring', c: 'pinky', e: 'pinky',
  };
  return fingers[value] ? `${value} (${fingers[value]})` : value;
}

function frettingFinger(value: string) {
  const fingers: Record<string, string> = { '1': 'index', '2': 'middle', '3': 'ring', '4': 'little', T: 'thumb' };
  return fingers[value] ? `${value} (${fingers[value]})` : value;
}

function transitionLabel(item: NoteTransition) {
  const direction = item.direction === 'outgoing' ? 'to' : 'from';
  const destination = item.other ? ` ${direction} M${item.other.measure} B${item.other.beat}` : '';
  return `${capitalized(TRANSITION_NAMES[item.kind])}${destination}`;
}

export function TabNoteHoverCard({ target, pitch, duration, techniques, transitions, tied, marks }: {
  target: TabNoteHoverTarget;
  pitch: string;
  duration: string | null;
  techniques: NoteTechniqueInfo | null;
  transitions: NoteTransition[];
  tied: boolean;
  marks: MarkId[];
}) {
  const card = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: target.x + 12, top: target.y + 12 });
  const handDetails = ([
    techniques?.picking && techniques.picking !== 'none' ? ['Picking', pickingFinger(techniques.picking)] : null,
    techniques?.fretting && techniques.fretting !== 'none' ? ['Fretting', frettingFinger(techniques.fretting)] : null,
    techniques?.picking === null && techniques.pickingReason ? ['Picking', 'Kept as written'] : null,
    techniques?.fretting === null && techniques.frettingReason ? ['Fretting', 'Kept as written'] : null,
  ] as Array<[string, string] | null>).filter((item): item is [string, string] => item !== null);
  const applied = [
    ...(techniques?.bend && techniques.bend !== 'none'
      ? [`${techniques.bend.shape === 'release' ? 'Bend and release' : 'Bend'} · ${BEND_LABELS[techniques.bend.amount]}`]
      : []),
    ...(tied ? ['Tie'] : []),
    ...transitions.map(transitionLabel),
    ...marks.map(mark => MARKS[mark].label),
  ];
  const uniqueApplied = [...new Set(applied)];

  useLayoutEffect(() => {
    const bounds = card.current?.getBoundingClientRect();
    if (!bounds) return;
    const width = bounds.width || 260;
    const height = bounds.height || 100;
    const gap = 12;
    const left = Math.max(8, Math.min(target.x + gap, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(target.y + gap, window.innerHeight - height - 8));
    setPosition(previous => previous.left === left && previous.top === top ? previous : { left, top });
  }, [target, pitch, techniques, transitions, tied, marks]);

  if (typeof document === 'undefined') return null;
  return createPortal(<div id="tab-note-hover-card" ref={card} className="tab-note-hover-card" role="tooltip" aria-live="polite"
    data-source={target.source} style={{ left: position.left, top: position.top }}>
    <div className="tab-note-hover-heading">
      <strong className="tab-note-hover-pitch">{pitch}</strong>
      {duration && <span className="tab-note-hover-duration" aria-label={`Duration: ${duration}`}>{duration}</span>}
    </div>
    {handDetails.length > 0 && <dl className="tab-note-hover-hands">
      {handDetails.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
    {uniqueApplied.length > 0 && <ul className="tab-note-hover-techniques" aria-label="Applied techniques">
      {uniqueApplied.map((item, index) => <li key={`${item}:${index}`}>{item}</li>)}
    </ul>}
  </div>, document.body);
}
