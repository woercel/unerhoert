export const LOBBY = 'lobby' as const;

/** The name someone gave a channel; an empty text means it goes by its number again. */
export type GivenName = {
  text: string;
  /** Counts up with every change, so that everyone can tell the latest one. */
  revision: number;
};

/** Older versions neither send nor know the name. */
export type Channel = { id: string; number: number; createdAt: number; name?: GivenName };

export type ChannelState = { channels: Channel[]; deleted: string[] };

export type ChannelMessage =
  /** Announces a channel, or a new name for one that is already known. */
  | { op: 'create'; channel: Channel }
  | { op: 'delete'; id: string }
  | { op: 'sync'; channels: Channel[]; deleted: string[] };

export const EMPTY_CHANNEL_STATE: ChannelState = { channels: [], deleted: [] };

export const CHANNEL_NAME_MAX_LENGTH = 32;
const MAX_ID_LENGTH = 40;

function sanitizeId(value: unknown): string | null {
  return typeof value === 'string' && value && value !== LOBBY
    ? value.slice(0, MAX_ID_LENGTH)
    : null;
}

const cleanName = (text: string) => text.trim().slice(0, CHANNEL_NAME_MAX_LENGTH).trim();

function sanitizeName(value: unknown): GivenName | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { text, revision } = value as Partial<GivenName>;
  if (typeof text !== 'string' || !Number.isSafeInteger(revision) || revision! < 1) {
    return undefined;
  }
  return { text: cleanName(text), revision: revision! };
}

function sanitizeChannel(value: unknown): Channel | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<Channel>;
  const id = sanitizeId(candidate.id);
  const number = Math.trunc(Number(candidate.number));
  if (!id || !(number >= 1 && number <= 999)) return null;
  const createdAt = Number(candidate.createdAt);
  const name = sanitizeName(candidate.name);
  return {
    id,
    number,
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    ...(name && { name }),
  };
}

const byCreation = (a: Channel, b: Channel) =>
  a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/**
 * Whether a name replaces the current one. Two people renaming at the same moment end up with the
 * same revision; the text then decides, so that everyone settles on the same name.
 */
function supersedes(next: GivenName | undefined, current: GivenName | undefined): boolean {
  if (!next || !current) return !!next;
  if (next.revision !== current.revision) return next.revision > current.revision;
  return next.text > current.text;
}

function addChannel(state: ChannelState, raw: unknown): ChannelState {
  const channel = sanitizeChannel(raw);
  if (!channel || state.deleted.includes(channel.id)) return state;
  const known = state.channels.find((c) => c.id === channel.id);
  if (known) {
    if (!supersedes(channel.name, known.name)) return state;
    const renamed = { ...known, name: channel.name };
    return { ...state, channels: state.channels.map((c) => (c === known ? renamed : c)) };
  }
  return { ...state, channels: [...state.channels, channel].sort(byCreation) };
}

function deleteChannel(state: ChannelState, raw: unknown): ChannelState {
  const id = sanitizeId(raw);
  if (!id || state.deleted.includes(id)) return state;
  return {
    channels: state.channels.filter((c) => c.id !== id),
    deleted: [...state.deleted, id],
  };
}

export function applyChannelMessage(state: ChannelState, message: unknown): ChannelState {
  if (!message || typeof message !== 'object') return state;
  const msg = message as Partial<Record<string, unknown>>;
  switch (msg['op']) {
    case 'create':
      return addChannel(state, msg['channel']);
    case 'delete':
      return deleteChannel(state, msg['id']);
    case 'sync': {
      const deleted = Array.isArray(msg['deleted']) ? msg['deleted'] : [];
      const channels = Array.isArray(msg['channels']) ? msg['channels'] : [];
      const afterDeletes = deleted.reduce<ChannelState>(deleteChannel, state);
      return channels.reduce<ChannelState>(addChannel, afterDeletes);
    }
    default:
      return state;
  }
}

export function newChannel(state: ChannelState, id: string, now: number): Channel {
  const highest = numbered(state).reduce((max, c) => Math.max(max, c.number), 0);
  return { id, number: highest + 1, createdAt: now };
}

/** The channel with a new name, or null if there is nothing to change. */
export function renamedChannel(state: ChannelState, id: string, text: string): Channel | null {
  const channel = state.channels.find((c) => c.id === id);
  const name = cleanName(text);
  if (!channel || name === (channel.name?.text ?? '')) return null;
  return { ...channel, name: { text: name, revision: (channel.name?.revision ?? 0) + 1 } };
}

/**
 * The channels with the numbers to show. Two peers creating a channel at the same moment both
 * pick the same number; the older channel keeps it and the newer one moves up to the next free
 * number. Only the requested numbers go into the result, so every peer arrives at the same
 * numbering whatever order the channels reached it in.
 */
export function numbered(state: ChannelState): Channel[] {
  const taken = new Set<number>();
  return state.channels.map((channel) => {
    let number = channel.number;
    while (taken.has(number)) number++;
    taken.add(number);
    return number === channel.number ? channel : { ...channel, number };
  });
}

export function snapshot(state: ChannelState): ChannelMessage {
  return { op: 'sync', channels: [...state.channels], deleted: [...state.deleted] };
}

export function resolveChannel(state: ChannelState, id: string | undefined): string {
  return id && state.channels.some((c) => c.id === id) ? id : LOBBY;
}
