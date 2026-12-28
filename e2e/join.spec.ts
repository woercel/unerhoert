import { expect, test } from './fixtures';

test('two people meet in a room and hear each other', async ({ newUser }) => {
  const anna = await newUser('Anna');
  const ben = await newUser('Ben');

  await ben.joinRoom(await anna.openRoom());

  await expect(anna.peer('Ben')).toBeVisible();
  await expect(ben.peer('Anna')).toBeVisible();
  await expect(anna.peer('Ben').locator('.speaking')).toBeVisible();
  await expect(ben.peer('Anna').locator('.speaking')).toBeVisible();
});
