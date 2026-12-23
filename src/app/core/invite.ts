export type Rendezvous = 'nostr' | 'torrent' | 'mqtt';

export const RENDEZVOUS: readonly Rendezvous[] = ['nostr', 'torrent', 'mqtt'];

export const DEFAULT_RENDEZVOUS: Rendezvous = 'nostr';

export type Invite = { room: string; password: string; via: Rendezvous };

export type ParsedInvite = Partial<Invite> & { testTone: boolean };

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Bytes from here up would make the first characters a little more likely than the rest. */
const UNBIASED_LIMIT = 256 - (256 % ALPHABET.length);

export function randomId(length: number): string {
  let id = '';
  while (id.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      if (byte < UNBIASED_LIMIT && id.length < length) id += ALPHABET[byte % ALPHABET.length];
    }
  }
  return id;
}

function toBase64Url(text: string): string {
  const binary = Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): string {
  const binary = atob(token.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

function readToken(token: string): Partial<Invite> {
  try {
    const [room, password, via] = JSON.parse(fromBase64Url(token)) as unknown[];
    return {
      room: typeof room === 'string' && room ? room : undefined,
      // Empty means a room without a password, which is not the same as a link without one.
      password: typeof password === 'string' ? password : undefined,
      via: typeof via === 'number' ? RENDEZVOUS[via] : undefined,
    };
  } catch {
    return {};
  }
}

/** Links shared before the token format spelled out room and password as `r`, `p` and `v`. */
function readLegacy(params: URLSearchParams): Partial<Invite> {
  const via = params.get('v');
  return {
    room: params.get('r') || undefined,
    password: params.get('p') ?? undefined,
    via: RENDEZVOUS.includes(via as Rendezvous) ? (via as Rendezvous) : undefined,
  };
}

export function parseInvite(hash: string): ParsedInvite {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const token = [...params.keys()].find((key) => key !== 'tone');
  const invite = params.has('r') ? readLegacy(params) : token ? readToken(token) : {};
  return {
    room: invite.room,
    password: invite.password,
    via: invite.via,
    testTone: params.has('tone'),
  };
}

/** Whether a link points at this room; what the link leaves out counts as the default. */
export function sameRoom(link: Partial<Invite>, invite: Invite): boolean {
  return (
    link.room === invite.room &&
    (link.password ?? '') === invite.password &&
    (link.via ?? DEFAULT_RENDEZVOUS) === invite.via
  );
}

export function inviteHash(invite: Invite): string {
  return toBase64Url(
    JSON.stringify([invite.room, invite.password, RENDEZVOUS.indexOf(invite.via)]),
  );
}

/**
 * Invites go out as unerhoert.app, which forwards to unerhört.app. Some messengers distrust domains
 * with an umlaut: Signal shows neither a preview nor a link for them.
 */
export function inviteLink(invite: Invite, page: { origin: string; pathname: string }): string {
  const origin = page.origin.replace('//xn--unerhrt-e1a.app', '//unerhoert.app');
  return `${origin}${page.pathname}#${inviteHash(invite)}`;
}
