import type { Mock } from 'vitest';
import type { SourceIdentityMap } from '../../../app/frontend/music/source-identity';

// Give a selected workflow the session metadata returned by the real importer.
// Other tests keep their metadata-free previews to exercise the fallback path.
export function retainPreviewIdentities(read: Mock): SourceIdentityMap {
  const implementation = read.getMockImplementation();
  if (!implementation) throw new Error('Set up the preview reader before attaching session identities.');
  const identity: SourceIdentityMap = { nextId: 3, noteIds: ['n1', 'n2'], nextMeasureId: 3, measureIds: ['m1', 'm2'],
    nextBeatId: 3, beatIds: ['e1', 'e2'] };
  read.mockImplementation((...args) => ({ ...implementation(...args), sourceIdentity: identity,
    sourceBeatIdByAddress: new Map([['0:1:0', 'e1'], ['1:1:0', 'e2']]) }));
  return identity;
}
