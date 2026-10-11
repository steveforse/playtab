// Where each General MIDI drum sits on a five-line percussion staff (docs/design/drum-notation.md,
// step 1). This is data only; nothing draws from it yet.
//
// `line` counts half-steps up from the bottom line: 0 is the bottom line, 1 the first space,
// 2 the second line, ... 8 the top line, 9 the space above it. Negative values and values above
// 9 sit on ledger lines. `head` is the notehead; `stem` is the usual direction (cymbals and
// hi-hat up, the foot drums down), which is what lets two voices share a staff.
export const PERCUSSION_HEADS = ['normal', 'x', 'circle-x', 'diamond', 'triangle'] as const;
export type PercussionHead = (typeof PERCUSSION_HEADS)[number];

export type PercussionPlacement = { line: number; head: PercussionHead; stem: 'up' | 'down' };

const hand = (line: number, head: PercussionHead = 'normal'): PercussionPlacement => ({ line, head, stem: 'up' });
const foot = (line: number, head: PercussionHead = 'normal'): PercussionPlacement => ({ line, head, stem: 'down' });

export const PERCUSSION_MAP: Readonly<Record<number, PercussionPlacement>> = {
  35: foot(1), 36: foot(1), // bass drums: first space
  37: hand(5, 'x'), 38: hand(5), 39: hand(5, 'x'), 40: hand(5), // side stick, snares, clap: third space
  41: hand(0), 43: hand(2), 45: hand(3), 47: hand(4), 48: hand(6), 50: hand(7), // toms, low floor to high
  42: hand(9, 'x'), 44: foot(-1, 'x'), 46: hand(9, 'circle-x'), // closed, pedal and open hi-hat
  49: hand(10, 'x'), 52: hand(10, 'x'), 55: hand(10, 'x'), 57: hand(10, 'x'), // crash, china and splash cymbals
  51: hand(8, 'x'), 59: hand(8, 'x'), 53: hand(8, 'diamond'), // ride cymbals and ride bell
  54: hand(7, 'triangle'), 56: hand(6, 'triangle'), 58: hand(7, 'x'), // tambourine, cowbell, vibraslap
  60: hand(6, 'diamond'), 61: hand(4, 'diamond'), // bongos
  62: hand(6, 'x'), 63: hand(6, 'normal'), 64: hand(4, 'normal'), // congas
  65: hand(7, 'diamond'), 66: hand(5, 'diamond'), // timbales
  67: hand(8, 'triangle'), 68: hand(4, 'triangle'), // agogos
  69: hand(9, 'diamond'), 70: hand(9, 'triangle'), // cabasa, maracas
  71: hand(8, 'normal'), 72: hand(8, 'normal'), // whistles
  73: hand(7, 'normal'), 74: hand(7, 'normal'), // guiros
  75: hand(8, 'x'), 76: hand(6, 'normal'), 77: hand(4, 'normal'), // claves, wood blocks
  78: hand(5, 'triangle'), 79: hand(5, 'circle-x'), // cuicas
  80: hand(10, 'triangle'), 81: hand(10, 'circle-x'), // triangles
};

// A key the General MIDI table does not name sits on the middle line as a plain head.
export const placementOf = (key: number): PercussionPlacement => PERCUSSION_MAP[key] ?? hand(4);

// The key written at a staff position, among the drums a part uses. Several drums can share a
// position (a snare and a side stick); the notehead tells them apart when it is given.
export function keyAt(line: number, keys: readonly number[], head?: PercussionHead): number | null {
  const here = keys.filter(key => placementOf(key).line === line);
  return (head ? here.find(key => placementOf(key).head === head) : undefined) ?? here[0] ?? null;
}
