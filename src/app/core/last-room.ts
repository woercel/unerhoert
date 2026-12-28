import type { Channel } from './channels/channel-state';
import { Invite, sameRoom } from './invite';
import { readStored, removeStored, writeStored } from './storage';

const KEY = 'lastRoom';

/** What a reload would otherwise lose: whether we were muted, and our channel (null: the lobby). */
export type Resume = { muted: boolean; channel: Channel | null };

type LastRoom = { invite: Invite } & Resume;

/**
 * Remembered while you are in a room, so a reload can bring you straight back. Kept for this tab
 * only: opening the link again later has to wait for a click before the microphone goes live.
 */
export function rememberRoom(invite: Invite, resume: Resume): void {
  writeStored(KEY, { invite, ...resume } satisfies LastRoom, 'tab');
}

/** Leaving on purpose means the next reload should stay at the entrance. */
export function forgetRoom(): void {
  removeStored(KEY, 'tab');
}

/** How to pick up again if the link points at the room this tab was in before the reload. */
export function lastRoom(link: Partial<Invite>): Resume | null {
  const last = readStored<Partial<LastRoom> | null>(KEY, null, 'tab');
  if (!last?.invite || !sameRoom(link, last.invite)) return null;
  return { muted: last.muted === true, channel: last.channel ?? null };
}
