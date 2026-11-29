import { test, expect, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});
async function compactScore(page: Page) {
  await page.locator('#abc').fill('X:1\nT:Selection\nM:4/4\nL:1/8\nQ:1/4=120\nK:C\nc2 d2 e2|');
  await expect(page.locator('#sync-state')).toHaveText('In sync');
  await expect(page.locator('.note')).toHaveCount(3);
}

test('marquee, shift selection and group move, resize, delete and undo', async ({ page }) => {
  await compactScore(page);
  await page.getByRole('button', { name: 'Select tool' }).click();
  const notes = page.locator('.note');
  const first = await notes.nth(0).boundingBox(),
    second = await notes.nth(1).boundingBox();
  if (!first || !second) throw new Error('Missing notes');
  await page.mouse.move(first.x - 1, first.y + first.height + 3);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width + 1, second.y - 3);
  await page.mouse.up();
  await expect(page.locator('.note.selected')).toHaveCount(2);
  await notes.nth(2).click({ modifiers: ['Shift'] });
  await expect(page.locator('.note.selected')).toHaveCount(3);
  await notes.nth(2).click({ modifiers: ['Shift'] });
  await expect(page.locator('.note.selected')).toHaveCount(2);
  const originals = await notes.evaluateAll((els) =>
    els
      .slice(0, 2)
      .map((el) => ({ left: (el as HTMLElement).style.left, top: (el as HTMLElement).style.top })),
  );
  await page.mouse.move(first.x + 8, first.y + 9);
  await page.mouse.down();
  await page.mouse.move(first.x + 64, first.y - 15);
  await expect(page.locator('body')).toHaveAttribute('data-gesture', 'move');
  expect(await page.locator('#grid').evaluate((el) => getComputedStyle(el).cursor)).toBe(
    'grabbing',
  );
  await page.mouse.up();
  await expect(page.locator('.note.selected')).toHaveCount(2);
  const moved = await notes.evaluateAll((els) =>
    els
      .slice(0, 2)
      .map((el) => ({ left: (el as HTMLElement).style.left, top: (el as HTMLElement).style.top })),
  );
  for (let i = 0; i < 2; i++) {
    expect(parseFloat(moved[i].left) - parseFloat(originals[i].left)).toBe(56);
    expect(parseFloat(moved[i].top) - parseFloat(originals[i].top)).toBe(-24);
  }
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Delete');
  await expect(notes).toHaveCount(1);
  await expect(page.locator('.deletion-outline')).toHaveCount(2);
  await expect(page.locator('.deletion-outline')).toHaveCount(0, { timeout: 1500 });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(notes).toHaveCount(3);
});

test('last pixel of the note resizes and the cursor remains locked until release', async ({
  page,
}) => {
  await compactScore(page);
  const note = page.locator('.note').first(),
    box = await note.boundingBox();
  if (!box) throw new Error('Missing note');
  const left = await note.evaluate((el) => (el as HTMLElement).style.left);
  await page.mouse.move(box.x + box.width - 0.5, box.y + 10);
  await page.mouse.down();
  await expect(page.locator('body')).toHaveAttribute('data-gesture', 'resize');
  await page.mouse.move(box.x + box.width + 28, box.y - 50);
  expect(await page.locator('#grid').evaluate((el) => getComputedStyle(el).cursor)).toBe(
    'ew-resize',
  );
  await page.mouse.up();
  expect(await note.evaluate((el) => (el as HTMLElement).style.left)).toBe(left);
  expect((await note.boundingBox())!.width).toBeGreaterThan(box.width);
  await expect(page.locator('body')).not.toHaveAttribute('data-gesture');
});

test('pencil right-drag erases crossed notes as one undoable action', async ({ page }) => {
  await compactScore(page);
  const notes = page.locator('.note'),
    first = await notes.first().boundingBox(),
    last = await notes.last().boundingBox();
  if (!first || !last) throw new Error('Missing notes');
  await page.mouse.move(first.x + 5, first.y + 10);
  await page.mouse.down({ button: 'right' });
  await expect(notes).toHaveCount(2);
  await page.mouse.move(last.x + 5, last.y + 10, { steps: 1 });
  await expect(notes).toHaveCount(0);
  await page.mouse.up({ button: 'right' });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(notes).toHaveCount(3);
});

test('erasing stays committed after capture loss, release and reload', async ({ page }) => {
  await compactScore(page);
  const first = await page.locator('.note').first().boundingBox();
  if (!first) throw new Error('Missing note');
  await page.mouse.move(first.x + 5, first.y + 10);
  await page.mouse.down({ button: 'right' });
  await expect(page.locator('.note')).toHaveCount(2);
  await page.locator('#grid').evaluate((el) => {
    const pointer = 1;
    if (el.hasPointerCapture(pointer)) el.releasePointerCapture(pointer);
  });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('.note')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('.note')).toHaveCount(2);
});

test('resize cursor includes the outer border before pressing the mouse', async ({ page }) => {
  await compactScore(page);
  const note = page.locator('.note').first(),
    box = await note.boundingBox();
  if (!box) throw new Error('Missing note');
  await page.mouse.move(box.x + box.width - 0.5, box.y + 10);
  expect(
    await page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, {
      x: box.x + box.width - 0.5,
      y: box.y + 10,
    }),
  ).toBe('ew-resize');
});

test('pause freezes the line, seek changes it and resume continues from there', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Play (Space)', exact: true }).click();
  await expect
    .poll(async () => Number(await page.locator('#ruler').getAttribute('aria-valuenow')))
    .toBeGreaterThan(0.1);
  await page.getByRole('button', { name: 'Pause (Space)', exact: true }).click();
  const paused = await page.locator('#playhead').evaluate((el) => (el as HTMLElement).style.left);
  await page.waitForTimeout(120);
  expect(await page.locator('#playhead').evaluate((el) => (el as HTMLElement).style.left)).toBe(
    paused,
  );
  await page.getByRole('button', { name: 'Select tool' }).click();
  const grid = await page.locator('#grid').boundingBox();
  if (!grid) throw new Error('Missing grid');
  await page.mouse.click(grid.x + 226, grid.y + 200);
  await expect(page.locator('#ruler')).toHaveAttribute('aria-valuenow', '4');
  await page.getByRole('button', { name: 'Play (Space)', exact: true }).click();
  await expect
    .poll(async () => Number(await page.locator('#ruler').getAttribute('aria-valuenow')))
    .toBeGreaterThan(4.1);
  await page.getByRole('button', { name: 'Pause (Space)', exact: true }).click();
  await page.locator('#ruler').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#ruler')).toHaveAttribute('aria-valuenow', '0.5');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('#ruler')).toHaveAttribute('aria-valuenow', '0');
});

test('piano keys have full hover and pressed fills and light during playback', async ({ page }) => {
  const key = page.getByRole('button', { name: 'Preview D♯5', exact: true });
  await key.hover();
  const hover = await key.evaluate((el) => {
    const c = getComputedStyle(el);
    return { background: c.backgroundColor, border: c.borderBottomColor };
  });
  expect(hover.background).toBe(hover.border);
  await page.mouse.down();
  await expect(key).toHaveClass(/pressed/);
  expect(await key.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
    hover.background,
  );
  await page.mouse.up();
  await expect(key).not.toHaveClass(/pressed/);
  await page.getByRole('button', { name: 'Play (Space)', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Preview C4', exact: true })).toHaveClass(
    /pressed/,
  );
  await page.getByRole('button', { name: 'Pause (Space)', exact: true }).click();
  await expect(page.locator('.key.pressed')).toHaveCount(0);
});

test('title and actions placement, title case, no hints, and caret-line highlighting', async ({
  page,
}) => {
  const title = await page.locator('#title').boundingBox(),
    panels = await page.locator('.workspace').boundingBox();
  if (!title || !panels) throw new Error('Missing editor');
  expect(title.y + title.height).toBeLessThan(panels.y);
  const actions = await page.locator('.file-actions').boundingBox();
  expect(actions!.x).toBe(panels.x);
  await expect(page.getByRole('heading', { name: 'Piano Roll', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ABC Notation', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'How to Use', exact: true })).toBeVisible();
  await expect(
    page.getByText('Drag to draw · Drag an edge to resize', { exact: true }),
  ).toHaveCount(0);
  const abc = page.locator('#abc');
  await abc.focus();
  await page.keyboard.press('Control+Home');
  const first = await abc.evaluate((el) => getComputedStyle(el).backgroundPositionY);
  await page.keyboard.press('ArrowDown');
  const second = await abc.evaluate((el) => getComputedStyle(el).backgroundPositionY);
  expect(parseFloat(second)).toBeGreaterThan(parseFloat(first));
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowRight');
  expect(
    await abc.evaluate((el) => parseFloat(getComputedStyle(el).backgroundSize.split(' ')[1])),
  ).toBeGreaterThan(26);
});

for (const count of [1, 3, 64]) {
  test(`erases ${count} notes permanently even if a stroke is interrupted`, async ({ page }) => {
    await page
      .locator('#abc')
      .fill('X:1\nT:Erase\nM:4/4\nL:1/8\nQ:1/4=120\nK:C\n' + 'c/4 '.repeat(count) + '|]');
    await expect(page.locator('#sync-state')).toHaveText('In sync');
    await expect(page.locator('.note')).toHaveCount(count);
    const first = await page.locator('.note').first().boundingBox(),
      last = await page.locator('.note').last().boundingBox();
    if (!first || !last) throw new Error('Missing notes');
    await page.mouse.move(first.x + 2, first.y + 10);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(last.x + 2, last.y + 10);
    await expect(page.locator('.note')).toHaveCount(0);
    if (count === 1) await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    if (count === 3) await page.locator('#grid').dispatchEvent('pointercancel', { pointerId: 1 });
    await page.mouse.up({ button: 'right' });
    await expect(page.locator('.note')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.note')).toHaveCount(0);
  });
}

test('remembers the last drawn length for clicks, small pointer jitter, and reload', async ({
  page,
}) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'New Melody', exact: true }).click();
  const rect = await page.locator('#grid').boundingBox();
  if (!rect) throw new Error('Missing grid');
  const x = rect.x + 8,
    y = rect.y + (84 - 76) * 24 + 10;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 84, y);
  await page.mouse.up();
  const firstWidth = (await page.locator('.note').first().boundingBox())!.width;
  expect(firstWidth).toBeGreaterThan(50);
  await page.mouse.move(x + 160, y + 48);
  await page.mouse.down();
  await page.mouse.move(x + 161, y + 49);
  await page.mouse.up();
  await expect(page.locator('.note')).toHaveCount(2);
  expect((await page.locator('.note').last().boundingBox())!.width).toBe(firstWidth);
  await page.reload();
  await page.getByRole('application').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.note')).toHaveCount(3);
  expect((await page.locator('.note').last().boundingBox())!.width).toBe(firstWidth);
});

test('How to Use shares the title row on desktop and mobile', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const title = await page.locator('#title').boundingBox(),
      help = await page.locator('#help').boundingBox();
    if (!title || !help) throw new Error('Missing title controls');
    expect(Math.abs(title.y + title.height / 2 - help.y - help.height / 2)).toBeLessThanOrEqual(1);
    expect(help.x).toBeGreaterThan(title.x + title.width);
    await page.getByRole('button', { name: 'How to Use', exact: true }).click();
    await expect(page.locator('#help-panel')).toBeVisible();
    await page.getByRole('button', { name: 'How to Use', exact: true }).click();
  }
});

test('Snap updates ABC units while preserving notes and supports undo, reload and ABC input', async ({
  page,
}) => {
  const original = await page
    .locator('.note')
    .evaluateAll((notes) => notes.map((n) => (n as HTMLElement).style.cssText));
  await page.locator('#snap').selectOption('24');
  await expect(page.locator('#abc')).toHaveValue(/L:1\/16\n/);
  expect(
    await page
      .locator('.note')
      .evaluateAll((notes) => notes.map((n) => (n as HTMLElement).style.cssText)),
  ).toEqual(original);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('#snap')).toHaveValue('48');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.locator('#snap')).toHaveValue('24');
  await page.reload();
  await expect(page.locator('#snap')).toHaveValue('24');
  for (const [value, unit] of [
    ['96', '1/4'],
    ['12', '1/32'],
    ['32', '1/12'],
  ]) {
    await page.locator('#snap').selectOption(value);
    expect(await page.locator('#abc').inputValue()).toContain('L:' + unit + '\n');
  }
  await compactScore(page);
  await expect(page.locator('#snap')).toHaveValue('48');
});
