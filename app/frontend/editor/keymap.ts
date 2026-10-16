// The editor's keyboard bindings, in one place: the help dialog, the Alt+letter lookup and the
// ribbon's shortcut hints read this table, and a unit test refuses two bindings on one chord.
// Every key handler dispatches from here (`bindingOf`): the workspace shortcuts in
// `useEditorShortcuts.ts` and the score's keys in `Player.tsx`'s handleEditorKeyDown, apart from
// the music-notation input letters and the Alt+letter marks, which use `altCommandFor` and the
// notation-input rules. A binding a handler acts on must exist here.
//
// Chords are written "Ctrl+Shift+Z", "Alt+S", "ArrowLeft", "A". Ctrl also means Cmd.
//   global      works anywhere in the workspace
//   score       the score is focused in edit mode
//   notation    Music Notation is the active editing surface
//   tablature   Tablature is the active editing surface
export type KeyScope = 'global' | 'score' | 'notation' | 'tablature';

export type KeyBinding = {
  // What a key handler asks for; bindings that only document a key the browser or a widget
  // handles have none.
  id?: string;
  chords: string[];
  scope: KeyScope;
  description: string;
  // The command a chord runs, when it runs one from the command table.
  command?: string;
};

const ALT_COMMANDS: [string, string, string][] = [
  ['S', 'mark-staccato', 'Staccato'], ['A', 'mark-accent', 'Accent'], ['M', 'mark-marcato', 'Marcato'], ['T', 'mark-tenuto', 'Tenuto'],
  ['R', 'mark-trill', 'Trill'], ['F', 'mark-fermata', 'Fermata'], ['U', 'mark-up-bow', 'Up bow'], ['D', 'mark-down-bow', 'Down bow'],
  ['L', 'slur', 'Slur'], ['G', 'glissando', 'Glissando'], ['H', 'hairpin-crescendo', 'Crescendo'], ['J', 'hairpin-diminuendo', 'Diminuendo'],
];

export const KEY_BINDINGS: KeyBinding[] = [
  { id: 'save', chords: ['Ctrl+S'], scope: 'global', description: 'Save the score.' },
  { id: 'undo', chords: ['Ctrl+Z'], scope: 'global', description: 'Undo.' },
  { id: 'redo', chords: ['Ctrl+Shift+Z', 'Ctrl+Y'], scope: 'global', description: 'Redo.' },
  { chords: ['?'], scope: 'global', description: 'Open this help.' },
  { id: 'navigate-beat', chords: ['ArrowLeft', 'ArrowRight'], scope: 'score', description: 'Move between beats. The first arrow selects the first beat.' },
  { id: 'navigate-string', chords: ['ArrowUp', 'ArrowDown'], scope: 'score', description: 'Move between strings.' },
  { id: 'switch-part', chords: ['Alt+ArrowUp', 'Alt+ArrowDown'], scope: 'score', description: 'Edit the part shown above or below.' },
  { id: 'extend-beat', chords: ['Shift+ArrowLeft', 'Shift+ArrowRight'], scope: 'score', description: 'Extend the range by one beat.' },
  { id: 'extend-measure', chords: ['Ctrl+Shift+ArrowLeft', 'Ctrl+Shift+ArrowRight'], scope: 'score', description: 'Extend the range by a measure.' },
  { id: 'select-all', chords: ['Ctrl+A'], scope: 'score', description: 'Select every beat in the voice.' },
  { id: 'clipboard', chords: ['Ctrl+C', 'Ctrl+X', 'Ctrl+V'], scope: 'score', description: 'Copy, cut or paste whole measures of the selected range.' },
  { id: 'fret', chords: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], scope: 'tablature', description: 'Replace the fret at once. A second digit typed quickly makes a two-digit fret (up to 36); both digits are one undo step.' },
  { id: 'enter', chords: ['Enter'], scope: 'score', description: 'Finish typing a fret, so the next digit starts a new one.' },
  { id: 'escape', chords: ['Escape'], scope: 'score', description: 'Finish typing a fret, clear the selected range, or close a dialog.' },
  { id: 'backspace', chords: ['Backspace'], scope: 'score', description: 'Just after a two-digit fret, go back to its first digit; otherwise remove the selected note.' },
  { id: 'delete', chords: ['Delete'], scope: 'score', description: 'Remove the selected note; with a range, clear it to rests after confirming.' },
  { id: 'play-pause', chords: ['Space'], scope: 'score', description: 'Play or pause.' },
  { id: 'context-menu', chords: ['Shift+F10', 'ContextMenu'], scope: 'score', description: 'Open the common actions for the selection.' },
  ...ALT_COMMANDS.map(([letter, command, name]): KeyBinding => ({ chords: [`Alt+${letter}`], scope: 'score', command, description: `${name} on the selected beat or range.` })),
  { chords: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], scope: 'notation', description: 'Enter that pitch at an empty beat, then move to the next beat.' },
  { chords: ['R'], scope: 'notation', description: 'Make the selected beat a rest.' },
  { chords: ['+', '-'], scope: 'notation', description: 'Raise or lower the next entered pitch by a semitone.' },
  { chords: ["'", ','], scope: 'notation', description: 'Move the next entered pitch up or down an octave.' },
  { chords: ['1', '2', '3', '4', '5', '6', '7'], scope: 'notation', description: 'Set the duration, 64th to whole. Notes entered afterward keep that duration.' },
  { chords: ['.'], scope: 'notation', description: 'Toggle the dot on the selected beat.' },
];

// `Ctrl+Shift+Z` and `Shift+Ctrl+Z` are the same chord.
const MODIFIERS = ['Ctrl', 'Alt', 'Shift'];
export function normalizeChord(chord: string): string {
  const parts = chord.length > 1 ? chord.split('+') : [chord];
  const key = parts[parts.length - 1];
  const mods = parts.slice(0, -1).map(part => part[0].toUpperCase() + part.slice(1).toLowerCase());
  const held = MODIFIERS.filter(modifier => mods.includes(modifier) || (modifier === 'Ctrl' && mods.includes('Cmd')));
  return [...held, key.length === 1 ? key.toUpperCase() : key].join('+');
}

// Every pair of bindings on one chord. Music notation and tablature are mutually exclusive
// editing surfaces, so a chord can have one meaning in each.
export function keyConflicts(bindings: KeyBinding[] = KEY_BINDINGS): string[] {
  const conflicts: string[] = [];
  const seen: { chord: string; binding: KeyBinding }[] = [];
  for (const binding of bindings) {
    for (const raw of binding.chords) {
      const chord = normalizeChord(raw);
      for (const other of seen) {
        if (other.chord !== chord) continue;
        const differentSurface = (binding.scope === 'notation' && other.binding.scope === 'tablature')
          || (other.binding.scope === 'notation' && binding.scope === 'tablature');
        if (!differentSurface) conflicts.push(`${chord}: "${other.binding.description}" and "${binding.description}"`);
      }
      seen.push({ chord, binding });
    }
  }
  return conflicts;
}

// The chord a keyboard event is, in the registry's spelling ("Ctrl+Shift+Z", "ArrowLeft").
// Cmd counts as Ctrl.
export function chordOf(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): string {
  const key = event.key === ' ' ? 'Space' : event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return [event.ctrlKey || event.metaKey ? 'Ctrl' : '', event.altKey ? 'Alt' : '', event.shiftKey ? 'Shift' : '', key].filter(Boolean).join('+');
}

// The binding with an id that this event is, if any.
export function bindingOf(event: Parameters<typeof chordOf>[0]): KeyBinding | undefined {
  const chord = normalizeChord(chordOf(event));
  return KEY_BINDINGS.find(binding => binding.id && binding.chords.some(candidate => normalizeChord(candidate) === chord));
}

// The command an Alt+letter key runs, by the key's code ("KeyS").
export const altCommandFor = (code: string): string | undefined =>
  KEY_BINDINGS.find(binding => binding.command && binding.chords.includes(`Alt+${code.slice(3)}`))?.command;

// The first chord of a command's binding, for a ribbon hint such as "Alt+S".
export const shortcutOfCommand = (command: string): string | undefined => {
  const chord = KEY_BINDINGS.find(binding => binding.command === command)?.chords[0];
  return chord ? displayShortcut(chord) : undefined;
};

function currentPlatform(): string {
  if (typeof navigator === 'undefined') return '';
  const userAgentData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  return userAgentData?.platform || navigator.platform || navigator.userAgent || '';
}

// Keep Ctrl as the internal modifier name for matching both Ctrl and Cmd events,
// but label it with the key shown on the user's operating system.
export function displayShortcut(shortcut: string, platform = currentPlatform()): string {
  const modifier = /mac|iphone|ipad|ipod/i.test(platform) ? 'Cmd' : 'Ctrl';
  return shortcut.replace(/Ctrl/g, modifier);
}

export const SCOPE_TITLES: Record<KeyScope, string> = {
  global: 'Anywhere in the workspace',
  score: 'With the score focused in edit mode',
  notation: 'With Music Notation active',
  tablature: 'With Tablature active',
};
