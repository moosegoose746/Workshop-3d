import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidGuide, normalizeGuide, parallelGuideLine, signedOffset, clipLineToRect } from '../src/geometry/guides.js';
import { buildReferences, findSnap, findMovingSnap } from '../src/geometry/sketch-snap.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const dims = { x: 36, z: 5.5 };
const lineGuide = (id, x, z, dx, dz) => ({ id, type: 'line', point: { x, z }, direction: { x: dx, z: dz } });

test('guide validation accepts lines and points and rejects malformed ones', () => {
  assert.ok(isValidGuide(lineGuide('g', 0, 1, 1, 0)));
  assert.ok(isValidGuide({ id: 'p', type: 'point', point: { x: 1, z: 2 } }));
  assert.ok(!isValidGuide(lineGuide('', 0, 1, 1, 0)));
  assert.ok(!isValidGuide(lineGuide('g', 0, 1, 0, 0)));
  assert.ok(!isValidGuide({ id: 'p', type: 'point', point: { x: NaN, z: 2 } }));
  assert.ok(!isValidGuide({ id: 'p', type: 'plane', point: { x: 1, z: 2 } }));
});

test('normalizeGuide makes directions unit length', () => {
  const g = normalizeGuide(lineGuide('g', 0, 1, 3, 4));
  assert.ok(near(g.direction.x, 0.6) && near(g.direction.z, 0.8));
});

test('parallelGuideLine offsets from a segment on its normal side', () => {
  const line = parallelGuideLine({ x: -18, z: -2.75 }, { x: 18, z: -2.75 }, 4);
  assert.ok(near(line.point.z, 1.25));
  assert.deepEqual(line.direction, { x: 1, z: 0 });
  assert.ok(near(signedOffset({ x: -18, z: -2.75 }, { x: 18, z: -2.75 }, { x: 5, z: 1.25 }), 4));
});

test('lines clip to the board face, whatever their direction', () => {
  const horizontal = clipLineToRect({ x: 0, z: 1 }, { x: 1, z: 0 }, 18, 2.75);
  assert.deepEqual(horizontal.map(p => [p.x, p.z]), [[-18, 1], [18, 1]]);
  const vertical = clipLineToRect({ x: 4, z: 0 }, { x: 0, z: 1 }, 18, 2.75);
  assert.deepEqual(vertical.map(p => [p.x, p.z]), [[4, -2.75], [4, 2.75]]);
  assert.equal(clipLineToRect({ x: 0, z: 9 }, { x: 1, z: 0 }, 18, 2.75), null);
  const diagonal = clipLineToRect({ x: 0, z: 0 }, { x: 1, z: 1 }, 18, 2.75);
  assert.ok(near(diagonal[1].x, 2.75) && near(diagonal[1].z, 2.75));
});

test('guide points are snap targets and guide lines snap the cursor onto them', () => {
  const refs = buildReferences({ dims, guides: [{ id: 'p', type: 'point', point: { x: 7, z: 1 } }, lineGuide('l', 0, -1.5, 1, 0)] });
  const point = findSnap({ x: 7.05, z: 1.04 }, refs);
  assert.equal(point.kind, 'guide');
  assert.deepEqual(point.point, { x: 7, z: 1 });
  const online = findSnap({ x: -9, z: -1.45 }, refs);
  assert.equal(online.kind, 'guide');
  assert.ok(near(online.point.z, -1.5) && near(online.point.x, -9));
  assert.ok(online.segment);
});

test('where a guide line crosses an outline or another guide is a snap point', () => {
  const refs = buildReferences({ dims, guides: [lineGuide('a', 5, 0, 0, 1), lineGuide('b', 0, 1, 1, 0)] });
  const crossing = findSnap({ x: 5.05, z: 1.03 }, refs);
  assert.equal(crossing.kind, 'intersection');
  assert.deepEqual(crossing.point, { x: 5, z: 1 });
  const edgeCross = findSnap({ x: 5.04, z: -2.7 }, refs);
  assert.equal(edgeCross.kind, 'intersection');
  assert.deepEqual(edgeCross.point, { x: 5, z: -2.75 });
});

test('plain edges still report their segment', () => {
  const refs = buildReferences({ dims });
  const snap = findSnap({ x: 3, z: -2.7 }, refs);
  assert.equal(snap.kind, 'edge');
  assert.deepEqual(snap.segment, { a: { x: -18, z: -2.75 }, b: { x: 18, z: -2.75 } });
});

test('a moving shape snaps onto a guide line', () => {
  const refs = buildReferences({ dims, guides: [lineGuide('l', 0, 1, 1, 0)] });
  const snap = findMovingSnap([{ x: 1, z: 1.08 }, { x: 3, z: 1.08 }], refs);
  // the guide's crossings with the board edge also align with the shape; either way it lands on the line
  assert.ok(['guide', 'align'].includes(snap.target.kind));
  assert.ok(near(snap.dz, -0.08) && near(snap.dx, 0));
});

import { isValidGuide as validGuide, normalizeGuide as normGuide } from '../src/geometry/guides.js';

test('dimensions are valid annotations with two distinct points, an offset and a face', () => {
  const dim = { id: 'd1', type: 'dimension', point: { x: 0, z: 0 }, b: { x: 3, z: 4 }, offset: 0.5, faceSign: 1 };
  assert.equal(validGuide(dim), true);
  assert.deepEqual(normGuide(dim), dim);
  assert.equal(validGuide({ ...dim, b: { x: 0, z: 0 } }), false);
  assert.equal(validGuide({ ...dim, faceSign: 0 }), false);
  assert.equal(validGuide({ ...dim, offset: NaN }), false);
});
