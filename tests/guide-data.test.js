import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, validateProject } from '../src/project/project-model.js';
import { createBoardRecords, projectComponentToLegacyItem } from '../src/app/project-adapter.js';
import { createProjectStore } from '../src/project/project-store.js';
import { syncLegacyItemsToProject } from '../src/app/project-sync.js';
import { migrateV1ToV2 } from '../src/project/migrations.js';

function fixture() {
  let next = 0;
  const idFactory = () => 'g-' + (++next);
  const project = createProject({ idFactory, now: () => '2026-01-01T00:00:00.000Z' });
  const records = createBoardRecords({
    idFactory, name: 'Board', presetKey: '1x6', nominal: '1×6',
    dimensions: { length: 36, thickness: 0.75, width: 5.5 },
    position: [0, 0.375, 0], species: 'Douglas fir', density: 33
  });
  project.materials.push(records.material);
  project.components.push(records.component);
  return { project, records, idFactory };
}

const lineGuide = { id: 'guide-1', type: 'line', point: { x: 0, z: 1.25 }, direction: { x: 1, z: 0 } };
const pointGuide = { id: 'guide-2', type: 'point', point: { x: 4, z: 0.5 } };

test('guides on a component validate and reach the renderer item', () => {
  const { project, records } = fixture();
  records.component.geometry.guides = [lineGuide, pointGuide];
  assert.deepEqual(validateProject(project), []);
  const item = projectComponentToLegacyItem(records.component, records.material);
  assert.deepEqual(item.guides, [lineGuide, pointGuide]);
});

test('invalid or duplicate guide ids are rejected by project validation', () => {
  const { project, records } = fixture();
  records.component.geometry.guides = [{ id: 'guide-1', type: 'line', point: { x: 0, z: 0 }, direction: { x: 0, z: 0 } }];
  assert.ok(validateProject(project).some(error => /guide/i.test(error)));
  records.component.geometry.guides = [lineGuide, { ...pointGuide, id: 'guide-1' }];
  assert.ok(validateProject(project).some(error => /duplicate|guide/i.test(error)));
});

test('guides migrate from the v1 file format and invalid ones are refused', () => {
  const legacy = (guides) => ({
    format: 'Workshop3D', version: 1, name: 'x',
    components: [{ key: '1x6', nominal: '1×6', len: 36, thick: 0.75, width: 5.5, species: 'Fir', density: 33, color: 0xb9824e, position: [0, 0.375, 0], quaternion: [0, 0, 0, 1], guides }]
  });
  let n = 0;
  const idFactory = () => 'm-' + (++n);
  const project = migrateV1ToV2(legacy([lineGuide, pointGuide]), { idFactory, now: () => '2026-01-01T00:00:00.000Z' });
  assert.deepEqual(project.components[0].geometry.guides, [lineGuide, pointGuide]);
  assert.throws(() => migrateV1ToV2(legacy([{ id: 'bad', type: 'line', point: { x: 0, z: 0 } }]), { idFactory, now: () => 'x' }));
});

test('changing guides on a renderer item syncs into the project store', () => {
  const { project, records, idFactory } = fixture();
  const store = createProjectStore({ project, idFactory });
  const item = projectComponentToLegacyItem(records.component, records.material);
  item.mesh = {
    userData: { dims: { x: 36, y: 0.75, z: 5.5 } },
    position: { x: 0, y: 0.375, z: 0, toArray: () => [0, 0.375, 0] },
    quaternion: { x: 0, y: 0, z: 0, w: 1, toArray: () => [0, 0, 0, 1] }
  };
  item.guides = [lineGuide];
  syncLegacyItemsToProject(store, [item]);
  assert.deepEqual(store.getProject().components[0].geometry.guides, [lineGuide]);
  item.guides = [];
  syncLegacyItemsToProject(store, [item]);
  assert.deepEqual(store.getProject().components[0].geometry.guides, []);
});
