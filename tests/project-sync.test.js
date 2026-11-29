import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../src/project/project-model.js';
import { createProjectStore } from '../src/project/project-store.js';
import { syncLegacyItemsToProject } from '../src/app/project-sync.js';

function setup() {
  let id = 0;
  const idFactory = () => `sync-id-${++id}`;
  const project = createProject({ idFactory, now: () => '2026-01-01T00:00:00.000Z' });
  project.materials.push({
    id: 'material-1',
    name: 'Douglas fir',
    density: { value: 33, unit: 'lb/ft3' },
    appearance: { color: 0xb9824e }
  });
  const makeComponent = (componentId, x) => ({
    id: componentId,
    type: 'board',
    name: componentId,
    stock: { presetKey: '2x4', nominal: '2×4' },
    dimensions: { length: 36, thickness: 1.5, width: 3.5 },
    transform: { position: [x, 0.75, 0], quaternion: [0, 0, 0, 1] },
    materialId: 'material-1',
    geometry: { endCuts: { left: 0, right: 0 }, throughCuts: [] },
    layout: { marks: [], face: null, measuringFrom: 'left' },
    groupId: null
  });
  project.components.push(makeComponent('board-1', 0), makeComponent('board-2', 10));
  const store = createProjectStore({ project, idFactory });
  const legacyItem = (componentId, x) => ({
    id: componentId,
    mesh: {
      userData: { dims: { x: 36, y: 1.5, z: 3.5 } },
      position: { x, y: 0.75, z: 0, toArray() { return [this.x, this.y, this.z]; } },
      quaternion: { x: 0, y: 0, z: 0, w: 1, toArray() { return [this.x, this.y, this.z, this.w]; } }
    }
  });
  return { store, legacyItem };
}

test('synchronizes edited dimensions and transforms to the matching component', () => {
  const { store, legacyItem } = setup();
  const item = legacyItem('board-1', 12);
  item.mesh.userData.dims = { x: 48, y: 2, z: 5.5 };
  item.mesh.position.y = 1;
  item.mesh.quaternion = [0, 0.3826834324, 0, 0.9238795325];

  assert.equal(syncLegacyItemsToProject(store, [item]), 1);
  const component = store.getProject().components.find(entry => entry.id === 'board-1');
  assert.deepEqual(component.dimensions, { length: 48, thickness: 2, width: 5.5 });
  assert.deepEqual(component.transform.position, [12, 1, 0]);
  assert.deepEqual(component.transform.quaternion, [0, 0.3826834324, 0, 0.9238795325]);
});

test('synchronizes multiple grouped items in one store transaction', () => {
  const { store, legacyItem } = setup();
  const first = legacyItem('board-1', 4);
  const second = legacyItem('board-2', 14);
  second.mesh.userData.dims.x = 60;

  assert.equal(syncLegacyItemsToProject(store, [first, second], 'components:transform'), 2);
  const project = store.getProject();
  assert.deepEqual(project.components.map(item => item.transform.position[0]), [4, 14]);
  assert.equal(project.components[1].dimensions.length, 60);
  assert.equal(store.canUndo(), true);
});

test('ignores legacy items without a matching Project Store identity', () => {
  const { store, legacyItem } = setup();
  const legacy = legacyItem(undefined, 20);
  delete legacy.id;
  assert.equal(syncLegacyItemsToProject(store, [legacy]), 0);
  assert.deepEqual(store.getProject().components[0].transform.position, [0, 0.75, 0]);
  assert.equal(store.canUndo(), false);
});

test('does not create a history entry when synchronized values are unchanged', () => {
  const { store, legacyItem } = setup();
  store.clearHistory();
  assert.equal(syncLegacyItemsToProject(store, [legacyItem('board-1', 0)]), 1);
  assert.equal(store.canUndo(), false);
});

test('rejects invalid dimensions before committing a partial update', () => {
  const { store, legacyItem } = setup();
  const item = legacyItem('board-1', 9);
  item.mesh.userData.dims.x = Number.NaN;
  assert.throws(() => syncLegacyItemsToProject(store, [item]), /invalid dimensions/i);
  assert.deepEqual(store.getProject().components[0].transform.position, [0, 0.75, 0]);
});
