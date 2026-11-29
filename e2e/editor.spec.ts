import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('paste ABC, preserve drafts on error, restore and undo', async ({ page }) => {
  const abc = page.getByRole('textbox', { name: 'ABC notation editor' });
  const source = 'X:1\nT:Chords\nM:3/4\nL:1/8\nQ:1/4=100\nK:G\n[GBd]2 z2 F2|';
  await abc.fill(source);
  await expect(page.locator('#sync-state')).toHaveText('In sync');
  await expect(page.locator('.note')).toHaveCount(4);
  await expect(page.getByRole('spinbutton', { name: 'Tempo in BPM' })).toHaveValue('100');
  await expect(abc).toHaveValue(source);
  await abc.fill('not music');
  await expect(abc).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.note')).toHaveCount(4);
  await page.getByLabel('Snap', { exact: true }).selectOption('48');
  await page.getByRole('slider', { name: 'Horizontal zoom' }).fill('64');
  await expect(abc).toHaveValue('not music');
  await page.getByRole('button', { name: 'Restore Last Valid ABC' }).click();
  await expect(abc).toHaveValue(source);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.note')).toHaveCount(16);
});

test('keyboard editing changes ABC and survives reload', async ({ page }) => {
  const roll = page.getByRole('application');
  const before = await page.locator('.note').count();
  await roll.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.note')).toHaveCount(before + 1);
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#selection-status')).toContainText('C♯4');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.locator('#selection-status')).toContainText('Length 0.5 beats');
  const source = await page.locator('#abc').inputValue();
  await page.reload();
  await expect(page.locator('#abc')).toHaveValue(source);
  await expect(page.locator('.note')).toHaveCount(before + 1);
});

test('draw, move, resize, undo and delete a note with the pointer', async ({ page }) => {
  const grid = page.locator('#grid');
  const rect = await grid.boundingBox();
  if (!rect) throw new Error('No piano roll');
  // E5, in the visible upper half, away from the example melody.
  const y = rect.y + (84 - 76) * 24 + 12;
  const x = rect.x + 8;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 42, y);
  await page.mouse.up();
  await expect(page.locator('.note')).toHaveCount(17);
  const selected = page.locator('.note.selected');
  await expect(selected).toHaveAttribute('title', /E5/);
  let box = await selected.boundingBox();
  if (!box) throw new Error('No note');
  await page.mouse.move(box.x + 5, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 61, box.y + 34);
  await page.mouse.up();
  await expect(page.locator('.note.selected')).toHaveAttribute('title', /D♯5/);
  box = await page.locator('.note.selected').boundingBox();
  if (!box) throw new Error('No note');
  const oldWidth = box.width;
  await page.mouse.move(box.x + box.width - 3, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 25, box.y + 10);
  await page.mouse.up();
  expect((await page.locator('.note.selected').boundingBox())!.width).toBeGreaterThan(oldWidth);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.locator('.note').last().click({ button: 'right' });
  await expect(page.locator('.note')).toHaveCount(16);
});

test('plays and stops, downloads ABC and MIDI', async ({ page }) => {
  await page.getByRole('button', { name: 'Play (Space)', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause (Space)', exact: true })).toBeVisible();
  await expect(page.locator('#playhead')).toBeVisible();
  await page.getByRole('button', { name: 'Pause (Space)', exact: true }).click();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('#ruler')).toHaveAttribute('aria-valuenow', '0');
  for (const [button, extension] of [
    ['Download .abc', '.abc'],
    ['Export MIDI', '.mid'],
  ]) {
    const promise = page.waitForEvent('download');
    await page.getByRole('button', { name: button, exact: true }).click();
    expect((await promise).suggestedFilename()).toMatch(new RegExp(`\\${extension}$`));
  }
});

test('mobile stays within viewport and exposes controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Pencil tool' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('#abc').scrollIntoViewIfNeeded();
  await expect(page.locator('#abc')).toBeVisible();
});

test('does not execute markup in titles', async ({ page }) => {
  await page.locator('#abc').fill('X:1\nT:<img src=x onerror=alert(1)>\nM:4/4\nL:1/8\nK:C\nC2|');
  await expect(page.locator('#sync-state')).toHaveText('In sync');
  await expect(page.locator('#title')).toHaveValue('<img src=x onerror=alert(1)>');
  await expect(page.locator('img')).toHaveCount(0);
});

test('imports its MIDI export and copies ABC', async ({ page, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy ABC', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('T:First idea');
  const exported = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export MIDI', exact: true }).click();
  const path = testInfo.outputPath('melody.mid');
  await (await exported).saveAs(path);
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'New Melody', exact: true }).click();
  await expect(page.locator('.note')).toHaveCount(0);
  await page.locator('#file').setInputFiles(path);
  await expect(page.locator('.note')).toHaveCount(16);
  await expect(page.locator('#abc')).toHaveValue(/T:First idea/);
});

test('keeps working when local storage is unavailable and makes no third-party requests', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:5173') requests.push(request.url());
  });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage disabled', 'SecurityError');
    };
  });
  await page.reload();
  await page.getByRole('application').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.note')).toHaveCount(17);
  await expect(page.locator('#save-state')).toContainText('Storage unavailable');
  expect(requests).toEqual([]);
});

test('has no detected WCAG A/AA accessibility violations on desktop or mobile', async ({
  page,
}) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => ({ target: n.target, reason: n.failureSummary })),
      })),
    ).toEqual([]);
  }
});
