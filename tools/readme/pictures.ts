import { Locator } from '@playwright/test';
import { User, expect, test } from '../../e2e/fixtures';
import { showGame } from './game';

/** From where npm runs its scripts. */
const FOLDER = 'docs/readme/';

/** A room with a name of its own, see invite.ts. */
const ROOM = `/#${Buffer.from(JSON.stringify(['Friday night', '', 0])).toString('base64url')}`;

test.use({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 });

type NewUser = (name: string) => Promise<User>;

/** Four people chat in the lobby, two more are in a channel. Returns those needed later. */
async function fridayNight(newUser: NewUser): Promise<{ mia: User; benni: User }> {
  const names = ['Mia', 'Alex', 'Benni', 'Juno', 'Tilda', 'Oskar'];
  const [mia, alex, benni, juno, tilda, oskar] = await Promise.all(names.map(newUser));
  await benni.page.addInitScript(showGame);

  // Whoever comes first is at the top.
  await mia.joinRoom(ROOM);
  // The microphones only beep now and then, the test tone goes on.
  await alex.joinRoom(`${ROOM}&tone=1`);
  await expect(mia.button('Alex')).toBeVisible();
  for (const user of [benni, juno, tilda, oskar]) {
    await user.joinRoom(ROOM);
    await expect(mia.button(user.name)).toBeVisible();
  }

  await tilda.button('New channel').click();
  await tilda.channel('Channel 1').getByRole('button', { name: 'Rename' }).click();
  await tilda.page.getByLabel('Channel name').fill('Quiet corner');
  await tilda.page.keyboard.press('Enter');
  await tilda.channel('Quiet corner').click();
  await oskar.channel('Quiet corner').click();
  await mia.expectIn('Quiet corner', 'Tilda');
  await mia.expectIn('Quiet corner', 'Oskar');
  await juno.button(/^Mute \(/).click();

  for (const user of [mia, alex, benni]) await user.button('Open chat').click();
  const chat: [User, string][] = [
    [alex, 'Is that the new level?'],
    [benni, 'Yep, built it last night'],
    [mia, 'The sunset is gorgeous'],
    [alex, 'Send me the link when it is out!'],
  ];
  for (const [user, text] of chat) {
    await user.page.getByPlaceholder('Message').fill(text);
    await user.page.keyboard.press('Enter');
    await expect(mia.page.getByRole('log')).toContainText(text);
  }
  return { mia, benni };
}

/** Takes a picture for each theme, `width` pixels wide and with round corners. */
async function take(
  user: User,
  name: string,
  size: { width: number; radius: number },
  of?: Locator,
) {
  const { page } = user;
  // Neither the pointer nor the text cursor should be seen.
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const frame = await page.context().newPage();
  await frame.setViewportSize({ width: size.width, height: size.width * 2 });
  for (const theme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    // Colours fade over.
    await page.waitForTimeout(700);
    const picture = (await (of ?? page).screenshot()).toString('base64');
    await frame.setContent(
      `<img src="data:image/png;base64,${picture}" style="width:${size.width}px;border-radius:${size.radius}px">`,
    );
    // The page is dense, the picture is not to be larger for it.
    await frame.locator('img').screenshot({
      path: `${FOLDER}${name}-${theme}.png`,
      omitBackground: true,
      scale: 'css',
    });
  }
  await frame.close();
}

test('room', async ({ newUser }) => {
  const { mia, benni } = await fridayNight(newUser);
  await benni.button('Share screen').click();
  await benni.button(/Choose a screen$/).click();
  await mia.button('Watch the screen of Benni').click();
  // The picture gets sharper in the first seconds.
  await mia.page.waitForTimeout(8000);
  await take(mia, 'room', { width: 2000, radius: 34 });
});

test('channels', async ({ newUser }) => {
  const { mia } = await fridayNight(newUser);
  await mia.page.setViewportSize({ width: 1000, height: 640 });
  await take(mia, 'channels', { width: 1600, radius: 36 });
});

test('engine room', async ({ newUser }) => {
  const { mia } = await fridayNight(newUser);
  const { page } = mia;
  await page.locator('app-chat-panel').getByRole('button', { name: 'Close chat' }).click();
  // High enough for the whole card.
  await page.setViewportSize({ width: 760, height: 1400 });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('tab', { name: 'App' }).click();
  await page.getByRole('switch', { name: 'Engine room' }).click();
  const settings = page.locator('app-settings-panel');
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toBeHidden();
  await page.getByRole('button', { name: /^Engine room: receiving/ }).click();
  // It shows the last minute.
  await page.waitForTimeout(62_000);
  const card = page.locator('app-engine-room-card');
  await take(mia, 'engine-room', { width: 1440, radius: 56 }, card);
});
