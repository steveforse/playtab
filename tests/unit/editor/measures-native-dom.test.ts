// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { inheritedTempo } from '../../../app/frontend/music/editor/measures';

describe('tempo inheritance from browser XML nodes', () => {
  it('ignores sound elements that specify dynamics without changing tempo', () => {
    const document = new DOMParser().parseFromString('<score-partwise><part><measure><direction><sound tempo="90"/></direction></measure><measure><sound dynamics="80"/></measure></part></score-partwise>', 'application/xml');
    const measures = Array.from(document.getElementsByTagName('measure'));
    expect(inheritedTempo(measures, 1)).toBe('90');
    expect(inheritedTempo([measures[1]], 0)).toBeNull();
  });
});
