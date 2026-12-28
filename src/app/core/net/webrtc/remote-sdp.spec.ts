import { installRemoteSdpPatches } from './remote-sdp';

const audio = (id2: string) =>
  ['v=0', 'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'a=mid:1', `a=extmap:2 ${id2}`].join('\r\n') + '\r\n';
const OURS = 'http://www.webrtc.org/experiments/rtp-hdrext/abs-send-time';
const THEIRS = 'urn:ietf:params:rtp-hdrext:csrc-audio-level';

/** Local descriptions stay in the works until `finish` is called, like in a browser. */
class FakeConnection {
  localDescription: RTCSessionDescriptionInit | null = null;
  currentLocalDescription = null;
  currentRemoteDescription = null;
  readonly remote: RTCSessionDescriptionInit[] = [];
  finish: (error?: Error) => void = () => undefined;

  setLocalDescription(description?: RTCLocalSessionDescriptionInit): Promise<void> {
    return new Promise((resolve, reject) => {
      this.finish = (error) => {
        if (error) return reject(error);
        this.localDescription =
          description?.type === 'rollback' ? null : { type: 'offer', sdp: audio(OURS) };
        resolve();
      };
    });
  }

  async setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.remote.push(description);
  }
}

describe('installRemoteSdpPatches', () => {
  let pc: FakeConnection;

  beforeAll(() => {
    vi.stubGlobal('RTCPeerConnection', FakeConnection);
    installRemoteSdpPatches(() => 128);
  });
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => (pc = new FakeConnection()));

  const offer: RTCSessionDescriptionInit = { type: 'offer', sdp: audio(THEIRS) };

  it('waits for our own offer in the works before looking for collisions', async () => {
    const local = pc.setLocalDescription();
    const remote = pc.setRemoteDescription(offer);
    expect(pc.remote).toHaveLength(0);
    pc.finish();
    await Promise.all([local, remote]);
    expect(pc.remote).toHaveLength(1);
    expect(pc.remote[0].sdp).not.toContain(THEIRS);
  });

  it('still applies the remote offer when our own one fails', async () => {
    const local = pc.setLocalDescription();
    const remote = pc.setRemoteDescription(offer);
    pc.finish(new Error('no offer'));
    await expect(local).rejects.toThrow('no offer');
    await remote;
    expect(pc.remote[0].sdp).toContain(THEIRS);
  });

  it('applies a remote offer right away when nothing is in the works', async () => {
    const local = pc.setLocalDescription();
    pc.finish();
    await local;
    void pc.setRemoteDescription(offer);
    expect(pc.remote).toHaveLength(1);
    expect(pc.remote[0].sdp).not.toContain(THEIRS);
  });

  it('does not let a rollback hold up the remote offer', async () => {
    const local = pc.setLocalDescription();
    pc.finish();
    await local;
    void pc.setLocalDescription({ type: 'rollback' });
    void pc.setRemoteDescription(offer);
    expect(pc.remote).toHaveLength(1);
    expect(pc.remote[0].sdp).not.toContain(THEIRS);
  });

  it('does not hold up answers', () => {
    void pc.setLocalDescription();
    void pc.setRemoteDescription({ type: 'answer', sdp: audio(THEIRS) });
    expect(pc.remote).toHaveLength(1);
  });
});
