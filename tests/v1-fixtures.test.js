import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (path) => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const basic = await readJson('tests/fixtures/v1-basic.json');
const featured = await readJson('tests/fixtures/v1-featured.json');
const appSource = await readFile(resolve(root, 'index.html'), 'utf8');

const v1ComponentFields = [
  'key', 'nominal', 'len', 'thick', 'width', 'species', 'density', 'color',
  'cuts', 'sketchCuts', 'position', 'quaternion', 'layoutMarks',
  'layoutFace', 'layoutFrom', 'groupId'
];

function assertV1Project(project) {
  assert.equal(project.format, 'Workshop3D');
  assert.equal(project.version, 1);
  assert.equal(typeof project.name, 'string');
  assert.ok(Array.isArray(project.components));

  for (const component of project.components) {
    for (const field of v1ComponentFields) {
      assert.ok(Object.hasOwn(component, field), `missing persisted field: ${field}`);
    }
    for (const dimension of ['len', 'thick', 'width', 'density']) {
      assert.ok(Number.isFinite(component[dimension]) && component[dimension] > 0,
        `${dimension} must be a positive finite number`);
    }
    assert.equal(component.position.length, 3);
    assert.equal(component.quaternion.length, 4);
    assert.ok([...component.position, ...component.quaternion].every(Number.isFinite));
    assert.ok(component.cuts.left >= 0 && component.cuts.left <= 60);
    assert.ok(component.cuts.right >= 0 && component.cuts.right <= 60);
    assert.ok(Array.isArray(component.sketchCuts));
    assert.ok(Array.isArray(component.layoutMarks));
  }
}

test('basic v1 fixture has a valid project envelope and one board', () => {
  assertV1Project(basic);
  assert.equal(basic.components.length, 1);
  assert.equal(basic.components[0].key, '2x4');
  assert.equal(basic.components[0].groupId, null);
});

test('featured v1 fixture covers the persisted component properties', () => {
  assertV1Project(featured);
  assert.equal(featured.components.length, 3);
  assert.ok(featured.components.some(c => c.cuts.right === 15));
  assert.ok(featured.components.some(c => c.cuts.left === 5));
  assert.ok(featured.components.some(c => c.sketchCuts.length > 0));
  assert.ok(featured.components.some(c => c.position[0] !== 0 || c.position[2] !== 0));
  assert.ok(featured.components.some(c => c.quaternion[2] !== 0));
  assert.ok(featured.components.some(c => c.groupId === 'G1'));
});

test('legacy layout marks retain both numeric and object forms', () => {
  const marks = featured.components.flatMap(c => c.layoutMarks);
  assert.ok(marks.some(mark => typeof mark === 'number'));
  assert.ok(marks.some(mark => mark && typeof mark === 'object'));
  assert.ok(marks.some(mark => mark && typeof mark === 'object' && 'distance' in mark && 'from' in mark));
});

test('layout face and measurement-origin variants are represented', () => {
  assert.ok(featured.components.some(c => c.layoutFace?.axis === 'y'));
  assert.ok(featured.components.some(c => c.layoutFace?.axis === 'z' && c.layoutFace.sign === -1));
  assert.ok(featured.components.some(c => c.layoutFrom === 'left'));
  assert.ok(featured.components.some(c => c.layoutFrom === 'right'));
});

test('v1 serializer in index.html still emits the captured persistence contract', () => {
  const start = appSource.indexOf('function projectData(){');
  const end = appSource.indexOf('let savedProjectSnapshot=', start);
  assert.notEqual(start, -1, 'projectData() should exist');
  assert.ok(end > start, 'projectData() should have a recognizable end');
  const serializer = appSource.slice(start, end);

  assert.match(serializer, /format:\s*'Workshop3D'/);
  assert.match(serializer, /version:\s*1/);
  for (const field of v1ComponentFields) {
    assert.ok(serializer.includes(`${field}:`), `serializer no longer emits ${field}`);
  }
});

test('v1 loader retains version gate and core validation checks', () => {
  const start = appSource.indexOf('function loadProjectData(data,options={}){');
  const end = appSource.indexOf('function resetProjectHistory()', start);
  assert.notEqual(start, -1, 'loadProjectData() should exist');
  assert.ok(end > start, 'loadProjectData() should have a recognizable end');
  const loader = appSource.slice(start, end);

  assert.match(loader, /data\.format!=='Workshop3D'/);
  assert.match(loader, /data\.version!==1/);
  assert.match(loader, /Array\.isArray\(data\.components\)/);
  assert.match(loader, /invalid end-cut angle/);
  assert.match(loader, /invalid dimensions or placement/);
});
