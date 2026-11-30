import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeArea, featureVolumeDelta } from '../src/geometry/board-volume.js';

const rect = (id, w, h) => ({
  id, type: 'polygon',
  points: [{ x: 0, z: 0 }, { x: w, z: 0 }, { x: w, z: h }, { x: 0, z: h }]
});
const circle = (id, r) => ({ id, type: 'circle', points: [{ x: 0, z: 0 }, { x: r, z: 0 }] });
const feature = (operation, extent, profileIds, distance) => ({
  id: 'f-' + operation + extent, operation, extent, profileIds, direction: 1,
  ...(extent === 'distance' ? { distance } : {})
});

test('shapeArea handles polygons, circles, and malformed input', () => {
  assert.equal(shapeArea(rect('a', 2, 3)), 6);
  assert.ok(Math.abs(shapeArea(circle('c', 1)) - Math.PI) < 1e-9);
  assert.equal(shapeArea({ type: 'polygon', points: [{ x: 0, z: 0 }] }), 0);
  assert.equal(shapeArea(undefined), 0);
});

test('a distance cut removes area times depth', () => {
  const delta = featureVolumeDelta({
    thickness: 1.5, sketchProfiles: [rect('a', 2, 1)],
    features: [feature('cut', 'distance', ['a'], 0.25)]
  });
  assert.ok(Math.abs(delta - -0.5) < 1e-9);
});

test('a through-all cut removes the full board thickness', () => {
  const delta = featureVolumeDelta({
    thickness: 1.5, sketchProfiles: [rect('a', 2, 1)],
    features: [feature('cut', 'through-all', ['a'])]
  });
  assert.ok(Math.abs(delta - -3) < 1e-9);
});

test('a cut deeper than the board is limited to the thickness', () => {
  const delta = featureVolumeDelta({
    thickness: 0.75, sketchProfiles: [rect('a', 2, 1)],
    features: [feature('cut', 'distance', ['a'], 5)]
  });
  assert.ok(Math.abs(delta - -1.5) < 1e-9);
});

test('a join adds material and patterned profiles are summed', () => {
  const delta = featureVolumeDelta({
    thickness: 1.5, sketchProfiles: [rect('a', 2, 1), rect('b', 2, 1)],
    features: [feature('join', 'distance', ['a', 'b'], 0.5)]
  });
  assert.ok(Math.abs(delta - 2) < 1e-9);
});

test('features that reference missing profiles contribute nothing', () => {
  assert.equal(featureVolumeDelta({
    thickness: 1.5, sketchProfiles: [],
    features: [feature('cut', 'distance', ['missing'], 1)]
  }), 0);
});
