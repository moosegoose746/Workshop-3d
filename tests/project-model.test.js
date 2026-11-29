import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createProject, validateProject, serializeProject, parseProject } from '../src/project/project-model.js';
import { migrateV1ToV2 } from '../src/project/migrations.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const basic = await readJson('tests/fixtures/v1-basic.json');
const featured = await readJson('tests/fixtures/v1-featured.json');
const ids = () => { let n = 0; return () => `test-id-${++n}`; };

function makeV2Project() {
  const project = createProject({ idFactory: ids(), now: () => '2026-01-01T00:00:00.000Z' });
  project.materials.push({
    id: 'material-1', name: 'Douglas fir',
    density: { value: 33, unit: 'lb/ft3' },
    appearance: { color: 0xb9824e }
  });
  project.components.push({
    id: 'component-1', type: 'board', name: '2×4 1',
    stock: { presetKey: '2x4', nominal: '2×4' },
    dimensions: { length: 96, thickness: 1.5, width: 3.5 },
    transform: { position: [0, 0.75, 0], quaternion: [0, 0, 0, 1] },
    materialId: 'material-1',
    geometry: { endCuts: { left: 0, right: 0 }, throughCuts: [] },
    layout: { marks: [], face: null, measuringFrom: 'left' },
    groupId: null
  });
  return project;
}

test('new projects use the v2 envelope and explicit units', () => {
  const project = createProject({ idFactory: ids(), now: () => '2026-01-01T00:00:00.000Z', name: 'Test' });
  assert.equal(project.format, 'Workshop3D');
  assert.equal(project.schemaVersion, 2);
  assert.equal(project.metadata.name, 'Test');
  assert.deepEqual(project.settings.units, { length: 'in', materialDensity: 'lb/ft3' });
  assert.deepEqual(validateProject(project), []);
});

test('v2 project serialization and parsing round-trip persistent data', () => {
  const project = makeV2Project();
  const encoded = serializeProject(project);
  assert.deepEqual(parseProject(encoded), project);
});

test('v2 validation rejects missing material references and duplicate IDs', () => {
  const project = makeV2Project();
  project.components[0].materialId = 'missing';
  assert.ok(validateProject(project).some(message => message.includes('material not found')));
  project.components[0].materialId = 'material-1';
  project.components[0].id = 'material-1';
  assert.ok(validateProject(project).some(message => message.includes('Duplicate entity ID')));
});

test('v1 basic project migrates without changing its source', () => {
  const sourceCopy = structuredClone(basic);
  const project = migrateV1ToV2(basic, { idFactory: ids(), now: () => '2026-01-01T00:00:00.000Z' });
  assert.deepEqual(basic, sourceCopy);
  assert.equal(project.schemaVersion, 2);
  assert.equal(project.metadata.name, basic.name);
  assert.equal(project.components.length, 1);
  assert.equal(project.materials.length, 1);
  assert.equal(project.components[0].stock.presetKey, '2x4');
  assert.equal(project.components[0].dimensions.length, 96);
  assert.equal(project.components[0].materialId, project.materials[0].id);
  assert.deepEqual(validateProject(project), []);
});

test('featured v1 project preserves cuts, transforms, layout marks, materials, and groups', () => {
  const project = migrateV1ToV2(featured, { idFactory: ids(), now: () => '2026-01-01T00:00:00.000Z' });
  assert.equal(project.components.length, 3);
  assert.equal(project.materials.length, 3, 'v1 materials remain independent per component');
  assert.equal(project.groups.length, 1);
  assert.equal(project.groups[0].legacyId, 'G1');
  assert.ok(project.components.slice(0, 2).every(c => c.groupId === project.groups[0].id));
  assert.equal(project.components[0].geometry.endCuts.right, 15);
  assert.equal(project.components[0].geometry.throughCuts[0].type, 'circle');
  assert.equal(project.components[1].geometry.throughCuts[0].type, 'polygon');
  assert.deepEqual(project.components[0].transform.position, [0, 0.75, 0]);
  assert.ok(project.components[2].transform.quaternion[2] !== 0);
  assert.deepEqual(project.components[0].layout.marks.map(m => m.from), ['left', 'left', 'left']);
  assert.equal(project.components[1].layout.marks[0].from, 'right');
  assert.equal(project.components[1].layout.face.axis, 'z');
  assert.equal(project.components[1].layout.face.sign, -1);
  assert.deepEqual(validateProject(project), []);
});

test('migration preserves unknown legacy layout-mark fields as extensions', () => {
  const source = structuredClone(featured);
  source.components[0].layoutMarks = [{ distance: 18, from: 'right', customFlag: true }];
  const project = migrateV1ToV2(source, { idFactory: ids(), now: () => '2026-01-01T00:00:00.000Z' });
  assert.deepEqual(project.components[0].layout.marks[0].extensions, { customFlag: true });
});

test('migration rejects malformed v1 components before producing a project', () => {
  const source = structuredClone(basic);
  source.components[0].position = [0, NaN, 0];
  assert.throws(() => migrateV1ToV2(source, { idFactory: ids() }), /invalid dimensions or placement/i);
});

test('migration requires an injected deterministic-capable ID factory', () => {
  assert.throws(() => migrateV1ToV2(basic), /idFactory/i);
});

test('v2 validation rejects duplicate layout mark IDs and cyclic group nesting', () => {
  const project = makeV2Project();
  project.groups.push(
    { id: 'group-a', name: 'A', parentId: 'group-b' },
    { id: 'group-b', name: 'B', parentId: 'group-a' }
  );
  project.components[0].layout.marks = [
    { id: 'mark-1', distance: 12, from: 'left' },
    { id: 'mark-1', distance: 24, from: 'right' }
  ];
  const errors = validateProject(project);
  assert.ok(errors.some(message => message.includes('Duplicate entity ID')));
  assert.ok(errors.some(message => message.includes('cycle')));
});
