import { ScreenSender } from './screen-sender';

class FakeTrack {
  constructor(
    readonly kind: string,
    readonly settings: MediaTrackSettings = {},
  ) {}
  getSettings = () => this.settings;
}

class FakeStream {
  constructor(readonly tracks: FakeTrack[]) {}
  getTracks = () => this.tracks;
  getVideoTracks = () => this.tracks.filter((track) => track.kind === 'video');
}

type Encoding = { scaleResolutionDownBy?: number; maxBitrate?: number; maxFramerate?: number };

function fakeTransceiver(track: FakeTrack) {
  const encodings: Encoding[] = [{}];
  const sender = {
    track: track as FakeTrack | null,
    replaceTrack: async (next: null) => void (sender.track = next),
    getParameters: () => ({ encodings: encodings.map((encoding) => ({ ...encoding })) }),
    setParameters: vi.fn(async (next: { encodings: Encoding[] }) => {
      encodings.splice(0, 1, ...next.encodings);
    }),
  };
  return { sender, encodings, stopped: false, stop: vi.fn() };
}

/** Connections that refuse to send a track twice, like browsers do. */
function fakeLink(ids: string[]) {
  const all = new Map(ids.map((id) => [id, [] as ReturnType<typeof fakeTransceiver>[]]));
  const connections = new Map(
    ids.map((id) => [
      id,
      {
        getTransceivers: () => all.get(id),
        getSenders: () => all.get(id)?.map(({ sender }) => sender),
      } as unknown as RTCPeerConnection,
    ]),
  );
  return {
    connections,
    streams: [] as MediaStream[],
    /** Kinds of what goes to someone right now. */
    sending: (id: string) => all.get(id)?.flatMap(({ sender }) => sender.track?.kind ?? []),
    transceivers: (id: string) => all.get(id) ?? [],
    connection: (id: string) => connections.get(id),
    async add(id: string, stream: MediaStream) {
      await Promise.resolve();
      this.streams.push(stream);
      for (const track of stream.getTracks() as unknown as FakeTrack[]) {
        if (all.get(id)?.some(({ sender }) => sender.track === track)) throw new Error('twice');
        all.get(id)?.push(fakeTransceiver(track));
      }
    },
  };
}

const capture = (settings: MediaTrackSettings = { width: 1920, height: 1080 }) =>
  new FakeStream([
    new FakeTrack('video', settings),
    new FakeTrack('audio'),
  ]) as unknown as MediaStream;

const watching = (...ids: string[]) => new Map(ids.map((id) => [id, 1]));

describe('ScreenSender', () => {
  beforeAll(() => vi.stubGlobal('MediaStream', FakeStream));
  afterAll(() => vi.unstubAllGlobals());

  it('sends to those who watch and nobody else', async () => {
    const link = fakeLink(['ann', 'bob']);
    const sender = new ScreenSender(link);
    const screen = capture();
    await sender.update(screen, watching('ann'));
    expect(link.sending('ann')).toEqual(['video', 'audio']);
    expect(link.sending('bob')).toEqual([]);
  });

  it('frees the place in the connection once someone stops watching', async () => {
    const link = fakeLink(['ann']);
    const sender = new ScreenSender(link);
    const screen = capture();
    await sender.update(screen, watching('ann'));
    await sender.update(screen, watching());
    expect(link.sending('ann')).toEqual([]);
    expect(link.transceivers('ann').every(({ stop }) => stop.mock.calls.length === 1)).toBe(true);
  });

  it('leaves the voice alone', async () => {
    const link = fakeLink(['ann']);
    const voice = fakeTransceiver(new FakeTrack('audio'));
    link.transceivers('ann').push(voice);
    const sender = new ScreenSender(link);
    await sender.update(capture(), watching('ann'));
    await sender.update(null, watching());
    expect(voice.sender.track).not.toBeNull();
    expect(voice.stop).not.toHaveBeenCalled();
  });

  it('ends up right when someone changes their mind quickly', async () => {
    const link = fakeLink(['ann']);
    const sender = new ScreenSender(link);
    const screen = capture();
    void sender.update(screen, watching('ann'));
    void sender.update(screen, watching());
    await sender.update(screen, watching('ann'));
    expect(link.sending('ann')).toEqual(['video', 'audio']);
    await sender.update(screen, watching());
    await sender.update(screen, watching('ann'));
    expect(link.sending('ann')).toEqual(['video', 'audio']);
    // Every time as a new stream, or the receiver takes it for the one that ended.
    expect(new Set(link.streams).size).toBe(link.streams.length);
  });

  it('sends anew when someone asks again, even if their stopping went unnoticed', async () => {
    const link = fakeLink(['ann']);
    const sender = new ScreenSender(link);
    const screen = capture();
    await sender.update(screen, new Map([['ann', 1]]));
    await sender.update(screen, new Map([['ann', 1]]));
    expect(link.streams).toHaveLength(1);
    await sender.update(screen, new Map([['ann', 2]]));
    expect(link.streams).toHaveLength(2);
    expect(link.sending('ann')).toEqual(['video', 'audio']);
  });

  it('replaces the picture when something else is shared', async () => {
    const link = fakeLink(['ann']);
    const sender = new ScreenSender(link);
    const [first, second] = [capture(), capture()];
    await sender.update(first, watching('ann'));
    await sender.update(second, watching('ann'));
    const tracks = link.transceivers('ann').flatMap(({ sender }) => sender.track ?? []);
    expect(tracks).toEqual(second.getTracks());
  });

  it('copes with someone who is gone', async () => {
    const link = fakeLink(['ann']);
    const sender = new ScreenSender(link);
    const screen = capture();
    await sender.update(screen, watching('ann'));
    link.connections.delete('ann');
    await sender.update(screen, watching('ann', 'bob'));
    await sender.update(null, watching());
    expect(link.transceivers('ann').some(({ stop }) => stop.mock.calls.length)).toBe(false);
  });

  it('follows the size of the shared window without changing its proportions', async () => {
    const link = fakeLink(['ann']);
    const sender = new ScreenSender(link);
    const settings = { width: 3440, height: 1440 };
    await sender.update(capture(settings), watching('ann'));
    await sender.fit(720);
    const [{ encodings, sender: rtp }] = link.transceivers('ann');
    expect(encodings[0]).toMatchObject({ scaleResolutionDownBy: 2, maxFramerate: 30 });

    const calls = rtp.setParameters.mock.calls.length;
    await sender.fit(720);
    expect(rtp.setParameters).toHaveBeenCalledTimes(calls);

    Object.assign(settings, { width: 800, height: 600 });
    await sender.fit(720);
    expect(encodings[0].scaleResolutionDownBy).toBe(1);
  });
});
