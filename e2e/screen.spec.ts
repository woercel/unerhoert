import { User, expect, test } from './fixtures';

/** What is shown is made up by the browser, so no real screen is recorded. */
async function share(user: User, { sound = false } = {}): Promise<void> {
  await user.button('Share screen').click();
  if (sound) await user.page.getByRole('switch', { name: 'Include sound' }).click();
  await user.button(/Choose a screen$/).click();
  await expect(user.page.getByText('You are sharing your screen')).toBeVisible();
}

const watch = (viewer: User, sharer: string) =>
  viewer.button(`Watch the screen of ${sharer}`).click();

const picture = (user: User) => user.page.locator('app-screen-video video');

/** Waits for a picture that moves on. */
async function expectPicture(user: User): Promise<void> {
  await expect(user.page.getByRole('status', { name: 'Loading the picture…' })).toBeHidden();
  const seconds = () => picture(user).evaluate((video: HTMLVideoElement) => video.currentTime);
  const before = await seconds();
  await expect.poll(seconds).toBeGreaterThan(before);
}

test('a shared screen is watched until one of them ends it', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await share(anna);
  await expect(anna.page.getByText('Nobody is watching')).toBeVisible();

  await watch(ben, 'Anna');
  await expectPicture(ben);
  await expect(anna.page.getByText('One person is watching')).toBeVisible();

  await ben.button('Stop watching').click();
  await expect(picture(ben)).toBeHidden();
  await expect(anna.page.getByText('Nobody is watching')).toBeVisible();

  await watch(ben, 'Anna');
  await expectPicture(ben);
  await anna.button('Stop sharing').click();
  await expect(anna.page.getByText('You are sharing your screen')).toBeHidden();
  await expect(picture(ben)).toBeHidden();
  await expect(ben.button('Watch the screen of Anna')).toBeHidden();
});

test('whoever comes later can watch as well', async ({ together, newUser }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await share(anna);
  await watch(ben, 'Anna');
  const clara = await newUser('Clara');
  await clara.joinRoom(anna.page.url());

  await watch(clara, 'Anna');
  await expectPicture(clara);
  await expectPicture(ben);
  await expect(anna.page.getByText('2 are watching')).toBeVisible();
});

test('changing the channel ends watching', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await anna.button('New channel').click();
  await share(anna);
  await watch(ben, 'Anna');
  await expectPicture(ben);

  await ben.channel('Channel 1').click();
  await expect(picture(ben)).toBeHidden();
  await expect(anna.page.getByText('Nobody is watching')).toBeVisible();

  // Coming back does not open it again unasked.
  await ben.channel('Lobby').click();
  await expect(ben.button('Watch the screen of Anna')).toHaveAttribute('aria-pressed', 'false');
  await expect(picture(ben)).toBeHidden();
});

test('the screen fills everything and comes back to the stage', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await share(anna);
  await watch(ben, 'Anna');
  const isFullscreen = () => ben.page.evaluate(() => document.fullscreenElement !== null);

  await ben.button('Full screen').click();
  await expectPicture(ben);
  await expect.poll(isFullscreen).toBe(true);
  // The own controls are still there.
  await ben.button(/^Mute \(/).click();
  await expect(anna.peer('Ben').getByText('mic_off')).toBeVisible();

  await ben.button('Exit full screen').click();
  await expect.poll(isFullscreen).toBe(false);
  await expect(ben.button('Full screen')).toBeVisible();
  await expectPicture(ben);
});

test('the sound of a screen can be turned off', async ({ together }) => {
  const [anna, ben] = await together('Anna', 'Ben');
  await share(anna, { sound: true });
  await watch(ben, 'Anna');

  const silence = ben.button('Mute the sound of the screen');
  await expect(silence).toHaveAttribute('aria-pressed', 'false');
  await silence.click();
  await expect(silence).toHaveAttribute('aria-pressed', 'true');
});

test('one can switch between two shared screens', async ({ together }) => {
  const [anna, ben, clara] = await together('Anna', 'Ben', 'Clara');
  await share(anna);
  await share(ben);
  await watch(clara, 'Anna');
  await expectPicture(clara);

  await clara.page
    .getByRole('group', { name: 'Shared screens' })
    .getByRole('button', { name: 'Ben' })
    .click();
  await expect(picture(clara)).toHaveAccessibleName('Screen of Ben');
  await expectPicture(clara);
  await expect(anna.page.getByText('Nobody is watching')).toBeVisible();
  await expect(ben.page.getByText('One person is watching')).toBeVisible();
});
