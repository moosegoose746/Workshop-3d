import test from 'node:test';
import assert from 'node:assert/strict';
import { createSketchPattern, previewSketchPattern } from '../src/geometry/sketch-pattern.js';

const rectangle = (id = 'profile-1', x = 0, z = 0) => ({
  id, type: 'polygon',
  points: [{ x, z }, { x: x + 2, z }, { x: x + 2, z: z + 1 }, { x, z: z + 1 }]
});
const setup = overrides => ({
  profiles: [rectangle()], axis: 'x', direction: 1, quantity: 3, spacing: 4,
  bounds: { length: 24, width: 8 },
  idFactory: (() => { let id = 0; return () => 'copy-' + (++id); })(),
  ...overrides
});

test('creates a one-direction pattern with quantity including the source', () => {
  const result = createSketchPattern(setup());
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(entry => entry.profile.points[0].x), [4, 8]);
  assert.deepEqual(result.map(entry => entry.instance), [2, 3]);
});

test('patterns across board width and reverses direction without positive/negative UI values', () => {
  const result = createSketchPattern(setup({ axis: 'z', direction: -1, quantity: 2, profiles: [rectangle('profile-1', 0, 1.5)] }));
  assert.equal(result[0].profile.points[0].z, -2.5);
});

test('patterns multiple selected profiles together', () => {
  const result = createSketchPattern(setup({ profiles: [rectangle(), rectangle('profile-2', 4, 0)], quantity: 2, spacing: 8, bounds: { length: 36, width: 8 } }));
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(entry => entry.sourceIndex), [0, 1]);
});

test('rejects instances extending past the board edge', () => {
  assert.throws(() => createSketchPattern(setup({ quantity: 4, spacing: 8 })), /board edge/i);
});

test('rejects overlapping instances', () => {
  assert.throws(() => createSketchPattern(setup({ quantity: 2, spacing: 1 })), /overlap/i);
});

test('rejects invalid quantity, spacing, axis, and profiles', () => {
  assert.throws(() => createSketchPattern(setup({ quantity: 1 })), /quantity/i);
  assert.throws(() => createSketchPattern(setup({ spacing: 0 })), /spacing/i);
  assert.throws(() => createSketchPattern(setup({ axis: 'y' })), /direction/i);
  assert.throws(() => createSketchPattern(setup({ profiles: [] })), /profile/i);
});

test('invalid pattern previews still return the out-of-bounds instances for red viewport feedback', () => {
  const preview = previewSketchPattern(setup({ quantity: 4, spacing: 8 }));
  assert.match(preview.error, /board edge/i);
  assert.equal(preview.copies.length, 3);
  assert.equal(preview.copies[2].profile.points[0].x, 24);
});
