import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../src/project/project-model.js';
import { createProjectStore } from '../src/project/project-store.js';

const ids = () => { let n = 0; return () => `store-id-${++n}`; };
let tick = 0;
const clock = () => `2026-01-01T00:00:${String(tick++).padStart(2, '0')}.000Z`;

function setup(options = {}) {
  const idFactory = ids();
  const project = createProject({ idFactory, now: () => '2026-01-01T00:00:00.000Z' });
  project.materials.push({
    id: 'mat-1', name: 'Douglas fir',
    density: { value: 33, unit: 'lb/ft3' },
    appearance: { color: 0xb9824e }
  });
  const board = (id, name, x = 0) => ({
    id, type: 'board', name,
    stock: { presetKey: '2x4', nominal: '2×4' },
    dimensions: { length: 96, thickness: 1.5, width: 3.5 },
    transform: { position: [x, 0.75, 0], quaternion: [0, 0, 0, 1] },
    materialId: 'mat-1',
    geometry: { endCuts: { left: 0, right: 0 }, throughCuts: [] },
    layout: { marks: [], face: null, measuringFrom: 'left' },
    groupId: null
  });
  project.components.push(board('board-1', 'First board'), board('board-2', 'Second board', 10));
  return {
    project,
    board,
    store: createProjectStore({ project, idFactory, now: clock, ...options })
  };
}

test('store returns defensive copies and subscribers receive change notifications', () => {
  const events = [];
  const { store } = setup({ onChange: (_project, event) => events.push(event.reason) });
  const external = store.getProject();
  external.components[0].name = 'Changed outside store';
  assert.equal(store.getProject().components[0].name, 'First board');
  store.updateComponent('board-1', { name: 'Renamed board' });
  assert.equal(store.getProject().components[0].name, 'Renamed board');
  assert.deepEqual(events, ['component:update']);
});

test('component CRUD and duplication preserve data while assigning new identity', () => {
  const { store, board } = setup();
  const id = store.addComponent({ ...board('temporary', 'Third board'), id: undefined });
  assert.ok(id.startsWith('store-id-'));
  store.updateComponent(id, { dimensions: { length: 48 } });
  assert.equal(store.getProject().components.find(c => c.id === id).dimensions.length, 48);
  const duplicateId = store.duplicateComponent('board-1', { offset: [4, 0, 6] });
  const duplicate = store.getProject().components.find(c => c.id === duplicateId);
  assert.notEqual(duplicateId, 'board-1');
  assert.deepEqual(duplicate.transform.position, [4, 0.75, 6]);
  assert.equal(duplicate.dimensions.length, 96);
  store.removeComponent(id);
  assert.ok(!store.getProject().components.some(c => c.id === id));
});

test('component patches merge nested records without replacing unrelated fields', () => {
  const { store } = setup();
  store.updateComponent('board-1', { dimensions: { length: 42 } });
  const item = store.getProject().components[0];
  assert.deepEqual(item.dimensions, { length: 42, thickness: 1.5, width: 3.5 });
  assert.deepEqual(item.transform.position, [0, 0.75, 0]);
});

test('materials cannot be removed while referenced and updates preserve identity', () => {
  const { store } = setup();
  store.updateMaterial('mat-1', { density: { value: 35 } });
  assert.equal(store.getProject().materials[0].density.value, 35);
  assert.throws(() => store.removeMaterial('mat-1'), /still reference/i);
  store.removeComponent('board-1');
  store.removeComponent('board-2');
  store.removeMaterial('mat-1');
  assert.equal(store.getProject().materials.length, 0);
});

test('grouping, ungrouping, and group renaming maintain valid references', () => {
  const { store } = setup();
  const groupId = store.groupComponents(['board-1', 'board-2'], { name: 'Frame' });
  assert.equal(store.getProject().groups[0].name, 'Frame');
  assert.ok(store.getProject().components.every(c => c.groupId === groupId));
  store.renameGroup(groupId, 'Workbench frame');
  assert.equal(store.getProject().groups[0].name, 'Workbench frame');
  store.ungroupComponents(['board-1']);
  assert.equal(store.getProject().components[0].groupId, null);
  assert.equal(store.getProject().components[1].groupId, groupId);
  store.ungroupComponents(['board-2']);
  assert.equal(store.getProject().groups.length, 0);
});

test('nested group creation and explicit removal preserve component membership safely', () => {
  const { store } = setup();
  const parent = store.createGroup({ name: 'Furniture' });
  const child = store.createGroup({ name: 'Frame', parentId: parent });
  store.updateComponent('board-1', { groupId: child });
  store.removeGroup(parent);
  const project = store.getProject();
  assert.equal(project.groups.length, 1);
  assert.equal(project.groups[0].parentId, null);
  assert.equal(project.components[0].groupId, child);
});

test('transactions are atomic and reject invalid project state', () => {
  const { store } = setup();
  const before = store.getProject();
  assert.throws(() => store.transact('bad edit', draft => {
    draft.components[0].dimensions.length = -1;
  }), /invalid component dimensions/i);
  assert.deepEqual(store.getProject(), before);
  store.transact('valid edit', draft => { draft.components[0].dimensions.length = 40; });
  assert.equal(store.getProject().components[0].dimensions.length, 40);
});

test('undo and redo restore snapshots and discard redo after a new edit', () => {
  const { store } = setup();
  store.updateComponent('board-1', { name: 'Edited' });
  store.updateComponent('board-2', { name: 'Also edited' });
  assert.equal(store.getProject().components[0].name, 'Edited');
  store.undo();
  assert.equal(store.getProject().components[1].name, 'Second board');
  store.redo();
  assert.equal(store.getProject().components[1].name, 'Also edited');
  store.undo();
  store.updateComponent('board-1', { name: 'New branch' });
  assert.equal(store.canRedo(), false);
});

test('history limit is enforced and clearHistory resets both stacks', () => {
  const { store } = setup({ historyLimit: 2 });
  store.updateComponent('board-1', { name: 'One' });
  store.updateComponent('board-1', { name: 'Two' });
  store.updateComponent('board-1', { name: 'Three' });
  store.undo();
  assert.equal(store.getProject().components[0].name, 'Two');
  store.undo();
  assert.equal(store.getProject().components[0].name, 'One');
  assert.equal(store.canUndo(), false);
  store.clearHistory();
  assert.equal(store.canUndo(), false);
  assert.equal(store.canRedo(), false);
});

test('replaceProject validates before replacing current project', () => {
  const { store, project } = setup();
  const invalid = structuredClone(project);
  invalid.components[0].materialId = 'missing';
  const before = store.getProject();
  assert.throws(() => store.replaceProject(invalid), /material not found/i);
  assert.deepEqual(store.getProject(), before);
  const next = structuredClone(project);
  next.metadata.name = 'Loaded project';
  store.replaceProject(next);
  assert.equal(store.getProject().metadata.name, 'Loaded project');
  assert.ok(store.canUndo());
});

test('transaction results cannot mutate the internal project', () => {
  const { store } = setup();
  const result = store.transact('return component', draft => {
    draft.components[0].name = 'Updated';
    return draft.components[0];
  });
  result.name = 'Mutated return value';
  assert.equal(store.getProject().components[0].name, 'Updated');
});
