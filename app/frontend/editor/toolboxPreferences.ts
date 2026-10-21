import { apiRequest } from '../api';

/**
 * The editing toolbox's customisation: each surface's group order, the groups
 * hidden from it, and its favourite tools. One account preference (`toolbox`)
 * holds both surfaces; `localStorage` carries it before sign-in and for
 * browsers where the account has nothing stored yet, as appearance.ts does.
 *
 * Keep the limits in sync with User::TOOLBOX_* in app/models/user.rb.
 */

export type ToolboxSurfaceId = 'notation' | 'tab';
export type ToolboxSurfacePreferences = { order?: string[]; hidden?: string[]; favourites?: string[] };
export type ToolboxPreferences = Partial<Record<ToolboxSurfaceId, ToolboxSurfacePreferences>>;

export const toolboxSurfaceIds: readonly ToolboxSurfaceId[] = ['notation', 'tab'];
export const toolboxListLimit = 200;
export const toolboxNameLimit = 100;

const storageKey = 'playtab:toolbox';

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** The names that are strings of a sane length, each once, up to the list limit. Anything else is dropped. */
export function cleanNames(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const names = value.filter((name): name is string => typeof name === 'string' && name.length <= toolboxNameLimit);
  return [...new Set(names)].slice(0, toolboxListLimit);
}

/** Whatever was stored, reduced to the shape this module writes; bad entries are dropped, not repaired. */
export function normaliseToolboxPreferences(raw: unknown): ToolboxPreferences {
  if (!isObject(raw)) return {};
  const result: ToolboxPreferences = {};
  for (const surface of toolboxSurfaceIds) {
    const value = raw[surface];
    if (!isObject(value)) continue;
    const prefs: ToolboxSurfacePreferences = {};
    const order = cleanNames(value.order);
    const hidden = cleanNames(value.hidden);
    const favourites = cleanNames(value.favourites);
    if (order) prefs.order = order;
    if (hidden) prefs.hidden = hidden;
    if (favourites) prefs.favourites = favourites;
    result[surface] = prefs;
  }
  return result;
}

/**
 * The surface's group labels in the user's order. A label the app no longer
 * has is ignored. A label missing from `order` goes straight after the one
 * before it in the default order (first, if it leads), so new groups land
 * where the default would put them.
 */
export function orderedLabels(defaults: readonly string[], order: readonly string[] = []): string[] {
  const known = new Set(defaults);
  const result = [...new Set(order)].filter(label => known.has(label));
  defaults.forEach((label, index) => {
    if (result.includes(label)) return;
    // Defaults are visited in order, so the one before this label is always placed already.
    result.splice(index ? result.indexOf(defaults[index - 1]) + 1 : 0, 0, label);
  });
  return result;
}

/** The surface's own choices, with the new ones merged in; the other surface is untouched. */
export function withSurface(prefs: ToolboxPreferences, surface: ToolboxSurfaceId, change: ToolboxSurfacePreferences): ToolboxPreferences {
  return { ...prefs, [surface]: { ...prefs[surface], ...change } };
}

/** Reset to default removes that surface's entry, so its groups and favourites come back as the app ships them. */
export function withoutSurface(prefs: ToolboxPreferences, surface: ToolboxSurfaceId): ToolboxPreferences {
  const next = { ...prefs };
  delete next[surface];
  return next;
}

/** The account's stored toolbox choices, rendered into the page by Rails; null when the account has none. */
const accountToolbox = (): ToolboxPreferences | null => {
  const raw = document.getElementById('playtab-root')?.dataset.preferences;
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isObject(parsed) && 'toolbox' in parsed ? normaliseToolboxPreferences(parsed.toolbox) : null;
  } catch { return null; }
};

/** The account's choices win; `localStorage` carries them before sign-in. */
export function readToolboxPreferences(): ToolboxPreferences {
  const account = accountToolbox();
  if (account) return account;
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored) return normaliseToolboxPreferences(JSON.parse(stored));
  } catch { /* storage unavailable, or not JSON */ }
  return {};
}

// A run of toggles writes once the movement settles, as appearance.ts does for its slider.
const writeDelayMs = 400;
let pendingWrite: ReturnType<typeof setTimeout> | undefined;
let unsent: ToolboxPreferences | undefined;

// keepalive lets the request outlive the page, so a change made just before a
// reload still reaches the account the reloaded page reads first.
const sendUnsent = () => {
  clearTimeout(pendingWrite);
  if (!unsent) return;
  const toolbox = unsent;
  unsent = undefined;
  void apiRequest('/api/account', { method: 'PATCH', keepalive: true, body: JSON.stringify({ preferences: { toolbox } }) })
    .catch(() => { /* the local copy stands; the next change retries */ });
};

/**
 * The page's copy of the account is read again whenever the toolbox mounts, so
 * it takes each write too: otherwise leaving and re-entering edit mode would
 * bring back the choices the page loaded with.
 */
const updateAccountCopy = (settings: ToolboxPreferences) => {
  const root = document.getElementById('playtab-root');
  const raw = root?.dataset.preferences;
  if (!root || !raw) return;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isObject(parsed)) root.dataset.preferences = JSON.stringify({ ...parsed, toolbox: settings });
  } catch { /* unreadable: the local copy stands */ }
};

export function writeToolboxPreferences(prefs: ToolboxPreferences): void {
  const settings = normaliseToolboxPreferences(prefs);
  try { window.localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* storage unavailable */ }
  updateAccountCopy(settings);
  // The same listener is added once however often this runs.
  window.addEventListener('pagehide', sendUnsent);
  unsent = settings;
  clearTimeout(pendingWrite);
  pendingWrite = setTimeout(sendUnsent, writeDelayMs);
}
