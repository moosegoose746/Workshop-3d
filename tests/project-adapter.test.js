import test from 'node:test';
import assert from 'node:assert/strict';
import { createBoardRecords, projectComponentToLegacyItem } from '../src/app/project-adapter.js';

function makeIdFactory() {
  let next = 1;
  return () => `id-${next++}`;
}

test('creates a valid v2 board record and a separate material record', () => {
  const { component, material } = createBoardRecords({
    idFactory: makeIdFactory(),
    name: 'Workbench leg',
    presetKey: '2x4',
    nominal: '2×4',
    dimensions: { length: 36, thickness: 1.5, width: 3.5 },
    position: [0, 0.75, 3.5],
    species: 'Douglas fir',
    density: 33
  });

  assert.equal(component.type, 'board');
  assert.equal(component.name, 'Workbench leg');
  assert.equal(component.materialId, material.id);
  assert.deepEqual(component.dimensions, { length: 36, thickness: 1.5, width: 3.5 });
  assert.deepEqual(component.transform.position, [0, 0.75, 3.5]);
  assert.equal(material.name, 'Douglas fir');
  assert.equal(material.density.value, 33);
});

test('maps a project board and material into the existing renderer data shape', () => {
  const { component, material } = createBoardRecords({
    idFactory: makeIdFactory(),
    presetKey: '1x6',
    nominal: '1×6',
    dimensions: { length: 48, thickness: 0.75, width: 5.5 },
    position: [1, 2, 3],
    species: 'Cedar',
    density: 23,
    color: 0x123456
  });
  component.geometry.endCuts = { left: 12, right: 5 };
  component.geometry.throughCuts = [{ type: 'circle', points: [{ x: 1, z: 2 }, { x: 3, z: 4 }] }];
  component.layout.marks = [{ id: 'mark-1', distance: 8, from: 'right', extensions: { groupId: 'legacy-mark-group' } }];
  component.layout.face = { axis: 'z', sign: -1 };
  component.layout.measuringFrom = 'right';
  component.groupId = 'group-1';

  const legacy = projectComponentToLegacyItem(component, material);
  assert.equal(legacy.len, 48);
  assert.equal(legacy.species, 'Cedar');
  assert.equal(legacy.color, 0x123456);
  assert.deepEqual(legacy.cuts, { left: 12, right: 5 });
  assert.deepEqual(legacy.sketchCuts[0].points[1], { x: 3, z: 4 });
  assert.deepEqual(legacy.layoutMarks[0], { groupId: 'legacy-mark-group', id: 'mark-1', distance: 8, from: 'right' });
  assert.deepEqual(legacy.layoutFace, { axis: 'z', sign: -1 });
  assert.equal(legacy.groupId, 'group-1');
  assert.deepEqual(legacy.position, [1, 2, 3]);
});

test('rejects incomplete or invalid board creation input', () => {
  assert.throws(() => createBoardRecords({ idFactory: makeIdFactory() }), /invalid/i);
});
