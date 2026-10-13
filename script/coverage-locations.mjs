// Browser and unit transforms can emit nearby but different conditions. A
// branch hit is safe to combine only when its type and every arm's original
// source location agree. Ambiguous duplicates are deliberately left unmatched.
const locationKey = location => `${location?.start?.line}:${location?.start?.column}-${location?.end?.line}:${location?.end?.column}`;
const branchKey = branch => {
  if (!Number.isFinite(branch.loc?.start?.line) || !Number.isFinite(branch.loc?.start?.column) || !Number.isFinite(branch.loc?.end?.line)) return null;
  return `${branch.type}|${locationKey(branch.loc)}|${branch.locations.map(locationKey).join('|')}`;
};

export function exactBranchPairs(targetMap, sourceMap) {
  const index = map => {
    const result = new Map();
    for (const [id, branch] of Object.entries(map)) {
      const key = branchKey(branch);
      if (key === null) continue;
      result.set(key, [...(result.get(key) ?? []), id]);
    }
    return result;
  };
  const target = index(targetMap);
  const source = index(sourceMap);
  const pairs = new Map();
  for (const [key, ids] of source) {
    const targets = target.get(key);
    if (ids.length === 1 && targets?.length === 1) pairs.set(ids[0], targets[0]);
  }
  return pairs;
}
