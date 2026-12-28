import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AudioEngine } from '../audio/audio-engine';
import { LOBBY } from '../channels/channel-state';
import { Channels } from '../channels/channels';
import { Invite } from '../invite';
import { lastRoom } from '../last-room';
import { Settings } from '../settings';
import { NetworkCheck } from './network-check';
import { Peers } from './peers';
import { RoomService } from './room';
import { RoomStats } from './stats/room-stats';

const joinRoom = vi.hoisted(() => vi.fn());
vi.mock('@trystero-p2p/nostr', () => ({ joinRoom, selfId: 'me' }));

const INVITE: Invite = { room: 'r', password: 'p', via: 'nostr' };
const G1 = { id: 'g1', number: 1, createdAt: 1 };
const G2 = { id: 'g2', number: 2, createdAt: 2 };
/** After this long, whoever turns up is new rather than having been there before us. */
const SETTLED_MS = 4100;

class FakeConnection extends EventTarget {
  iceConnectionState = 'connected';
  readonly sender = {
    track: null as object | null,
    replaceTrack: vi.fn(async (track: object | null) => void (this.sender.track = track)),
  };
  getSenders = () => [this.sender];
  getStats = async () => new Map();

  ice(state: string): void {
    this.iceConnectionState = state;
    this.dispatchEvent(new Event('iceconnectionstatechange'));
  }
}

type Action = {
  send: ReturnType<typeof vi.fn>;
  onMessage?: (message: unknown, from: { peerId: string }) => void;
};

/** Stands in for the room Trystero opens: the tests decide who comes, goes and says what. */
class FakeRoom {
  readonly actions = new Map<string, Action>();
  readonly connections: Record<string, FakeConnection> = {};
  onPeerJoin?: (peerId: string) => void;
  onPeerLeave?: (peerId: string) => void;
  onPeerStream?: (stream: object, peerId: string, metadata?: unknown) => void;
  readonly addStream = vi.fn((stream: { track: object }, { target }: { target: string }) => {
    this.connections[target].sender.track = stream.track;
    return [Promise.resolve()];
  });
  readonly leave = vi.fn(async () => {
    for (const id of Object.keys(this.connections)) this.disconnect(id);
  });

  makeAction = (name: string): Action => {
    const action: Action = { send: vi.fn(async () => []) };
    this.actions.set(name, action);
    return action;
  };
  getPeers = () => ({ ...this.connections });

  connect(id: string): void {
    this.connections[id] = new FakeConnection();
    this.onPeerJoin?.(id);
  }

  disconnect(id: string): void {
    delete this.connections[id];
    this.onPeerLeave?.(id);
  }

  say(peerId: string, action: string, message: unknown = ''): void {
    this.actions.get(action)!.onMessage!(message, { peerId });
  }

  introduce(id: string, name: string, more: object = {}): void {
    this.say(id, 'info', { name, muted: false, channel: LOBBY, ...more });
  }

  sent(action: string): unknown[][] {
    return this.actions.get(action)!.send.mock.calls;
  }
}

const flush = async () => {
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(0);
};
const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
};

function setup() {
  const net = new FakeRoom();
  joinRoom.mockReset().mockReturnValue(net);
  const track = { kind: 'audio' };
  const stream = { track, getAudioTracks: () => [track] };
  const playbacks: { setGain: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[] = [];
  const audio = {
    muted: signal(false),
    silent: signal(false),
    speaking: signal(false),
    sendStream: signal<object | null>(null),
    start: vi.fn(async () => {
      audio.sendStream.set(stream);
      return stream;
    }),
    stop: vi.fn(async () => undefined),
    playCue: vi.fn(),
    createPlayback: vi.fn(() => {
      const playback = { analyser: {}, setGain: vi.fn(), dispose: vi.fn() };
      playbacks.push(playback);
      return playback;
    }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: AudioEngine, useValue: audio }] });
  TestBed.inject(Settings).name.set('Ben');
  const room = TestBed.inject(RoomService);
  const peers = TestBed.inject(Peers);
  const channels = TestBed.inject(Channels);
  const network = TestBed.inject(NetworkCheck);
  const stats = TestBed.inject(RoomStats);

  const join = async (...names: string[]) => {
    await room.join(INVITE, false);
    for (const name of names) {
      net.connect(name);
      net.introduce(name, name);
    }
    await wait(SETTLED_MS);
    audio.playCue.mockClear();
  };
  const cues = () => audio.playCue.mock.calls.map(([cue]) => cue);
  /** Everyone as the list shows them; those still connecting in brackets. */
  const shown = () =>
    peers.roster().map(({ name, connecting }) => (connecting ? `(${name})` : `${name}`));
  const volume = (id: string) => peers.roster().find((peer) => peer.id === id)?.volume;
  return {
    net,
    audio,
    playbacks,
    room,
    peers,
    channels,
    network,
    stats,
    join,
    cues,
    shown,
    volume,
  };
}

describe('RoomService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ headers: new Headers() })),
    );
  });
  afterEach(async () => {
    await TestBed.inject(RoomService).leave();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe('coming in', () => {
    it('is in the old channel and muted before anyone can hear us', async () => {
      const { audio, room, channels } = setup();
      audio.start.mockImplementation(async () => {
        expect(channels.current()).toBe('g1');
        expect(audio.muted()).toBe(true);
        expect(joinRoom).not.toHaveBeenCalled();
        return { track: {}, getAudioTracks: () => [] } as never;
      });
      await room.join(INVITE, false, { muted: true, channel: G1 });
      expect(audio.start).toHaveBeenCalledOnce();
      expect(channels.current()).toBe('g1');
    });

    it('tells a newcomer about the channels, us and the others', async () => {
      const { net, room, join } = setup();
      await join('Mia');
      const id = room.createChannel();
      net.connect('Tom');
      const target = { target: 'Tom' };
      expect(net.sent('chan').at(-1)).toEqual([
        expect.objectContaining({ op: 'sync', channels: [expect.objectContaining({ id })] }),
        target,
      ]);
      expect(net.sent('info').at(-1)).toEqual([
        expect.objectContaining({ name: 'Ben', channel: LOBBY, sharing: false }),
        target,
      ]);
      expect(net.sent('roster').at(-1)).toEqual([
        [{ id: 'Mia', name: 'Mia', muted: false, channel: LOBBY }],
        target,
      ]);
      expect(net.addStream).toHaveBeenLastCalledWith(expect.anything(), target);
    });

    it('goes back to the entrance if joining fails', async () => {
      const { audio, room } = setup();
      audio.start.mockRejectedValue(new Error('no microphone'));
      await expect(room.join(INVITE, false)).rejects.toThrow('no microphone');
      expect(room.status()).toBe('idle');
      expect(room.invite()).toBeNull();
    });

    it('looks for others for a while, then says whether it is connected', async () => {
      const { net, room, network } = setup();
      await room.join(INVITE, false);
      expect(room.health()).toBe('connecting');
      await wait(5000);
      expect(room.searching()).toBe(false);
      expect(room.health()).toBe('connected');

      net.connect('Mia');
      net.say('Mia', 'roster', [{ id: 'Tom', name: 'Tom', muted: false, channel: LOBBY }]);
      expect(room.health()).toBe('connecting');
      window.dispatchEvent(new Event('offline'));
      expect(network.offline()).toBe(true);
      expect(room.health()).toBe('offline');
      window.dispatchEvent(new Event('online'));
      expect(network.offline()).toBe(false);
    });
  });

  describe('others', () => {
    it('chimes for someone new in our channel, not for those already there', async () => {
      const { net, room, join, cues, shown } = setup();
      await room.join(INVITE, false);
      net.connect('Mia');
      net.introduce('Mia', 'Mia');
      expect(cues()).toEqual(['join']);
      await join();

      net.connect('Tom');
      expect(cues()).toEqual([]);
      net.introduce('Tom', 'Tom');
      expect(cues()).toEqual(['join']);
      net.connect('Eva');
      net.introduce('Eva', 'Eva', { channel: 'g1', channelNumber: 1, channelCreatedAt: 1 });
      await flush();
      expect(cues()).toEqual(['join']);
      expect(shown()).toEqual(['Mia', 'Tom', 'Eva']);
    });

    it('drops whoever says goodbye right away, also over a bad connection', async () => {
      const { net, peers, playbacks, join, cues, shown } = setup();
      await join('Mia');
      net.onPeerStream!({}, 'Mia');
      peers.setSpeaking('Mia', true);
      net.connections['Mia'].ice('disconnected');
      net.say('Mia', 'bye');
      net.disconnect('Mia');
      await flush();
      expect(shown()).toEqual([]);
      expect(cues()).toEqual(['leave']);
      expect(playbacks[0].dispose).toHaveBeenCalledOnce();
      expect(peers.speaking().size).toBe(0);
    });

    it('drops whoever closed the page without a goodbye', async () => {
      const { net, join, cues, shown } = setup();
      await join('Mia');
      net.connections['Mia'].ice('disconnected');
      net.connections['Mia'].ice('connected');
      net.disconnect('Mia');
      expect(shown()).toEqual([]);
      expect(cues()).toEqual(['leave']);
    });

    it('keeps the place of someone whose connection dropped', async () => {
      const { net, peers, join, cues, shown, volume } = setup();
      await join('Mia');
      peers.setVolume('Mia', 40);
      net.connections['Mia'].ice('disconnected');
      net.disconnect('Mia');
      expect(shown()).toEqual(['(Mia)']);

      await wait(10_000);
      net.connect('Mia');
      expect(shown()).toEqual(['Mia']);
      expect(volume('Mia')).toBe(40);
      net.introduce('Mia', 'Mia');
      await wait(20_000);
      expect(shown()).toEqual(['Mia']);
      expect(cues()).toEqual([]);
    });

    it('gives up on someone who does not come back, and chimes only then', async () => {
      const { net, join, cues, shown } = setup();
      await join('Mia');
      net.connections['Mia'].ice('failed');
      net.disconnect('Mia');
      await wait(14_000);
      expect(shown()).toEqual(['(Mia)']);
      expect(cues()).toEqual([]);
      await wait(2000);
      expect(shown()).toEqual([]);
      expect(cues()).toEqual(['leave']);
    });

    it('takes a new id with a lost name for the same person', async () => {
      const { net, peers, join, shown, volume } = setup();
      await join('Mia');
      peers.setVolume('Mia', 40);
      peers.settleVolume('Mia');
      peers.toggleSilence('Mia');
      net.connections['Mia'].ice('disconnected');
      net.disconnect('Mia');
      net.connect('Mia2');
      net.introduce('Mia2', 'Mia');
      expect(shown()).toEqual(['Mia']);
      expect(volume('Mia2')).toBe(0);
      peers.toggleSilence('Mia2');
      expect(volume('Mia2')).toBe(40);
    });

    it('does not pass on the volume of someone without a name', async () => {
      const { net, peers, join, volume } = setup();
      await join();
      net.connect('p1');
      net.introduce('p1', 'Anonymous', { anonymous: true });
      peers.setVolume('p1', 10);
      net.connect('p2');
      net.introduce('p2', 'Anonymous', { anonymous: true });
      expect(volume('p2')).toBe(100);
      net.connect('p3');
      net.introduce('p3', 'Anonymous');
      expect(volume('p3')).toBe(100);
    });

    it('shows whom others know until the own connection is up or the time is over', async () => {
      const { net, join, cues, shown } = setup();
      await join('Mia');
      const entry = (id: string) => ({ id, name: id, muted: true, channel: LOBBY });
      net.say('Mia', 'roster', [entry('Tom'), entry('Eva'), entry('Mia')]);
      expect(shown()).toEqual(['Mia', '(Tom)', '(Eva)']);
      net.connect('Tom');
      expect(shown()).toEqual(['Mia', 'Tom', '(Eva)']);
      net.introduce('Tom', 'Tom');
      await wait(16_000);
      expect(shown()).toEqual(['Mia', 'Tom']);
      expect(cues()).toEqual([]);
    });

    it('lets someone be heard again as loud as they were set before', async () => {
      const { peers, join, volume } = setup();
      await join('Mia');
      peers.setVolume('Mia', 40);
      peers.settleVolume('Mia');
      peers.toggleSilence('Mia');
      expect(volume('Mia')).toBe(0);
      peers.toggleSilence('Mia');
      expect(volume('Mia')).toBe(40);

      // Pulled down to nothing: what the slider passed on the way does not count.
      for (const passed of [20, 5, 0]) peers.setVolume('Mia', passed);
      peers.settleVolume('Mia');
      peers.toggleSilence('Mia');
      expect(volume('Mia')).toBe(40);
    });

    it('knows whether anyone in our channel is speaking', async () => {
      const { net, audio, peers, join } = setup();
      await join('Mia');
      expect(peers.anyoneSpeaking()).toBe(false);
      peers.setSpeaking('Mia', true);
      expect(peers.anyoneSpeaking()).toBe(true);
      net.introduce('Mia', 'Mia', { channel: 'g1', channelNumber: 1, channelCreatedAt: 1 });
      expect(peers.anyoneSpeaking()).toBe(false);
      audio.speaking.set(true);
      expect(peers.anyoneSpeaking()).toBe(true);
    });
  });

  describe('channels', () => {
    it('tells the others about changes and about the channel we are in', async () => {
      const { net, room, channels, join } = setup();
      await join('Mia');
      const id = room.createChannel();
      room.renameChannel(id, 'Games');
      const name = { text: 'Games', revision: 1 };
      expect(channels.state().channels).toEqual([expect.objectContaining({ id, name })]);
      expect(net.sent('chan').slice(-2)).toEqual([
        [{ op: 'create', channel: expect.objectContaining({ id, number: 1 }) }],
        [{ op: 'create', channel: expect.objectContaining({ id, name }) }],
      ]);
      room.renameChannel(id, ' Games ');
      expect(net.sent('chan')).toHaveLength(3);

      channels.enter(id);
      await flush();
      expect(net.sent('info').at(-1)).toEqual([
        expect.objectContaining({ channel: id, channelNumber: 1 }),
      ]);
      expect(lastRoom(INVITE)?.channel?.id).toBe(id);

      room.deleteChannel(id);
      await flush();
      expect(net.sent('chan').at(-1)).toEqual([{ op: 'delete', id }]);
      expect(channels.current()).toBe(LOBBY);
      expect(net.sent('info').at(-1)).toEqual([expect.objectContaining({ channel: LOBBY })]);
    });

    it('chimes when we or others change into or out of our channel', async () => {
      const { net, channels, join, cues } = setup();
      await join('Mia');
      const elsewhere = { channel: 'g1', channelNumber: 1, channelCreatedAt: 1 };
      net.introduce('Mia', 'Mia', elsewhere);
      await flush();
      expect(cues()).toEqual(['leave']);
      net.introduce('Mia', 'Mia');
      await flush();
      expect(cues()).toEqual(['leave', 'join']);
      channels.enter('g1');
      await flush();
      expect(cues()).toEqual(['leave', 'join', 'join']);
    });

    it('sends and plays sound only within the channel', async () => {
      const { net, playbacks, peers, channels, join } = setup();
      await join('Mia');
      net.onPeerStream!({}, 'Mia');
      peers.setVolume('Mia', 50);
      await flush();
      const { sender } = net.connections['Mia'];
      expect(playbacks[0].setGain).toHaveBeenLastCalledWith(0.5);
      expect(sender.track).not.toBeNull();

      net.say('Mia', 'chan', { op: 'create', channel: G1 });
      channels.enter('g1');
      await flush();
      expect(playbacks[0].setGain).toHaveBeenLastCalledWith(0);
      expect(sender.track).toBeNull();

      channels.enter(LOBBY);
      await flush();
      expect(playbacks[0].setGain).toHaveBeenLastCalledWith(0.5);
      expect(sender.track).not.toBeNull();
    });

    it('plays a replaced stream as loud as the one before', async () => {
      const { net, playbacks, peers, join } = setup();
      await join('Mia');
      net.onPeerStream!({}, 'Mia');
      peers.setVolume('Mia', 50);
      await flush();
      net.onPeerStream!({}, 'Mia');
      await flush();
      expect(playbacks[0].dispose).toHaveBeenCalledOnce();
      expect(playbacks[1].setGain).toHaveBeenLastCalledWith(0.5);
      expect(peers.playbackFor('Mia')).toBe(playbacks[1]);
    });
  });

  describe('requests', () => {
    it('follows someone who moves us, unless the channel is gone', async () => {
      const { net, room, channels, join } = setup();
      await join('Mia');
      const moved = vi.fn();
      room.moved.subscribe(moved);
      net.say('Mia', 'move', { to: 'g1', channel: G1 });
      expect(channels.current()).toBe('g1');
      expect(moved).toHaveBeenCalledWith({ name: 'Mia', from: LOBBY });

      net.say('Mia', 'move', { to: 'g1', channel: G1 });
      net.say('Mia', 'move', { to: 'g9', channel: null });
      net.say('Mia', 'chan', { op: 'delete', id: 'g2' });
      net.say('Mia', 'move', { to: 'g2', channel: G2 });
      expect(channels.current()).toBe('g1');
      expect(moved).toHaveBeenCalledOnce();
    });

    it('sends the channel along when moving someone', async () => {
      const { net, room, join } = setup();
      await join('Mia');
      net.say('Mia', 'chan', { op: 'create', channel: G1 });
      room.movePeer('Mia', LOBBY);
      room.movePeer('Tom', 'g1');
      expect(net.sent('move')).toEqual([]);
      room.movePeer('Mia', 'g1');
      expect(net.sent('move')).toEqual([[{ to: 'g1', channel: G1 }, { target: 'Mia' }]]);
    });

    it('leaves once when two people remove us', async () => {
      const { net, room, join, cues } = setup();
      await join('Mia', 'Tom');
      const kicked = vi.fn();
      room.kicked.subscribe(kicked);
      net.say('Mia', 'kick');
      net.say('Tom', 'kick');
      await wait(300);
      expect(kicked.mock.calls).toEqual([['Mia']]);
      expect(cues()).toEqual(['leave']);
      expect(room.status()).toBe('idle');
    });

    it('asks only people who are here to leave or to show their screen', async () => {
      const { net, room, join } = setup();
      await join('Mia');
      for (const id of ['Mia', 'Tom']) {
        room.kick(id);
        room.askToWatch(id, true);
      }
      expect(net.sent('kick')).toEqual([['', { target: 'Mia' }]]);
      expect(net.sent('watch')).toEqual([[{ on: true }, { target: 'Mia' }]]);
    });

    it('passes on a wish to set up the recording once a minute', async () => {
      const { net, room, join } = setup();
      await join('Mia');
      const asked = vi.fn();
      room.setupRequests.subscribe(asked);
      net.connect('p2');
      net.say('p2', 'setup');
      net.say('Mia', 'setup');
      net.say('Mia', 'setup');
      expect(asked.mock.calls).toEqual([['Mia']]);
      await wait(60_000);
      net.say('Mia', 'setup');
      expect(asked).toHaveBeenCalledTimes(2);
    });

    it('keeps a screen apart from the voice', async () => {
      const { net, audio, room, join } = setup();
      await join('Mia');
      const [screens, requests] = [vi.fn(), vi.fn()];
      room.screens.subscribe(screens);
      room.watchRequests.subscribe(requests);
      const stream = {};
      net.onPeerStream!(stream, 'Mia', { kind: 'screen' });
      net.say('Mia', 'watch', { on: true });
      expect(screens).toHaveBeenCalledWith({ peerId: 'Mia', stream });
      expect(requests).toHaveBeenCalledWith({ peerId: 'Mia', on: true });
      expect(audio.createPlayback).not.toHaveBeenCalled();

      room.sharing.set(true);
      await flush();
      expect(net.sent('info').at(-1)).toEqual([expect.objectContaining({ sharing: true })]);
    });
  });

  describe('texts', () => {
    it('go to the people in our channel and tell how many they reached', async () => {
      const { net, room, join } = setup();
      await join();
      await expect(room.sendText('hi')).resolves.toBe('nobody');
      net.connect('Mia');
      net.introduce('Mia', 'Mia');
      net.connect('Tom');
      net.introduce('Tom', 'Tom', { channel: 'g1', channelNumber: 1, channelCreatedAt: 1 });
      await expect(room.sendText('hi')).resolves.toBe('all');
      expect(net.sent('text')).toEqual([[{ channel: LOBBY, text: 'hi' }, { target: 'Mia' }]]);

      net.say('Mia', 'roster', [{ id: 'Eva', name: 'Eva', muted: false, channel: LOBBY }]);
      await expect(room.sendText('hi')).resolves.toBe('some');
      net.actions.get('text')!.send.mockRejectedValue(new Error('closed'));
      await expect(room.sendText('hi')).resolves.toBe('nobody');
    });

    it('arrive only from our channel', async () => {
      const { net, room, join } = setup();
      await join('Mia');
      const texts = vi.fn();
      room.texts.subscribe(texts);
      net.say('Mia', 'chan', { op: 'create', channel: G1 });
      net.say('Mia', 'text', { channel: 'g1', text: 'elsewhere' });
      net.say('Mia', 'text', { channel: LOBBY, text: 'here' });
      expect(texts.mock.calls).toEqual([[{ peerId: 'Mia', text: 'here' }]]);
    });
  });

  describe('measuring', () => {
    it('keeps the rates of every second, also while alone', async () => {
      const { net, peers, stats, join } = setup();
      await join();
      expect(stats.traffic()).toHaveLength(4);
      expect(stats.traffic()[0]).toEqual({ in: 0, out: 0 });
      net.connect('Mia');
      net.introduce('Mia', 'Mia');
      await wait(1000);
      expect(stats.traffic()).toHaveLength(5);
      expect(peers.byId().get('Mia')?.stats).not.toBeNull();
    });

    it('finds a wrong clock and a browser that connects to nobody directly', async () => {
      const { room, network } = setup();
      const date = new Date(Date.now() - 60_000).toUTCString();
      vi.mocked(fetch).mockResolvedValue({ headers: new Headers({ date }) } as Response);
      vi.stubGlobal(
        'RTCPeerConnection',
        class extends EventTarget {
          iceGatheringState = 'complete';
          createDataChannel = () => undefined;
          close = () => undefined;
          setLocalDescription = async () =>
            void this.dispatchEvent(new Event('icegatheringstatechange'));
        },
      );
      await room.join(INVITE, false);
      await flush();
      expect(network.clockOffset()).toBeGreaterThan(55);
      expect(network.directBlocked()).toBe(true);
      await room.leave();
      expect(network.clockOffset()).toBeNull();
      expect(network.directBlocked()).toBe(false);
    });
  });

  describe('leaving', () => {
    it('says goodbye, chimes once and leaves nothing behind', async () => {
      const { net, audio, playbacks, room, peers, channels, stats, join, cues, shown } = setup();
      await join('Mia', 'Tom');
      net.onPeerStream!({}, 'Mia');
      net.say('Mia', 'roster', [{ id: 'Eva', name: 'Eva', muted: false, channel: LOBBY }]);
      peers.setSpeaking('Mia', true);
      peers.setVolume('Mia', 40);
      channels.enter(room.createChannel());
      await flush();
      audio.playCue.mockClear();

      await room.leave();
      await flush();
      expect(net.sent('bye')).toHaveLength(1);
      expect(net.leave).toHaveBeenCalledOnce();
      expect(cues()).toEqual(['leave']);
      expect(playbacks[0].dispose).toHaveBeenCalledOnce();
      expect(audio.stop).toHaveBeenCalledOnce();
      expect(shown()).toEqual([]);
      expect(peers.speaking().size).toBe(0);
      expect(stats.traffic()).toEqual([]);
      expect(channels.state().channels).toEqual([]);
      expect(channels.current()).toBe(LOBBY);
      expect([room.status(), room.invite(), room.searching()]).toEqual(['idle', null, false]);
      expect(lastRoom(INVITE)).toBeNull();

      await join('Mia');
      expect(peers.byId().get('Mia')?.volume).toBe(100);
    });

    it('does not hang on a goodbye that cannot be delivered', async () => {
      const { net, audio, room, join } = setup();
      await join('Mia');
      net.actions.get('bye')!.send.mockReturnValue(new Promise(() => undefined));
      const left = room.leave();
      // Whatever changes on the way out must not bring the forgotten room back.
      audio.muted.set(true);
      await wait(299);
      expect(lastRoom(INVITE)).toBeNull();
      expect(room.status()).toBe('joined');
      await wait(1);
      await left;
      expect(room.status()).toBe('idle');
    });

    it('says goodbye when the page is closed, but stays the room to come back to', async () => {
      const { net, room, join } = setup();
      await join('Mia');
      window.dispatchEvent(new Event('pagehide'));
      await flush();
      expect(net.sent('bye')).toHaveLength(1);
      expect(net.leave).toHaveBeenCalledOnce();
      expect(lastRoom(INVITE)).toEqual({ muted: false, channel: null });
      expect(room.status()).toBe('joined');
    });
  });
});
