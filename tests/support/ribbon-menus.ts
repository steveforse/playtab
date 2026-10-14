// Expected user navigation, shared by component and browser tests. Keep this
// independent of the implementation so a misplaced command fails its test.
const commandsByMenu: Record<string, readonly string[]> = {
  Note: ['Edit fret…', 'Confirm fret', 'Fret is correct', 'Insert beat…', 'Make rest', 'Remove note', 'Split rest', 'Quintuplet', 'Remove triplet', 'Set tempo here…'],
  Techniques: ['Tie', 'Hammer-on', 'Pull-off', 'Slide', 'Bend…', 'Add grace…', 'Edit grace…', 'Remove grace'],
  Measure: ['Select measure', 'Insert measure before', 'Insert measure after', 'Duplicate measure…', 'Delete measure…', 'Time signature…', 'Feel…', 'Repeat / endings…', 'Pickup…', 'Measure length…', 'Add second voice', 'Remove second voice'],
  Text: ['Chord name…', 'Section label…', 'Annotation…', 'Lyric syllable…', 'Lyrics & chords…'],
  Selection: ['Set range start', 'Set range end', 'Clear selection', 'Copy passage', 'Cut passage…', 'Paste passage…', 'Clear to rests…'],
  Score: ['Score settings…', 'Add part…', 'Parts…', 'Note input', 'Piano keyboard', 'Fingerboard', 'Keyboard help…'],
};

export const RIBBON_MENUS = Object.keys(commandsByMenu);
const menus = new Map(Object.entries(commandsByMenu).flatMap(([menu, names]) => names.map(name => [name, menu] as const)));
export const ribbonMenuFor = (name: string) => menus.get(name);
