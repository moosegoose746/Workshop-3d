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

async function addBoard(page) {
  const before = (await snapshot(page)).items.length;
  await page.click('#add');
  await expect.poll(async () => (await snapshot(page)).items.length).toBe(before + 1);
}

async function resizeSelected(page, length) {
  await page.fill('#editLen', String(length));
  await page.click('#applyDimensions');
}

// Some controls live in collapsed sections of the side panel; open the section like a user would.
async function openSectionContaining(page, selector) {
  const section = page.locator('details:has(' + selector + ')').last();
  if (!(await section.evaluate(element => element.open))) await section.locator('> summary').click();
  await expect(page.locator(selector)).toBeVisible();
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

  await page.click('#toolRect');
  const start = await page.evaluate(() => window.__w3d.screenPointOnTop(0, -0.5, -0.4));
  const end = await page.evaluate(() => window.__w3d.screenPointOnTop(0, 0.5, 0.4));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await page.mouse.up();

  await expect.poll(async () => (await snapshot(page)).items[0].profiles).toBe(1);
  await page.click('#confirmSketchDimensions');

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
