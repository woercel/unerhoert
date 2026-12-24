import { log } from '../diagnostics/log';
import { SCREEN_FPS, ScreenHeight, downscaleFactor, screenBitrate } from './screen-size';

/** How the sender reaches the others. */
export type ScreenLink = {
  connection(peerId: string): RTCPeerConnection | undefined;
  /** Adds the stream to the connection and announces it as a screen. */
  add(peerId: string, stream: MediaStream): Promise<unknown>;
};

/**
 * Who watches, each with the number of their request. Someone who stops watching and asks again
 * gets a new number and with it a new stream: they have already let go of the one before.
 */
export type Viewers = ReadonlyMap<string, number>;

type Sent = {
  readonly capture: MediaStream;
  readonly connection: RTCPeerConnection;
  readonly request: number | undefined;
};

/**
 * Sends the captured screen to exactly those who watch. Each of them gets their own copy, so
 * nobody else costs upload.
 */
export class ScreenSender {
  private capture: MediaStream | null = null;
  private viewers: Viewers = new Map();
  private limit: ScreenHeight = 1080;
  private readonly sent = new Map<string, Sent>();
  /** Starting and stopping for one viewer must not overlap; what comes later waits here. */
  private readonly queues = new Map<string, Promise<void>>();

  constructor(private readonly link: ScreenLink) {}

  /** Says how things should be; resolves once they are. */
  async update(capture: MediaStream | null, viewers: Viewers): Promise<void> {
    this.capture = capture;
    this.viewers = viewers;
    const ids = new Set([...this.sent.keys(), ...viewers.keys()]);
    await Promise.all([...ids].map((id) => this.queue(id)));
  }

  /** Fits what is sent to the current size of the capture; a shared window can be resized. */
  async fit(limit: ScreenHeight): Promise<void> {
    this.limit = limit;
    await Promise.all([...this.sent.values()].map((sent) => this.tune(sent)));
  }

  private queue(peerId: string): Promise<void> {
    const next = (this.queues.get(peerId) ?? Promise.resolve())
      .then(() => this.settle(peerId))
      .catch((error) => log('screen', `sending failed: ${String(error)}`))
      .finally(() => {
        if (this.queues.get(peerId) === next) this.queues.delete(peerId);
      });
    this.queues.set(peerId, next);
    return next;
  }

  private async settle(peerId: string): Promise<void> {
    const request = this.viewers.get(peerId);
    const wanted = request === undefined ? null : this.capture;
    const connection = this.link.connection(peerId);
    const sent = this.sent.get(peerId);
    const current =
      sent?.capture === wanted && sent?.connection === connection && sent?.request === request;
    if (sent && !current) {
      this.sent.delete(peerId);
      // With the connection gone there is nothing left to stop.
      if (sent.connection === connection) await stopSending(sent);
    }
    if (!wanted || !connection || this.sent.has(peerId)) return;
    const next = { capture: wanted, connection, request };
    this.sent.set(peerId, next);
    try {
      // A stream of its own each time: Trystero could mistake a known one for the previous share.
      await this.link.add(peerId, new MediaStream(wanted.getTracks()));
      await this.tune(next);
    } catch (error) {
      this.sent.delete(peerId);
      throw error;
    }
  }

  private async tune({ capture, connection }: Sent): Promise<void> {
    const track = capture.getVideoTracks()[0];
    const sender = connection.getSenders().find((candidate) => candidate.track === track);
    if (!track || !sender) return;
    const size = track.getSettings();
    const wanted = {
      scaleResolutionDownBy: downscaleFactor(size, this.limit),
      maxBitrate: screenBitrate(size, this.limit),
      maxFramerate: SCREEN_FPS,
    };
    const parameters = sender.getParameters();
    const encoding = parameters.encodings?.[0];
    if (!encoding) return;
    const unchanged =
      encoding.scaleResolutionDownBy === wanted.scaleResolutionDownBy &&
      encoding.maxBitrate === wanted.maxBitrate &&
      encoding.maxFramerate === wanted.maxFramerate;
    if (unchanged) return;
    Object.assign(encoding, wanted);
    // The next round tries again, for example when negotiation got in between.
    await sender.setParameters(parameters).catch(() => undefined);
  }
}

/**
 * Ends the transmission and gives its place in the connection free. Just removing the tracks
 * would leave an empty section behind each time someone stops watching.
 */
async function stopSending({ capture, connection }: Sent): Promise<void> {
  const tracks = capture.getTracks();
  for (const transceiver of connection.getTransceivers()) {
    const { sender } = transceiver;
    if (!sender.track || !tracks.includes(sender.track)) continue;
    // Without this the old place would still be found for the track once it is sent again.
    await sender.replaceTrack(null).catch(() => undefined);
    transceiver.stop();
  }
}
