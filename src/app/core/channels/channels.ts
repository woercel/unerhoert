import { Injectable, computed, signal } from '@angular/core';
import {
  Channel,
  ChannelMessage,
  ChannelState,
  EMPTY_CHANNEL_STATE,
  LOBBY,
  applyChannelMessage,
  resolveChannel,
} from './channel-state';

/**
 * The channels of the room and which one we are in. Only knows what it is told: whatever the
 * others should hear about goes through the room.
 */
@Injectable({ providedIn: 'root' })
export class Channels {
  readonly state = signal<ChannelState>(EMPTY_CHANNEL_STATE);
  private readonly selected = signal<string>(LOBBY);
  /** The id of the channel we are in. Once that is deleted, we are in the lobby. */
  readonly current = computed(() => this.resolve(this.selected()));
  /** The channel we are in, null in the lobby. */
  readonly currentChannel = computed<Channel | null>(
    () => this.state().channels.find(({ id }) => id === this.current()) ?? null,
  );

  /** Where someone in this channel really is: people of a deleted channel are in the lobby. */
  resolve(id: string): string {
    return resolveChannel(this.state(), id);
  }

  isCurrent(id: string): boolean {
    return this.resolve(id) === this.current();
  }

  enter(id: string): void {
    this.selected.set(id);
  }

  /** Takes over a change, ours or one the others told us about. */
  apply(message: ChannelMessage): void {
    this.state.update((state) => applyChannelMessage(state, message));
  }

  reset(): void {
    this.state.set(EMPTY_CHANNEL_STATE);
    this.selected.set(LOBBY);
  }
}
