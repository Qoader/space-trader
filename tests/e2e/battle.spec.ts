import { expect, test } from '@playwright/test';

// Encounters never come on the first jumps, so the test plants pirates in the save and reloads.
test('refusing pirates starts a battle that plays round by round', async ({ page }) => {
  await page.goto('./?speed=20');
  await expect(page.getByTestId('system-name')).not.toBeEmpty();
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('space-trader:save')!);
    save.encounter = { kind: 'pirates', demand: 60, bounty: 150, escape: 0.5 };
    localStorage.setItem('space-trader:save', JSON.stringify(save));
    // The page saves on pagehide and would overwrite the planted encounter.
    Storage.prototype.setItem = () => {};
  });
  await page.reload();

  await page.getByRole('button', { name: /Fight/ }).click();
  const battle = page.getByRole('dialog', { name: /^(?!Out)/ });
  await expect(page.getByText(/^Round 1$/)).toBeVisible();
  const foeHull = page.getByTestId('foe-hull');
  const before = Number(await foeHull.textContent());
  // Fire until a shot lands (bracing while jammed); each round waits for its playback.
  await expect(async () => {
    const fire = page.getByRole('button', { name: /Fire/ });
    const brace = page.getByRole('button', { name: /Brace/ });
    // Brace is enabled whenever no round is playing; Fire stays disabled while jammed.
    await expect(brace).toBeEnabled();
    if (await fire.isEnabled()) await fire.click({ timeout: 2000 });
    else await brace.click({ timeout: 2000 });
    expect(Number(await foeHull.textContent())).toBeLessThan(before);
  }).toPass({ timeout: 20_000 });
  await expect(battle).toBeVisible();
});
