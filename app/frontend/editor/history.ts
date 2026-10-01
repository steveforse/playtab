import type { ScoreSelection } from '../Player';
import type { StoredScore } from '../music/score';
import type { SourceIdentityMap } from '../music/source-identity';

export type Snapshot = { document: StoredScore; selection: ScoreSelection | null; sourceIdentity?: SourceIdentityMap };
type Entry = { before: Snapshot; after: Snapshot; description: string; group?: string };
export type History = { undo: Entry[]; redo: Entry[] };
export const emptyHistory = (): History => ({ undo: [], redo: [] });
// A document's key is its JSON. Escaping a long score's MusicXML is the
// slow part and the app asks for the same document's key on every render,
// so the escaped sources last asked about are kept.
const escapedSources = new Map<string, string>();
const SOURCE_SLOT = '\u0000playtab-source\u0000';

export function documentKey(document: StoredScore) {
  const source = (document as { source?: unknown }).source;
  if (typeof source !== 'string' || source.length < 10_000) return JSON.stringify(document);
  let escaped = escapedSources.get(source);
  if (escaped === undefined) {
    escaped = JSON.stringify(source);
    escapedSources.set(source, escaped);
    while (escapedSources.size > 8) escapedSources.delete(escapedSources.keys().next().value!);
  }
  return JSON.stringify({ ...document, source: SOURCE_SLOT }).replace(JSON.stringify(SOURCE_SLOT), () => escaped!);
}

// Documents with different sources differ; only otherwise is the whole
// (long) document compared.
export function sameDocument(left: StoredScore, right: StoredScore) {
  if (left === right) return true;
  const leftSource = (left as { source?: unknown }).source;
  const rightSource = (right as { source?: unknown }).source;
  if (typeof leftSource === 'string' && typeof rightSource === 'string' && leftSource !== rightSource) return false;
  return documentKey(left) === documentKey(right);
}

export function record(history: History, entry: Entry): History {
  if (sameDocument(entry.before.document, entry.after.document)) return history;
  const undo = [...history.undo];
  const last = undo.at(-1);
  if (entry.group && last?.group === entry.group) {
    undo[undo.length - 1] = { ...entry, before: last.before };
    if (sameDocument(last.before.document, entry.after.document)) undo.pop();
  } else undo.push(entry);
  // Retain bounded, serialized documents rather than alphaTab models and audio.
  let total = undo.reduce((sum, item) => sum + entrySize(item), 0);
  while (undo.length > 100 || (undo.length && total > MAX_HISTORY_BYTES)) total -= entrySize(undo.shift()!);
  return { undo, redo: [] };
}

const MAX_HISTORY_BYTES = 32 * 1024 * 1024;
const sizes = new WeakMap<Entry, number>();

// An entry's serialized size, measured once: entries never change, and
// measuring the whole history on every edit is slow for long scores.
function entrySize(entry: Entry) {
  let size = sizes.get(entry);
  if (size === undefined) {
    size = new TextEncoder().encode(JSON.stringify(entry)).byteLength;
    sizes.set(entry, size);
  }
  return size;
}

export function travel(history: History, direction: 'undo' | 'redo') {
  const entries = history[direction];
  const entry = entries.at(-1);
  if (!entry) return null;
  return {
    snapshot: direction === 'undo' ? entry.before : entry.after,
    description: `${direction === 'undo' ? 'Undo' : 'Redo'}: ${entry.description}`,
    history: direction === 'undo'
      ? { undo: entries.slice(0, -1), redo: [...history.redo, entry] }
      : { undo: [...history.undo, entry], redo: entries.slice(0, -1) },
  };
}
