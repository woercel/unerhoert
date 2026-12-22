import type { Cue } from '../audio/cues';
import { ChannelState, resolveChannel } from './channel-state';

/** Who is in your channel, among peers whose channel is already known. */
export type ChannelPresence = {
  channel: string;
  members: ReadonlySet<string>;
  placed: ReadonlySet<string>;
};

/** Peers without a name have not told us their channel yet, so they are left out. */
export function presenceIn(
  own: string,
  state: ChannelState,
  peers: Iterable<{ id: string; name: string | null; channel: string }>,
): ChannelPresence {
  const members = new Set<string>();
  const placed = new Set<string>();
  for (const peer of peers) {
    if (peer.name === null) continue;
    placed.add(peer.id);
    if (resolveChannel(state, peer.channel) === own) members.add(peer.id);
  }
  return { channel: own, members, placed };
}

/**
 * Chime for moves between channels. Peers appearing or vanishing from the room entirely
 * are left out here, because the room join/leave chime already covers them.
 */
export function channelCue(previous: ChannelPresence | null, next: ChannelPresence): Cue | null {
  if (!previous) return null;
  if (previous.channel !== next.channel) return 'join';

  const entered = [...next.members].some(
    (id) => !previous.members.has(id) && previous.placed.has(id),
  );
  if (entered) return 'join';

  const left = [...previous.members].some((id) => !next.members.has(id) && next.placed.has(id));
  return left ? 'leave' : null;
}
