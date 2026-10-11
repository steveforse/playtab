// Where each General MIDI drum sits on a five-line percussion staff (docs/design/drum-notation.md).
//
// These are the positions alphaTab itself draws a percussion note at (its Guitar Pro derived
// articulation table), restated here so that what a click on the staff means matches what is
// drawn: `line` counts half-steps up from the bottom line (0 the bottom line, 1 the first space,
// ... 8 the top line, 9 the space above it; negatives and values over 9 are ledger lines), which
// is 8 minus alphaTab's staff line. `head` is the notehead; `stem` is the usual direction (the
// foot drums down, everything else up).
export const PERCUSSION_HEADS = ['normal', 'x', 'circle-x', 'diamond', 'triangle'] as const;
export type PercussionHead = (typeof PERCUSSION_HEADS)[number];

export type PercussionPlacement = { line: number; head: PercussionHead; stem: 'up' | 'down' };

const place = (line: number, head: PercussionHead, foot = false): PercussionPlacement => ({ line, head, stem: foot ? 'down' : 'up' });

export const PERCUSSION_MAP: Readonly<Record<number, PercussionPlacement>> = {
  35: place(0, 'normal', true), // Acoustic Kick Drum
  36: place(1, 'normal', true), // Kick Drum
  37: place(5, 'x'), // Snare
  38: place(5, 'normal'), // Snare
  39: place(5, 'normal'), // Hand Clap
  40: place(5, 'normal'), // Electric Snare
  41: place(3, 'normal'), // Very Low Floor Tom
  42: place(9, 'x'), // Charley
  43: place(2, 'normal'), // Tom Very Low
  44: place(-1, 'x', true), // Charley
  45: place(3, 'normal'), // Tom Low
  46: place(9, 'circle-x'), // Charley
  47: place(4, 'normal'), // Tom Medium
  48: place(6, 'normal'), // Tom High
  49: place(10, 'x'), // Crash High
  50: place(7, 'normal'), // Tom Very High
  51: place(8, 'x'), // Ride
  52: place(11, 'x'), // China
  53: place(8, 'diamond'), // Ride
  54: place(5, 'triangle'), // Tambourine
  55: place(10, 'x'), // Splash
  56: place(8, 'triangle'), // Cowbell Medium
  57: place(9, 'x'), // Crash Medium
  58: place(-20, 'normal'), // Vibraslap
  59: place(6, 'x'), // Ride Cymbal 2
  60: place(12, 'normal'), // Bongo High
  61: place(15, 'normal'), // Bongo Low
  62: place(-11, 'normal'), // Conga High
  63: place(-6, 'normal'), // Conga High
  64: place(-9, 'normal'), // Conga Low
  65: place(-1, 'normal'), // Timbale High
  66: place(-2, 'normal'), // Timbale Low
  67: place(-3, 'normal'), // Agogo High
  68: place(-4, 'normal'), // Agogo Low
  69: place(-15, 'normal'), // Cabasa
  70: place(20, 'normal'), // Left Maraca
  71: place(25, 'normal'), // Whistle High
  72: place(19, 'normal'), // Whistle Low
  73: place(-30, 'normal'), // Guiro
  74: place(-29, 'normal'), // Guiro
  75: place(-12, 'normal'), // Claves
  76: place(18, 'triangle'), // Woodblock High
  77: place(17, 'triangle'), // Woodblock Low
  78: place(-21, 'x'), // Cuica
  79: place(-22, 'normal'), // Cuica
  80: place(-18, 'x'), // Triangle
  81: place(-19, 'normal'), // Triangle
};

// A key the General MIDI table does not name sits on the middle line as a plain head.
export const placementOf = (key: number): PercussionPlacement => PERCUSSION_MAP[key] ?? place(4, 'normal');

// The key written at a staff position, among the drums a part uses. Several drums can share a
// position (a snare and a side stick); the notehead tells them apart when it is given.
export function keyAt(line: number, keys: readonly number[], head?: PercussionHead): number | null {
  const here = keys.filter(key => placementOf(key).line === line);
  return (head ? here.find(key => placementOf(key).head === head) : undefined) ?? here[0] ?? null;
}

// Every drum written at a staff position, among the drums a part uses, first the ones with the
// plain notehead (a closed and an open hi-hat share a line).
export function keysAt(line: number, keys: readonly number[]): number[] {
  return keys.filter(key => placementOf(key).line === line).sort((a, b) => Number(placementOf(a).head !== 'normal') - Number(placementOf(b).head !== 'normal'));
}
