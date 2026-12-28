import type { Room } from '@trystero-p2p/nostr';
import { Channel, ChannelMessage, LOBBY } from '../channels/channel-state';
import { cleanText } from '../chat/chat-log';
import { NAME_MAX_LENGTH, RosterEntry } from './roster';

/** What everyone tells the others about themselves. */
export type PeerInfo = {
  name: string;
  /** The name is only a stand-in, because they entered none. Older versions do not say so. */
  anonymous?: boolean;
  muted: boolean;
  channel: string;
  channelNumber: number | null;
  channelCreatedAt: number | null;
  /** They show their screen to whoever asks. Older versions neither send nor know this. */
  sharing?: boolean;
};

/** Asks someone who shares their screen to send it to us, or to stop. */
type WatchRequest = { on: boolean };

/** Something written to the people in one channel. */
type TextMessage = { channel: string; text: string };

/** Asks someone to change to a channel. It comes along in case they have not heard of it yet. */
type MoveRequest = { to: string; channel: Channel | null };

type Handlers = {
  info(peerId: string, info: PeerInfo): void;
  channel(message: ChannelMessage): void;
  roster(peerId: string, roster: RosterEntry[]): void;
  bye(peerId: string): void;
  setup(peerId: string): void;
  kick(peerId: string): void;
  watch(peerId: string, on: boolean): void;
  text(peerId: string, message: TextMessage): void;
  move(peerId: string, request: MoveRequest): void;
};

export type RoomMessages = ReturnType<typeof openMessages>;

/**
 * The messages peers exchange. Their names and contents are shared with everyone in the room,
 * whatever version they run: changing one cuts off older versions.
 */
export function openMessages(room: Room, on: Handlers) {
  const info = room.makeAction<PeerInfo>('info');
  info.onMessage = (message, { peerId }) => on.info(peerId, message);
  const channel = room.makeAction<ChannelMessage>('chan');
  channel.onMessage = (message) => on.channel(message);
  const roster = room.makeAction<RosterEntry[]>('roster');
  roster.onMessage = (message, { peerId }) => on.roster(peerId, message);
  const bye = room.makeAction<string>('bye');
  bye.onMessage = (_, { peerId }) => on.bye(peerId);
  const setup = room.makeAction<string>('setup');
  setup.onMessage = (_, { peerId }) => on.setup(peerId);
  const kick = room.makeAction<string>('kick');
  kick.onMessage = (_, { peerId }) => on.kick(peerId);
  const watch = room.makeAction<WatchRequest>('watch');
  watch.onMessage = (message, { peerId }) => on.watch(peerId, message?.on === true);
  const text = room.makeAction<TextMessage>('text');
  text.onMessage = (raw, { peerId }) => {
    const message = readText(raw);
    if (message) on.text(peerId, message);
  };
  const move = room.makeAction<MoveRequest>('move');
  move.onMessage = (raw, { peerId }) => {
    const request = readMove(raw);
    if (request) on.move(peerId, request);
  };
  return { info, channel, roster, bye, setup, kick, watch, text, move };
}

export type ReceivedInfo = {
  name: string | null;
  anonymous: boolean;
  muted: boolean;
  channel: string;
  sharing: boolean;
  /** Announces the channel they are in, in case we have not heard of it yet. */
  created: ChannelMessage | null;
};

/** Checks a received info and cuts it to size; it is untrusted. */
export function readInfo(raw: unknown): ReceivedInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const info = raw as Partial<PeerInfo>;
  const { channelNumber: number, channelCreatedAt: createdAt } = info;
  const channel = typeof info.channel === 'string' ? info.channel : LOBBY;
  return {
    name: String(info.name ?? '').slice(0, NAME_MAX_LENGTH) || null,
    anonymous: Boolean(info.anonymous),
    muted: Boolean(info.muted),
    channel,
    sharing: info.sharing === true,
    created:
      typeof number === 'number' && typeof createdAt === 'number'
        ? { op: 'create', channel: { id: channel, number, createdAt } }
        : null,
  };
}

/** Checks a received text and cuts it to size; it is untrusted. */
export function readText(raw: unknown): TextMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const { channel, text } = raw as Partial<TextMessage>;
  if (typeof channel !== 'string' || typeof text !== 'string') return null;
  const clean = cleanText(text);
  return clean ? { channel, text: clean } : null;
}

/** Checks a received move; it is untrusted. The channel is checked when it is applied. */
export function readMove(raw: unknown): MoveRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const { to, channel } = raw as Partial<MoveRequest>;
  return typeof to === 'string' && to ? { to, channel: channel ?? null } : null;
}
