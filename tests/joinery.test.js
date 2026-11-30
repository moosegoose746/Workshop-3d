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

test('repeated dados step on center, by gap, or evenly spread', async () => {
  const { buildRepeatedJoint } = await import('../src/geometry/joinery.js');
  let n = 0; const id = () => 'i' + n++;
  const dims = { x: 24, y: 0.75, z: 6 };
  const base = { faceSign: 1, width: 0.75, depth: 0.25, left: 4 };
  const xs = j => j.preview.map(pts => Math.min(...pts.map(p => p.x)) + 12);
  const c = buildRepeatedJoint('dado', base, dims, id, { count: 3, mode: 'center', spacing: 6 });
  assert.deepEqual(xs(c), [4, 10, 16]);
  const g = buildRepeatedJoint('dado', base, dims, id, { count: 3, mode: 'gap', spacing: 5.25 });
  assert.deepEqual(xs(g).map(v => Math.round(v * 100) / 100), [4, 10, 16]);
  const s = buildRepeatedJoint('dado', base, dims, id, { count: 3, mode: 'spread' });
  assert.equal(s.profiles.length, 3);
  assert.ok(Math.abs(xs(s)[0] - (24 - 2.25) / 4) < 1e-9);
  assert.throws(() => buildRepeatedJoint('dado', base, dims, id, { count: 3, mode: 'center', spacing: 0.5 }), /overlap/);
  assert.throws(() => buildRepeatedJoint('dado', base, dims, id, { count: 5, mode: 'center', spacing: 6 }), /Cut 5 of 5/);
  assert.throws(() => buildRepeatedJoint('rabbet', { ...base, side: 'left' }, dims, id, { count: 2, mode: 'center', spacing: 3 }), /Only/);
});

test('joints on edges and ends become box cuts with the right volume and place', async () => {
  const { buildFaceJoint } = await import('../src/geometry/joinery.js');
  const { featureVolumeDelta } = await import('../src/geometry/board-volume.js');
  let n = 0; const id = () => 'f' + n++;
  const d = { x: 36, y: 0.75, z: 5.5 };
  // dado on the front edge, 1/4 wide and deep, 10" from the left end
  const front = buildFaceJoint('dado', { width: 0.25, depth: 0.25, left: 10 }, d, id, {}, 'front');
  assert.equal(front.profiles.length, 0);
  const box = front.features[0].box;
  // front = +z side: cut sits at the outside z edge, spans the thickness
  assert.ok(Math.abs(box.max.z - d.z / 2) < 1e-9 && Math.abs(box.min.z - (d.z / 2 - 0.25)) < 1e-9);
  assert.ok(Math.abs(box.min.x - (-18 + 10)) < 1e-9);
  assert.ok(Math.abs((box.max.y - box.min.y) - d.y) < 1e-9);
  assert.ok(Math.abs(featureVolumeDelta({ thickness: d.y, features: front.features }) + 0.25 * 0.25 * d.y) < 1e-9);
  // mortise in the right end
  const end = buildFaceJoint('mortise', { width: 0.25, length: 2, depth: 1.5, left: 2.75, top: 0.375 }, d, id, {}, 'right');
  const eb = end.features[0].box;
  assert.ok(Math.abs(eb.max.x - 18) < 1e-9 && Math.abs(eb.min.x - 16.5) < 1e-9);
  assert.ok(Math.abs((eb.max.z - eb.min.z) - 2) < 1e-9);
  // bottom face uses profiles with direction -1
  const bottom = buildFaceJoint('dado', { width: 1, depth: 0.25, left: 1 }, d, id, {}, 'bottom');
  assert.equal(bottom.features[0].direction, -1);
  assert.equal(bottom.profiles[0].faceSign, -1);
  // too deep for the face
  assert.throws(() => buildFaceJoint('mortise', { width: 0.25, length: 2, depth: 6, left: 2.75, top: 0.375 }, d, id, {}, 'front'), /depth/i);
  // a box feature is a valid project feature
  const { createBoardRecords } = await import('../src/app/project-adapter.js');
  const { createProject, validateProject } = await import('../src/project/project-model.js');
  let m = 0; const idf = () => 'p-' + (++m);
  const project = createProject({ idFactory: idf, now: () => '2026-01-01T00:00:00.000Z' });
  const records = createBoardRecords({ idFactory: idf, name: 'B', presetKey: '1x6', nominal: '1×6', dimensions: { length: 36, thickness: 0.75, width: 5.5 }, position: [0, 0.375, 0], species: 'Douglas fir', density: 33 });
  project.materials.push(records.material);
  records.component.geometry.features = front.features;
  project.components.push(records.component);
  assert.deepEqual(validateProject(project), []);
});
