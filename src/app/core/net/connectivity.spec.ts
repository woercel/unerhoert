import { directConnectionsBlocked } from './connectivity';

/** Gathers the given candidates and completes, or never completes. */
function stubConnection(protocols: string[], completes = true) {
  const close = vi.fn();
  class FakeConnection extends EventTarget {
    iceGatheringState = 'new';
    close = close;
    createDataChannel(): void {
      // Only there so that the browser has something to connect for.
    }
    async setLocalDescription(): Promise<void> {
      for (const protocol of protocols) {
        this.dispatchEvent(Object.assign(new Event('icecandidate'), { candidate: { protocol } }));
      }
      if (!completes) return;
      this.iceGatheringState = 'complete';
      this.dispatchEvent(new Event('icegatheringstatechange'));
      this.dispatchEvent(Object.assign(new Event('icecandidate'), { candidate: null }));
    }
  }
  vi.stubGlobal('RTCPeerConnection', FakeConnection);
  return close;
}

describe('directConnectionsBlocked', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('is false as soon as the browser offers an address', async () => {
    const close = stubConnection(['udp'], false);
    expect(await directConnectionsBlocked()).toBe(false);
    expect(close).toHaveBeenCalled();
  });

  it('is true if gathering ends without any address', async () => {
    const close = stubConnection([]);
    expect(await directConnectionsBlocked()).toBe(true);
    expect(close).toHaveBeenCalled();
  });

  it('does not count TCP, which two browsers cannot use between them', async () => {
    stubConnection(['tcp']);
    expect(await directConnectionsBlocked()).toBe(true);
  });

  it('cannot tell without a network', async () => {
    stubConnection([]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await directConnectionsBlocked()).toBeNull();
  });

  it('cannot tell if gathering never ends', async () => {
    vi.useFakeTimers();
    stubConnection([], false);
    const blocked = directConnectionsBlocked();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await blocked).toBeNull();
  });

  it('cannot tell if the browser has no WebRTC', async () => {
    vi.stubGlobal('RTCPeerConnection', undefined);
    expect(await directConnectionsBlocked()).toBeNull();
  });
});
