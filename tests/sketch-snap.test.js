import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReferences, findSnap, findMovingSnap, edgeDistances, measureBetween } from '../src/geometry/sketch-snap.js';

const dims = { x: 36, z: 5.5 };
const rect = (id, x0, z0, x1, z1) => ({ id, type: 'polygon', points: [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }] });
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('board corners, midpoints and center are references', () => {
  const refs = buildReferences({ dims });
  assert.equal(refs.points.filter(p => p.kind === 'corner').length, 4);
  assert.ok(refs.points.some(p => p.kind === 'center' && p.x === 0 && p.z === 0));
  assert.equal(refs.segments.length, 4);
});

test('every sketch profile, including ones consumed by features, contributes references', () => {
  const refs = buildReferences({ dims, shapes: [rect('a', -4, -1, 2, 1), rect('b', 6, -1, 9, 1)] });
  assert.ok(refs.points.some(p => p.kind === 'endpoint' && p.x === -4 && p.z === -1));
  assert.ok(refs.points.some(p => p.kind === 'endpoint' && p.x === 9 && p.z === 1));
  assert.ok(refs.points.some(p => p.kind === 'midpoint' && near(p.x, -1) && p.z === -1));
});

test('excluded profiles (the one being moved) are not references', () => {
  const refs = buildReferences({ dims, shapes: [rect('a', -4, -1, 2, 1)], excludeIds: ['a'] });
  assert.ok(!refs.points.some(p => p.x === -4 && p.z === -1));
});

test('circles offer center and quadrant points', () => {
  const refs = buildReferences({ dims, shapes: [{ id: 'c', type: 'circle', points: [{ x: 3, z: 0 }, { x: 4, z: 0 }] }] });
  assert.ok(refs.points.some(p => p.kind === 'center' && p.x === 3));
  assert.ok(refs.points.some(p => p.kind === 'endpoint' && near(p.x, 4) && near(p.z, 0)));
  assert.ok(refs.points.some(p => p.kind === 'endpoint' && near(p.x, 3) && near(p.z, 1)));
});

test('a cursor near an existing corner snaps to it', () => {
  const refs = buildReferences({ dims, shapes: [rect('a', -4, -1, 2, 1)] });
  const snap = findSnap({ x: 2.1, z: 0.95 }, refs);
  assert.equal(snap.kind, 'endpoint');
  assert.deepEqual(snap.point, { x: 2, z: 1 });
});

test('a cursor near an existing edge snaps onto it', () => {
  const refs = buildReferences({ dims, shapes: [rect('a', -4, -1, 2, 1)] });
  const snap = findSnap({ x: 0.5, z: 1.08 }, refs);
  assert.equal(snap.kind, 'edge');
  assert.ok(near(snap.point.z, 1));
  assert.equal(snap.point.x, 0.5);
});

test('a cursor in line with a reference point locks to its X or Z and reports guides', () => {
  const refs = buildReferences({ dims, shapes: [rect('a', -4, -1, 2, 1)] });
  const snap = findSnap({ x: 10.05, z: -1.4 + 4 }, refs); // far from edges, near nothing in x
  assert.equal(snap.kind, null);
  const aligned = findSnap({ x: 2.08, z: 2.2 }, refs);    // x within 0.12 of the corner at x = 2
  assert.equal(aligned.kind, 'align');
  assert.equal(aligned.point.x, 2);
  assert.equal(aligned.point.z, 2.2);
  assert.equal(aligned.guides.length, 1);
  assert.equal(aligned.guides[0].axis, 'x');
  assert.deepEqual(aligned.guides[0].to, { x: 2, z: 2.2 });
});

test('aligning in both axes reports two guides and snaps to the intersection', () => {
  const refs = buildReferences({ dims, shapes: [rect('a', -4, -1, 2, 1), rect('b', 8, 2, 10, 2.6)] });
  const snap = findSnap({ x: 2.05, z: 2.06 }, refs);
  // x lines up with the corner of a (x = 2), z lines up with the near edge of b (z = 2)
  assert.equal(snap.kind, 'align');
  assert.equal(snap.guides.length, 2);
  assert.deepEqual(snap.point, { x: 2, z: 2 });
});

test('findMovingSnap aligns a moving rectangle to a reference without moving the other axis', () => {
  const refs = buildReferences({ dims, shapes: [rect('a', -4, -1, 2, 1)] });
  const moving = [{ x: 7.05, z: 1.9 }, { x: 9.4, z: 1.9 }, { x: 9.4, z: 2.4 }, { x: 7.05, z: 2.4 }];
  const refsB = buildReferences({ dims, shapes: [rect('a', 7, -1, 8, 1)] });
  const snap = findMovingSnap(moving, refsB);
  assert.equal(snap.target.kind, 'align');
  assert.ok(near(snap.dx, -0.05));
  assert.equal(snap.dz, 0);
  assert.ok(snap.target.guides.length >= 1);
  assert.equal(findMovingSnap([{ x: 20, z: 0.3 }], refs), null);
});

test('moving shapes prefer point-to-point snaps', () => {
  const refs = buildReferences({ dims, shapes: [rect('a', -4, -1, 2, 1)] });
  const snap = findMovingSnap([{ x: 2.1, z: 1.1 }, { x: 5, z: 1.1 }], refs);
  assert.equal(snap.target.kind, 'endpoint');
  assert.ok(near(snap.dx, -0.1) && near(snap.dz, -0.1));
});

test('edgeDistances reports clearance to each board edge', () => {
  const d = edgeDistances([{ x: -4, z: -1 }, { x: 2, z: 1 }], dims);
  assert.ok(near(d.left, 14) && near(d.right, 16) && near(d.top, 1.75) && near(d.bottom, 1.75));
});

test('measureBetween gives offsets and straight-line distance', () => {
  const m = measureBetween({ x: 0, z: 0 }, { x: 3, z: 4 });
  assert.deepEqual([m.dx, m.dz, m.distance], [3, 4, 5]);
});

test('a moving rectangle snaps its center to the board center and its side midpoints to edge midpoints', () => {
  const refs = buildReferences({ dims });
  const centered = findMovingSnap([{ x: -3, z: -1 }, { x: 3.1, z: -1 }, { x: 3.1, z: 1.16 }, { x: -3, z: 1.16 }], refs);
  assert.equal(centered.target.kind, 'center');
  assert.ok(near(centered.dx, -0.05) && near(centered.dz, -0.08));
  // top side midpoint lands on the midpoint of the board's top edge (z = -2.75)
  const edgeMid = findMovingSnap([{ x: -2, z: -2.7 }, { x: 2.1, z: -2.7 }, { x: 2.1, z: -1 }, { x: -2, z: -1 }], refs);
  assert.equal(edgeMid.target.kind, 'midpoint');
  assert.ok(near(edgeMid.dx, -0.05) && near(edgeMid.dz, -0.05));
});
