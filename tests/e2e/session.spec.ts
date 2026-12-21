import { expect, test } from '@playwright/test';

// No seed in the URL: the game picks a random galaxy and saves it in localStorage. Each test
// gets a fresh browser context, so it starts with nothing saved.
const GAME_URL = './?speed=20';
const TIER_1_BUY = /^Buy 1 \w+ gas T1$/;

test('a pinned seed is shown and not saved', async ({ page }) => {
  await page.goto('./?seed=1&speed=20');
  await expect(page.getByTestId('seed')).toHaveText('1');
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('a reload resumes the saved game', async ({ page }) => {
  await page.goto(GAME_URL);
  const seed = await page.getByTestId('seed').textContent();
  expect(Number(seed)).toBeGreaterThan(0);

  await page.getByRole('button', { name: /^Dock at/ }).click();
  const station = page.getByRole('dialog');
  // The galaxy is random and its start shipyard may sell no parts, but the start planet always
  // sells its tier 1 gas.
  await station.getByRole('button', { name: TIER_1_BUY }).first().click();
  await expect(page.getByTestId('cargo')).toHaveText('1/20');
  const credits = await page.getByTestId('credits').textContent();

  await page.reload();
  await expect(page.getByTestId('seed')).toHaveText(seed!);
  await expect(page.getByTestId('credits')).toHaveText(credits!);
  await expect(page.getByTestId('cargo')).toHaveText('1/20');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('"New galaxy" starts over in another galaxy, after confirmation', async ({ page }) => {
  await page.goto(GAME_URL);
  const seed = await page.getByTestId('seed').textContent();
  await page.getByRole('button', { name: /^Dock at/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: TIER_1_BUY }).first().click();
  await expect(page.getByTestId('cargo')).toHaveText('1/20');
  await page.getByRole('button', { name: 'Undock' }).click();
  const canvas = page.getByTestId('game-canvas');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(async () => {
    await page.mouse.wheel(0, 200);
    await expect(page.getByRole('button', { name: 'New galaxy' })).toBeVisible({ timeout: 300 });
  }).toPass();

  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'New galaxy' }).click();
  await expect(page.getByTestId('seed')).toHaveText(seed!);

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'New galaxy' }).click();
  await expect(page.getByTestId('seed')).not.toHaveText(seed!);
  await expect(page.getByTestId('credits')).toHaveText('1000');
  await expect(page.getByTestId('cargo')).toHaveText('0/20');
  await expect(page.getByRole('button', { name: /^Dock at/ })).toBeVisible();

  // The new galaxy is the one saved.
  const newSeed = await page.getByTestId('seed').textContent();
  await page.reload();
  await expect(page.getByTestId('seed')).toHaveText(newSeed!);
});
