import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { applyGradualTempos } from '../../app/frontend/music/musicxml-techniques';

// One 4/4 bar (3840 ticks) holding the tempos a gradual change is read from.
function barWith(...tempos: [ratio: number, bpm: number][]) {
  const bar = new model.MasterBar();
  bar.timeSignatureNumerator = 4;
  bar.timeSignatureDenominator = 4;
  bar.start = 0;
  tempos.forEach(([ratio, bpm]) => bar.tempoAutomations.push(model.Automation.buildTempoAutomation(false, ratio, bpm, 2, true)));
  return bar;
}
const scoreOf = (...bars: model.MasterBar[]) => ({ masterBars: bars, tempo: 90 }) as unknown as model.Score;

describe('a tempo change spread over some quarter notes', () => {
  it('ignores a change for a bar the score does not have, and one with no matching tempo', () => {
    const bar = barWith([0, 120]);
    applyGradualTempos(scoreOf(bar), [{ bar: 5, tick: 0, bpm: 120, quarters: 2 }, { bar: 0, tick: 0, bpm: 77, quarters: 2 }]);
    expect(bar.tempoAutomations).toHaveLength(1);
  });

  it('plays as a ramp, taking the tempo marking nearest its start when several share the value', () => {
    const bar = barWith([0, 120], [0.5, 120]);
    applyGradualTempos(scoreOf(bar), [{ bar: 0, tick: 1920, bpm: 120, quarters: 2 }]);
    // The marking at the middle of the bar was the nearest to tick 1920 and became the ramp; the first is kept.
    expect(bar.tempoAutomations[0].ratioPosition).toBe(0);
    expect(bar.tempoAutomations.length).toBeGreaterThan(2);
    expect(bar.tempoAutomations.some(item => item.text === 'accel.')).toBe(true);
  });
});
