import { User, expect, test } from './fixtures';

async function openEngineRoom({ page }: User): Promise<void> {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('tab', { name: 'App' }).click();
  await page.getByRole('switch', { name: 'Engine room' }).click();
  await page.locator('app-settings-panel').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /^Engine room: receiving/ }).click();
}

const row = (user: User, name: string) =>
  user.page.getByRole('row').filter({ has: user.page.getByRole('rowheader', { name }) });

test('the engine room shows what goes back and forth', async ({ together }) => {
  const [anna] = await together('Anna', 'Ben');
  await openEngineRoom(anna);

  for (const name of ['You', 'Ben']) {
    await expect(row(anna, name).getByRole('cell').nth(0)).toHaveText(/^\s*[1-9]\d* kbit\/s\s*$/);
    await expect(row(anna, name).getByRole('cell').nth(1)).toHaveText(/^\s*[1-9]\d* kbit\/s\s*$/);
    await expect(row(anna, name).getByRole('cell').nth(2)).toHaveText(/^\s*\d+ ms\s*$/);
  }
  await expect(anna.button(/receiving [1-9]\d* kbit\/s, sending [1-9]\d* kbit\/s$/)).toBeVisible();

  await anna.page.reload();
  await expect(row(anna, 'Ben')).toBeVisible();
  await anna.button('Close the engine room').click();
  await expect(anna.page.getByRole('region', { name: 'Engine room' })).toBeHidden();
});

test('the engine room only counts people in the own channel', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await anna.button('New channel').click();
  await openEngineRoom(anna);
  await expect(row(anna, 'Ben')).toBeVisible();

  await ben.channel('Channel 1').click();
  await expect(row(anna, 'Ben')).toBeHidden();
  await expect(anna.page.getByText('Nobody is in your channel right now.')).toBeVisible();
});
