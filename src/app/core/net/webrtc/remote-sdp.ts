import { dropExtmapCollisions } from './extmap';
import { tuneOpus } from './opus-sdp';

let installed = false;

/** Our own descriptions the browser is still working on, per connection. */
const applyingLocal = new WeakMap<RTCPeerConnection, Promise<unknown>>();

function knownSdps(pc: RTCPeerConnection): string[] {
  return [pc.localDescription, pc.currentLocalDescription, pc.currentRemoteDescription]
    .map((d) => d?.sdp ?? '')
    .filter(Boolean);
}

function patch(description: RTCSessionDescriptionInit, bitrate: number, known: readonly string[]) {
  const sdp = tuneOpus(description.sdp ?? '', bitrate);
  return {
    type: description.type,
    sdp: description.type === 'offer' ? dropExtmapCollisions(sdp, known) : sdp,
  };
}

/**
 * fmtp parameters describe what the author of an SDP wants to receive, so rewriting the
 * remote description makes our own Opus encoder send stereo at the requested bitrate.
 */
export function installRemoteSdpPatches(bitrate: () => number): void {
  if (installed || typeof RTCPeerConnection === 'undefined') return;
  installed = true;

  const setLocal = RTCPeerConnection.prototype.setLocalDescription as (
    this: RTCPeerConnection,
    description?: RTCLocalSessionDescriptionInit,
  ) => Promise<void>;
  RTCPeerConnection.prototype.setLocalDescription = function (
    this: RTCPeerConnection,
    description?: RTCLocalSessionDescriptionInit,
  ) {
    const applied = setLocal.call(this, description);
    // A rollback adds nothing to compare with, and a remote offer has to follow it immediately:
    // otherwise the browser may start a new offer of our own in between.
    if (description?.type !== 'rollback') {
      applyingLocal.set(this, applied);
      const done = () => {
        if (applyingLocal.get(this) === applied) applyingLocal.delete(this);
      };
      applied.then(done, done);
    }
    return applied;
  };

  const setRemote = RTCPeerConnection.prototype.setRemoteDescription as (
    this: RTCPeerConnection,
    description: RTCSessionDescriptionInit,
  ) => Promise<void>;
  RTCPeerConnection.prototype.setRemoteDescription = function (
    this: RTCPeerConnection,
    description: RTCSessionDescriptionInit,
  ) {
    if (!description?.sdp) return setRemote.call(this, description);
    const apply = () => setRemote.call(this, patch(description, bitrate(), knownSdps(this)));
    // When both sides offer at once, ours may not be readable yet although the browser already
    // holds its extension IDs against the remote offer. Wait for it, so collisions are found.
    const ours = description.type === 'offer' ? applyingLocal.get(this) : undefined;
    return ours ? ours.then(apply, apply) : apply();
  };
}
