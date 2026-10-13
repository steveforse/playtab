import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exactBranchPairs } from './coverage-locations.mjs';

const location = (line, column = 0) => ({ start: { line, column }, end: { line, column: column + 5 } });
const branch = (type = 'cond-expr', arms = [location(1), location(2)]) => ({ type, loc: location(1), locations: arms });

test('matches branch arms at the same original locations across different report ids', () => {
  assert.deepEqual([...exactBranchPairs({ 1: branch() }, { 42: branch() })], [['42', '1']]);
});

test('never attributes browser hits to a nearby condition or reordered arms', () => {
  for (const different of [
    { ...branch(), loc: location(1, 1) },
    branch('if'),
    branch('cond-expr', [location(2), location(1)]),
    branch('cond-expr', [location(1)]),
    branch('cond-expr', [location(1), location(2, 1)]),
    { ...branch(), loc: {} },
  ]) assert.equal(exactBranchPairs({ 1: branch() }, { 42: different }).size, 0);
});

test('requires a mapped condition even when both reports contain an unmapped branch', () => {
  assert.equal(exactBranchPairs({ 1: { ...branch(), loc: {} } }, { 42: { ...branch(), loc: {} } }).size, 0);
});

test('leaves duplicate signatures unmatched rather than guessing their identities', () => {
  assert.equal(exactBranchPairs({ 1: branch(), 2: branch() }, { 42: branch() }).size, 0);
  assert.equal(exactBranchPairs({ 1: branch() }, { 42: branch(), 43: branch() }).size, 0);
});
