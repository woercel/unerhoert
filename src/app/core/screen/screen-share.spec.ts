import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { AudioEngine } from '../audio/audio-engine';
import { Peer, Peers } from '../net/peers';
import { RoomService, RoomStatus } from '../net/room';
import { Settings } from '../settings';
import { ScreenShare } from './screen-share';

const peer = (id: string, patch: Partial<Peer> = {}) =>
  ({ id, name: id, channel: 'lobby', sharing: false, ...patch }) as Peer;

function fakePeers(...all: Peer[]) {
  const byId = signal<ReadonlyMap<string, Peer>>(new Map(all.map((p) => [p.id, p])));
  return {
    byId,
    inChannel: computed(() => [...byId().values()].filter((p) => p.channel === 'lobby')),
    patch(id: string, change: Partial<Peer>) {
      byId.update((map) => new Map(map).set(id, { ...map.get(id)!, ...change }));
    },
  };
}

function fakeRoom() {
  return {
    status: signal<RoomStatus>('joined'),
    sharing: signal(false),
    watchRequests: new Subject<{ peerId: string; on: boolean }>(),
    screens: new Subject<{ peerId: string; stream: MediaStream }>(),
    askToWatch: vi.fn(),
    connectionTo: (): RTCPeerConnection | undefined => undefined,
    sendScreen: vi.fn(),
  };
}

class FakeStream {
  constructor(readonly tracks: FakeTrack[] = []) {}
  getTracks = () => this.tracks;
  getVideoTracks = () => this.tracks.filter((track) => track.kind === 'video');
  getAudioTracks = () => this.tracks.filter((track) => track.kind === 'audio');
}

class FakeTrack extends EventTarget {
  readonly stop = vi.fn();
  constructor(readonly kind: string) {
    super();
  }
  getSettings = () => ({ width: 1920, height: 1080 });
}

describe('ScreenShare', () => {
  let room: ReturnType<typeof fakeRoom>;
  let peers: ReturnType<typeof fakePeers>;
  let track: FakeTrack;
  let getDisplayMedia: ReturnType<typeof vi.fn>;
  const playback = { analyser: null, setGain: vi.fn(), dispose: vi.fn() };

  function create(...all: Peer[]): ScreenShare {
    room = fakeRoom();
    peers = fakePeers(...all);
    TestBed.configureTestingModule({
      providers: [
        { provide: RoomService, useValue: room },
        { provide: Peers, useValue: peers },
        { provide: AudioEngine, useValue: { createPlayback: () => playback } },
        {
          provide: Settings,
          useValue: { screenHeight: signal(1080), screenSound: signal(false) },
        },
      ],
    });
    return TestBed.inject(ScreenShare);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    track = new FakeTrack('video');
    getDisplayMedia = vi.fn(async () => new FakeStream([track]));
    vi.stubGlobal('MediaStream', FakeStream);
    vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('tells the room while sharing and ends with the browser’s own button', async () => {
    const screen = create();
    await screen.start();
    expect(room.sharing()).toBe(true);
    track.dispatchEvent(new Event('ended'));
    expect(screen.sharing()).toBe(false);
    expect(room.sharing()).toBe(false);
  });

  it('asks for no size, so the browser neither crops nor stretches', async () => {
    await create().start();
    const { video } = getDisplayMedia.mock.calls[0][0];
    expect(Object.keys(video)).toEqual(['frameRate']);
  });

  it('treats a cancelled choice as no failure, anything else as one', async () => {
    const screen = create();
    getDisplayMedia.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    await expect(screen.start()).resolves.toBeUndefined();
    const denied = new DOMException('Permission denied by system', 'NotAllowedError');
    getDisplayMedia.mockRejectedValueOnce(denied);
    await expect(screen.start()).rejects.toThrow();
    getDisplayMedia.mockRejectedValueOnce(new DOMException('', 'NotReadableError'));
    await expect(screen.start()).rejects.toThrow();
    expect(screen.sharing()).toBe(false);
  });

  it('stops the capture if we left while choosing, and when we leave', async () => {
    const screen = create();
    room.status.set('idle');
    await screen.start();
    expect(track.stop).toHaveBeenCalled();
    expect(screen.sharing()).toBe(false);

    room.status.set('joined');
    await screen.start();
    room.status.set('idle');
    TestBed.tick();
    expect(screen.sharing()).toBe(false);
  });

  it('counts only viewers who are in our channel', async () => {
    const screen = create(peer('ann'), peer('bob', { channel: 'other' }), peer('cid'));
    room.watchRequests.next({ peerId: 'cid', on: true });
    await screen.start();
    expect(screen.viewerCount()).toBe(0);
    room.watchRequests.next({ peerId: 'ann', on: true });
    room.watchRequests.next({ peerId: 'bob', on: true });
    expect(screen.viewerCount()).toBe(1);
    // The request may overtake the news that they changed the channel.
    peers.patch('bob', { channel: 'lobby' });
    expect(screen.viewerCount()).toBe(2);
    room.watchRequests.next({ peerId: 'ann', on: false });
    expect(screen.viewerCount()).toBe(1);
  });

  it('sends a new stream to someone who stops and asks again before an effect ran', async () => {
    const screen = create(peer('ann'));
    const connection = { getSenders: () => [], getTransceivers: () => [] };
    room.connectionTo = () => connection as never;
    await screen.start();
    const ask = async (...steps: boolean[]) => {
      steps.forEach((on) => room.watchRequests.next({ peerId: 'ann', on }));
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    };
    await ask(true);
    expect(room.sendScreen).toHaveBeenCalledTimes(1);
    await ask(false, true);
    expect(room.sendScreen).toHaveBeenCalledTimes(2);
  });

  it('shows only the screen it asked for', () => {
    const screen = create(peer('ann', { sharing: true }), peer('bob', { sharing: true }));
    const [anns, bobs] = [new FakeStream(), new FakeStream()] as unknown as MediaStream[];
    screen.watch('ann');
    screen.watch('bob');
    expect(room.askToWatch.mock.calls).toEqual([
      ['ann', true],
      ['ann', false],
      ['bob', true],
    ]);
    room.screens.next({ peerId: 'ann', stream: anns });
    expect(screen.picture()).toBeNull();
    room.screens.next({ peerId: 'bob', stream: bobs });
    expect(screen.picture()).toBe(bobs);
  });

  it('stops watching when they stop sharing or change the channel', () => {
    const screen = create(peer('ann', { sharing: true }));
    for (const change of [{ sharing: false }, { channel: 'other' }]) {
      peers.patch('ann', { sharing: true, channel: 'lobby' });
      screen.watch('ann');
      TestBed.tick();
      expect(screen.watched()).toBe('ann');
      peers.patch('ann', change);
      TestBed.tick();
      expect(screen.watched()).toBeNull();
      expect(room.askToWatch).toHaveBeenLastCalledWith('ann', false);
    }
  });

  it('plays the sound that comes along and ends it with the picture', () => {
    const screen = create(peer('ann', { sharing: true }));
    screen.watch('ann');
    const stream = new FakeStream([track, new FakeTrack('audio')]) as unknown as MediaStream;
    room.screens.next({ peerId: 'ann', stream });
    expect(screen.hasSound()).toBe(true);
    screen.silenced.set(true);
    TestBed.tick();
    expect(playback.setGain).toHaveBeenLastCalledWith(0);
    screen.stopWatching();
    expect(playback.dispose).toHaveBeenCalled();
    expect(screen.hasSound()).toBe(false);
  });
});
