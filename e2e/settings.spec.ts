import { expect, test } from './fixtures';

test('settings are still there after a reload', async ({ newUser }) => {
  const { page } = await newUser('Anna');
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('tab', { name: 'Me' }).click();
  await page.locator('app-settings-panel').getByLabel('Your name').fill('Anna');
  await page.getByRole('tab', { name: 'App' }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await page.getByRole('radio', { name: 'Deutsch' }).click();
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();

  await page.reload();

  await expect(page.getByRole('heading', { name: 'Neuen Raum öffnen' })).toBeVisible();
  await expect(page.getByLabel('Dein Name')).toHaveValue('Anna');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
});
