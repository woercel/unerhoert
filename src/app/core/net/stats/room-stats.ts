import { Injectable, signal } from '@angular/core';
import { PeerStats } from './peer-stats';
import { StatsPoller } from './stats-poller';
import { Traffic, addRound } from './traffic';

/** Measures the connections of the room, round by round. */
@Injectable({ providedIn: 'root' })
export class RoomStats {
  private readonly poller = new StatsPoller();
  /** What went through all connections together over the last minute. */
  readonly traffic = signal<Traffic>([]);

  /**
   * Measures one round and returns the stats per peer id. Reading them takes a moment: if
   * `stillHere` then says we have left, the round does not count.
   */
  async measure(
    connections: Record<string, RTCPeerConnection>,
    stillHere: () => boolean,
  ): Promise<ReadonlyMap<string, PeerStats>> {
    const stats = await this.poller.poll(connections);
    if (!stillHere()) return new Map();
    // Alone in the room nothing flows, which is worth showing; otherwise there was no round.
    if (stats.size || !Object.keys(connections).length) {
      const links = [...stats.values()].map(({ link }) => link);
      this.traffic.update((traffic) => addRound(traffic, links));
    }
    return stats;
  }

  reset(): void {
    this.traffic.set([]);
  }
}
