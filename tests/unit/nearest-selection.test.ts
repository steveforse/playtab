import { describe, expect, it } from 'vitest';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import { nearestSelectionTarget, resolveSelectionTarget, type ScoreSelection } from '../../app/frontend/Player';
import './editor/support';
import { rich } from './editor/support';

// An undo can remove the place a selection was on; the selection then moves to the nearest place that is left.
const score = () => readMusicXml(rich, 'rich.musicxml').score;
const at = (measure: number, beat: number, voice = 1): ScoreSelection => ({ track: 1, staff: 1, measure, beat, voice, string: 1, fret: null, kind: 'empty', noteId: null, graceIndex: null } as unknown as ScoreSelection);

describe('nearest selection after an undo removes its place', () => {
  it('keeps a place the score still has', () => {
    const model = score();
    expect(resolveSelectionTarget(model, at(1, 1))).not.toBeNull();
    expect(nearestSelectionTarget(model, at(1, 1))?.selection).toMatchObject({ measure: 1, beat: 1 });
  });

  it('moves to the last place before a place the score no longer has', () => {
    const model = score();
    expect(resolveSelectionTarget(model, at(99, 1))).toBeNull();
    const nearest = nearestSelectionTarget(model, at(99, 1))!;
    expect(nearest.selection.measure).toBe(Math.max(...model.tracks[0].staves[0].bars.map((_, index) => index + 1)));
    expect(resolveSelectionTarget(model, nearest.selection)).not.toBeNull();
  });

  it('moves to the first place when nothing comes before it', () => {
    const model = score();
    const first = nearestSelectionTarget(model, at(0, 1))!;
    expect(first.selection.measure).toBe(1);
    expect(nearestSelectionTarget({ tracks: [] } as never, at(1, 1))).toBeNull();
  });
});
