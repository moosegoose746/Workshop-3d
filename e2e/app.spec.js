import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Opens the app with the test hook enabled and records anything that goes wrong in the page.
async function openApp(page) {
  const problems = [];
  page.on('dialog', dialog => dialog.accept());
  page.on('pageerror', error => problems.push('pageerror: ' + error.message));
  page.on('console', message => {
    if (message.type() === 'error') problems.push('console error: ' + message.text());
  });
  page.on('requestfailed', request => {
    if (!request.url().endsWith('/favicon.ico')) problems.push('request failed: ' + request.url());
  });
  page.on('response', response => {
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) {
      problems.push('HTTP ' + response.status() + ': ' + response.url());
    }
  });
  await page.goto('/index.html?test=1');
  await page.waitForFunction(() => !!window.__w3d);
  return problems;
}

const snapshot = page => page.evaluate(() => window.__w3d.snapshot());
const numberFrom = async locator => parseFloat((await locator.textContent()).replace(/[^0-9.\-]/g, ''));

async function setFace(page, face) {
  await page.evaluate(value => { const select = document.getElementById('joinFace'); select.value = value; select.dispatchEvent(new Event('change')); }, face);
}

async function addBoard(page) {
  const before = (await snapshot(page)).items.length;
  await page.locator('#add').evaluate(element => { element.closest('details').open = true; });
  await page.click('#add');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(before + 1);
}

async function resizeSelected(page, length) {
  await page.fill('#editLen', String(length));
  await page.click('#applyDimensions');
}

// Some controls live in collapsed sections of the side panel; open every enclosing section like a user would.
async function openSectionContaining(page, selector) {
  await page.locator(selector).evaluate(element => {
    for (let node = element.closest('details'); node; node = node.parentElement?.closest('details')) node.open = true;
  });
  await expect(page.locator(selector)).toBeVisible();
}

async function drawRectangle(page, index, from, to) {
  await openSectionContaining(page, '#toolRect');
  await page.click('#toolRect');
  const start = await page.evaluate(([i, x, z]) => window.__w3d.screenPointOnTop(i, x, z), [index, ...from]);
  const end = await page.evaluate(([i, x, z]) => window.__w3d.screenPointOnTop(i, x, z), [index, ...to]);
  const before = (await snapshot(page)).items[index].profiles;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await snapshot(page)).items[index].profiles).toBe(before + 1);
  await page.click('#confirmSketchDimensions');
}

async function selectBoard(page, index, { additive = false } = {}) {
  await page.locator('#parts .part').nth(index).click(additive ? { modifiers: ['Control'] } : {});
}

function expectStoreMatchesItems(snap) {
  expect(snap.store.length).toBe(snap.items.length);
  expect(snap.items.every(item => item.id)).toBe(true);
  expect(snap.items.map(item => item.id).sort()).toEqual(snap.store.map(component => component.id).sort());
}

test('loads without errors and shows the 3D viewport', async ({ page }) => {
  const problems = await openApp(page);
  const canvas = page.locator('#viewport canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box.width).toBeGreaterThan(200);
  expect(box.height).toBeGreaterThan(200);
  expect(problems).toEqual([]);
});

test('adds, resizes, duplicates, and deletes a board', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  expectStoreMatchesItems(await snapshot(page));

  await resizeSelected(page, 48);
  await expect.poll(async () => (await snapshot(page)).items[0].len).toBe(48);
  expect((await snapshot(page)).store[0].length).toBe(48);

  await openSectionContaining(page, '#duplicate');
  await page.click('#duplicate');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(2);
  const duplicated = await snapshot(page);
  expectStoreMatchesItems(duplicated);
  expect(new Set(duplicated.items.map(item => item.id)).size).toBe(2);

  await page.click('#delete');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(1);
  expectStoreMatchesItems(await snapshot(page));
  expect(problems).toEqual([]);
});

test('save then open round-trips and the project store stays in sync', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await resizeSelected(page, 48);
  await expect.poll(async () => (await snapshot(page)).items[0].len).toBe(48);

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#saveProject')]);
  const saved = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(saved.format).toBe('Workshop3D');
  expect(saved.version).toBe(1);
  expect(saved.components).toHaveLength(1);
  expect(saved.components[0].len).toBe(48);

  await page.click('#delete');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(0);

  await page.setInputFiles('#projectFile', await download.path());
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(1);
  const reopened = await snapshot(page);
  expectStoreMatchesItems(reopened);
  expect(reopened.items[0].len).toBe(48);

  // Regression: edits to a reopened board must reach the project store.
  await page.locator('#parts .part').first().click();
  await resizeSelected(page, 60);
  await expect.poll(async () => (await snapshot(page)).store[0].length).toBe(60);
  expect(problems).toEqual([]);
});

test('undo and redo keep the project store in sync', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await addBoard(page);
  expectStoreMatchesItems(await snapshot(page));

  await page.click('#undoProject');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(1);
  expectStoreMatchesItems(await snapshot(page));

  await page.click('#redoProject');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(2);
  expectStoreMatchesItems(await snapshot(page));

  // Regression: an edit after undo must still reach the store.
  await page.click('#undoProject');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(1);
  await page.locator('#parts .part').first().click();
  await resizeSelected(page, 72);
  await expect.poll(async () => (await snapshot(page)).store[0].length).toBe(72);
  expect(problems).toEqual([]);
});

test('sketching a rectangle and cutting it removes volume', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  const volumeBefore = await numberFrom(page.locator('#volume'));

  await drawRectangle(page, 0, [-0.5, -0.4], [0.5, 0.4]);

  await expect(page.locator('#toolPushPull')).toBeEnabled();
  await page.click('#toolPushPull');
  await expect(page.locator('#featureApply')).toBeEnabled();
  await page.click('#featureApply');

  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(1);
  const after = await snapshot(page);
  expect(after.store[0].features).toBe(1);
  expect(after.store[0].profiles).toBe(1);
  expect(await numberFrom(page.locator('#volume'))).toBeLessThan(volumeBefore);
  expect(problems).toEqual([]);
});

test('duplicating a sketched board gives the copy its own sketch data', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.5, -0.4], [0.5, 0.4]);
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(1);

  await openSectionContaining(page, '#duplicate');
  await page.click('#duplicate');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(2);
  const duplicated = await snapshot(page);
  expectStoreMatchesItems(duplicated); // fails if the copy could not be registered (ID collisions)
  expect(duplicated.items.map(item => item.profiles)).toEqual([1, 1]);
  expect(duplicated.store.map(component => component.profiles)).toEqual([1, 1]);

  // Regression: sketching on the copy must not add a profile to the original board.
  await openSectionContaining(page, '#frame');
  await page.click('#frame');
  await drawRectangle(page, 1, [-0.4, -0.3], [0.4, 0.3]);
  await expect.poll(async () => (await snapshot(page)).items[1].profiles).toBe(2);
  const after = await snapshot(page);
  expect(after.items[0].profiles).toBe(1);
  expect(after.items[1].profiles).toBe(2);
  expect(after.store.map(component => component.profiles)).toEqual([1, 2]);
  expect(problems).toEqual([]);
});

test('a rectangular pattern repeats the sketch and one cut removes all instances', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  const volumeBefore = await numberFrom(page.locator('#volume'));
  await drawRectangle(page, 0, [-0.8, -0.4], [-0.6, 0.4]);

  await page.click('#toolPatternCut');
  await page.fill('#repeatCount', '3');
  await page.fill('#repeatSpacing', '6');
  await expect(page.locator('#repeatApply')).toBeEnabled();
  await page.click('#repeatApply');
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(3);
  expect((await snapshot(page)).store[0].profiles).toBe(3);

  await expect(page.locator('#toolPushPull')).toBeEnabled();
  await page.click('#toolPushPull');
  await expect(page.locator('#featureApply')).toBeEnabled();
  await page.click('#featureApply');
  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(1);
  const after = await snapshot(page);
  expect(after.store[0].features).toBe(1);
  expect(after.store[0].profiles).toBe(3);
  expect(await numberFrom(page.locator('#volume'))).toBeLessThan(volumeBefore);
  expect(problems).toEqual([]);
});

test('layout marks are recorded and survive duplicating the board', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await openSectionContaining(page, '#pickMarkFace');
  await page.click('#pickMarkFace');
  const nearEnd = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.9, 0));
  await page.mouse.click(nearEnd.x, nearEnd.y);
  await page.fill('#layoutMarkAt', '12');
  await page.click('#addLayoutMark');
  await expect.poll(async () => (await snapshot(page)).items[0].marks).toBe(1);
  expect((await snapshot(page)).store[0].marks).toBe(1);

  await openSectionContaining(page, '#duplicate');
  await page.click('#duplicate');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(2);
  const duplicated = await snapshot(page);
  expectStoreMatchesItems(duplicated); // fails if mark IDs collided
  expect(duplicated.items.map(item => item.marks)).toEqual([1, 1]);
  expect(duplicated.store.map(component => component.marks)).toEqual([1, 1]);
  expect(problems).toEqual([]);
});

test('grouping, duplicating a group, and ungrouping keep the store in sync', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await addBoard(page);
  await selectBoard(page, 0);
  await selectBoard(page, 1, { additive: true });
  await openSectionContaining(page, '#groupSelected');
  await expect(page.locator('#groupSelected')).toBeEnabled();
  await page.click('#groupSelected');

  await expect.poll(async () => (await snapshot(page)).items.every(item => item.groupId)).toBe(true);
  const grouped = await snapshot(page);
  expect(grouped.groups).toBe(1);
  expect(new Set(grouped.store.map(component => component.groupId)).size).toBe(1);
  expect(grouped.store.every(component => component.groupId)).toBe(true);

  await expect(page.locator('#duplicateGroup')).toBeEnabled();
  await page.click('#duplicateGroup');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(4);
  const duplicated = await snapshot(page);
  expectStoreMatchesItems(duplicated);
  expect(duplicated.groups).toBe(2);

  await expect(page.locator('#ungroupSelected')).toBeEnabled();
  await page.click('#ungroupSelected');
  await expect.poll(async () => (await snapshot(page)).items.filter(item => !item.groupId).length).toBe(2);
  const ungrouped = await snapshot(page);
  expectStoreMatchesItems(ungrouped);
  expect(ungrouped.groups).toBe(1);
  expect(ungrouped.store.filter(component => !component.groupId)).toHaveLength(2);
  expect(problems).toEqual([]);
});

test('overlapping sketches split the face into regions that highlight and select', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.6, -0.5], [0.2, 0.5]);
  await drawRectangle(page, 0, [-0.2, -0.5], [0.6, 0.5]);
  await openSectionContaining(page, '#toolSelect');
  await page.click('#toolSelect');

  const regionState = () => page.evaluate(() => window.__w3d.regionState());
  const overlap = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0, 0));
  const onlyFirst = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.4, 0));
  const plainFace = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0.9, 0));

  await page.mouse.move(overlap.x, overlap.y);
  await expect.poll(async () => (await regionState()).hover?.profiles).toBe(2);
  expect((await regionState()).total).toBe(4);

  await page.mouse.move(onlyFirst.x, onlyFirst.y);
  await expect.poll(async () => (await regionState()).hover?.profiles).toBe(1);

  await page.mouse.move(plainFace.x, plainFace.y);
  await expect.poll(async () => (await regionState()).hover?.profiles).toBe(0);
  expect((await regionState()).hover.holes).toBe(1);

  await page.mouse.click(overlap.x, overlap.y);
  await expect.poll(async () => (await regionState()).selected?.profiles).toBe(2);
  expect(problems).toEqual([]);
});

test('Push/Pull on a selected region cuts only that region', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.6, -0.5], [0.2, 0.5]);
  await drawRectangle(page, 0, [-0.2, -0.5], [0.6, 0.5]);
  await openSectionContaining(page, '#toolSelect');
  await page.click('#toolSelect');
  const volumeBefore = await numberFrom(page.locator('#volume'));

  const overlap = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0, 0));
  await page.mouse.move(overlap.x, overlap.y);
  await expect.poll(async () => (await page.evaluate(() => window.__w3d.regionState())).hover?.profiles).toBe(2);
  await page.mouse.click(overlap.x, overlap.y);
  await expect.poll(async () => (await page.evaluate(() => window.__w3d.regionState())).selected?.profiles).toBe(2);

  await page.click('#toolPushPull');
  await expect(page.locator('#featureApply')).toBeEnabled();
  await page.click('#featureApply');

  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(1);
  const after = await snapshot(page);
  expect(after.items[0].profiles).toBe(3);
  expect(after.store[0].profiles).toBe(3);
  expect(after.store[0].features).toBe(1);
  expect(await numberFrom(page.locator('#volume'))).toBeLessThan(volumeBefore);
  await expect(page.locator('#toolPushPull')).toBeEnabled();
  expect(problems).toEqual([]);
});

test('a region can be selected right after drawing, without choosing the Select tool', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.6, -0.5], [0.2, 0.5]);
  await drawRectangle(page, 0, [-0.2, -0.5], [0.6, 0.5]);
  const onlyFirst = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.45, 0));
  await page.mouse.move(onlyFirst.x, onlyFirst.y);
  await page.mouse.click(onlyFirst.x, onlyFirst.y);
  await expect.poll(async () => (await page.evaluate(() => window.__w3d.regionState())).selected?.profiles).toBe(1);

  await page.click('#toolPushPull');
  await expect(page.locator('#featureStatus')).toContainText('Selected region only');
  await page.click('#featureApply');
  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(1);
  expect((await snapshot(page)).items[0].profiles).toBe(3);
  expect(problems).toEqual([]);
});

test('recessing one region then cutting the adjacent region through the board gives correct geometry', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.9, -0.9], [0.2, 0.9]);
  await drawRectangle(page, 0, [-0.2, -0.9], [0.9, 0.9]);
  await openSectionContaining(page, '#toolSelect');
  await page.click('#toolSelect');
  // Look straight down and zoom in so board regions sit well clear of the Move gizmo's handles.
  await page.click('#viewTop');
  await page.mouse.move(700, 470);
  for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, -300);
  await page.waitForTimeout(500);

  async function pushRegion(fraction, extent, distance) {
    const point = await page.evaluate(([x, z]) => window.__w3d.screenPointOnTop(0, x, z), fraction);
    await page.mouse.move(point.x, point.y);
    await page.mouse.click(point.x, point.y);
    await expect.poll(async () => (await page.evaluate(() => window.__w3d.regionState())).selected !== null).toBe(true);
    await page.click('#toolPushPull');
    await page.selectOption('#featureExtent', extent);
    if (distance) await page.fill('#featureDistance', distance);
    await expect(page.locator('#featureStatus')).toContainText('Selected region only');
    const before = (await snapshot(page)).items[0].features;
    await page.click('#featureApply');
    await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(before + 1);
  }

  await pushRegion([0, -0.8], 'distance', '1/2');
  await pushRegion([-0.6, -0.8], 'through-all');

  const solid = (x, y, z) => page.evaluate(([px, py, pz]) => window.__w3d.probeSolid(0, px, py, pz), [x, y, z]);
  expect(await solid(-7.2, 0, 0.3)).toBe(false);   // cut through the left region
  expect(await solid(0, 0.2, 0.3)).toBe(false);    // recess is open above its floor
  expect(await solid(0, -0.25, 0.3)).toBe(true);   // recess leaves 1/4" of wood below
  expect(await solid(7.2, 0, 0.3)).toBe(true);     // right region untouched
  expect(await solid(17.5, 0, 0.3)).toBe(true);    // rest of the board untouched
  expect(problems).toEqual([]);
});

test('sketching snaps to the outline of an earlier cut and offers alignment guides', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.5, -0.4], [-0.1, 0.4]);
  await page.click('#toolPushPull');
  await expect(page.locator('#featureApply')).toBeEnabled();
  await page.click('#featureApply');
  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(1);

  const [profile] = await page.evaluate(() => window.__w3d.profilePoints(0));
  const corner = profile.points[2];
  await openSectionContaining(page, '#toolRect');
  await page.click('#toolRect');

  const corner_snap = await page.evaluate(([x, z]) => window.__w3d.snapAt(0, x, z), [corner.x + 0.04, corner.z - 0.03]);
  expect(corner_snap.kind).toBe('endpoint');
  expect(corner_snap.point.x).toBeCloseTo(corner.x, 5);
  expect(corner_snap.point.z).toBeCloseTo(corner.z, 5);

  const aligned = await page.evaluate(([x, z]) => window.__w3d.snapAt(0, x, z), [corner.x + 0.04, corner.z + 1.0]);
  expect(aligned.kind).toBe('align');
  expect(aligned.point.x).toBeCloseTo(corner.x, 5);
  expect(aligned.guides).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

test('the Measure tool reports the distance between two snapped points', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await openSectionContaining(page, '#toolMeasure');
  await page.click('#toolMeasure');
  const from = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.5, 0.2));
  const to = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0.5, 0.2));
  await page.mouse.move(from.x, from.y);
  await page.mouse.click(from.x, from.y);
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await expect(page.locator('#sketchHint')).toContainText('Measuring');
  await page.mouse.click(to.x, to.y);
  await expect.poll(async () => (await page.evaluate(() => window.__w3d.measureState())).distance).toBeGreaterThan(15);
  const state = await page.evaluate(() => window.__w3d.measureState());
  expect(state.distance).toBeLessThan(21);
  await expect(page.locator('#sketchHint')).toContainText('Measured');
  expect(problems).toEqual([]);
});

test('the Guide tool leaves a persistent parallel guide that sketches snap to', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
    await page.click('#toolGuide');
  const onEdge = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0.3, -1));
  await page.mouse.move(onEdge.x, onEdge.y);
  await page.mouse.click(onEdge.x, onEdge.y);
  await expect(page.locator('#guideOffset')).toBeVisible();
  await page.fill('#guideOffset', '1');
  await page.press('#guideOffset', 'Enter');
  await expect.poll(async () => (await page.evaluate(() => window.__w3d.snapshot())).items[0].guides).toBe(1);
  await expect(page.locator('#guideCount')).toContainText('1 guide');
  const store = await page.evaluate(() => window.__w3d.snapshot());
  expect(store.store[0].guides).toBe(1);

  // A cursor near the guide line snaps onto it, for any tool.
  const snapped = await page.evaluate(() => window.__w3d.snapAt(0, 5, -(window.__w3d.snapshot().items[0].width / 2) + 1.05));
  expect(['guide', 'intersection']).toContain(snapped.kind);

  // Clearing removes the guide.
  await expect(page.locator('#clearGuides')).toBeEnabled();
  await page.click('#clearGuides');
  await expect.poll(async () => (await page.evaluate(() => window.__w3d.snapshot())).items[0].guides).toBe(0);
  expect(problems).toEqual([]);
});

test('a circle can be sized exactly by typing right after drawing it', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await openSectionContaining(page, '#toolCircle');
  await page.click('#toolCircle');
  const center = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.4, 0.1));
  const edge = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.2, 0.1));
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(edge.x, edge.y, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#sketchShapeDim')).toBeVisible();
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  const points = (await page.evaluate(() => window.__w3d.profilePoints(0)))[0].points;
  expect(Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z)).toBeCloseTo(1, 3);
  expect(problems).toEqual([]);
});

test('right-click menu deletes, copies and pastes sketch regions and deletes guides', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.6, -0.6], [-0.2, 0.4]);
  await openSectionContaining(page, '#toolSelect');
  await page.click('#toolSelect');
  const inside = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.4, 0.3));
  const elsewhere = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0.6, 0.3));
  const profiles = async () => (await snapshot(page)).items[0].profiles;

  await page.mouse.click(inside.x, inside.y, { button: 'right' });
  await expect(page.locator('#ctxMenu')).toBeVisible();
  await page.locator('#ctxMenu button', { hasText: 'Copy sketch' }).click();
  await page.mouse.click(elsewhere.x, elsewhere.y, { button: 'right' });
  await page.locator('#ctxMenu button', { hasText: 'Paste sketch here' }).click();
  await expect.poll(profiles).toBe(2);

  await page.mouse.click(inside.x, inside.y, { button: 'right' });
  await page.locator('#ctxMenu button', { hasText: 'Delete sketch region' }).click();
  await expect.poll(profiles).toBe(1);

  const plain = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.8, 0.8));
  await page.mouse.click(plain.x, plain.y, { button: 'right' });
  await page.locator('#ctxMenu button', { hasText: 'Horizontal guide through here' }).click();
  await expect.poll(async () => (await snapshot(page)).items[0].guides).toBe(1);
  await page.mouse.click(plain.x, plain.y, { button: 'right' });
  await page.locator('#ctxMenu button', { hasText: 'Delete guide line' }).click();
  await expect.poll(async () => (await snapshot(page)).items[0].guides).toBe(0);
  expect(problems).toEqual([]);
});

test('the Dimension tool pins a measurement that stays, hides, and can be deleted', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
    await page.click('#toolDimension');
  const a = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.6, -0.8));
  const b = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0.4, -0.8));
  const side = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0.0, -0.3));
  for (const point of [a, b, side]) {
    await page.mouse.move(point.x, point.y, { steps: 3 });
    await page.mouse.click(point.x, point.y);
  }
  await expect.poll(async () => (await snapshot(page)).items[0].dims).toBe(1);
  expect((await snapshot(page)).store[0].dims).toBe(1);
  await expect(page.locator('#guideCount')).toContainText('1 dimension');
  await page.click('#toggleDims');
  await expect(page.locator('#toggleDims')).toHaveText('Show dimensions');
  await page.click('#toggleDims');
  await page.click('#clearDims');
  await expect.poll(async () => (await snapshot(page)).items[0].dims).toBe(0);
  expect(problems).toEqual([]);
});

test('rectangles can be drawn from a corner or from the center', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
    await drawRectangle(page, 0, [-0.6, -0.5], [-0.3, 0.2]);
  await page.click('#toolRect');
  await page.click('#rectCenter');
  await expect(page.locator('#rectCenter')).toHaveClass(/active/);
  await drawRectangle(page, 0, [-0.6, -0.5], [-0.3, 0.2]);
  const [corner, center] = (await page.evaluate(() => window.__w3d.profilePoints(0))).map(profile => profile.points);
  const size = pts => [Math.abs(pts[2].x - pts[0].x), Math.abs(pts[2].z - pts[0].z)];
  const mid = pts => [(pts[0].x + pts[2].x) / 2, (pts[0].z + pts[2].z) / 2];
  expect(size(center)[0]).toBeCloseTo(2 * size(corner)[0], 2);
  expect(size(center)[1]).toBeCloseTo(2 * size(corner)[1], 2);
  const start = [Math.min(corner[0].x, corner[2].x), Math.min(corner[0].z, corner[2].z)];
  const startAlt = [Math.max(corner[0].x, corner[2].x), Math.max(corner[0].z, corner[2].z)];
  const centerMid = mid(center);
  const matchesCorner = [start, startAlt, [start[0], startAlt[1]], [startAlt[0], start[1]]]
    .some(c => Math.abs(c[0] - centerMid[0]) < 0.05 && Math.abs(c[1] - centerMid[1]) < 0.05);
  expect(matchesCorner).toBe(true);
  expect(problems).toEqual([]);
});

test('undo clears the exact-size boxes and tool state left over from drawing', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await page.click('#toolCircle');
  const center = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.4, 0.1));
  const edge = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.2, 0.1));
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(edge.x, edge.y, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#sketchShapeDim')).toBeVisible();
  await page.click('#undoProject');
  await expect(page.locator('#sketchShapeDim')).toBeHidden();
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(0);
  await selectBoard(page, 0);
  await drawRectangle(page, 0, [-0.6, -0.5], [-0.3, 0.2]);
  await page.click('#undoProject');
  await page.click('#undoProject');
  await expect(page.locator('#sketchDimensions')).toBeHidden();
  await page.click('#undoProject');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(0);
  await expect(page.locator('#sketchShapeDim')).toBeHidden();
  await expect(page.locator('#sketchDimensions')).toBeHidden();
  expect(problems).toEqual([]);
});

async function selectFirstRegion(page, fraction) {
  await page.click('#toolSelect');
  const point = await page.evaluate(([x, z]) => window.__w3d.screenPointOnTop(0, x, z), fraction);
  await page.mouse.click(point.x, point.y);
  await expect.poll(async () => (await page.evaluate(() => window.__w3d.regionState())).selected?.profiles).toBe(1);
}

test('a finished sketch can be edited by typing values or dragging its handles', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.6, -0.6], [-0.2, 0.4]);
  await selectFirstRegion(page, [-0.4, 0.2]);
  await page.keyboard.press('e');
  await expect(page.locator('#sketchEditLeft')).toBeVisible();
  const before = (await page.evaluate(() => window.__w3d.profilePoints(0)))[0].points;
  const width = Math.abs(before[2].x - before[0].x);

  await page.fill('#sketchEditLeft', '10');
  await page.press('#sketchEditLeft', 'Enter');
  await expect.poll(async () => Math.min(...(await page.evaluate(() => window.__w3d.profilePoints(0)))[0].points.map(p => p.x))).toBeCloseTo(-8, 3);
  await page.fill('#sketchEditW', '4');
  await page.press('#sketchEditW', 'Enter');
  await expect.poll(async () => {
    const pts = (await page.evaluate(() => window.__w3d.profilePoints(0)))[0].points;
    return Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x));
  }).toBeCloseTo(4, 3);

  const handles = await page.evaluate(() => window.__w3d.editHandles());
  const corner = handles.find(h => h.id === 'v2');
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(corner.x + 40, corner.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => {
    const pts = (await page.evaluate(() => window.__w3d.profilePoints(0)))[0].points;
    return Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x));
  }).toBeGreaterThan(4.3);
  expect(width).toBeGreaterThan(0);
  expect((await snapshot(page)).items[0].profiles).toBe(1);
  expect(problems).toEqual([]);
});

test('Offset makes a new outline inside or outside a sketch', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await drawRectangle(page, 0, [-0.6, -0.6], [-0.2, 0.4]);
  await selectFirstRegion(page, [-0.4, 0.2]);
  await page.keyboard.press('o');
  await expect(page.locator('#offsetDistance')).toBeVisible();
  await page.fill('#offsetDistance', '1/4');
  await page.click('#offsetIn');
  await page.click('#offsetApply');
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(2);
  const [outer, inner] = (await page.evaluate(() => window.__w3d.profilePoints(0))).map(p => p.points);
  const w = pts => Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x));
  expect(w(inner)).toBeCloseTo(w(outer) - 0.5, 3);
  await page.fill('#offsetDistance', '10');
  await page.click('#offsetApply');
  expect((await snapshot(page)).items[0].profiles).toBe(2);
  await expect(page.locator('#sketchHint')).toContainText('collapses');
  expect(problems).toEqual([]);
});

test('arrow keys lock the drawing axis and show a badge', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await page.click('#toolRect');
  const a = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.6, -0.5));
  const b = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.2, 0.4));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#axisBadge')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#axisBadge')).toBeHidden();
  await page.mouse.up();
  expect(problems).toEqual([]);
});

test('Joinery presets cut a dado, a rabbet and a tenon', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await page.keyboard.press('j');
  await expect(page.locator('#joineryTools')).toBeVisible();
  await page.selectOption('#joinType', 'dado');
  await page.fill('#joinWidth', '3/4');
  await page.fill('#joinDepth', '1/4');
  await page.fill('#joinLeft', '2');
  await page.click('#joinPlace');
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(1);
  const info = await page.evaluate(() => {
    const w = window.__w3d;
    const pts = w.profilePoints(0)[0].points;
    return { minX: Math.min(...pts.map(p => p.x)), maxX: Math.max(...pts.map(p => p.x)) };
  });
  const midX = (info.minX + info.maxX) / 2;
  const hole = await page.evaluate(x => window.__w3d.probeSolid(0, x, 0.3, 0), midX);
  expect(hole).toBe(false);
  const solid = await page.evaluate(x => window.__w3d.probeSolid(0, x + 3, 0.2, 0), midX);
  expect(solid).toBe(true);
  // flush rabbet on the right end must not break the geometry
  await page.selectOption('#joinType', 'rabbet');
  await page.selectOption('#joinSide', 'right');
  await page.click('#joinPlace');
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(2);
  // tenon on the left end
  await page.selectOption('#joinType', 'tenon');
  await page.selectOption('#joinSide', 'left');
  await page.click('#joinPlace');
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBeGreaterThan(2);
  await expect(page.locator('#sketchHint')).not.toContainText('Could not cut');
  expect(problems).toEqual([]);
});

test('Joinery can repeat a dado at set spacing', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await page.keyboard.press('j');
  await page.selectOption('#joinType', 'dado');
  await page.fill('#joinWidth', '3/4');
  await page.fill('#joinDepth', '1/4');
  await page.fill('#joinLeft', '4');
  await expect(page.locator('#joinMode')).toBeHidden();
  await page.fill('#joinCount', '3');
  await expect(page.locator('#joinMode')).toBeVisible();
  await page.selectOption('#joinMode', 'center');
  await page.fill('#joinSpacing', '6');
  await page.click('#joinPlace');
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(3);
  await page.fill('#joinCount', '60');
  await page.click('#joinPlace');
  await expect(page.locator('#sketchHint')).toContainText('up to 50');
  expect((await snapshot(page)).items[0].profiles).toBe(3);
  expect(problems).toEqual([]);
});

test('Joinery can cut the bottom face, an edge and an end', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await page.keyboard.press('j');
  await page.selectOption('#joinType', 'dado');
  await setFace(page, 'bottom');
  await page.fill('#joinWidth', '3/4');
  await page.fill('#joinDepth', '1/4');
  await page.fill('#joinLeft', '4');
  await page.click('#joinPlace');
  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(1);
  const cx = 4 + 0.375 - 18;
  expect(await page.evaluate(x => window.__w3d.probeSolid(0, x, -0.3, 0), cx)).toBe(false);
  expect(await page.evaluate(x => window.__w3d.probeSolid(0, x, 0.3, 0), cx)).toBe(true);
  // edge dado: cut sits at the outside edge, 1/4 into the width
  await setFace(page, 'front');
  await page.fill('#joinWidth', '1/4');
  await page.fill('#joinLeft', '10');
  await page.click('#joinPlace');
  await expect(page.locator('#sketchHint')).not.toContainText('Could not');
  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(2);
  // front edge dado at x = 10 from left, near the +z side
  expect(await page.evaluate(x => window.__w3d.probeSolid(0, x, 0, 2.7), 10 + 0.125 - 18)).toBe(false);
  expect(await page.evaluate(x => window.__w3d.probeSolid(0, x, 0, 2.0), 10 + 0.125 - 18)).toBe(true);
  // mortise in the end
  await page.selectOption('#joinType', 'mortise');
  await setFace(page, 'right');
  await page.fill('#joinWidth', '1/4');
  await page.fill('#joinLength', '2');
  await page.fill('#joinDepth', '1');
  await page.click('#joinPlace');
  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(3);
  // too deep for the end face is rejected with a message
  await page.fill('#joinDepth', '500');
  await page.click('#joinPlace');
  await expect(page.locator('#sketchHint')).toContainText('depth');
  expect((await snapshot(page)).items[0].features).toBe(3);
  expect(problems).toEqual([]);
});

test('Joinery cuts the face you click on', async ({ page }) => {
  const problems = await openApp(page);
  await addBoard(page);
  await page.keyboard.press('j');
  await page.selectOption('#joinType', 'mortise');
  await page.fill('#joinWidth', '1/4');
  await page.fill('#joinLength', '1');
  await page.fill('#joinDepth', '1/4');
  await expect(page.locator('#joinFace')).toBeHidden();
  const top = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0.2, 0.2));
  await page.mouse.move(top.x, top.y);
  await expect(page.locator('#joinFaceLabel')).toHaveText('Top face');
  // find the screen position of the +z edge face and hover it
  const edge = await page.evaluate(() => window.__w3d.screenPointOnLocal(0, 4, 0, 2.75));
  await page.mouse.move(edge.x, edge.y, { steps: 3 });
  await expect(page.locator('#joinFaceLabel')).toHaveText('Front edge');
  await page.mouse.click(edge.x, edge.y);
  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(1);
  expect(await page.evaluate(() => window.__w3d.probeSolid(0, 4 - 0.1, 0, 2.7))).toBe(false);
  // the board stays selected and the tool stays active so more joints can follow
  await expect(page.locator('#joineryTools')).toBeVisible();
  await page.mouse.click(top.x, top.y);
  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(2);
  await expect(page.locator('#joineryTools')).toBeVisible();
  // clicking empty space neither deselects the board nor leaves the tool
  const box = await page.locator('#viewport canvas').first().boundingBox();
  await page.mouse.click(box.x + box.width - 12, box.y + box.height - 12);
  await expect(page.locator('#joineryTools')).toBeVisible();
  await expect(page.locator('#sketchHint')).toContainText('Click a face');
  await page.mouse.click(top.x, top.y);
  await expect.poll(async () => (await snapshot(page)).items[0].features).toBe(3);
  await page.keyboard.press('Enter');
  await expect(page.locator('#joineryTools')).toBeHidden();
  expect((await snapshot(page)).items[0].features).toBe(3);
  expect(problems).toEqual([]);
});
