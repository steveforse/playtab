import type { ReactNode } from 'react';

// Playtab's self-contained icon set: 24 × 24 inline SVG drawn with
// `currentColor`, so icons follow the button's text colour and need no
// network fetch. Icons are decorative; the button carries the name.

const note = (flags: number, filled = true, stem = true, x = 0): ReactNode => {
  const stemX = 12.6 + x;
  return <>
    <ellipse cx={9 + x} cy={17.5} rx={3.6} ry={2.6} transform={`rotate(-20 ${9 + x} 17.5)`} fill={filled ? 'currentColor' : 'none'} />
    {stem && <path d={`M${stemX} 16.6V3.5`} />}
    {Array.from({ length: flags }, (_, index) => {
      const y = 3.5 + index * (flags > 2 ? 2.6 : 3.4);
      return <path key={index} d={`M${stemX} ${y}c.6 2.2 4.4 3 4.4 6.2`} />;
    })}
  </>;
};

// Duration glyphs use their own filled contours: the slim stem and the air
// between flags stay consistent even when a selected button increases stroke.
const durationHead = 'M5.7 19.3C5.2 17.9 6.6 16.3 8.8 15.7C11 15.1 12.9 15.6 13.3 17C13.7 18.4 12.3 20 10.1 20.6C7.9 21.2 6.1 20.7 5.7 19.3Z';
const durationCounter = 'M7.2 18.9C7 18.3 8 17.4 9.3 17C10.6 16.6 11.7 16.7 11.9 17.3C12.1 17.9 11.1 18.8 9.8 19.2C8.5 19.6 7.4 19.5 7.2 18.9Z';
const durationNote = (flags = 0, hollow = false): ReactNode => <g fill="currentColor" stroke="none">
  <path d={hollow ? `${durationHead}${durationCounter}` : durationHead} fillRule="evenodd" />
  <path d="M12.1 2.5H13.4V17.5H12.1Z" />
  {Array.from({ length: flags }, (_, index) => <path key={index}
    transform={`translate(0 ${index * 3.2})`}
    d="M13.3 2.5C14.8 3.9 18.1 3.9 18.6 7.4C17.1 5.5 14.9 5.9 13.3 4.3Z" />)}
</g>;

const text = (value: string, x = 12, y = 16.5, size = 12) =>
  <text x={x} y={y} fontSize={size} fontWeight={700} textAnchor="middle" fill="currentColor" stroke="none" fontFamily="IBM Plex Sans, sans-serif">{value}</text>;

const ICONS = {
  // A window with its right-hand panel.
  properties: <><rect x={3} y={4} width={18} height={16} rx={2} /><path d="M15 4v16" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></>,
  redo: <><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></>,
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
  pause: <path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" />,
  restart: <><path d="M6 5v14" /><path d="M19 5.5v13L9 12z" fill="currentColor" /></>,
  loop: <><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></>,
  metronome: <><path d="M8.5 3h7L19 21H5z" /><path d="m12 16 5-9" /><path d="M7 17h10" /></>,
  'duration-1': <path d="M6.6 18.3C6.6 16.65 8.85 15.6 12 15.6C15.15 15.6 17.4 16.65 17.4 18.3C17.4 19.95 15.15 21 12 21C8.85 21 6.6 19.95 6.6 18.3ZM9.3 17.3C9.55 16.55 10.9 16.5 12.4 17C13.9 17.5 14.95 18.55 14.7 19.3C14.45 20.05 13.1 20.1 11.6 19.6C10.1 19.1 9.05 18.05 9.3 17.3Z" fill="currentColor" fillRule="evenodd" stroke="none" />,
  'duration-2': durationNote(0, true),
  'duration-4': durationNote(),
  'duration-8': durationNote(1),
  'duration-16': durationNote(2),
  'duration-32': durationNote(3),
  'duration-64': durationNote(4),
  dotted: <><g transform="translate(-2 0)">{durationNote()}</g><circle cx={17.5} cy={18.3} r={1.35} fill="currentColor" stroke="none" /></>,
  triplet: <><path d="M4 3V9H20V3" strokeLinecap="butt" strokeLinejoin="miter" />{text('3', 12, 20, 11)}</>,
  rest: <path d="m10 3 4.5 5-4 4 4.5 5c-2.5-1.2-5-.2-3.5 3.5" />,
  'make-rest': <path d="m10 3 4.5 5-4 4 4.5 5c-2.5-1.2-5-.2-3.5 3.5" />,
  'split-rest': <><path d="m6 4 3 3.5-2.5 3 3 3.5c-1.5-.8-3.2 0-2.2 2.5" /><path d="m15 4 3 3.5-2.5 3 3 3.5c-1.5-.8-3.2 0-2.2 2.5" /><path d="M12 3v18" strokeDasharray="2 2" /></>,
  tie: <><circle cx={5} cy={11} r={2.2} fill="currentColor" /><circle cx={19} cy={11} r={2.2} fill="currentColor" /><path d="M4 15c4 5 12 5 16 0" /></>,
  'hammer-on': <><path d="M4 9c4-5 12-5 16 0" />{text('H', 12, 21)}</>,
  'pull-off': <><path d="M4 9c4-5 12-5 16 0" />{text('P', 12, 21)}</>,
  slide: <><circle cx={5} cy={18} r={2.2} fill="currentColor" /><circle cx={19} cy={6} r={2.2} fill="currentColor" /><path d="M7.5 16 16.5 8" /></>,
  bend: <><path d="M4 20h5c4 0 7-5 7-14" /><path d="m12.5 9.5 3.5-3.5 3.5 3.5" /></>,
  grace: <><g transform="translate(2.4 2.9) scale(.78)">{durationNote(1)}</g><path d="M8.3 14.4 16.7 9 17.35 10.01 8.95 15.41Z" fill="currentColor" stroke="none" /></>,
  'add-note': <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  apply: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  move: <><path d="M12 3v18" /><path d="m8 7 4-4 4 4" /><path d="m8 17 4 4 4-4" /></>,
  'remove-note': <><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="m6 7 1 13h10l1-13" /><path d="M9 7V4h6v3" /></>,
  'insert-beat': <><circle cx={12} cy={12} r={9} /><path d="M12 8v8M8 12h8" /></>,
  tempo: <>{note(0, true, true, -3)}<path d="M14.5 10h6M14.5 14h6" /></>,
  'select-measure': <><path d="M4 5h16v14H4z" strokeDasharray="3 2" /><path d="M9 5v14" /></>,
  'insert-measure-before': <><path d="M11 5h9v14h-9z" /><path d="M6 9v6M3 12h6" /></>,
  'insert-measure-after': <><path d="M4 5h9v14H4z" /><path d="M18 9v6M15 12h6" /></>,
  'duplicate-measure': <><path d="M8 8h12v12H8z" /><path d="M4 16V4h12" /></>,
  'delete-measure': <><path d="M4 5h16v14H4z" /><path d="m9 9 6 6m0-6-6 6" /></>,
  repeat: <><path d="M5 4v16" strokeWidth={3} /><path d="M9.5 4v16" /><circle cx={14} cy={9.5} r={1.4} fill="currentColor" stroke="none" /><circle cx={14} cy={14.5} r={1.4} fill="currentColor" stroke="none" /></>,
  'time-signature': <>{text('4', 12, 11.5, 11)}{text('4', 12, 21.5, 11)}</>,
  pickup: <><path d="M17 4v16" />{note(0, true, true, -1)}</>,
  chord: <><path d="M6 4h12v16H6z" /><path d="M10 4v16M14 4v16M6 9h12M6 14h12" /><circle cx={10} cy={11.5} r={1.6} fill="currentColor" stroke="none" /></>,
  section: <><path d="M4 4h16v16H4z" />{text('A', 12, 16.5, 11)}</>,
  words: <><path d="M4 6h16" /><path d="M4 12h11" /><path d="M4 18h14" /></>,
  lyric: <><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z" /><path d="M19 11a7 7 0 0 1-14 0" /><path d="M12 18v3" /></>,
  'lyrics-chords': <><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5" /><path d="M9 13h7M9 17h7" /></>,
  copy: <><path d="M9 9h11v11H9z" /><path d="M5 15H4V4h11v1" /></>,
  cut: <><circle cx={6} cy={6} r={3} /><circle cx={6} cy={18} r={3} /><path d="M20 4 8.1 15.9" /><path d="M14.5 14.5 20 20" /><path d="M8.1 8.1 12 12" /></>,
  paste: <><path d="M9 3h6v3H9z" /><path d="M15 4.5h3V21H6V4.5h3" /></>,
  'range-start': <><path d="M9 4H6v16h3" /><path d="M12 12h8m-3-3 3 3-3 3" /></>,
  'range-end': <><path d="M15 4h3v16h-3" /><path d="M4 12h8m-3-3 3 3-3 3" /></>,
  clear: <path d="M18 6 6 18M6 6l12 12" />,
  export: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  'file-in': <><path d="M6 3h8l4 4v14H6z" /><path d="M12 10v6M9 13l3 3 3-3" /></>,
  file: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></>,
  'sign-out': <><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /><path d="M12 4h7v16h-7" /></>,
  settings: <><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx={15} cy={6} r={2} /><circle cx={9} cy={12} r={2} /><circle cx={17} cy={18} r={2} /></>,
  keyboard: <><path d="M3 6h18v12H3z" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></>,
  // Parts: two players, one in front of the other, as in a band.
  parts: <><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M16.2 14.1c3.3-.5 5.3 1.7 5.3 5.4" /></>,
  // A fingerboard: strings across, frets down.
  fretboard: <><path d="M3 5h18v14H3z" /><path d="M3 9h18M3 13h18M3 17h18M8 5v14M13 5v14M18 5v14" /></>,
  // A piano keyboard: an outlined run of white keys with three black keys over them.
  piano: <><path d="M3 5h18v14H3z" /><path d="M6 12v7M9 12v7M12 12v7M15 12v7M18 12v7" /><path d="M6.5 5h2v7h-2zM9.5 5h2v7h-2zM15.5 5h2v7h-2z" fill="currentColor" /></>,
  'edit-tools': <><path d="M16 3l5 5L8 21H3v-5z" /><path d="m13 6 5 5" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  minus: <path d="M5 12h14" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />,
  eye: <><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><circle cx={12} cy={12} r={2.8} /></>,
  'eye-off': <><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><path d="M4 20 20 4" /></>,
  notation: <><path d="M3 6h18M3 10h18M3 14h18M3 18h18" strokeWidth={1} /><ellipse cx={10} cy={16} rx={2.6} ry={1.9} transform="rotate(-20 10 16)" fill="currentColor" /><path d="M12.5 15.5V4" /></>,
  // Parts' instruments, drawn as the instrument's outline.
  'instrument-banjo': <><circle cx={8.5} cy={16} r={5.5} /><circle cx={8.5} cy={16} r={3.8} strokeWidth={.9} /><path d="m11.6 11.5 7.2-8.7 2.3 2-7.6 8.5M18 3l3 2.6M6.8 16.7l3 2.5" /><path d="m8 17.5 11.8-13" strokeWidth={.9} /></>,
  'instrument-guitar': <g transform="rotate(35 12 12)"><path d="M10.8 10V3h2.4v7c3-1 4.6 1 3.1 3.2-.7 1.1 1.7 1.9 1.7 4.2 0 3-2.5 4.6-6 4.6s-6-1.6-6-4.6c0-2.3 2.4-3.1 1.7-4.2C6.2 11 7.8 9 10.8 10Z" strokeWidth={1.5} /><path d="M10 2h4M10 18h4" /><circle cx={12} cy={14} r={1.4} fill="currentColor" stroke="none" /></g>,
  'instrument-mandolin': <g transform="rotate(35 12 12)"><path d="M11 10V3h2v7c1 2 5.5 4.1 5.5 7.5 0 3-2.6 4.5-6.5 4.5s-6.5-1.5-6.5-4.5C5.5 14.1 10 12 11 10Z" strokeWidth={1.5} /><path d="M10 2h4M10 19h4" /><ellipse cx={12} cy={15.5} rx={1.2} ry={1.7} fill="currentColor" stroke="none" /></g>,
  'instrument-fiddle': <><path d="M8 7C5 6 4 8.5 5.4 10.4c1.2 1.6 1.1 2.6-.6 4C2.5 16.4 4.7 20.5 9 20.5s6.5-4.1 4.2-6.1c-1.7-1.4-1.8-2.4-.6-4C14 8.5 13 6 10 7" strokeWidth={1.5} /><path d="M9 2v12M7.5 15.5h3M9 19v1M17 21 21 3" /><circle cx={9} cy={2.5} r={1} fill="currentColor" stroke="none" /><path d="M6.6 12.5v1M11.4 12.5v1" strokeWidth={1} /></>,
  'instrument-bass': <><path d="M10 7c-3.2 1.4-5.1 2.3-4.2 5 .6 1.6 1.1 2.3-.2 3.6C2.3 19 5.6 21 11 21s8.7-2 5.4-5.4c-1.3-1.3-.8-2-.2-3.6.9-2.7-1-3.6-4.2-5" strokeWidth={1.5} /><path d="M11 2v14M10 2h3M11 21v1.5M8.5 17h5" /><path d="m7.5 12-.5 2m7.5-2 .5 2" strokeWidth={1.1} /></>,
  'instrument-drums': <><circle cx={12} cy={16} r={5} strokeWidth={1.5} /><circle cx={12} cy={16} r={2.7} strokeWidth={1} /><path d="M7 8h4v4H7zM13 8h4v4h-4zM3 7v12M21 10v9M1.5 20 3 18l2 2M19 20l2-2 1.5 2M8 20l-1 2M16 20l1 2" strokeWidth={1.3} /><ellipse cx={4.5} cy={6} rx={3} ry={1} strokeWidth={1.3} /><ellipse cx={20} cy={9} rx={2.5} ry={1} strokeWidth={1.3} /></>,
  'instrument-other': <>{note(0, true, true, -2)}<path d="M10.6 3.5 18 2v12" /><ellipse cx={15} cy={15} rx={3} ry={2.2} transform="rotate(-20 15 15)" fill="currentColor" /></>,
  'instrument-piano': <><path d="M3 13V5c5-3 6 3 10 3h5c2 0 3 2 3 5v4H3zM3 13h18M5 17v4M18 17v4" strokeWidth={1.5} /><path d="M6 13v4M9 13v4M12 13v4M15 13v4M18 13v4" strokeWidth={1} /><path d="M7.5 13v1.5M10.5 13v1.5M16.5 13v1.5" strokeWidth={1.8} /></>,
  'instrument-bell': <><path d="M10 5V3a2 2 0 0 1 4 0v2M5 17c2-2 2-5 2-7a5 5 0 0 1 10 0c0 2 0 5 2 7z" strokeWidth={1.5} /><ellipse cx={12} cy={17} rx={7} ry={2} strokeWidth={1.5} /><path d="M10 19a2 2 0 0 0 4 0" /></>,
  'instrument-music-box': <><path d="M3 11 5 4h13l2 7M3 11h17v9H3zM20 15h2v-3M7 20v1M16 20v1" strokeWidth={1.5} /><rect x={6} y={13} width={8} height={4} rx={1.5} strokeWidth={1.3} /><path d="M8 13v4M11 13v4M14 14h3M14 16h3M7 7h9" strokeWidth={1} /></>,
  'instrument-mallets': <><path d="M3 11h3v10H3zM8 10h3v9H8zM13 9h3v8h-3zM18 8h3v7h-3z" strokeWidth={1.3} /><path d="m5 4 8 5m6-6-7 5M4 13l16-3M4 19l16-6" strokeWidth={1} /><circle cx={4} cy={3.5} r={1.5} fill="currentColor" stroke="none" /><circle cx={20} cy={2.5} r={1.5} fill="currentColor" stroke="none" /></>,
  'instrument-dulcimer': <><path d="M7 8h10l5 12H2Z" /><path d="M6.5 11h11M5 14h14M4 17h16" strokeWidth={1} /><path d="m5 3 5 7m9-7-5 7" strokeWidth={1.5} /><circle cx={10} cy={10} r={1} fill="currentColor" stroke="none" /><circle cx={14} cy={10} r={1} fill="currentColor" stroke="none" /></>,
  'instrument-organ': <><path d="M3 15h18v6H3zM4 15V7h3v8M10 15V3h4v12M17 15V7h3v8" strokeWidth={1.5} /><path d="M4 10h3M10 6h4M17 10h3M3 17h18M6 17v4M9 17v4M12 17v4M15 17v4M18 17v4" strokeWidth={1} /><path d="M7.5 17v1.5M10.5 17v1.5M16.5 17v1.5" strokeWidth={1.5} /></>,
  'instrument-accordion': <><rect x={2} y={5} width={5} height={15} rx={1} strokeWidth={1.5} /><rect x={17} y={5} width={5} height={15} rx={1} strokeWidth={1.5} /><path d="m7 6 2-2 2 2 2-2 2 2 2-1M7 19l2 2 2-2 2 2 2-2 2 1M9 4v17M11 6v13M13 4v17M15 6v13" strokeWidth={1.1} /><path d="M2 9h3M2 13h3M2 17h3" strokeWidth={1.7} /><path d="M19.5 9h.01M19.5 13h.01M19.5 17h.01" strokeWidth={1.8} /></>,
  'instrument-harmonica': <><path d="m2 10 4-4h15l1 3v8H2zM2 10h20M3 14h18" strokeWidth={1.5} /><path d="M5 10v4M8.5 10v4M12 10v4M15.5 10v4M19 10v4M7 8h11" strokeWidth={1.2} /></>,
  'instrument-steel-guitar': <><path d="M3 9c-2 0-2 7 0 7h4l2-1h11v-5H9L7 9Z" strokeWidth={1.5} /><path d="M4 11v3M18 10v5M10 12.5h10" strokeWidth={1.1} /><path d="m12 7-1 5M5 16l-1 5m14-6 2 6" /><path d="M21 10h1m-1 3h1" strokeWidth={1.2} /></>,
  'instrument-electric-guitar': <g transform="rotate(35 12 12)"><path d="M11 12V3h2v9c1.5 0 2-2 3-3 .5 2-.3 3 .5 4.5 1.5 2 2 3 1 5-1 2-3 2.5-5.5 2.5S7.5 20.5 6.5 19c-1-2-.5-3.5 1-5.5 1-1.5 0-2.5.5-4.5 1 1 1.5 3 3 3Z" strokeWidth={1.5} /><path d="M10 2h4M10.5 15h3M10.5 18h3" strokeWidth={1.5} /><circle cx={15.5} cy={18.5} r={.65} fill="currentColor" stroke="none" /></g>,
  'instrument-ukulele': <g transform="rotate(35 12 12)"><path d="M11 9V4h2v5c2.5-.8 4 1 2.7 3-.8 1.3 2.3 2.3 2.3 5.1 0 2.8-2.6 4.4-6 4.4S6 19.9 6 17.1c0-2.8 3.1-3.8 2.3-5.1C7 10 8.5 8.2 11 9Z" strokeWidth={1.5} /><path d="M10 3h4M10.5 18h3" /><circle cx={12} cy={14} r={1.3} fill="currentColor" stroke="none" /></g>,
  'instrument-dobro': <g transform="rotate(35 12 12)"><path d="M10.8 10V3h2.4v7c3-1 4.6 1 3.1 3.2-.7 1.1 1.7 1.9 1.7 4.2 0 3-2.5 4.6-6 4.6s-6-1.6-6-4.6c0-2.3 2.4-3.1 1.7-4.2C6.2 11 7.8 9 10.8 10Z" strokeWidth={1.5} /><path d="M10 2h4" /><circle cx={12} cy={16.5} r={3.2} strokeWidth={1.3} /><path d="M10 16.5h4" strokeWidth={1.3} /><circle cx={9.5} cy={11.7} r={.6} fill="currentColor" stroke="none" /><circle cx={14.5} cy={11.7} r={.6} fill="currentColor" stroke="none" /></g>,
  'instrument-synth-bass': <><rect x={2} y={5} width={20} height={15} rx={1.5} strokeWidth={1.5} /><path d="M2 13h20M7 13v7M12 13v7M17 13v7" strokeWidth={1.1} /><path d="M8.5 13v3M13.5 13v3" strokeWidth={2} /><circle cx={6} cy={9} r={1.4} strokeWidth={1.1} /><circle cx={11} cy={9} r={1.4} strokeWidth={1.1} /><path d="M15 10V8h4v2" strokeWidth={1.2} /></>,
  'instrument-viola': <><path d="M8 7C4.5 6 3.5 8.8 5 10.8c1.2 1.7 1 2.5-.8 4C1.8 17 4.5 21 9 21s7.2-4 4.8-6.2c-1.8-1.5-2-2.3-.8-4 1.5-2 .5-4.8-3-3.8" strokeWidth={1.5} /><path d="M9 2v12.5M7.5 16h3M9 19v2M17 21 21 3" /><circle cx={9} cy={2.5} r={1} fill="currentColor" stroke="none" /><path d="M6.4 13v1M11.6 13v1" strokeWidth={1} /></>,
  'instrument-cello': <><path d="M8 6.5C4.8 5.7 3.5 8 5 10.3c1.1 1.7.8 2.8-.6 4.3-2.4 2.7-.3 5.9 4.6 5.9s7-3.2 4.6-5.9c-1.4-1.5-1.7-2.6-.6-4.3 1.5-2.3.2-4.6-3-3.8" strokeWidth={1.5} /><path d="M9 1.5v13M7 16h4M9 20.5v2M17 21 21 3" /><path d="m6.4 12-.4 2m5.6-2 .4 2" strokeWidth={1.1} /></>,
  'instrument-strings': <><path d="M7 8c-3-1-4.2 1.2-2.6 3.5.8 1.2.7 2.1-.7 3.4C1.4 17.3 3.8 21 8 21s6.6-3.7 4.3-6.1c-1.4-1.3-1.5-2.2-.7-3.4C13.2 9.2 12 7 9 8" strokeWidth={1.4} /><path d="M8 3v12M6.5 17h3M16 2v10M16 18v4M15 6c2.8-1 4.2 1.2 2.8 3.4-1 1.5-.9 2.4.4 3.8 2 2.3.1 5.3-3.2 5.3M19 21l3-16" strokeWidth={1.5} /></>,
  'instrument-pizzicato': <><path d="M8 7C5 6 4 8.5 5.4 10.4c1.2 1.6 1.1 2.6-.6 4C2.5 16.4 4.7 20.5 9 20.5s6.5-4.1 4.2-6.1c-1.7-1.4-1.8-2.4-.6-4C14 8.5 13 6 10 7" strokeWidth={1.5} /><path d="M9 2v13M7.5 16h3M9 19v1M21 8h-3l-2 4-3 1m5-1 2 3h2" /><path d="m17 3-.5 2m5 0-2 1" strokeWidth={1.2} /></>,
  'instrument-harp': <><path d="M5 21V4c3-3 5 0 8 0 3 0 4-2 7-2L7 21Z" /><path d="M20 2 7 21M4 21h5" strokeWidth={2.2} /><path d="M7.5 5v13M10.5 6v8M13.5 5.5v5M16.5 4v3" strokeWidth={1} /></>,
  'instrument-timpani': <><ellipse cx={12} cy={7} rx={9} ry={3} strokeWidth={1.5} /><path d="M3 7c0 6 3 10 9 10s9-4 9-10M7 16l-2 5M17 16l2 5M12 17v4h3M5 2l5 4m9-4-5 4" strokeWidth={1.5} /></>,
  'instrument-choir': <><circle cx={5} cy={7} r={2.5} strokeWidth={1.4} /><circle cx={12} cy={5} r={2.5} strokeWidth={1.4} /><circle cx={19} cy={7} r={2.5} strokeWidth={1.4} /><path d="M2 19v-5c0-2 1-3 3-3h2M17 11h2c2 0 3 1 3 3v5M8 10c2-2 6-2 8 0M6 13l6 2 6-2v7l-6 2-6-2zM12 15v7" strokeWidth={1.5} /></>,
  'instrument-orchestra': <><circle cx={12} cy={5} r={2.5} strokeWidth={1.5} /><path d="M8 14v-3L4 8 2 5M16 14v-3l4-3M7 10l5 3 5-3M19 7l3-5M12 19v3M9 22h6" strokeWidth={1.5} /><path d="m7 14 5 1.5 5-1.5v4l-5 1.5L7 18zM12 15.5v4" strokeWidth={1.2} /></>,
  'instrument-trumpet': <><path d="M2 10h11c3 0 5-2 8-5v12c-3-3-5-5-8-5H5v3a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3v-2" strokeWidth={1.5} /><path d="M2 8.5v3M7 7v7M10 7v7M13 7v7M6 7h2m1 0h2m1 0h2" strokeWidth={1.5} /></>,
  'instrument-trombone': <><path d="M2 7h11c3 0 5-1 8-4v8c-3-2-5-3-8-3H6v8h12a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4h2" strokeWidth={1.5} /><path d="M2 5.5v3M11 8v8M14 16v4" strokeWidth={1.5} /></>,
  'instrument-tuba': <><path d="M11 3h11c-1 4-4 5-4 9v3a7 7 0 0 1-14 0v-4a2 2 0 0 1 4 0v4a3 3 0 0 0 6 0v-3c0-4-2-5-3-9z" strokeWidth={1.5} /><path d="M11.5 5h10M9 10v6m3-6v6M8 10h2m1 0h2M5 9V6H3" strokeWidth={1.5} /></>,
  'instrument-horn': <><path d="M15 13c0-4-3-6-6-6a7 7 0 1 0 7 7c0-3 1-5 5-6V2c-2 3-4 4-8 5" strokeWidth={1.5} /><path d="M12 11a4 4 0 1 0 1 5v-3H8M5 8V4h4M8 11v4m3-4v4" strokeWidth={1.5} /></>,
  'instrument-brass': <><path d="M2 9h10c4 0 6-2 9-5v13c-3-3-5-5-9-5H7a3.5 3.5 0 0 0 0 7h4a3.5 3.5 0 0 0 3.5-3.5V13" strokeWidth={1.5} /><path d="M2 7.5v3M18 7v7" strokeWidth={1.5} /></>,
  'instrument-saxophone': <><path d="m3 3.5 3 .8" strokeWidth={2.6} /><path d="M6 4.3c3-1.8 6-1 5.5 3.2" /><path d="m10.3 7.5-3.9 8.8C4.9 19.7 7.1 22 10.4 22c5.4 0 7.8-3.5 10.1-9L14 11.5c1.6 3.9-.3 7-2.3 7-1.1 0-1.6-.7-1-2.2l2-8.8z" strokeWidth={1.5} /><path d="M14 11.5c2.2-1 4.4-.5 6.5 1.5" strokeWidth={1.5} /><circle cx={10.5} cy={10.4} r={.65} fill="currentColor" stroke="none" /><circle cx={9.3} cy={13.3} r={.65} fill="currentColor" stroke="none" /><circle cx={8.1} cy={16.2} r={.65} fill="currentColor" stroke="none" /></>,
  'instrument-oboe': <g transform="rotate(28 12 12)" strokeWidth={1.5}><path d="M11.5 2h1v4h-1zM11 6h2l.7 12 1.3 3H9l1.3-3zM10.5 17h3" /><path d="M12 9h.01M12 12h.01M12 15h.01" strokeWidth={1.7} /></g>,
  'instrument-english-horn': <g transform="rotate(25 12 12)" strokeWidth={1.5}><path d="M11 6h2v11c3 2 2.6 5-1 5s-4-3-1-5zM12 6V4l-3-1V1.5M10.5 19h3" /><path d="M12 9h.01M12 12h.01M12 15h.01" strokeWidth={1.7} /></g>,
  'instrument-bassoon': <g transform="rotate(17 12 12)" strokeWidth={1.5}><path d="M9 2h3v16h3V9h3v10c0 2-2 3-4.5 3S9 21 9 19zM9 5h3M16.5 9V6c0-2-3-1-3-3" /><path d="M10.5 9h.01M10.5 12h.01M10.5 15h.01M16.5 12h.01M16.5 15h.01" strokeWidth={1.6} /></g>,
  'instrument-clarinet': <g transform="rotate(28 12 12)" strokeWidth={1.5}><path d="m11 5 1-3h1v3M10.5 5h3v12c0 2 1 3 2 4h-7c1-1 2-2 2-4zM10.5 7h3M10.5 17h3" /><path d="M12 10h.01M12 13h.01M12 16h.01" strokeWidth={1.7} /></g>,
  'instrument-flute': <g transform="rotate(-35 12 12)" strokeWidth={1.5}><rect x={1.5} y={10.2} width={21} height={3.6} rx={.7} /><path d="M8 10.2v3.6M19 10.2v3.6" /><ellipse cx={5} cy={12} rx={1} ry={.65} fill="currentColor" stroke="none" /><path d="M11 12h.01M14 12h.01M17 12h.01" strokeWidth={1.6} /></g>,
  'instrument-recorder': <g transform="rotate(28 12 12)" strokeWidth={1.5}><path d="M11 2h2l1 5-.7 11 .7 3h-4l.7-3L10 7zM11 5h2M10 8h4M10.5 18h3" /><path d="M12 10.5h.01M12 13h.01M12 15.5h.01" strokeWidth={1.6} /></g>,
  'instrument-pan-flute': <g strokeWidth={1.5}><path d="M3 5v15a1.7 1.7 0 0 0 3.4 0V5M6.4 5v13a1.7 1.7 0 0 0 3.4 0V5M9.8 5v10a1.7 1.7 0 0 0 3.4 0V5M13.2 5v7a1.7 1.7 0 0 0 3.4 0V5M16.6 5v4a1.7 1.7 0 0 0 3.4 0V5M3 5h17M3 8h17" /></g>,
  'instrument-whistle': <><path d="M10 8h11v5h-7a6 6 0 1 1-4-5z" strokeWidth={1.5} /><circle cx={8} cy={14} r={2.5} strokeWidth={1.5} /><path d="M16 8v2h2V8M4 19l-2 2" strokeWidth={1.5} /></>,
  'instrument-ocarina': <><path d="M3 16c1-4 6-8 10-8l4-5 4 2-4 6c3 5-1 9-6 9-4 0-7-2-8-4z" strokeWidth={1.5} /><circle cx={8} cy={14} r={.9} fill="currentColor" stroke="none" /><circle cx={11} cy={12} r={.9} fill="currentColor" stroke="none" /><circle cx={12} cy={16} r={.9} fill="currentColor" stroke="none" /><circle cx={15} cy={14} r={.9} fill="currentColor" stroke="none" /></>,
  'instrument-synth': <><rect x={2} y={5} width={20} height={15} rx={1.5} strokeWidth={1.5} /><path d="M2 13h20M6 13v7M10 13v7M14 13v7M18 13v7" strokeWidth={1.1} /><path d="M7.5 13v3M11.5 13v3M19.5 13v3" strokeWidth={1.7} /><rect x={5} y={8} width={5} height={2} rx={.4} strokeWidth={1} /><circle cx={14} cy={9} r={1} fill="currentColor" stroke="none" /><circle cx={18.5} cy={9} r={1} fill="currentColor" stroke="none" /></>,
  'instrument-synth-pad': <><rect x={3} y={3} width={18} height={18} rx={2} strokeWidth={1.5} /><path d="M6 6h4v4H6zM14 6h4v4h-4zM6 14h4v4H6zM14 14h4v4h-4z" strokeWidth={1.3} /></>,
  'instrument-synth-fx': <><rect x={3} y={3} width={18} height={18} rx={1.5} strokeWidth={1.5} /><circle cx={7} cy={7} r={1.3} strokeWidth={1.2} /><circle cx={17} cy={7} r={1.3} strokeWidth={1.2} /><path d="M7 8.5v3c0 4 10-1 10 3.5M6 17h4v2H6zM14 15h4v4h-4z" strokeWidth={1.2} /><path d="M11 6h2M11 9h2" strokeWidth={1} /></>,
  'instrument-sitar': <g transform="rotate(35 12 12)"><path d="M11 14V2h2v12c3 1 5 2.3 5 4.5 0 2.6-2.4 3.5-6 3.5s-6-.9-6-3.5c0-2.2 2-3.5 5-4.5Z" strokeWidth={1.5} /><path d="M10 3H8m2 3H8m2 3H8m6-5h2m-2 3h2M10 19h4" strokeWidth={1.2} /><path d="M12 12v5" strokeWidth={.9} /></g>,
  'instrument-shamisen': <g transform="rotate(35 12 12)"><rect x={6} y={13} width={12} height={8} rx={1} strokeWidth={1.5} /><path d="M11 13V2h2v11M10 3H8m6 2h2M12 13v6M9 18h6" strokeWidth={1.3} /><path d="m19 12 2 3 1-5Z" fill="currentColor" stroke="none" /></g>,
  'instrument-koto': <><path d="M2 8c6-2 14-2 20 0v9c-6 2-14 2-20 0Z" strokeWidth={1.5} /><path d="M4 10h16M4 12.5h16M4 15h16" strokeWidth={.9} /><path d="m7 11 1-3 1 3m2 2 1-3 1 3m2 2 1-3 1 3" strokeWidth={1.2} /><path d="M5 18v2M19 18v2" strokeWidth={1.3} /></>,
  'instrument-kalimba': <><rect x={4} y={3} width={16} height={19} rx={3} strokeWidth={1.5} /><circle cx={12} cy={17.5} r={2} strokeWidth={1.3} /><path d="M6 7h12" strokeWidth={1.3} /><path d="M7 5v5M9.5 5v7M12 5v9M14.5 5v7M17 5v5" strokeWidth={1.5} /></>,
  'instrument-bagpipe': <><path d="M5 11c2-2 4-1 6 0s5 1 6 4c1 3-3 5-7 4s-8-4-5-8z" strokeWidth={1.5} /><path d="M6 10 3 3m1-1L2 3M9 10 7 2m-1 0h2M12 11l-1-7m-1 0h2M15 13l4-6m-1-1 2 1M14 19l3 3m-6-3v3" strokeWidth={1.8} /><path d="m4 6 2-.6m2.5 1 2-.4m1.3 2 1.4-.2" strokeWidth={1.2} /></>,
  'instrument-shanai': <g transform="rotate(28 12 12)" strokeWidth={1.5}><path d="M12 2v4M10 5h4M11 6h2l1 11c.4 2 2 3 3 4H7c1-1 2.6-2 3-4zM10 17h4" /><path d="M12 9h.01M12 12h.01M12 15h.01" strokeWidth={1.7} /></g>,
  'instrument-agogo': <><path d="M5 10c0-2 3-3 4-1l2 10H3zM15 5c0-2 3-3 4-1l2 10h-8zM8 8V4c0-2 8-2 8 0" strokeWidth={1.5} /><ellipse cx={7} cy={19} rx={4} ry={1.5} strokeWidth={1.4} /><ellipse cx={17} cy={14} rx={4} ry={1.5} strokeWidth={1.4} /></>,
  'instrument-steel-drums': <><ellipse cx={12} cy={8} rx={9} ry={5} strokeWidth={1.5} /><path d="M3 8v4c0 3 18 3 18 0V8M6 15l-1 6M18 15l1 6" strokeWidth={1.5} /><ellipse cx={12} cy={8} rx={3} ry={1.8} strokeWidth={1} /><path d="M12 3v3M12 10v3M3 8h6M15 8h6M6 4.5l3.5 2M14.5 9.5l3.5 2M18 4.5l-3.5 2M9.5 9.5l-3.5 2" strokeWidth={1} /></>,
  'instrument-woodblock': <><path d="m3 12 4-4h14v10l-4 3H3zM3 12h14v9M17 12l4-4" strokeWidth={1.5} /><path d="M6 16h8" strokeWidth={2} /><path d="m5 3 12 4" strokeWidth={1.5} /><circle cx={4} cy={2.7} r={1.5} fill="currentColor" stroke="none" /></>,
  'instrument-taiko': <><ellipse cx={17} cy={12} rx={4} ry={7} strokeWidth={1.5} /><path d="M17 5c-4-2-8-2-12 0-4 3-4 11 0 14 4 2 8 2 12 0M5 5c-3 4-3 10 0 14M7 20l-2 2M17 20l2 2M7 2l5 3M18 2l-2 3" strokeWidth={1.5} /><path d="M7 7h.01M6 12h.01M7 17h.01M15 7h.01M14 12h.01M15 17h.01" strokeWidth={1.7} /></>,
  'instrument-melodic-tom': <><ellipse cx={7} cy={7} rx={5} ry={2.5} strokeWidth={1.5} /><path d="M2 7v8c0 3 10 3 10 0V7M13 11v8c0 3 9 3 9 0v-8" strokeWidth={1.5} /><ellipse cx={17.5} cy={11} rx={4.5} ry={2.5} strokeWidth={1.5} /><path d="M4 9v4M10 9v4M15 13v4M20 13v4" strokeWidth={1} /></>,
  'instrument-cymbal': <><path d="M3 10c3-1 5-1 6-3h6c1 2 3 2 6 3-4 3-14 3-18 0zM12 5v2M12 13v7M7 22l5-3 5 3" strokeWidth={1.5} /><path d="m5 4 2 2m12-2-2 2" strokeWidth={1.2} /></>,
  'instrument-breath-noise': <><path d="M4 3c4 1 5 4 4 7l2 3H7.5L8 16H5v5" strokeWidth={1.5} /><path d="M12 11h5c3 0 3-4 .5-4M12 14h9M12 17h4c3 0 3 4 .5 4" strokeWidth={1.5} /></>,
  'instrument-seashore': <><path d="M2 16c4 0 5-3 7-7 2-5 7-6 10-2-4-1-6 2-4 5 1 2 4 3 7 3M2 19c2 2 4 2 6 0 2 2 4 2 6 0 2 2 4 2 8 0" strokeWidth={1.6} /></>,
  'instrument-bird': <><path d="m2 11 6 3c1-1 1-3 3-4V7a4 4 0 0 1 7-2l4 2-4 2c0 5-3 9-8 9-4 0-6-3-8-7z" strokeWidth={1.5} /><path d="M7 14c3 2 6 1 7-2M10 18v3m4-4v4M7 21h10" strokeWidth={1.5} /><circle cx={15.5} cy={6.5} r={.75} fill="currentColor" stroke="none" /></>,
  'instrument-telephone': <><path d="M4 7c4-4 12-4 16 0l1 4h-5l-1-3H9l-1 3H3zM8 12l-4 6v3h16v-3l-4-6" strokeWidth={1.5} /><circle cx={12} cy={16} r={2.6} strokeWidth={1.5} /><path d="m3 3-1 2m19-2 1 2M7 2l-.5 1m10-1 .5 1" strokeWidth={1.5} /></>,
  'instrument-helicopter': <><path d="M8 11h8c4 0 6 3 6 6H10L7 14l-5-1V8l3 4h3z" strokeWidth={1.5} /><path d="M14 11V6M6 6h15M16 11v6M10 17v3m8-3v3M8 20h13M2 6v5" strokeWidth={1.5} /></>,
  'instrument-applause': <g strokeWidth={1.5}><path d="m9 21-5-5a4 4 0 0 1-1-4l1-4c.4-1.4 2.4-.9 2.2.4L6 11l5 4M6 11l3-7c.5-1.2 2.3-.5 1.8.7L9 9l2-5c.5-1.2 2.3-.4 1.8.8l-2.1 5.4 2-4.2c.6-1.2 2.3-.4 1.7.9L12 13M13 21l5-4c2-2 2-4 1-6l-2-3c-.8-1.3-2.5-.2-1.8 1l1.3 2.4-3.5 4M17 3l1 2m3 0-1 2" /></g>,
  'instrument-gunshot': <><path d="M2 8h14v5H9l-2 8H3l2-8H2zM9 13v4h3l2-4M4 6v2m9-2v2M18 9l3-2m-3 5h4m-4 3 3 2" strokeWidth={1.5} /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export function isIconName(name: string): name is IconName {
  return Object.hasOwn(ICONS, name);
}

export function Icon({ name, size = 18, strokeWidth = 1.8 }: { name: IconName; size?: number; strokeWidth?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{ICONS[name]}</svg>;
}
