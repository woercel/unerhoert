import { PeerStats, StatsSample, readPeerStats } from './peer-stats';

/** Reads the connection stats of all peers and keeps what is needed to compute rates from them. */
export class StatsPoller {
  private readonly samples = new WeakMap<RTCPeerConnection, StatsSample>();
  private polling = false;

  /**
   * The stats per peer id. Empty while the previous round is still running: a slow round would
   * otherwise overlap the next one and write older samples over newer.
   */
  async poll(connections: Record<string, RTCPeerConnection>): Promise<Map<string, PeerStats>> {
    const result = new Map<string, PeerStats>();
    if (this.polling) return result;
    this.polling = true;
    try {
      await Promise.all(
        Object.entries(connections).map(async ([peerId, connection]) => {
          try {
            const report = await connection.getStats();
            const previous = this.samples.get(connection);
            const { stats, sample } = readPeerStats(report, previous, performance.now());
            this.samples.set(connection, sample);
            result.set(peerId, stats);
          } catch {
            // Connection closed between listing and reading stats.
          }
        }),
      );
    } finally {
      this.polling = false;
    }
    return result;
  }
}
