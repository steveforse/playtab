import { describe, expect, it } from 'vitest';
import { emptyHistory, record, travel, type Snapshot } from '../../app/frontend/editor/history';
import { demo } from '../../app/frontend/music/score';

const snapshot = (title: string): Snapshot => ({ document: { ...demo, title }, selection: null });
describe('editor history', () => {
  it('removes a grouped action when its last edit returns to the original document', () => {
    const before = snapshot('original');
    const after = snapshot('changed');
    const history = record(emptyHistory(), { before, after, description: 'Type', group: 'entry' });
    const reverted = record(history, { before: after, after: before, description: 'Type', group: 'entry' });
    expect(reverted).toEqual(emptyHistory());
    expect(travel(reverted, 'undo')).toBeNull();
  });
  it('groups digit entry, restores whole snapshots, and clears redo after a new edit', () => {
    const original = snapshot('original');
    let history = record(emptyHistory(), { before: original, after: snapshot('1'), description: 'Fret 1', group: 'entry' });
    history = record(history, { before: snapshot('1'), after: snapshot('12'), description: 'Fret 12', group: 'entry' });
    expect(history.undo).toHaveLength(1);
    const undo = travel(history, 'undo')!;
    expect(undo.snapshot).toEqual(original);
    expect(travel(undo.history, 'redo')!.snapshot).toEqual(snapshot('12'));
    expect(record(undo.history, { before: original, after: snapshot('new'), description: 'New' }).redo).toEqual([]);
  });
  it('ignores no-ops and bounds retained actions', () => {
    let history = emptyHistory();
    const current = snapshot('same');
    expect(record(history, { before: current, after: current, description: 'No-op' })).toBe(history);
    for (let i = 0; i < 110; i++) history = record(history, { before: snapshot(String(i)), after: snapshot(String(i + 1)), description: 'Edit' });
    expect(history.undo).toHaveLength(100);
    expect(history.undo[0].before.document.title).toBe('10');
    expect(travel(emptyHistory(), 'undo')).toBeNull();
  });
  it('keeps the retained history under 32 MB', () => {
    // Each entry holds two 4 MB documents, so three fit.
    const large = (index: number): Snapshot => ({ document: { ...demo, title: `${index}${'x'.repeat(4 * 1024 * 1024)}` }, selection: null });
    let history = emptyHistory();
    for (let i = 0; i < 6; i++) history = record(history, { before: large(i), after: large(i + 1), description: 'Edit' });
    expect(history.undo).toHaveLength(3);
    expect(history.undo[0].before.document.title.startsWith('3')).toBe(true);
  });
});

describe('documentKey', () => {
  it('is the JSON of the document, also for long sources', async () => {
    const { documentKey } = await import('../../app/frontend/editor/history');
    const source = `<score-partwise>${'"quoted" é \\ \n'.repeat(5000)}</score-partwise>`;
    const document = { version: 2, kind: 'musicxml', title: 'Long', sourceName: 'long.musicxml', sourceFormat: 'musicxml', source, warnings: ['w'] } as never;
    expect(documentKey(document)).toBe(JSON.stringify(document));
    expect(documentKey(document)).toBe(JSON.stringify(document));
  });
});
