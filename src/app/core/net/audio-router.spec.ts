import { AudioRouter, RoutedPeer, Routing } from './audio-router';

const track = { id: 'mic' } as MediaStreamTrack;

/** A sender that needs a moment to swap its track, like in a browser. */
function fakeSender(current: MediaStreamTrack | null = track) {
  const sender = {
    track: current,
    replaceTrack: vi.fn(async (next: MediaStreamTrack | null) => {
      await Promise.resolve();
      sender.track = next;
    }),
  };
  return sender;
}

function fakePeer(senders: ReturnType<typeof fakeSender>[], patch: Partial<RoutedPeer> = {}) {
  const setGain = vi.fn();
  const connection = { getSenders: () => senders as unknown as RTCRtpSender[] };
  return { audible: true, volume: 100, playback: { setGain }, connection, setGain, ...patch };
}

describe('AudioRouter', () => {
  it('stops sending to peers in another channel and mutes them', async () => {
    const sender = fakeSender();
    const peer = fakePeer([sender], { audible: false });
    await new AudioRouter(() => ({ track, peers: [peer] })).route();
    expect(sender.track).toBeNull();
    expect(peer.setGain).toHaveBeenLastCalledWith(0);
  });

  it('sends again once they are back, at their own volume', async () => {
    const sender = fakeSender();
    const peer = fakePeer([sender], { volume: 60 });
    let audible = false;
    const router = new AudioRouter(() => ({ track, peers: [{ ...peer, audible }] }));
    await router.route();
    audible = true;
    await router.route();
    expect(sender.track).toBe(track);
    expect(peer.setGain).toHaveBeenLastCalledWith(0.6);
  });

  it('leaves senders alone that carry something else', async () => {
    const other = fakeSender({ id: 'other' } as MediaStreamTrack);
    await new AudioRouter(() => ({
      track,
      peers: [fakePeer([other], { audible: false })],
    })).route();
    expect(other.replaceTrack).not.toHaveBeenCalled();
  });

  it('sets the gain even before there is anything to send', async () => {
    const peer = fakePeer([fakeSender()], { volume: 150 });
    await new AudioRouter(() => ({ peers: [peer] })).route();
    expect(peer.setGain).toHaveBeenCalledWith(1.5);
  });

  it('ends up with the newest state when it changes during a round', async () => {
    const sender = fakeSender();
    const peer = fakePeer([sender]);
    let audible = false;
    const read = vi.fn((): Routing => ({ track, peers: [{ ...peer, audible }] }));
    const router = new AudioRouter(read);
    const first = router.route();
    audible = true;
    void router.route();
    void router.route();
    await first;
    await vi.waitFor(() => expect(sender.track).toBe(track));
    expect(read).toHaveBeenCalledTimes(2);
  });
});
