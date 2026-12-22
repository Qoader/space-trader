import { expect, test, type Page } from '@playwright/test';

// Fixed seed for a deterministic galaxy; fast flight keeps in-system journeys short.
const GAME_URL = './?seed=1&speed=20';

test('renders the space view and the ship gauges', async ({ page }) => {
  await page.goto(GAME_URL);
  await expect(page.getByTestId('game-canvas')).toBeVisible();
  await expect(page.getByTestId('system-name')).not.toBeEmpty();
  await expect(page.getByTestId('credits')).toHaveText('1000');
  await expect(page.getByTestId('hull')).toHaveText('100%');
});

test('docks, buys and sells goods at the starting civilization', async ({ page }) => {
  await page.goto(GAME_URL);
  await page.getByRole('button', { name: /^Dock at/ }).click();
  const station = page.getByRole('dialog');
  await expect(station).toBeVisible();

  // Trade the best-stocked tier 1 gas: the start planet always sells its system's produced colour.
  // Read it from the market rather than hard-coding it, since it changes with generation.
  let colour = '';
  let most = 0;
  for (const c of ['red', 'green', 'blue']) {
    const cell = station.getByTestId(`stock-${c}1`);
    const stock = (await cell.count()) ? Number(await cell.textContent()) : 0;
    if (stock > most) [colour, most] = [c, stock];
  }
  expect(most).toBeGreaterThanOrEqual(7);
  const gas = `${colour[0]!.toUpperCase()}${colour.slice(1)} gas T1`;
  const id = `${colour}1`;

  const stock = Number(await station.getByTestId(`stock-${id}`).textContent());
  await station.getByRole('button', { name: `Buy 1 ${gas}` }).click();
  await station.getByRole('button', { name: `Buy 1 ${gas}` }).click();
  await expect(station.getByTestId(`held-${id}`)).toHaveText('2');
  await expect(station.getByTestId(`stock-${id}`)).toHaveText(String(stock - 2));
  await expect(station.getByTestId(`paid-${id}`)).toHaveText(/^@\d+$/);
  await expect(page.getByTestId('cargo')).toHaveText('2/20');

  await station.getByRole('button', { name: `Sell 1 ${gas}` }).click();
  await expect(station.getByTestId(`held-${id}`)).toHaveText('1');

  await station.getByRole('button', { name: '×5' }).click();
  await station.getByRole('button', { name: `Buy 5 ${gas}` }).click();
  await expect(station.getByTestId(`held-${id}`)).toHaveText('6');
  await station.getByRole('button', { name: `Sell 5 ${gas}` }).click();
  await expect(station.getByTestId(`held-${id}`)).toHaveText('1');

  // Seed 1's start shipyard sells Alloy plating and a Pulse laser, among others, without limit.
  await station.getByRole('tab', { name: 'Shipyard' }).click();
  await station.getByRole('button', { name: /^Buy and fit Alloy plating/ }).click();
  await expect(station.getByTestId('fitted-armour')).toContainText('Alloy plating');
  await expect(page.getByTestId('hull')).toHaveText('100%');
  await station.getByRole('button', { name: /^Buy Pulse laser Mk I to hold/ }).click();
  await expect(page.getByTestId('cargo')).toHaveText('3/20');
  await expect(
    station.getByRole('button', { name: /^Buy Pulse laser Mk I to hold/ })
  ).toBeVisible();

  // The ship screen fits the spare laser in place of the stock blaster.
  await station.getByRole('button', { name: 'Manage ship' }).click();
  const ship = page.getByRole('dialog', { name: /Dart/ });
  await ship.getByTestId('slot-weapon1').click();
  await ship.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(ship.getByTestId('slot-weapon1')).toHaveAccessibleName(/Pulse laser Mk I/);
  await expect(page.getByTestId('cargo')).toHaveText('1/20');
  await ship.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(ship).toBeHidden();

  await station.getByRole('button', { name: 'Undock' }).click();
  await expect(station).toBeHidden();
});

test('repaints the ship and changes its hull at the shipyard', async ({ page }) => {
  await page.goto(GAME_URL);
  await page.getByRole('button', { name: /^Dock at/ }).click();
  const station = page.getByRole('dialog');
  await station.getByRole('tab', { name: 'Appearance' }).click();
  await expect(station.getByRole('button', { name: 'No changes' })).toBeDisabled();

  await station.getByRole('button', { name: 'Hull paint Crimson' }).click();
  await station.getByRole('button', { name: 'Accent Gold' }).click();
  await station.getByRole('button', { name: 'Apply refit (150 cr)' }).click();
  await expect(page.getByTestId('credits')).toHaveText('850');
  await expect(station.getByRole('button', { name: 'No changes' })).toBeDisabled();

  // The start shipyard builds at least two hulls; the dart is already fitted.
  const name = await station
    .locator('button.hull[aria-pressed="false"]')
    .first()
    .getAttribute('aria-label');
  const hull = station.getByRole('button', { name: name!, exact: true });
  await hull.click();
  const apply = station.getByRole('button', { name: /^Apply refit \((\d+) cr\)$/ });
  const price = Number((await apply.textContent())!.match(/\d+/)![0]);
  await apply.click();
  await expect(page.getByTestId('credits')).toHaveText(String(850 - price));
  await expect(hull).toHaveAttribute('aria-pressed', 'true');
});

/** Taps the point the canvas exposes as `data-target`: a planet, or a system in jump range. */
async function tapTarget(page: Page) {
  const canvas = page.getByTestId('game-canvas');
  // Absent until the renderer has drawn a frame, empty while there is nothing to tap.
  await expect(canvas).toHaveAttribute('data-target', /^[\d.]+,[\d.]+$/);
  const [x, y] = (await canvas.getAttribute('data-target'))!.split(',').map(Number);
  await canvas.click({ position: { x: x!, y: y! } });
}

/** Zooms out of the system view until the galaxy map opens. */
async function openGalaxyMap(page: Page) {
  const canvas = page.getByTestId('game-canvas');
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(async () => {
    await page.mouse.wheel(0, 200);
    await expect(page.getByRole('button', { name: 'Back to system' })).toBeVisible({
      timeout: 300
    });
  }).toPass();
}

test('flies to another planet in the system', async ({ page }) => {
  await page.goto(GAME_URL);
  const canvas = page.getByTestId('game-canvas');
  await expect(canvas).toHaveAttribute('data-orbiting', /.+/);
  const start = (await canvas.getAttribute('data-orbiting'))!;
  await tapTarget(page);
  await expect(canvas).toHaveAttribute('data-orbiting', /.+/);
  await expect(canvas).not.toHaveAttribute('data-orbiting', start);
  // No message on arrival.
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('jumps to another star system from the galaxy map', async ({ page }) => {
  await page.goto(GAME_URL);
  const startSystem = await page.getByTestId('system-name').textContent();
  await openGalaxyMap(page);
  await tapTarget(page);
  const jump = page.getByRole('region', { name: 'Jump' });
  await jump.getByRole('button', { name: /^Jump to/ }).click();
  await expect(page.getByTestId('system-name')).not.toHaveText(startSystem!);
  // No message on arrival, and the galaxy map stays open.
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(jump).toBeHidden();
  await expect(page.getByRole('button', { name: 'Back to system' })).toBeEnabled();
});

test('tapping empty space leaves the ship in orbit', async ({ page }) => {
  await page.goto(GAME_URL);
  const canvas = page.getByTestId('game-canvas');
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  // Tap the star at the centre, which no orbit comes near: the ship only flies to planets, so it
  // stays in orbit and can still dock once the single tap has been handled.
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: /^Dock at/ })).toBeVisible();
});

test('zooming out opens the galaxy map and zooming in returns to the system', async ({ page }) => {
  await page.goto(GAME_URL);
  const canvas = page.getByTestId('game-canvas');
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const back = page.getByRole('button', { name: 'Back to system' });

  await expect(async () => {
    await page.mouse.wheel(0, 200);
    await expect(back).toBeVisible({ timeout: 300 });
  }).toPass();

  await expect(async () => {
    await page.mouse.wheel(0, -200);
    await expect(back).toBeHidden({ timeout: 300 });
  }).toPass();
  await expect(page.getByRole('button', { name: /^Dock at/ })).toBeVisible();
});

test('dragging the map pans it without flying the ship', async ({ page }) => {
  await page.goto(GAME_URL);
  const canvas = page.getByTestId('game-canvas');
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 5 });
  await page.mouse.up();
  // A tap at the centre would leave orbit; a drag must not.
  await expect(page.getByRole('button', { name: /^Dock at/ })).toBeVisible();
});

test('double tapping the map resets the zoom without flying the ship', async ({ page }) => {
  await page.goto(GAME_URL);
  const canvas = page.getByTestId('game-canvas');
  await expect(canvas).toHaveAttribute('data-zoom', '1.00');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -300);
  await expect(canvas).not.toHaveAttribute('data-zoom', '1.00');

  await canvas.dblclick({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(canvas).toHaveAttribute('data-zoom', '1.00');
  // Either tap alone would leave orbit and hide the dock button.
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: /^Dock at/ })).toBeVisible();
});

test('takes on a delivery contract and tracks it in the HUD', async ({ page }) => {
  await page.goto(GAME_URL);
  await page.getByRole('button', { name: /^Dock at/ }).click();
  const station = page.getByRole('dialog');
  await station.getByRole('tab', { name: /^Contracts/ }).click();
  const accept = station.getByRole('button', { name: /^Accept contract/ }).first();
  await expect(accept).toBeVisible();
  await accept.click();
  await expect(station.getByText(/^Under way \(1\/3\)/)).toBeVisible();
  await station.getByRole('button', { name: 'Undock' }).click();
  await expect(page.getByRole('list', { name: 'Contracts' }).getByRole('listitem')).toHaveCount(1);
});

test('buys as much as fits and sells all with Max', async ({ page }) => {
  await page.goto(GAME_URL);
  await page.getByRole('button', { name: /^Dock at/ }).click();
  const station = page.getByRole('dialog');
  await station.getByRole('button', { name: 'Max' }).click();
  const buy = station.getByRole('button', { name: /^Buy \d+ \w+ gas T1$/ }).first();
  const bought = Number((await buy.getAttribute('aria-label'))!.match(/\d+/)![0]);
  expect(bought).toBeGreaterThan(0);
  expect(bought).toBeLessThanOrEqual(20);
  await buy.click();
  await expect(page.getByTestId('cargo')).toHaveText(`${bought}/20`);
  await station.getByRole('button', { name: new RegExp(`^Sell ${bought} `) }).click();
  await expect(page.getByTestId('cargo')).toHaveText('0/20');
});
