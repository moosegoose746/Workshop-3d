import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFaceRegions, findRegionAt, profileToRing } from '../src/geometry/sketch-regions.js';

const rect = (id, x0, z0, x1, z1) => ({
  id, type: 'polygon',
  points: [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]
});
const circle = (id, cx, cz, r) => ({ id, type: 'circle', points: [{ x: cx, z: cz }, { x: cx + r, z: cz }] });
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const face = { length: 36, width: 4 };
const totalArea = regions => regions.reduce((sum, region) => sum + region.area, 0);

test('a face with no sketches is one region', () => {
  const regions = computeFaceRegions({ ...face, profiles: [] });
  assert.equal(regions.length, 1);
  assert.equal(regions[0].key, 'face#0');
  assert.ok(near(regions[0].area, 144));
  assert.deepEqual(regions[0].profileIds, []);
});

test('a profile inside the face makes a profile region and a face region with a hole', () => {
  const regions = computeFaceRegions({ ...face, profiles: [rect('a', -2, -1, 2, 1)] });
  assert.equal(regions.length, 2);
  const inner = regions.find(region => region.profileIds.includes('a'));
  const outer = regions.find(region => region.profileIds.length === 0);
  assert.ok(near(inner.area, 8));
  assert.equal(inner.holes.length, 0);
  assert.equal(outer.holes.length, 1);
  assert.ok(near(outer.area, 144 - 8));
  assert.ok(near(totalArea(regions), 144));
});

test('overlapping profiles produce a separate region for each overlap', () => {
  const regions = computeFaceRegions({
    ...face, profiles: [rect('a', -4, -1, 2, 1), rect('b', 0, -1, 6, 1)]
  });
  const bySignature = Object.fromEntries(regions.map(region => [region.profileIds.join('+') || 'face', region]));
  assert.equal(regions.length, 4);
  assert.ok(near(bySignature.a.area, 4 * 2));
  assert.ok(near(bySignature['a+b'].area, 2 * 2));
  assert.ok(near(bySignature.b.area, 4 * 2));
  assert.ok(near(totalArea(regions), 144));
});

test('disjoint profiles leave one face region with two holes', () => {
  const regions = computeFaceRegions({
    ...face, profiles: [rect('a', -10, -1, -6, 1), rect('b', 6, -1, 10, 1)]
  });
  assert.equal(regions.length, 3);
  assert.equal(regions.find(region => region.profileIds.length === 0).holes.length, 2);
});

test('profiles sharing an edge stay separate regions', () => {
  const regions = computeFaceRegions({
    ...face, profiles: [rect('a', -4, -1, 0, 1), rect('b', 0, -1, 4, 1)]
  });
  assert.equal(regions.filter(region => region.profileIds.length === 1).length, 2);
  assert.ok(near(totalArea(regions), 144));
});

test('circles are approximated by a close polygon', () => {
  const regions = computeFaceRegions({ ...face, profiles: [circle('c', 0, 0, 1)] });
  const disc = regions.find(region => region.profileIds.includes('c'));
  assert.ok(Math.abs(disc.area - Math.PI) / Math.PI < 0.01);
  assert.equal(profileToRing(circle('c', 0, 0, 1)).length, 65);
});

test('a profile hanging over the board edge is clipped to the face', () => {
  const regions = computeFaceRegions({ ...face, profiles: [rect('a', 16, -1, 22, 1)] });
  const clipped = regions.find(region => region.profileIds.includes('a'));
  assert.ok(near(clipped.area, 2 * 2));
  assert.ok(near(totalArea(regions), 144));
});

test('findRegionAt returns the region under a point, honoring holes and the face outline', () => {
  const regions = computeFaceRegions({ ...face, profiles: [rect('a', -2, -1, 2, 1)] });
  assert.deepEqual(findRegionAt(regions, { x: 0, z: 0 }).profileIds, ['a']);
  assert.deepEqual(findRegionAt(regions, { x: 10, z: 1 }).profileIds, []);
  assert.equal(findRegionAt(regions, { x: 40, z: 0 }), null);
});

test('region keys are deterministic and independent of profile order', () => {
  const a = rect('a', -4, -1, 2, 1), b = rect('b', 0, -1, 6, 1);
  const keysOf = profiles => computeFaceRegions({ ...face, profiles }).map(region => region.key).sort();
  assert.deepEqual(keysOf([a, b]), keysOf([a, b]));
  assert.equal(new Set(keysOf([a, b])).size, 4);
});

test('invalid input is rejected', () => {
  assert.throws(() => computeFaceRegions({ length: 0, width: 4, profiles: [] }));
  assert.throws(() => computeFaceRegions({ ...face, profiles: [{ id: 'x', type: 'polygon', points: [{ x: 0, z: 0 }] }] }));
  assert.throws(() => computeFaceRegions({ ...face, profiles: [circle('c', 0, 0, 0)] }));
});

import { splitProfilesIntoRegions } from '../src/geometry/sketch-regions.js';
import { shapeArea } from '../src/geometry/board-volume.js';

test('splitProfilesIntoRegions turns each covered region into its own profile', () => {
  let n = 0;
  const idFactory = () => `new-${++n}`;
  const profiles = [rect('a', -4, -1, 2, 1), rect('b', 0, -1, 6, 1)];
  const regions = computeFaceRegions({ ...face, profiles });
  const overlap = regions.find(region => region.profileIds.length === 2);
  const split = splitProfilesIntoRegions({ ...face, profiles, faceSign: 1, targetKey: overlap.key, idFactory });
  assert.equal(split.profiles.length, 3);
  assert.ok(split.profiles.every(profile => profile.type === 'polygon' && profile.faceSign === 1));
  const target = split.profiles.find(profile => profile.id === split.targetId);
  assert.ok(near(shapeArea(target), 4));
  assert.ok(near(split.profiles.reduce((sum, profile) => sum + shapeArea(profile), 0), 6 * 2 + 6 * 2 - 4));
});

test('a nested profile becomes a ring profile whose area excludes the hole', () => {
  const profiles = [rect('a', -4, -2, 4, 2), rect('b', -1, -1, 1, 1)];
  const regions = computeFaceRegions({ length: 36, width: 8, profiles });
  const ring = regions.find(region => region.holes.length && region.profileIds.length === 1);
  const split = splitProfilesIntoRegions({ length: 36, width: 8, profiles, faceSign: -1, targetKey: ring.key, idFactory: (() => { let i = 0; return () => `r${++i}`; })() });
  const target = split.profiles.find(profile => profile.id === split.targetId);
  assert.equal(target.holes.length, 1);
  assert.ok(near(shapeArea(target), 32 - 4));
});

test('regions of profiles that already have holes are computed with those holes', () => {
  const ringProfile = { ...rect('r', -4, -2, 4, 2), holes: [[{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: -1, z: 1 }]] };
  const regions = computeFaceRegions({ length: 36, width: 8, profiles: [ringProfile] });
  const covered = regions.find(region => region.profileIds.includes('r'));
  assert.ok(near(covered.area, 28));
});
