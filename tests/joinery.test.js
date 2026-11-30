import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJoint } from '../src/geometry/joinery.js';
import { featureVolumeDelta } from '../src/geometry/board-volume.js';
import { createProject, validateProject } from '../src/project/project-model.js';
import { createBoardRecords } from '../src/app/project-adapter.js';

const dims = { x: 36, y: 0.75, z: 5.5 };
const ids = () => { let n = 0; return () => `j${++n}`; };
const removed = joint => -featureVolumeDelta({ thickness: dims.y, sketchProfiles: joint.profiles, features: joint.features });
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('a dado removes width x board width x depth', () => {
  const joint = buildJoint('dado', { width: 0.75, depth: 0.25, left: 10 }, dims, ids());
  assert.ok(near(removed(joint), 0.75 * 5.5 * 0.25));
  assert.equal(joint.features[0].direction, 1);
  assert.ok(near(joint.profiles[0].points[0].x, -8));
});

test('a groove runs the full length, and can start from the bottom face', () => {
  const joint = buildJoint('groove', { width: 0.25, depth: 0.25, top: 1, faceSign: -1 }, dims, ids());
  assert.ok(near(removed(joint), 36 * 0.25 * 0.25));
  assert.equal(joint.features[0].direction, -1);
  assert.equal(joint.profiles[0].faceSign, -1);
});

test('a rabbet sits on the chosen end or edge', () => {
  const left = buildJoint('rabbet', { width: 0.5, depth: 0.25, side: 'left' }, dims, ids());
  assert.ok(near(Math.min(...left.profiles[0].points.map(p => p.x)), -18));
  assert.ok(near(removed(left), 0.5 * 5.5 * 0.25));
  const top = buildJoint('rabbet', { width: 0.5, depth: 0.25, side: 'top' }, dims, ids());
  assert.ok(near(removed(top), 36 * 0.5 * 0.25));
});

test('a through mortise becomes a through-all cut', () => {
  const joint = buildJoint('mortise', { width: 0.5, length: 2, depth: 0.75, left: 18, top: 2.75 }, dims, ids());
  assert.equal(joint.features[0].extent, 'through-all');
  assert.ok(near(removed(joint), 0.5 * 2 * 0.75));
});

test('a full-width tenon removes two cheeks; a narrower one also removes shoulders', () => {
  const full = buildJoint('tenon', { side: 'right', thickness: 0.25, length: 1 }, dims, ids());
  assert.equal(full.features.length, 2);
  assert.ok(near(removed(full), 2 * 1 * 5.5 * 0.25));
  const narrow = buildJoint('tenon', { side: 'left', thickness: 0.25, length: 1, width: 3.5 }, dims, ids());
  assert.equal(narrow.profiles.length, 3);
  const cheeks = 2 * 1 * 5.5 * 0.25, shoulders = 2 * 1 * 1 * 0.75;
  assert.ok(near(removed(narrow), cheeks + shoulders));
});

test('bad parameters are rejected with a message', () => {
  assert.throws(() => buildJoint('dado', { width: 0.75, depth: 1, left: 0 }, dims, ids()), /thickness/);
  assert.throws(() => buildJoint('dado', { width: 0.75, depth: 0.25, left: 35.5 }, dims, ids()), /fit/);
  assert.throws(() => buildJoint('rabbet', { width: 40, depth: 0.25, side: 'left' }, dims, ids()), /wider/);
  assert.throws(() => buildJoint('tenon', { side: 'left', thickness: 0.8, length: 1 }, dims, ids()), /thinner/);
  assert.throws(() => buildJoint('dovetail', {}, dims, ids()), /Unknown/);
});

test('joint output validates as project data', () => {
  let n = 0;
  const idFactory = () => 'p-' + (++n);
  const project = createProject({ idFactory, now: () => '2026-01-01T00:00:00.000Z' });
  const records = createBoardRecords({ idFactory, name: 'B', presetKey: '1x6', nominal: '1×6', dimensions: { length: 36, thickness: 0.75, width: 5.5 }, position: [0, 0.375, 0], species: 'Douglas fir', density: 33 });
  project.materials.push(records.material);
  const joint = buildJoint('tenon', { side: 'left', thickness: 0.25, length: 1, width: 3.5 }, dims, idFactory);
  records.component.geometry.sketchProfiles = joint.profiles;
  records.component.geometry.features = joint.features;
  project.components.push(records.component);
  assert.deepEqual(validateProject(project), []);
});
