import { describe, log } from '../diagnostics/log';

/**
 * Nostr relays only pass on events dated at or after a subscription's `since`, and Trystero sets
 * that to the joiner's own clock. A peer whose clock is behind then cannot reach anyone who
 * joins after them, though everyone else can. Dating the subscription back absorbs that skew.
 * Trystero's signalling uses ephemeral event kinds, which relays keep for a few minutes at most,
 * so the earlier start only brings back recent announcements, and Trystero ignores those of
 * peers it is already connected to.
 */
export const SINCE_SLACK_S = 300;

export function backdateSince(message: string): string {
  if (!message.startsWith('["REQ"')) return message;
  try {
    const parsed: unknown = JSON.parse(message);
    if (!Array.isArray(parsed) || parsed[0] !== 'REQ') return message;
    const filters = parsed.slice(2).map((filter: unknown) => {
      const since = (filter as { since?: unknown } | null)?.since;
      return typeof since === 'number'
        ? { ...(filter as object), since: since - SINCE_SLACK_S }
        : filter;
    });
    return JSON.stringify([parsed[0], parsed[1], ...filters]);
  } catch {
    return message;
  }
}

type Signal = { peerId?: unknown; offer?: unknown; offerId?: unknown };

/** What is in an event of a Nostr relay, null for any other message. */
function readSignal(data: unknown): Signal | null {
  if (typeof data !== 'string' || !data.startsWith('["EVENT"')) return null;
  try {
    const [, , event] = JSON.parse(data) as [string, string, { content: string }];
    return JSON.parse(event.content) as Signal;
  } catch {
    return null;
  }
}

/** The offers of each peer to connect with us, since we were last connected. */
const offers = new Map<string, Set<string>>();
const spentOffers = new Set<string>();
let left = false;

/**
 * The connection to a peer is over, and with it their offers so far. A slow relay may still bring
 * one, and others repeat it when we subscribe again. Trystero would answer it and then, waiting in
 * vain for that connection, ignore the peer for up to a minute.
 */
export function expireOffers(peerId: string): void {
  offers.get(peerId)?.forEach((offer) => spentOffers.add(offer));
  offers.delete(peerId);
}

/**
 * From here on nobody can connect to us over Nostr. Trystero stays in the room for a moment while we
 * leave, and would offer a new connection to those it just left.
 */
export function leaveSignalling(): void {
  left = true;
  [...offers.keys()].forEach(expireOffers);
}

export function enterSignalling(): void {
  left = false;
}

/** A relay that never says it is done must not keep us from connecting. */
const REPLAY_MAX_MS = 5000;

/**
 * Whether a relay is still going through what it has stored: it does so on a subscription and then
 * sends `EOSE`. An offer among that may have expired while we were away. If it has not, the peer
 * makes it again as soon as we announce ourselves.
 */
class Replay {
  private subscribedAt: number | null = null;

  noteSent(data: unknown): void {
    if (typeof data === 'string' && data.startsWith('["REQ"')) this.subscribedAt = Date.now();
  }

  noteReceived(data: unknown): void {
    if (typeof data === 'string' && data.startsWith('["EOSE"')) this.subscribedAt = null;
  }

  running(): boolean {
    return this.subscribedAt !== null && Date.now() - this.subscribedAt < REPLAY_MAX_MS;
  }
}

/** Whether Trystero should not see a message of a relay. */
function isUnwanted(data: unknown, replay: Replay): boolean {
  const signal = readSignal(data);
  if (!signal) return false;
  if (left) return true;
  const { peerId, offer, offerId } = signal;
  if (!offer || typeof peerId !== 'string' || typeof offerId !== 'string') return false;
  if (spentOffers.has(offerId) || replay.running()) return true;
  offers.set(peerId, (offers.get(peerId) ?? new Set()).add(offerId));
  return false;
}

export type RelayStatus = {
  readonly host: string;
  readonly state: 'connecting' | 'open' | 'closing' | 'closed';
  readonly received: number;
  readonly sent: number;
};

const STATES = ['connecting', 'open', 'closing', 'closed'] as const;
const sockets = new Set<WebSocket>();
const replays = new WeakMap<WebSocket, Replay>();
const counts = new WeakMap<WebSocket, { received: number; sent: number }>();
let installed = false;

const hostOf = (socket: WebSocket) => {
  try {
    return new URL(socket.url).host;
  } catch {
    return socket.url;
  }
};

/** The relay sockets of this page, with messages counted since the last reset. */
export function takeRelayStatus(reset = true): RelayStatus[] {
  const status = [...sockets].map((socket) => {
    const count = { ...(counts.get(socket) ?? { received: 0, sent: 0 }) };
    if (reset) counts.set(socket, { received: 0, sent: 0 });
    return { host: hostOf(socket), state: STATES[socket.readyState] ?? 'closed', ...count };
  });
  sockets.forEach((socket) => socket.readyState === WebSocket.CLOSED && sockets.delete(socket));
  return status;
}

export function formatRelayStatus(status: readonly RelayStatus[]): string {
  if (!status.length) return 'none';
  return status.map((s) => `${s.host} ${s.state} rx=${s.received} tx=${s.sent}`).join(', ');
}

/**
 * Wraps WebSocket for every signalling relay Trystero opens: subscriptions are dated back (see
 * SINCE_SLACK_S), what would connect us to someone who is gone is held back, and opening, closing and
 * failing relays are logged.
 */
export function installRelaySocketPatches(): void {
  if (installed || typeof WebSocket === 'undefined') return;
  installed = true;

  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (this: WebSocket, data) {
    const count = counts.get(this);
    if (count && left && typeof data === 'string' && data.startsWith('["EVENT"')) return;
    if (count) count.sent++;
    replays.get(this)?.noteSent(data);
    return send.call(this, typeof data === 'string' ? backdateSince(data) : data);
  };

  const Native = WebSocket;
  class LoggedWebSocket extends Native {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      // Angular's dev server keeps its own socket; only relays matter here.
      if (/^wss?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(this.url)) return;
      const host = hostOf(this);
      sockets.add(this);
      counts.set(this, { received: 0, sent: 0 });
      log('relay', `${host} connecting`);
      this.addEventListener('open', () => log('relay', `${host} open`));
      const replay = new Replay();
      replays.set(this, replay);
      this.addEventListener('message', (event) => {
        const count = counts.get(this);
        if (count) count.received++;
        // Trystero listens after us.
        replay.noteReceived(event.data);
        if (isUnwanted(event.data, replay)) event.stopImmediatePropagation();
      });
      this.addEventListener('error', () => log('relay', `${host} error`));
      this.addEventListener('close', (event) =>
        log(
          'relay',
          `${host} closed (code ${event.code}${event.reason ? `, ${describe(event.reason)}` : ''})`,
        ),
      );
    }
  }
  globalThis.WebSocket = LoggedWebSocket;
}
