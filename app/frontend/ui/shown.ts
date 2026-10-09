// Every open score is mounted, and the ones not on screen are hidden, so a
// lookup for a score's element must prefer the visible copy. Without layout
// (as in jsdom) the first match stands in.
export function queryShown<T extends Element = HTMLElement>(selector: string): T | null {
  let first: T | null = null;
  for (const node of document.querySelectorAll<T>(selector)) {
    if (node.getClientRects().length > 0) return node;
    first ??= node;
  }
  return first;
}
