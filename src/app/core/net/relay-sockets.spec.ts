import {
  SINCE_SLACK_S,
  backdateSince,
  enterSignalling,
  expireOffers,
  installRelaySocketPatches,
  leaveSignalling,
} from './relay-sockets';

const event = (content: object) =>
  JSON.stringify(['EVENT', 'sub1', { content: JSON.stringify(content) }]);
const offer = (peerId: string, offerId: string) => event({ peerId, offer: 'sdp', offerId });
const ANNOUNCEMENT = event({ peerId: 'a' });

describe('backdateSince', () => {
  it('dates every filter of a subscription back', () => {
    const req = JSON.stringify([
      'REQ',
      'sub1',
      { kinds: [20001], since: 1000, '#x': ['a'] },
      { since: 50 },
    ]);
    const [, id, first, second] = JSON.parse(backdateSince(req));
    expect(id).toBe('sub1');
    expect(first).toEqual({ kinds: [20001], since: 1000 - SINCE_SLACK_S, '#x': ['a'] });
    expect(second.since).toBe(50 - SINCE_SLACK_S);
  });

  it('leaves everything else alone', () => {
    const event = JSON.stringify(['EVENT', { created_at: 1000, content: 'x' }]);
    expect(backdateSince(event)).toBe(event);
    expect(backdateSince('["REQ", broken')).toBe('["REQ", broken');
    const noSince = JSON.stringify(['REQ', 's', { kinds: [1] }]);
    expect(JSON.parse(backdateSince(noSince))).toEqual(['REQ', 's', { kinds: [1] }]);
  });
});

describe('relay sockets', () => {
  const sent: string[] = [];

  class FakeSocket extends EventTarget {
    readonly readyState = 1;
    constructor(readonly url: string) {
      super();
    }
    send(data: string): void {
      sent.push(data);
    }
  }

  function open() {
    const socket = new WebSocket('wss://relay.example/');
    const received: string[] = [];
    socket.addEventListener('message', ({ data }) => received.push(data));
    const receive = (data: string) => socket.dispatchEvent(new MessageEvent('message', { data }));
    return { socket, received, receive };
  }

  beforeAll(() => {
    vi.stubGlobal('WebSocket', FakeSocket);
    installRelaySocketPatches();
  });
  beforeEach(() => (sent.length = 0));
  afterEach(() => {
    enterSignalling();
    vi.useRealTimers();
  });
  afterAll(() => vi.unstubAllGlobals());

  it('do not bring back an offer from before a peer left', () => {
    const fast = open();
    const slow = open();
    fast.receive(offer('a', 'a1'));
    fast.receive(offer('b', 'b1'));
    // The same offer over another relay, or once more because no answer came.
    slow.receive(offer('b', 'b1'));
    expect(slow.received).toEqual([offer('b', 'b1')]);
    expireOffers('a');
    [offer('a', 'a1'), offer('a', 'a2'), offer('b', 'b1'), ANNOUNCEMENT].forEach(slow.receive);
    expect(slow.received.slice(1)).toEqual([offer('a', 'a2'), offer('b', 'b1'), ANNOUNCEMENT]);
  });

  it('hold back stored offers, but only until the relay is done with them', () => {
    vi.useFakeTimers();
    const { socket, received, receive } = open();
    const req = JSON.stringify(['REQ', 'sub1', {}]);
    const eose = JSON.stringify(['EOSE', 'sub1']);
    socket.send(req);
    [offer('c', 'c1'), ANNOUNCEMENT, eose, offer('c', 'c1')].forEach(receive);
    expect(received).toEqual([ANNOUNCEMENT, eose, offer('c', 'c1')]);
    socket.send(req);
    vi.advanceTimersByTime(5000);
    receive(offer('c', 'c2'));
    expect(received).toContain(offer('c', 'c2'));
  });

  it('connect us to nobody while we leave, but still unsubscribe', () => {
    const { socket, received, receive } = open();
    const close = JSON.stringify(['CLOSE', 'sub1']);
    receive(offer('a', 'a3'));
    leaveSignalling();
    socket.send(ANNOUNCEMENT);
    socket.send(close);
    receive(ANNOUNCEMENT);
    receive(offer('a', 'a4'));
    expect(sent).toEqual([close]);
    expect(received).toEqual([offer('a', 'a3')]);

    enterSignalling();
    socket.send(ANNOUNCEMENT);
    [offer('a', 'a3'), offer('a', 'a4')].forEach(receive);
    expect(sent).toEqual([close, ANNOUNCEMENT]);
    expect(received).toEqual([offer('a', 'a3'), offer('a', 'a4')]);
  });
});
