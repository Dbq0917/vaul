import { test, expect, Page } from '@playwright/test';

const SETTLE_MS = 650;
const FRACTIONS = [0.25, 0.5, 1] as const;
const PANEL_WIDTH = 360;
const PANEL_HEIGHTS = [240, 400, 700] as const;

type Direction = 'bottom' | 'right' | 'top' | 'left';
type Box = { x: number; y: number; width: number; height: number };

async function gotoPage(page: Page) {
  await page.goto('/container-snap');
  await expect(page.getByTestId('panel')).toBeVisible();
  await expect(page.getByTestId('panel-height-readout')).toHaveText('400');
}

async function clickControl(page: Page, testId: string) {
  // The control bar stays outside the modal drawer layer, so while the drawer is
  // open real pointer events are disabled by Radix's modal pointer lock.
  await page.getByTestId(testId).dispatchEvent('click');
}

async function openDrawer(page: Page) {
  await page.getByTestId('trigger').click();
  await expect(page.getByTestId('content')).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(SETTLE_MS);
}

async function getPanelBox(page: Page): Promise<Box> {
  await page.getByTestId('panel').scrollIntoViewIfNeeded();
  const box = await page.getByTestId('panel').boundingBox();
  if (!box) throw new Error('panel bounding box is missing');
  return box;
}

async function getDrawerTranslate(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(() => {
    const el = document.querySelector('[data-vaul-drawer]') as HTMLElement | null;
    if (!el) return { x: Number.NaN, y: Number.NaN };
    const raw = window.getComputedStyle(el).transform;
    const matrix3d = raw.match(/^matrix3d\((.+)\)$/);
    const matrix2d = raw.match(/^matrix\((.+)\)$/);
    if (matrix3d) {
      const values = matrix3d[1].split(',').map((value) => Number.parseFloat(value.trim()));
      return { x: values[12], y: values[13] };
    }
    if (matrix2d) {
      const values = matrix2d[1].split(',').map((value) => Number.parseFloat(value.trim()));
      return { x: values[4], y: values[5] };
    }
    return { x: 0, y: 0 };
  });
}

async function getOverlayOpacity(page: Page): Promise<number> {
  const value = await page.getByTestId('overlay').evaluate((el) => window.getComputedStyle(el).opacity);
  return Number.parseFloat(value);
}

function expectedTranslate(direction: Direction, box: Box, snapIndex: number) {
  const fraction = FRACTIONS[snapIndex];
  const axisSize = direction === 'bottom' || direction === 'top' ? box.height : box.width;
  const offset = axisSize * (1 - fraction);
  switch (direction) {
    case 'bottom':
      return { x: 0, y: offset };
    case 'top':
      return { x: 0, y: -offset };
    case 'right':
      return { x: offset, y: 0 };
    case 'left':
      return { x: -offset, y: 0 };
  }
}

function assertTranslateClose(actual: { x: number; y: number }, expected: { x: number; y: number }) {
  expect(Number.isFinite(actual.x)).toBe(true);
  expect(Number.isFinite(actual.y)).toBe(true);
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(1.5);
}

function offsetsFor(direction: Direction, box: Box): number[] {
  return FRACTIONS.map(
    (_, index) => expectedTranslate(direction, box, index)[direction === 'bottom' || direction === 'top' ? 'y' : 'x'],
  );
}

function nearestSnapIndex(offsets: number[], position: number): number {
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  offsets.forEach((offset, index) => {
    const distance = Math.abs(offset - position);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });
  return bestIndex;
}

/**
 * Performs a deterministic, deliberately slow vertical drag inside the visible
 * strip of a bottom drawer. `distance` is the absolute travel in px; positive
 * moves toward the expanded (upper) snap, negative toward the close edge.
 */
async function dragBottomDrawer(
  page: Page,
  box: Box,
  distance: number,
  options: {
    steps?: number;
    delayMs?: number;
    pauseAtFraction?: number;
    onMidPause?: () => Promise<void>;
  } = {},
) {
  const steps = options.steps ?? 12;
  const delayMs = options.delayMs ?? 45;
  const startX = box.x + box.width / 2;
  // Start near the bottom edge of the panel, inside the visible drawer strip
  // but away from the Handle (which sits at the top of the strip and cycles
  // snap points on a trailing click).
  const startY = box.y + box.height - 12;
  const endY = startY - distance;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  for (let step = 1; step <= steps; step += 1) {
    await page.mouse.move(startX, startY + ((endY - startY) * step) / steps);
    if (options.pauseAtFraction !== undefined && step === Math.round(steps * options.pauseAtFraction)) {
      await page.waitForTimeout(160);
      await options.onMidPause?.();
    }
    await page.waitForTimeout(delayMs);
  }
  await page.mouse.up();
}

test.describe('Container snap positions', () => {
  // These cases pin numeric positions and gesture timing, so run them one at a
  // time to keep synthetic drag velocities deterministic.
  test.describe.configure({ mode: 'serial' });

  for (const height of PANEL_HEIGHTS) {
    test(`pins bottom snap offsets to a ${height}px panel`, async ({ page }) => {
      await gotoPage(page);
      await clickControl(page, `size-${height}`);
      await clickControl(page, 'dir-bottom');
      await openDrawer(page);

      const box = await getPanelBox(page);
      expect(box.height).toBeCloseTo(height, 0);
      expect(box.width).toBeCloseTo(PANEL_WIDTH, 0);

      for (let index = 0; index < FRACTIONS.length; index += 1) {
        await clickControl(page, `snap-${index}`);
        await page.waitForTimeout(SETTLE_MS);
        await expect(page.getByTestId('active-snap-index')).toHaveText(String(index));
        const translate = await getDrawerTranslate(page);
        assertTranslateClose(translate, expectedTranslate('bottom', box, index));
        const opacity = await getOverlayOpacity(page);
        expect(opacity).toBeCloseTo(index === 0 ? 0 : 1, 2);
      }
    });

    test(`pins right snap offsets to a ${height}px panel width`, async ({ page }) => {
      await gotoPage(page);
      await clickControl(page, `size-${height}`);
      await clickControl(page, 'dir-right');
      await openDrawer(page);

      const box = await getPanelBox(page);
      for (let index = 0; index < FRACTIONS.length; index += 1) {
        await clickControl(page, `snap-${index}`);
        await page.waitForTimeout(SETTLE_MS);
        await expect(page.getByTestId('active-snap-index')).toHaveText(String(index));
        const translate = await getDrawerTranslate(page);
        assertTranslateClose(translate, expectedTranslate('right', box, index));
      }
    });
  }

  for (const direction of ['top', 'left'] as Direction[]) {
    test(`pins ${direction} snap offsets on the correct axis`, async ({ page }) => {
      await gotoPage(page);
      await clickControl(page, 'size-400');
      await clickControl(page, `dir-${direction}`);
      await openDrawer(page);

      const box = await getPanelBox(page);
      for (let index = 0; index < FRACTIONS.length; index += 1) {
        await clickControl(page, `snap-${index}`);
        await page.waitForTimeout(SETTLE_MS);
        const translate = await getDrawerTranslate(page);
        assertTranslateClose(translate, expectedTranslate(direction, box, index));
      }
    });
  }

  test('keeps snap positions aligned when the open panel grows and shrinks', async ({ page }) => {
    await gotoPage(page);
    await clickControl(page, 'size-400');
    await clickControl(page, 'snap-1');
    await openDrawer(page);

    let box = await getPanelBox(page);
    assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('bottom', box, 1));
    expect(await getOverlayOpacity(page)).toBeCloseTo(1, 2);

    await clickControl(page, 'size-700');
    await page.waitForTimeout(SETTLE_MS);
    box = await getPanelBox(page);
    expect(box.height).toBeCloseTo(700, 0);
    await expect(page.getByTestId('active-snap-index')).toHaveText('1');
    assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('bottom', box, 1));
    expect(await getOverlayOpacity(page)).toBeCloseTo(1, 2);

    await clickControl(page, 'size-240');
    await page.waitForTimeout(SETTLE_MS);
    box = await getPanelBox(page);
    expect(box.height).toBeCloseTo(240, 0);
    assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('bottom', box, 1));
  });

  test('recomputes offsets on the new axis when direction changes while open', async ({ page }) => {
    await gotoPage(page);
    await clickControl(page, 'size-400');
    await openDrawer(page);

    let box = await getPanelBox(page);
    assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('bottom', box, 0));

    await clickControl(page, 'dir-right');
    await page.waitForTimeout(SETTLE_MS);
    await expect(page.getByTestId('direction-readout')).toHaveText('right');
    box = await getPanelBox(page);
    assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('right', box, 0));

    await clickControl(page, 'dir-bottom');
    await page.waitForTimeout(SETTLE_MS);
    await expect(page.getByTestId('direction-readout')).toHaveText('bottom');
    box = await getPanelBox(page);
    assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('bottom', box, 0));
  });

  test('resizing the panel handle from 400 to 700 updates the measured size', async ({ page }) => {
    await gotoPage(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const handle = page.getByTestId('panel-resize-handle');
    await handle.scrollIntoViewIfNeeded();
    const handleBox = await handle.boundingBox();
    expect(handleBox).not.toBeNull();

    const startX = handleBox!.x + handleBox!.width / 2;
    const startY = handleBox!.y + handleBox!.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    const steps = 12;
    for (let step = 1; step <= steps; step += 1) {
      await page.mouse.move(startX, startY + (300 * step) / steps);
      await page.waitForTimeout(20);
    }
    await page.mouse.up();

    await expect(page.getByTestId('panel-height-readout')).toHaveText('700');
    const panelBox = await getPanelBox(page);
    expect(panelBox.height).toBeCloseTo(700, 0);

    await page.getByTestId('trigger').click();
    await expect(page.getByTestId('content')).toBeVisible();
    await page.waitForTimeout(SETTLE_MS);
    assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('bottom', panelBox, 0));
  });

  for (const height of PANEL_HEIGHTS) {
    test(`slow upward drag lands on the next snap in a ${height}px panel`, async ({ page }) => {
      await gotoPage(page);
      await clickControl(page, `size-${height}`);
      await openDrawer(page);

      const box = await getPanelBox(page);
      const travel = box.height * (FRACTIONS[1] - FRACTIONS[0]);
      await dragBottomDrawer(page, box, travel);
      await page.waitForTimeout(SETTLE_MS);

      await expect(page.getByTestId('active-snap-index')).toHaveText('1');
      assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('bottom', box, 1));
    });

    test(`fixed 70px downward drag resolves the nearest snap in a ${height}px panel`, async ({ page }) => {
      await gotoPage(page);
      await clickControl(page, `size-${height}`);
      await clickControl(page, 'snap-1');
      await openDrawer(page);

      const box = await getPanelBox(page);
      await dragBottomDrawer(page, box, -70, { steps: 10, delayMs: 40 });
      await page.waitForTimeout(SETTLE_MS);

      const offsets = offsetsFor('bottom', box);
      const currentPosition = offsets[1] + 70;
      const expectedIndex = nearestSnapIndex(offsets, currentPosition);
      await expect(page.getByTestId('active-snap-index')).toHaveText(String(expectedIndex));
      assertTranslateClose(await getDrawerTranslate(page), { x: 0, y: offsets[expectedIndex] });
    });

    test(`overlay fades proportionally while dragging between snaps in a ${height}px panel`, async ({ page }) => {
      await gotoPage(page);
      await clickControl(page, `size-${height}`);
      await openDrawer(page);

      const box = await getPanelBox(page);
      const spacing = box.height * (FRACTIONS[1] - FRACTIONS[0]);
      await dragBottomDrawer(page, box, spacing, {
        steps: 10,
        delayMs: 30,
        pauseAtFraction: 0.5,
        onMidPause: async () => {
          const midOpacity = await getOverlayOpacity(page);
          expect(midOpacity).toBeGreaterThan(0.25);
          expect(midOpacity).toBeLessThan(0.75);
        },
      });
      await page.waitForTimeout(SETTLE_MS);
      await expect(page.getByTestId('active-snap-index')).toHaveText('1');
      expect(await getOverlayOpacity(page)).toBeCloseTo(1, 2);
    });

    test(`non-dismissible flick at the first snap stays pinned in a ${height}px panel`, async ({ page }) => {
      await gotoPage(page);
      await clickControl(page, `size-${height}`);
      await clickControl(page, 'mode-non-dismissible');
      await openDrawer(page);

      const box = await getPanelBox(page);
      await dragBottomDrawer(page, box, -80, { steps: 6, delayMs: 12 });
      await page.waitForTimeout(120);
      const immediate = await getDrawerTranslate(page);
      expect(Number.isFinite(immediate.y)).toBe(true);
      expect(await page.locator('[data-vaul-drawer]').evaluate((el) => el.style.transform)).not.toContain('undefined');

      await page.waitForTimeout(SETTLE_MS);
      await expect(page.getByTestId('active-snap-index')).toHaveText('0');
      await expect(page.getByTestId('drawer-open')).toHaveText('open');
      assertTranslateClose(await getDrawerTranslate(page), expectedTranslate('bottom', box, 0));
    });

    test(`dismissible flick at the first snap closes and is not pulled back in a ${height}px panel`, async ({
      page,
    }) => {
      await gotoPage(page);
      await clickControl(page, `size-${height}`);
      await clickControl(page, 'mode-dismissible');
      await openDrawer(page);

      const box = await getPanelBox(page);
      // A strong downward fling reaches the close path through either the fast
      // fling branch or the sequential boundary branch; both must close and
      // never hand the gesture back to a snap point.
      await dragBottomDrawer(page, box, -160, { steps: 4, delayMs: 0 });
      await page.waitForTimeout(SETTLE_MS);
      await expect(page.getByTestId('drawer-open')).toHaveText('closed');
      await expect(page.getByTestId('content')).not.toBeVisible();

      // The 500ms snap reset inside closeDrawer must not resurrect the drawer.
      await page.waitForTimeout(700);
      await expect(page.getByTestId('drawer-open')).toHaveText('closed');
      await expect(page.getByTestId('content')).not.toBeVisible();
    });
  }
});
