import { User, expect, test } from './fixtures';

async function write(user: User, text: string): Promise<void> {
  await user.page.getByPlaceholder('Message').fill(text);
  await user.page.keyboard.press('Enter');
}

test('a message shows up as unread until the chat is opened', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');

  await ben.button('Open chat').click();
  await write(ben, 'Look at https://example.com');

  await expect(anna.page.locator('app-chat-peek')).toContainText('Look at https://example.com');
  await anna.button('Open chat, 1 unread').click();
  const log = anna.page.getByRole('log');
  await expect(log).toContainText('Ben');
  await expect(log.getByRole('link')).toHaveAttribute('href', /^https:\/\/example\.com\/?$/);
  // The one in the dock; the chat has a button of the same name.
  await expect(anna.page.locator('app-room-dock .unread')).toBeHidden();

  await write(anna, 'Nice one');
  await expect(ben.page.getByRole('log')).toContainText('Nice one');
});

test('a message stays in its channel', async ({ together }) => {
  const [anna, ben, clara] = await together('Anna', 'Ben', 'Clara');
  await anna.button('New channel').click();
  await clara.channel('Channel 1').click();
  await anna.expectIn('Channel 1', 'Clara');
  await ben.expectIn('Channel 1', 'Clara');

  await anna.button('Open chat').click();
  await write(anna, 'Only for the lobby');
  await expect(ben.button('Open chat, 1 unread')).toBeVisible();
  await expect(clara.button('Open chat')).toBeVisible();

  await clara.button('Open chat').click();
  await write(clara, 'Anyone here?');
  await expect(clara.page.getByRole('log')).toContainText('Nobody got this');
  await expect(anna.page.getByRole('log')).not.toContainText('Anyone here?');
});
