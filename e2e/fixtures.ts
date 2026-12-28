import { BrowserContext, Locator, Page, test as base, expect } from '@playwright/test';
import { Relay } from './relay';

export { expect };

/** Someone with a browser of their own. */
export class User {
  constructor(
    readonly name: string,
    readonly page: Page,
  ) {}

  /** Opens a new room. Returns the link to it. */
  async openRoom(): Promise<string> {
    await this.page.goto('/');
    await this.enter('Open room');
    return this.page.url();
  }

  async joinRoom(link: string): Promise<void> {
    await this.page.goto(link);
    await this.enter('Join');
  }

  button(name: string | RegExp): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }

  channel(name: string): Locator {
    const title = this.page.locator('.head').getByText(name, { exact: true });
    return this.page.locator('app-channel-card').filter({ has: title });
  }

  /** The row of someone else, in any channel. */
  peer(name: string): Locator {
    return this.page.locator('app-peer-row').filter({ hasText: name });
  }

  /** The short message at the bottom. */
  get notice(): Locator {
    return this.page.locator('mat-snack-bar-container');
  }

  get question(): Locator {
    return this.page.getByRole('dialog');
  }

  async expectIn(channel: string, ...names: string[]): Promise<void> {
    await expect(this.channel(channel).locator('app-user-row .name')).toContainText(names);
  }

  private async enter(button: string): Promise<void> {
    await this.page.getByLabel('Your name').fill(this.name);
    await this.button(button).click();
    await expect(this.button('Leave')).toBeVisible();
  }
}

type Options = {
  /** One of the relays passes everything on this much later than the others. */
  slowRelayMs: number;
};

type Fixtures = {
  /** Brings in another user. The users of a test can find each other, but nobody else. */
  newUser: (name: string) => Promise<User>;
  /** Brings users into one room and waits until everyone sees everyone. */
  together: <Names extends string[]>(...names: Names) => Promise<{ [I in keyof Names]: User }>;
};

export const test = base.extend<Options & Fixtures>({
  slowRelayMs: [0, { option: true }],

  newUser: async ({ browser, slowRelayMs }, use) => {
    const relays = new Map<string, Relay>();
    const contexts: BrowserContext[] = [];
    await use(async (name) => {
      const context = await browser.newContext();
      contexts.push(context);
      await context.routeWebSocket(isElsewhere, (socket) => {
        // Trystero uses several relays at once and expects each to answer for itself.
        const relay = relays.get(socket.url()) ?? new Relay(relays.size ? 0 : slowRelayMs);
        relays.set(socket.url(), relay);
        relay.connect(socket);
      });
      return new User(name, await context.newPage());
    });
    await Promise.all(contexts.map((context) => context.close()));
  },

  together: async ({ newUser }, use) => {
    await use(async (...names) => {
      const users = await Promise.all(names.map(newUser));
      const [host, ...guests] = users;
      const link = await host.openRoom();
      await Promise.all(guests.map((guest) => guest.joinRoom(link)));
      for (const user of users) {
        for (const { name } of users) {
          if (name !== user.name) await expect(user.button(name)).toBeVisible();
        }
      }
      return users as { [I in keyof typeof names]: User };
    });
  },
});

/** The development server has a socket of its own. */
function isElsewhere(url: URL): boolean {
  return url.hostname !== 'localhost';
}
