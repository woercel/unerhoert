const oneWay = new WeakSet<MediaStreamTrack>();
let installed = false;

/** Gives these tracks a place of their own in every connection; see installOneWayPatch. */
export function markOneWay(tracks: readonly MediaStreamTrack[]): void {
  tracks.forEach((track) => oneWay.add(track));
}

/**
 * Trystero sends with addTrack, which likes to reuse the place where something of the same kind
 * already arrives. Two people watching each other's screens would then share one place, and
 * ending one transmission would end the other as well. Marked tracks never share.
 */
export function installOneWayPatch(): void {
  if (installed || typeof RTCPeerConnection === 'undefined') return;
  installed = true;
  const addTrack = RTCPeerConnection.prototype.addTrack;
  RTCPeerConnection.prototype.addTrack = function (
    this: RTCPeerConnection,
    track: MediaStreamTrack,
    ...streams: MediaStream[]
  ) {
    if (!oneWay.has(track)) return addTrack.call(this, track, ...streams);
    return this.addTransceiver(track, { direction: 'sendonly', streams }).sender;
  };
}
