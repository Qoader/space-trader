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

  await station.getByRole('button', { name: 'Buy 1 Water' }).click();
  await station.getByRole('button', { name: 'Buy 1 Water' }).click();
  await expect(station.getByTestId('held-water')).toHaveText('2');
  await expect(page.getByTestId('cargo')).toHaveText('2/20');

  await station.getByRole('button', { name: 'Sell 1 Water' }).click();
  await expect(station.getByTestId('held-water')).toHaveText('1');

  await station.getByRole('tab', { name: 'Shipyard' }).click();
  await station.getByRole('button', { name: /^Upgrade Cargo bay/ }).click();
  await expect(page.getByTestId('cargo')).toHaveText('1/35');

  await station.getByRole('button', { name: 'Undock' }).click();
  await expect(station).toBeHidden();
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
});

test('tapping the canvas flies the ship to that point', async ({ page }) => {
  await page.goto(GAME_URL);
  const canvas = page.getByTestId('game-canvas');
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  // Tap the star at the centre: planets move, but no orbit is close enough to the star for the
  // tap to land on the planet the ship already orbits. Leaving orbit hides the dock button.
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.getByRole('button', { name: /^Dock at/ })).toBeHidden();
});
