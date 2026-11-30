import test from 'node:test';
import assert from 'node:assert/strict';
import { isAxisRect, profileKind, profileHandles, dragHandle, rectFields, applyRectFields, circleFields, applyCircleFields } from '../src/geometry/sketch-edit.js';
import { offsetProfile, signedArea, signedDistanceToProfile, selfIntersects } from '../src/geometry/sketch-offset.js';

const dims = { x: 36, z: 5.5 };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const rect = { id: 'r', type: 'polygon', points: [{ x: -4, z: -1 }, { x: 2, z: -1 }, { x: 2, z: 1 }, { x: -4, z: 1 }] };
const circle = { id: 'c', type: 'circle', points: [{ x: 3, z: 0 }, { x: 4, z: 0 }] };
const tri = { id: 't', type: 'polygon', points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 0, z: 3 }] };

test('profiles are classified as rectangles, circles or free polygons', () => {
  assert.equal(profileKind(rect), 'rect');
  assert.equal(profileKind(circle), 'circle');
  assert.equal(profileKind(tri), 'polygon');
  assert.equal(isAxisRect([{ x: 0, z: 0 }, { x: 1, z: 1 }, { x: 2, z: 0 }, { x: 1, z: -1 }]), false);
});

test('rectangles offer corner and edge handles; circles offer center and radius', () => {
  assert.equal(profileHandles(rect).length, 8);
  assert.deepEqual(profileHandles(circle).map(h => h.id), ['center', 'radius']);
  assert.equal(profileHandles(tri).length, 3);
});

test('dragging a rectangle corner keeps it a rectangle and fixes the opposite corner', () => {
  const next = dragHandle(rect, 'v2', { x: 5, z: 2 });
  assert.ok(isAxisRect(next));
  assert.deepEqual(next[0], { x: -4, z: -1 });
  assert.deepEqual(next[2], { x: 5, z: 2 });
  const flipped = dragHandle(rect, 'v2', { x: -6, z: -3 });
  assert.ok(isAxisRect(flipped));
  assert.deepEqual(flipped[2], { x: -6, z: -3 });
});

test('dragging a rectangle edge moves only that edge', () => {
  const next = dragHandle(rect, 'e1', { x: 7, z: 0 });
  assert.ok(isAxisRect(next));
  assert.ok(near(next[1].x, 7) && near(next[2].x, 7));
  assert.ok(near(next[0].x, -4) && near(next[3].x, -4));
  assert.equal(dragHandle(rect, 'e1', { x: -4, z: 0 }), null);
});

test('dragging a polygon vertex or circle handles', () => {
  assert.deepEqual(dragHandle(tri, 'v1', { x: 6, z: 1 })[1], { x: 6, z: 1 });
  const moved = dragHandle(circle, 'center', { x: 5, z: 1 });
  assert.deepEqual(moved[0], { x: 5, z: 1 });
  assert.deepEqual(moved[1], { x: 6, z: 1 });
  const grown = dragHandle(circle, 'radius', { x: 6, z: 0 });
  assert.ok(near(grown[1].x - grown[0].x, 3));
});

test('typed rectangle fields round-trip and respect the board', () => {
  const f = rectFields(rect.points, dims);
  assert.ok(near(f.left, 14) && near(f.top, 1.75) && near(f.width, 6) && near(f.height, 2));
  const next = applyRectFields(rect.points, dims, { ...f, left: 10, width: 8 });
  assert.ok(isAxisRect(next));
  assert.ok(near(next[0].x, -8) && near(next[1].x, 0));
  assert.equal(applyRectFields(rect.points, dims, { ...f, left: 35 }), null);
  assert.equal(applyRectFields(rect.points, dims, { ...f, width: 0 }), null);
});

test('typed circle fields', () => {
  const f = circleFields(circle, dims);
  assert.ok(near(f.left, 21) && near(f.top, 2.75) && near(f.diameter, 2));
  const next = applyCircleFields(circle, dims, { left: 10, top: 2.75, diameter: 3 });
  assert.deepEqual(next[0], { x: -8, z: 0 });
  assert.ok(near(next[1].x, -6.5));
  assert.equal(applyCircleFields(circle, dims, { left: 10, top: 1, diameter: 3 }), null);
});

test('offsetting a rectangle outward and inward', () => {
  const out = offsetProfile(rect, 0.5);
  const xs = out.points.map(p => p.x), zs = out.points.map(p => p.z);
  assert.ok(near(Math.min(...xs), -4.5) && near(Math.max(...xs), 2.5) && near(Math.min(...zs), -1.5) && near(Math.max(...zs), 1.5));
  const inn = offsetProfile(rect, -0.25);
  assert.ok(near(Math.abs(signedArea(inn.points)), 5.5 * 1.5));
  assert.equal(offsetProfile(rect, -1.5), null);
  assert.equal(offsetProfile(rect, -10), null);
  assert.equal(offsetProfile(rect, 0), null);
});

test('offsetting works regardless of winding and for triangles and circles', () => {
  const reversed = { ...rect, points: [...rect.points].reverse() };
  const out = offsetProfile(reversed, 1);
  assert.ok(near(Math.abs(signedArea(out.points)), 8 * 4));
  const t = offsetProfile(tri, -0.2);
  assert.ok(t && Math.abs(signedArea(t.points)) < 6);
  assert.ok(!selfIntersects(t.points));
  const c = offsetProfile(circle, -0.4);
  assert.ok(near(c.points[1].x - c.points[0].x, 0.6));
  assert.equal(offsetProfile(circle, -1), null);
  assert.equal(offsetProfile({ ...rect, holes: [[{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }]] }, 1), null);
});

test('signed distance to a profile is negative inside and positive outside', () => {
  assert.ok(near(signedDistanceToProfile(rect, { x: -1, z: 0 }), -1));
  assert.ok(near(signedDistanceToProfile(rect, { x: 3, z: 0 }), 1));
  assert.ok(near(signedDistanceToProfile(circle, { x: 3, z: 0 }), -1));
  assert.ok(near(signedDistanceToProfile(circle, { x: 6, z: 0 }), 2));
});
