import { StatsPoller } from './stats-poller';

const connection = (getStats: () => Promise<unknown>) =>
  ({ getStats }) as unknown as RTCPeerConnection;

const report = (bytesReceived: number) =>
  new Map([['in', { type: 'inbound-rtp', kind: 'audio', bytesReceived }]]);

describe('StatsPoller', () => {
  it('computes rates from the round before', async () => {
    vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(1000);
    let bytes = 0;
    const peer = connection(async () => report((bytes += 16_000)));
    const poller = new StatsPoller();
    expect((await poller.poll({ a: peer })).get('a')?.inKbps).toBeNull();
    expect((await poller.poll({ a: peer })).get('a')?.inKbps).toBe(128);
    vi.restoreAllMocks();
  });

  it('leaves out a connection that is already closed', async () => {
    const closed = connection(() => Promise.reject(new Error('closed')));
    const open = connection(async () => report(1));
    expect([...(await new StatsPoller().poll({ closed, open })).keys()]).toEqual(['open']);
  });

  it('does not start a round while another one is running', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const getStats = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    const poller = new StatsPoller();
    const first = poller.poll({ a: connection(getStats) });
    expect((await poller.poll({ a: connection(getStats) })).size).toBe(0);
    finish(report(1));
    expect((await first).size).toBe(1);
    expect(getStats).toHaveBeenCalledTimes(1);
  });
});
