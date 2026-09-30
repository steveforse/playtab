import type { model } from '@coderline/alphatab';

// Players number a part's strings from the highest (1) down; alphaTab
// numbers them from the lowest. A banjo has five, a guitar six, a bass or
// mandolin four; the editor works with the edited part's own count.
export const DEFAULT_STRINGS = 5;

export function staffStrings(staff: model.Staff | undefined): number {
  return staff?.tuning?.length || DEFAULT_STRINGS;
}

export function noteStrings(note: model.Note): number {
  return staffStrings(note.beat?.voice?.bar?.staff);
}

// The player's string number of an alphaTab note, or null if it is not on
// one of its part's strings.
export function playerString(note: model.Note): number | null {
  const strings = noteStrings(note);
  return note.string >= 1 && note.string <= strings ? strings + 1 - note.string : null;
}

// A rendered note as "string:fret" in player numbering, the form source
// records are matched with.
export const noteMember = (note: model.Note) => `${noteStrings(note) + 1 - note.string}:${note.fret}`;
