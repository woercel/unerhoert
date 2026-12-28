import { installOneWayPatch, markOneWay } from './one-way';

describe('installOneWayPatch', () => {
  it('gives marked tracks a place of their own and leaves the others alone', () => {
    const usual = vi.fn(() => 'reused');
    const own = vi.fn(() => ({ sender: 'own' }));
    class FakeConnection {
      addTransceiver = own;
    }
    Object.assign(FakeConnection.prototype, { addTrack: usual });
    vi.stubGlobal('RTCPeerConnection', FakeConnection);
    installOneWayPatch();
    vi.unstubAllGlobals();

    const connection = new FakeConnection() as unknown as RTCPeerConnection;
    const [voice, screen] = [{}, {}] as MediaStreamTrack[];
    const stream = {} as MediaStream;
    markOneWay([screen]);
    expect(connection.addTrack(voice, stream)).toBe('reused');
    expect(own).not.toHaveBeenCalled();
    expect(connection.addTrack(screen, stream)).toBe('own');
    expect(own).toHaveBeenCalledWith(screen, { direction: 'sendonly', streams: [stream] });
    expect(usual).toHaveBeenCalledTimes(1);
  });
});
