import { expect, test } from '@playwright/test';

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

  // Trade the gas the system produces: every civilization there sells its tier 1. Read it from
  // the market rather than hard-coding it, since it changes whenever generation does.
  let colour = '';
  for (const c of ['red', 'green', 'blue']) {
    if ((await station.getByTestId(`demand-${c}`).textContent())?.includes('produces')) colour = c;
  }
  expect(colour).not.toBe('');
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

  await station.getByRole('tab', { name: 'Shipyard' }).click();
  await station.getByRole('button', { name: /^Upgrade Cargo bay/ }).click();
  await expect(page.getByTestId('cargo')).toHaveText('1/35');
  await expect(station.getByRole('button', { name: /^Upgrade Sensors/ })).toBeVisible();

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

test('flies to another planet in the system', async ({ page }) => {
  await page.goto(GAME_URL);
  await page.getByRole('button', { name: 'Destinations' }).click();
  const target = page.getByRole('list', { name: 'Destinations' }).getByRole('button', {
    disabled: false
  });
  const name = (await target.first().locator('span').textContent())!;
  await target.first().click();
  await expect(page.getByRole('status')).toContainText(`Orbiting ${name}.`);
});

test('jumps to another star system from the galaxy map', async ({ page }) => {
  await page.goto(GAME_URL);
  const startSystem = await page.getByTestId('system-name').textContent();
  await page.getByRole('button', { name: 'Galaxy map' }).click();
  const targets = page.getByRole('region', { name: 'Jump targets' });
  await targets.getByRole('listitem').getByRole('button').first().click();
  await targets.getByRole('button', { name: /^Jump to/ }).click();
  await expect(page.getByTestId('system-name')).not.toHaveText(startSystem!);
  await expect(page.getByRole('status')).toContainText('Arrived in');
  await expect(page.getByTestId('fuel')).not.toHaveText('40/40');
  // The galaxy map stays open after the jump, now offering jumps from the new system.
  await expect(targets).toBeVisible();
  await expect(targets.getByRole('heading')).toHaveText('Systems in range');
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
  const targets = page.getByRole('region', { name: 'Jump targets' });

  await expect(async () => {
    await page.mouse.wheel(0, 200);
    await expect(targets).toBeVisible({ timeout: 300 });
  }).toPass();

  await expect(async () => {
    await page.mouse.wheel(0, -200);
    await expect(targets).toBeHidden({ timeout: 300 });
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
