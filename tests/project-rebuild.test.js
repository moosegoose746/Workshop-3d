import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProjectStore } from '../src/project/project-store.js';
import { syncLegacyItemsToProject } from '../src/app/project-sync.js';
import { rebuildProjectFromLegacyData } from '../src/app/project-rebuild.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const counter = () => { let n = 0; return () => `r-${++n}`; };
const NOW = () => '2026-01-01T00:00:00.000Z';

test('rebuild produces one identity per legacy component, in order', async () => {
  const featured = await readJson('tests/fixtures/v1-featured.json');
  const { project, identities } = rebuildProjectFromLegacyData(featured, { idFactory: counter(), now: NOW });
  assert.equal(project.components.length, featured.components.length);
  assert.equal(identities.length, featured.components.length);
  identities.forEach((identity, index) => assert.equal(identity.id, project.components[index].id));
  assert.equal(new Set(identities.map(identity => identity.id)).size, identities.length);
});

test('rebuild gives every layout mark an ID and normalizes numeric marks', async () => {
  const featured = await readJson('tests/fixtures/v1-featured.json');
  const { identities } = rebuildProjectFromLegacyData(featured, { idFactory: counter(), now: NOW });
  const marks = identities.flatMap(identity => identity.layoutMarks);
  assert.ok(marks.length >= 4);
  assert.ok(marks.every(mark => typeof mark.id === 'string' && Number.isFinite(mark.distance)));
  assert.equal(new Set(marks.map(mark => mark.id)).size, marks.length);
  assert.ok(marks.some(mark => mark.groupId === 1), 'division groupId extension must survive');
});

test('rebuild drops stale mark IDs instead of storing them as extension data', async () => {
  const featured = await readJson('tests/fixtures/v1-featured.json');
  const source = structuredClone(featured);
  source.components[0].layoutMarks = [{ id: 'stale-id', distance: 10, from: 'left' }];
  const { project, identities } = rebuildProjectFromLegacyData(source, { idFactory: counter(), now: NOW });
  const mark = project.components[0].layout.marks[0];
  assert.notEqual(mark.id, 'stale-id');
  assert.equal(mark.extensions, undefined);
  assert.equal(identities[0].layoutMarks[0].id, mark.id);
});

test('rebuild does not mutate its input', async () => {
  const featured = await readJson('tests/fixtures/v1-featured.json');
  const before = JSON.stringify(featured);
  rebuildProjectFromLegacyData(featured, { idFactory: counter(), now: NOW });
  assert.equal(JSON.stringify(featured), before);
});

test('rebuild rejects data that is not a legacy project', () => {
  assert.throws(() => rebuildProjectFromLegacyData(null, { idFactory: counter() }));
  assert.throws(() => rebuildProjectFromLegacyData({ components: 'nope' }, { idFactory: counter() }));
});

test('a rebuilt store keeps accepting sync after items receive their identities', async () => {
  const featured = await readJson('tests/fixtures/v1-featured.json');
  const idFactory = counter();
  const { project, identities } = rebuildProjectFromLegacyData(featured, { idFactory, now: NOW });
  const store = createProjectStore({ project, idFactory });

  const items = featured.components.map((legacy, index) => ({
    id: identities[index].id,
    species: legacy.species, density: legacy.density, color: legacy.color,
    cuts: legacy.cuts, sketchCuts: legacy.sketchCuts || [],
    layoutMarks: identities[index].layoutMarks,
    layoutFace: legacy.layoutFace || null, layoutFrom: legacy.layoutFrom || 'left',
    groupId: legacy.groupId || null,
    mesh: {
      userData: { dims: { x: legacy.len, y: legacy.thick, z: legacy.width } },
      position: { x: legacy.position[0], y: legacy.position[1], z: legacy.position[2],
        toArray() { return [this.x, this.y, this.z]; } },
      quaternion: { x: legacy.quaternion[0], y: legacy.quaternion[1], z: legacy.quaternion[2], w: legacy.quaternion[3],
        toArray() { return [this.x, this.y, this.z, this.w]; } }
    }
  }));
  const markIdsBefore = store.getProject().components.flatMap(c => c.layout.marks.map(m => m.id));

  const synced = syncLegacyItemsToProject(store, items, 'test:sync', { idFactory, removeMissing: true });
  assert.equal(synced, items.length, 'every rebuilt item must be recognized by the store');
  const after = store.getProject();
  assert.equal(after.components.length, items.length);
  assert.deepEqual(after.components.flatMap(c => c.layout.marks.map(m => m.id)), markIdsBefore,
    'mark IDs must stay stable across a sync');
});
