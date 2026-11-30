import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInches, fmt } from '../src/geometry/units.js';
import { arcThroughThreePoints, constrainedArc } from '../src/geometry/sketch-math.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('parseInches reads whole numbers, fractions, mixed numbers, and negatives', () => {
  assert.equal(parseInches('36'), 36);
  assert.equal(parseInches('3/4'), 0.75);
  assert.equal(parseInches('35 1/2'), 35.5);
  assert.equal(parseInches('-1 1/4'), -1.25);
  assert.equal(parseInches('3″'), 3);
});

test('parseInches rejects empty input and zero denominators', () => {
  assert.ok(Number.isNaN(parseInches('')));
  assert.ok(Number.isNaN(parseInches('1/0')));
});

test('fmt formats to the nearest 1/16 inch', () => {
  assert.equal(fmt(36), '36');
  assert.equal(fmt(35.5), '35 1/2');
  assert.equal(fmt(0.75), '3/4');
  assert.equal(fmt(-1.25), '-1 1/4');
  assert.equal(fmt(1.03), '1');
  assert.equal(fmt(1.97), '2');
});

test('arcThroughThreePoints finds the circle through three points', () => {
  const arc = arcThroughThreePoints({ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 1, z: 1 });
  assert.ok(near(arc.radius, 1) && near(arc.center.x, 1) && near(arc.center.z, 0));
  const first = arc.points[0], last = arc.points.at(-1);
  assert.ok(near(first.x, 0, 1e-6) && near(first.z, 0, 1e-6));
  assert.ok(near(last.x, 2, 1e-6) && near(last.z, 0, 1e-6));
});

test('arcThroughThreePoints returns null for collinear points', () => {
  assert.equal(arcThroughThreePoints({ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }), null);
});

test('constrainedArc honors the requested radius and rejects impossible ones', () => {
  const a = { x: 0, z: 0 }, b = { x: 2, z: 0 };
  const arc = constrainedArc(a, b, { x: 1, z: 2 }, 2);
  assert.ok(near(arc.radius, 2));
  assert.ok(arc.points.every(p => near(Math.hypot(p.x - arc.center.x, p.z - arc.center.z), 2, 1e-6)));
  assert.equal(constrainedArc(a, b, { x: 1, z: 1 }, 0.5), null);
});
