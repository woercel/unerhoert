import { expect, test } from './fixtures';

/** In the older format of the links, which can be read. */
const OTHER_ROOM = '/#r=other&p=secret';

test('the others see who is muted', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  const muted = ben.peer('Anna').getByText('mic_off');

  await anna.button(/^Mute/).click();
  await expect(muted).toBeVisible();

  await anna.page.keyboard.press('m');
  await expect(muted).toBeHidden();
  await expect(ben.peer('Anna').locator('.speaking')).toBeVisible();
});

test('a reload leads back to the same channel, still muted', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await ben.button('New channel').click();
  await ben.channel('Channel 1').click();
  await ben.button(/^Mute/).click();
  await anna.expectIn('Channel 1', 'Ben');

  await ben.page.reload();

  await ben.expectIn('Channel 1', 'Ben');
  await expect(ben.button(/^Unmute/)).toBeVisible();
  await ben.expectIn('Lobby', 'Anna');
  await anna.expectIn('Channel 1', 'Ben');
  await expect(anna.peer('Ben').getByText('mic_off')).toBeVisible();
});

test('someone removed from the room is told and can come back', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');

  await anna.button('Ben').click();
  await anna.button('Remove from the room').click();
  await expect(anna.question).toContainText('Remove Ben from the room?');
  await anna.question.getByRole('button', { name: 'Remove' }).click();

  await expect(ben.notice).toContainText('Anna removed you from the room.');
  await expect(anna.peer('Ben')).toBeHidden();

  await ben.button('Join').click();
  await anna.expectIn('Lobby', 'Anna', 'Ben');
});

for (const slowRelayMs of [0, 2000]) {
  test.describe(`with a relay ${slowRelayMs} ms behind`, () => {
    test.use({ slowRelayMs });

    test('someone who left can come back', async ({ together }) => {
      const [anna, ben] = await together('Anna', 'Ben');
      await ben.button('Leave').click();
      await expect(anna.peer('Ben')).toBeHidden();
      // By now the slow relay has brought Anna what Ben sent before he left.
      await ben.page.waitForTimeout(slowRelayMs);
      await ben.button('Join').click();
      await anna.expectIn('Lobby', 'Anna', 'Ben');
      await ben.expectIn('Lobby', 'Ben', 'Anna');
    });
  });
}

test('the link to another room leads there after a question', async ({ together, newUser }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  const clara = await newUser('Clara');

  await ben.page.goto(await clara.openRoom());
  await ben.question.getByRole('button', { name: 'Switch' }).click();
  await ben.button('Join').click();

  await clara.expectIn('Lobby', 'Clara', 'Ben');
  await ben.expectIn('Lobby', 'Ben', 'Clara');
  await expect(anna.peer('Ben')).toBeHidden();
});

test('whoever does not want to switch rooms stays', async ({ together }) => {
  const [, ben] = await together('Anna', 'Ben');
  const here = ben.page.url();

  await ben.page.goto(OTHER_ROOM);
  await ben.question.getByRole('button', { name: 'Cancel' }).click();

  await expect(ben.page).toHaveURL(here);
  await expect(ben.button('Anna')).toBeVisible();
});

test('the question comes again with the next link', async ({ together }) => {
  const [, ben] = await together('Anna', 'Ben');
  const here = ben.page.url();
  await ben.page.goto(OTHER_ROOM);
  await ben.question.getByRole('button', { name: 'Cancel' }).click();
  await expect(ben.page).toHaveURL(here);

  await ben.page.goto(OTHER_ROOM);
  await expect(ben.question).toContainText('Switch to “other”?');
});
