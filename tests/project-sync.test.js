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


test('synchronizes cuts, layout marks, face, and measuring direction', () => {
  const { store, legacyItem } = setup();
  let next = 0;
  const item = legacyItem('board-1', 0);
  item.cuts = { left: 12, right: 30 };
  item.sketchCuts = [{ type: 'circle', points: [{ x: 1, z: 2 }, { x: 2, z: 2 }] }];
  item.layoutMarks = [{ distance: 8, from: 'right', groupId: 4 }];
  item.layoutFace = { axis: 'z', sign: -1 };
  item.layoutFrom = 'right';

  syncLegacyItemsToProject(store, [item], 'component:layout', { idFactory: () => `mark-${++next}` });
  const component = store.getProject().components[0];
  assert.deepEqual(component.geometry.endCuts, { left: 12, right: 30 });
  assert.deepEqual(component.geometry.throughCuts, item.sketchCuts);
  assert.deepEqual(component.layout.face, { axis: 'z', sign: -1 });
  assert.equal(component.layout.measuringFrom, 'right');
  assert.equal(component.layout.marks[0].id, 'mark-1');
  assert.deepEqual(component.layout.marks[0].extensions, { groupId: 4 });
  assert.equal(item.layoutMarks[0].id, 'mark-1');
});

test('synchronizes per-component material name, density, and color', () => {
  const { store, legacyItem } = setup();
  const item = legacyItem('board-1', 0);
  item.species = 'Cedar';
  item.density = 23;
  item.mesh.material = { color: { getHex: () => 0x123456 } };

  syncLegacyItemsToProject(store, [item]);
  const material = store.getProject().materials[0];
  assert.equal(material.name, 'Cedar');
  assert.equal(material.density.value, 23);
  assert.equal(material.appearance.color, 0x123456);
});

test('maps legacy group labels to stable v2 group IDs', () => {
  const { store, legacyItem } = setup();
  const first = legacyItem('board-1', 0);
  const second = legacyItem('board-2', 10);
  first.groupId = second.groupId = 'G7';
  let next = 0;

  syncLegacyItemsToProject(store, [first, second], 'components:group', { idFactory: () => `group-${++next}` });
  const project = store.getProject();
  assert.equal(project.groups.length, 1);
  assert.equal(project.groups[0].id, 'group-1');
  assert.equal(project.groups[0].legacyId, 'G7');
  assert.ok(project.components.every(component => component.groupId === 'group-1'));
});

test('removes deleted registered components and orphaned materials', () => {
  const { store, legacyItem } = setup();
  const remaining = legacyItem('board-1', 0);
  syncLegacyItemsToProject(store, [remaining], 'component:remove', { removeMissing: true });
  const project = store.getProject();
  assert.deepEqual(project.components.map(component => component.id), ['board-1']);
  assert.deepEqual(project.materials.map(material => material.id), ['material-1']);
});

test('rejects invalid layout marks without committing partial state', () => {
  const { store, legacyItem } = setup();
  const item = legacyItem('board-1', 0);
  item.layoutMarks = [{ distance: -1, from: 'left' }];
  const before = store.getProject();
  assert.throws(() => syncLegacyItemsToProject(store, [item], 'component:layout', { idFactory: () => 'mark-1' }), /invalid layout mark/i);
  assert.deepEqual(store.getProject(), before);
});


test('does not assign earlier layout mark IDs when a later mark makes the transaction invalid', () => {
  const { store, legacyItem } = setup();
  const item = legacyItem('board-1', 0);
  item.layoutMarks = [{ distance: 4, from: 'left' }, { distance: -1, from: 'left' }];
  assert.throws(() => syncLegacyItemsToProject(store, [item], 'component:layout', { idFactory: () => 'mark-id' }), /invalid layout mark/i);
  assert.equal(Object.hasOwn(item.layoutMarks[0], 'id'), false);
  assert.equal(store.canUndo(), false);
});
