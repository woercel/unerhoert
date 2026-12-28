import { expect, test } from './fixtures';

test('a channel is created, renamed and deleted for everyone', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');

  await anna.button('New channel').click();
  await expect(ben.channel('Channel 1')).toBeVisible();

  await anna.channel('Channel 1').getByRole('button', { name: 'Rename' }).click();
  await anna.page.getByLabel('Channel name').fill('Gaming');
  await anna.page.keyboard.press('Enter');
  await expect(anna.channel('Gaming')).toBeVisible();
  await expect(ben.channel('Gaming')).toBeVisible();

  // Nobody is in it, so it goes without a question.
  await ben.channel('Gaming').getByRole('button', { name: 'Delete channel' }).click();
  await expect(anna.channel('Gaming')).toBeHidden();
  await expect(ben.channel('Gaming')).toBeHidden();
});

test('people change the channel and hear each other where they meet', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await anna.button('New channel').click();

  await anna.channel('Channel 1').click();
  await anna.expectIn('Channel 1', 'Anna');
  await ben.expectIn('Channel 1', 'Anna');
  await ben.expectIn('Lobby', 'Ben');

  await ben.channel('Channel 1').click();
  await anna.expectIn('Channel 1', 'Anna', 'Ben');
  await expect(anna.peer('Ben').locator('.speaking')).toBeVisible();
  await expect(ben.peer('Anna').locator('.speaking')).toBeVisible();
});

test('deleting a channel brings those in it back to the lobby', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await anna.button('New channel').click();
  await ben.channel('Channel 1').click();
  await anna.expectIn('Channel 1', 'Ben');

  await anna.channel('Channel 1').getByRole('button', { name: 'Delete channel' }).click();
  await expect(anna.question).toContainText('Delete Channel 1?');
  await anna.question.getByRole('button', { name: 'Delete' }).click();

  await anna.expectIn('Lobby', 'Anna', 'Ben');
  await ben.expectIn('Lobby', 'Ben', 'Anna');
});

test('someone dragged to another channel can go back', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await anna.button('New channel').click();

  await anna.peer('Ben').dragTo(anna.channel('Channel 1'), { steps: 5 });
  await anna.expectIn('Channel 1', 'Ben');
  await ben.expectIn('Channel 1', 'Ben');
  await expect(ben.notice).toContainText('Anna moved you to Channel 1');

  await ben.notice.getByRole('button', { name: 'Go back' }).click();
  await anna.expectIn('Lobby', 'Anna', 'Ben');
  await ben.expectIn('Lobby', 'Ben', 'Anna');
});
