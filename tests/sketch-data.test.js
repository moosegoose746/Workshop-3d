import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, validateProject } from '../src/project/project-model.js';
import { createBoardRecords, projectComponentToLegacyItem } from '../src/app/project-adapter.js';
import { createProjectStore } from '../src/project/project-store.js';
import { syncLegacyItemsToProject } from '../src/app/project-sync.js';
import { migrateV1ToV2 } from '../src/project/migrations.js';

function fixture() {
  let next = 0;
  const idFactory = () => 'sketch-' + (++next);
  const project = createProject({ idFactory, now: () => '2026-01-01T00:00:00.000Z' });
  const records = createBoardRecords({
    idFactory, name: 'Test board', presetKey: '1x6', nominal: '1×6',
    dimensions: { length: 36, thickness: 0.75, width: 5.5 },
    position: [0, 0.375, 0], species: 'Douglas fir', density: 33
  });
  project.materials.push(records.material);
  project.components.push(records.component);
  return { project, records, idFactory };
}

test('board records and renderer adapter preserve editable sketch data', () => {
  const { project, records } = fixture();
  const profile = { id: 'profile-1', type: 'polygon', points: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }] };
  records.component.geometry.sketchProfiles.push(profile);
  records.component.geometry.features.push({
    id: 'feature-1', operation: 'cut', extent: 'distance', distance: 0.25,
    direction: -1, profileIds: ['profile-1']
  });
  const item = projectComponentToLegacyItem(records.component, records.material);
  assert.deepEqual(item.sketchProfiles, [profile]);
  assert.equal(item.features[0].distance, 0.25);
  assert.deepEqual(validateProject(project), []);
});

test('project validation rejects feature references to missing profiles', () => {
  const { project, records } = fixture();
  records.component.geometry.features.push({
    id: 'feature-1', operation: 'cut', extent: 'through-all',
    direction: -1, profileIds: ['missing-profile']
  });
  assert.ok(validateProject(project).some(error => /missing sketch profile/i.test(error)));
});

test('legacy v1 migration initializes new sketch collections without changing through-cuts', () => {
  const source = {
    format: 'Workshop3D', version: 1, name: 'Legacy',
    components: [{
      key: '1x6', nominal: '1×6', len: 36, thick: 0.75, width: 5.5,
      species: 'Douglas fir', density: 33, color: 0xb9824e,
      cuts: { left: 0, right: 0 },
      sketchCuts: [{ type: 'circle', points: [{ x: 0, z: 0 }, { x: 0.5, z: 0 }] }],
      position: [0, 0.375, 0], quaternion: [0, 0, 0, 1],
      layoutMarks: [], layoutFace: null, layoutFrom: 'left', groupId: null
    }]
  };
  let id = 0;
  const migrated = migrateV1ToV2(source, { idFactory: () => 'migration-' + (++id), now: () => '2026-01-01T00:00:00.000Z' });
  assert.equal(migrated.components[0].geometry.throughCuts.length, 1);
  assert.deepEqual(migrated.components[0].geometry.sketchProfiles, []);
  assert.deepEqual(migrated.components[0].geometry.features, []);
});

test('project synchronization persists sketch profiles and feature parameters', () => {
  const { project, records, idFactory } = fixture();
  const store = createProjectStore({ project, idFactory });
  const item = projectComponentToLegacyItem(records.component, records.material);
  item.sketchProfiles = [{
    id: 'profile-1', type: 'polygon',
    points: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 0, z: 1 }]
  }];
  item.features = [{
    id: 'feature-1', operation: 'cut', extent: 'distance', distance: 0.25,
    direction: -1, profileIds: ['profile-1']
  }];
  item.mesh = {
    userData: { dims: { x: 36, y: 0.75, z: 5.5 } },
    position: { x: 0, y: 0.375, z: 0, toArray: () => [0, 0.375, 0] },
    quaternion: { x: 0, y: 0, z: 0, w: 1, toArray: () => [0, 0, 0, 1] }
  };
  syncLegacyItemsToProject(store, [item]);
  const geometry = store.getProject().components[0].geometry;
  assert.deepEqual(geometry.sketchProfiles, item.sketchProfiles);
  assert.deepEqual(geometry.features, item.features);
});

test('legacy v1 migration preserves optional sketch profiles and Push/Pull features', () => {
  const source = {
    format: 'Workshop3D', version: 1, name: 'Feature project',
    components: [{
      key: '1x6', nominal: '1×6', len: 36, thick: 0.75, width: 5.5,
      species: 'Douglas fir', density: 33, color: 0xb9824e,
      cuts: { left: 0, right: 0 }, sketchCuts: [],
      sketchProfiles: [{
        id: 'profile-1', type: 'polygon', faceSign: 1,
        points: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 0, z: 1 }]
      }],
      features: [{
        id: 'feature-1', operation: 'cut', extent: 'distance', distance: 0.25,
        direction: 1, profileIds: ['profile-1']
      }],
      position: [0, 0.375, 0], quaternion: [0, 0, 0, 1],
      layoutMarks: [], layoutFace: null, layoutFrom: 'left', groupId: null
    }]
  };
  let id = 0;
  const migrated = migrateV1ToV2(source, { idFactory: () => 'feature-migration-' + (++id), now: () => '2026-01-01T00:00:00.000Z' });
  assert.deepEqual(migrated.components[0].geometry.sketchProfiles, source.components[0].sketchProfiles);
  assert.deepEqual(migrated.components[0].geometry.features, source.components[0].features);
});
