/** One peer as the routing sees it: whether and how loud we hear each other. */
export type RoutedPeer = {
  readonly audible: boolean;
  /** In percent. */
  readonly volume: number;
  readonly playback?: { setGain(value: number): void };
  readonly connection?: Pick<RTCPeerConnection, 'getSenders'>;
};

export type Routing = { readonly track?: MediaStreamTrack; readonly peers: readonly RoutedPeer[] };

/**
 * Audio only flows within a channel: for peers elsewhere the sender's track is set to null,
 * which stops transmission without renegotiation. Received audio is gated as well.
 */
export class AudioRouter {
  /** Senders without a track right now, per connection. */
  private readonly parked = new WeakMap<object, Set<RTCRtpSender>>();
  private routing = false;
  private routeAgain = false;

  /** `read` tells how things should be; it is asked anew for every round. */
  constructor(private readonly read: () => Routing) {}

  /** Rounds never overlap: a call during a round leads to one more round after it. */
  async route(): Promise<void> {
    if (this.routing) {
      this.routeAgain = true;
      return;
    }
    this.routing = true;
    try {
      const { track, peers } = this.read();
      for (const peer of peers) await this.apply(peer, track);
    } finally {
      this.routing = false;
      if (this.routeAgain) {
        this.routeAgain = false;
        void this.route();
      }
    }
  }

  private async apply(peer: RoutedPeer, track: MediaStreamTrack | undefined): Promise<void> {
    const { audible, volume, playback, connection } = peer;
    playback?.setGain(audible ? volume / 100 : 0);
    if (!connection || !track) return;

    const parked = this.parked.get(connection) ?? new Set();
    this.parked.set(connection, parked);
    if (audible) {
      for (const sender of parked) await sender.replaceTrack(track).catch(() => undefined);
      parked.clear();
      return;
    }
    for (const sender of connection.getSenders()) {
      if (sender.track !== track) continue;
      await sender.replaceTrack(null).catch(() => undefined);
      parked.add(sender);
    }
  }
}
