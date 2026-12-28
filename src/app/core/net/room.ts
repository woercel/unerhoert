import { DOCUMENT, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Room } from '@trystero-p2p/nostr';
import { Subject } from 'rxjs';
import { AudioEngine, Playback } from '../audio/audio-engine';
import { ChannelPresence, channelCue, presenceIn } from '../channels/channel-cues';
import {
  Channel,
  ChannelMessage,
  ChannelState,
  EMPTY_CHANNEL_STATE,
  LOBBY,
  applyChannelMessage,
  newChannel,
  renamedChannel,
  resolveChannel,
  snapshot,
} from '../channels/channel-state';
import { log, shortId } from '../diagnostics/log';
import { I18n } from '../i18n/language';
import { Invite, Rendezvous, randomId } from '../invite';
import { Resume, forgetRoom, rememberRoom } from '../last-room';
import { loadChunk } from '../load-chunk';
import { Settings } from '../settings';
import { AudioRouter, Routing } from './audio-router';
import { measureClockOffset } from './clock';
import { directConnectionsBlocked } from './connectivity';
import { formatRelayStatus, installRelaySocketPatches, takeRelayStatus } from './relay-sockets';
import { PeerInfo, RoomMessages, openMessages, readInfo } from './room-messages';
import { ExpectedPeer, RosterEntry, dropStale, expectFrom, lostTwin, rosterFor } from './roster';
import { PeerStats } from './stats/peer-stats';
import { StatsPoller } from './stats/stats-poller';
import { Traffic, addRound } from './stats/traffic';
import { installOneWayPatch, markOneWay } from './webrtc/one-way';
import { installRemoteSdpPatches } from './webrtc/remote-sdp';

const APP_ID = 'hifi-p2p-voice/v1';
const STATS_INTERVAL_MS = 1000;
/** Peers already in the room are discovered one by one right after joining; no chime for those. */
const JOIN_CUE_QUIET_MS = 4000;
/** How long a fresh join counts as still looking around before it says nobody is here. */
const SEARCH_MS = 5000;
/** A peer named in a roster that has not connected by then is given up on. */
const EXPECT_MS = 15_000;
/**
 * How long a peer whose connection dropped keeps its place. Trystero has already waited about
 * 5 s of silence by then, so this covers network outages of up to about 20 s.
 */
const RECONNECT_MS = 15_000;
/** Leaving should not hang on a goodbye that cannot be delivered anymore. */
const GOODBYE_WAIT_MS = 300;
/** One peer asking again and again to set up the recording is shown once in this time. */
const SETUP_REQUEST_QUIET_MS = 60_000;
/** Marks a stream as a screen; one without it is a voice. */
const SCREEN = { kind: 'screen' };
/** How often the state of the signalling relays goes into the log. */
const RELAY_LOG_INTERVAL_MS = 60_000;

const STRATEGIES: Record<
  Rendezvous,
  () => Promise<{ joinRoom: typeof import('@trystero-p2p/nostr').joinRoom; selfId: string }>
> = {
  nostr: () => import('@trystero-p2p/nostr'),
  torrent: () => import('@trystero-p2p/torrent'),
  mqtt: () => import('@trystero-p2p/mqtt'),
};

/** Who in the channel a text went out to. */
export type Reach = 'all' | 'some' | 'nobody';

export type RoomStatus = 'idle' | 'joining' | 'joined';

export type Peer = {
  id: string;
  name: string | null;
  muted: boolean;
  channel: string;
  /** They show their screen to whoever asks. */
  sharing: boolean;
  hasAudio: boolean;
  volume: number;
  stats: PeerStats | null;
  /** Known from another peer's roster, but our own connection is not up yet. */
  connecting: boolean;
};

type PeerRuntime = {
  playback?: Playback;
  /** ICE stopped hearing from them before the connection ended: a drop, not a closed page. */
  unreachable?: boolean;
  /** Their own info arrived; until then the name may only come from someone else's roster. */
  introduced?: boolean;
  /** Their name is only the stand-in everyone without a name goes by. */
  anonymous?: boolean;
  /** How loud they were when last set to anything above 0, for hearing them again. */
  volumeBefore?: number;
  /** New to the room; chimes once their info tells whether they are in our channel. */
  arriving?: boolean;
};

@Injectable({ providedIn: 'root' })
export class RoomService {
  private readonly settings = inject(Settings);
  private readonly audio = inject(AudioEngine);
  private readonly i18n = inject(I18n);

  private room: Room | null = null;
  private messages: RoomMessages | null = null;
  private readonly router = new AudioRouter(() => this.routing());
  private readonly statsPoller = new StatsPoller();
  /** Two people may remove us at the same time; we only leave once. */
  private removed = false;
  /** On our way out; changes from then on must not bring the forgotten room back. */
  private leaving = false;
  /** When each peer last asked us to set up the recording. */
  private readonly setupAskedAt = new Map<string, number>();
  /** Peers that said goodbye; their connection closing is a real leave, not a drop. */
  private readonly departing = new Set<string>();
  /** A reloaded page comes back under a new peer id; its volume follows the name. */
  private readonly volumeByName = new Map<string, { volume: number; before?: number }>();
  private readonly runtime = new Map<string, PeerRuntime>();
  private statsTimer: ReturnType<typeof setInterval> | undefined;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private relayLogTimer: ReturnType<typeof setInterval> | undefined;
  private joinedAt = 0;
  private presence: ChannelPresence | null = null;

  readonly status = signal<RoomStatus>('idle');
  readonly invite = signal<Invite | null>(null);
  readonly peers = signal<ReadonlyMap<string, Peer>>(new Map());
  /** What went through all connections together over the last minute. */
  readonly traffic = signal<Traffic>([]);
  readonly channelState = signal<ChannelState>(EMPTY_CHANNEL_STATE);
  /** Peers others told us about that we are still connecting to. */
  readonly expected = signal<ReadonlyMap<string, ExpectedPeer>>(new Map());
  /** Right after joining nobody has answered yet; that does not mean the room is empty. */
  readonly searching = signal(false);
  /** The browser says the network is gone; peers drop and come back once it returns. */
  readonly offline = signal(typeof navigator !== 'undefined' && navigator.onLine === false);
  /** How far our clock is ahead (+) or behind (−) in seconds, measured on joining. */
  readonly clockOffset = signal<number | null>(null);
  /** The browser offers no way to connect directly, most likely because of a VPN extension. */
  readonly directBlocked = signal(false);
  private readonly selectedChannel = signal<string>(LOBBY);
  /** Someone in the room asks us to set up our recording; carries their name. */
  readonly setupRequests = new Subject<string>();
  /** Someone removed us from the room; carries their name. */
  readonly kicked = new Subject<string>();
  /** Someone moved us to another channel; carries their name and where we were before. */
  readonly moved = new Subject<{ name: string; from: string }>();
  /** We show our screen; the others are told so. */
  readonly sharing = signal(false);
  /** Someone wants to see our screen, or no longer does. */
  readonly watchRequests = new Subject<{ peerId: string; on: boolean }>();
  /** Someone's screen arrived. */
  readonly screens = new Subject<{ peerId: string; stream: MediaStream }>();
  /** Someone wrote something in our channel. */
  readonly texts = new Subject<{ peerId: string; text: string }>();

  readonly channel = computed(() => resolveChannel(this.channelState(), this.selectedChannel()));
  readonly peerList = computed(() => [...this.peers().values()]);
  /** The others in our channel. */
  readonly channelPeers = computed(() =>
    this.peerList().filter((peer) => this.inOwnChannel(peer.channel)),
  );
  /** Everyone in the room as far as we know, including those still connecting. */
  readonly roster = computed<Peer[]>(() => [
    ...this.peerList(),
    ...[...this.expected().values()].map((peer) => ({
      id: peer.id,
      name: peer.name,
      muted: peer.muted,
      channel: peer.channel,
      sharing: false,
      hasAudio: false,
      volume: peer.volume,
      stats: null,
      connecting: true,
    })),
  ]);
  /** Peers whose audio we currently hear above the speaking level, as reported by their rows. */
  readonly speakingPeers = signal<ReadonlySet<string>>(new Set());
  /** Someone in our channel, us included, is talking right now. */
  readonly anyoneSpeaking = computed(() => {
    if (this.audio.speaking()) return true;
    const own = this.channel();
    const speaking = this.speakingPeers();
    return this.peerList().some(
      (peer) => speaking.has(peer.id) && resolveChannel(this.channelState(), peer.channel) === own,
    );
  });
  /** How the connection to the room is doing, for the status dot in the header. */
  readonly health = computed<'offline' | 'connecting' | 'connected'>(() => {
    if (this.offline()) return 'offline';
    if (this.searching() || this.roster().some((peer) => peer.connecting)) return 'connecting';
    return 'connected';
  });
  /**
   * Everything the audio routing depends on, as one comparable value: who we hear, how loud,
   * and whether there is playback to set. Stats arriving every second leave it unchanged.
   */
  private readonly routeInputs = computed(() => {
    const state = this.channelState();
    const own = this.channel();
    return this.peerList()
      .map((peer) => {
        const audible = resolveChannel(state, peer.channel) === own;
        return `${peer.id}:${audible}:${peer.volume}:${peer.hasAudio}`;
      })
      .join('|');
  });
  /** The channel we are in, null in the lobby. */
  private readonly ownChannel = computed<Channel | null>(
    () => this.channelState().channels.find((c) => c.id === this.channel()) ?? null,
  );
  private readonly ownInfo = computed<PeerInfo>(() => {
    const channel = this.ownChannel();
    const name = this.settings.name().trim();
    return {
      name: name || this.i18n.text('peer.anonymous'),
      anonymous: !name,
      muted: this.audio.silent(),
      channel: this.channel(),
      channelNumber: channel?.number ?? null,
      channelCreatedAt: channel?.createdAt ?? null,
      sharing: this.sharing(),
    };
  });

  constructor() {
    installRemoteSdpPatches(() => this.settings.bitrate());
    installRelaySocketPatches();
    installOneWayPatch();

    effect(() => {
      const info = this.ownInfo();
      untracked(() => void this.messages?.info.send(info));
    });
    effect(() => {
      this.routeInputs();
      untracked(() => void this.router.route());
    });
    effect(() => {
      const joined = this.status() === 'joined';
      const own = this.channel();
      const state = this.channelState();
      const peers = this.peers();
      untracked(() => this.cueChannelMoves(joined, own, state, peers));
    });

    effect(() => {
      const invite = this.invite();
      const resume = { muted: this.audio.muted(), channel: this.ownChannel() };
      if (this.status() === 'joined' && invite && !this.leaving) rememberRoom(invite, resume);
    });

    const window = inject(DOCUMENT).defaultView;
    window?.addEventListener('pagehide', () => {
      const room = this.room;
      void this.sayGoodbye().then(() => room?.leave());
    });
    window?.addEventListener('online', () => {
      log('net', 'browser online');
      this.offline.set(false);
    });
    window?.addEventListener('offline', () => {
      log('net', 'browser offline');
      this.offline.set(true);
    });
  }

  /** With `resume` we come back the way we were before a reload, before anyone can hear us. */
  async join(invite: Invite, testTone: boolean, resume: Resume | null = null): Promise<void> {
    this.status.set('joining');
    this.leaving = false;
    if (resume) this.audio.muted.set(resume.muted);
    if (resume?.channel) {
      // Waiting for the others to tell us about it would leave us talking in the lobby until then.
      this.applyChannel({ op: 'create', channel: resume.channel });
      this.selectedChannel.set(resume.channel.id);
    }
    log('room', `joining via ${invite.via}${testTone ? ' with test tone' : ''}`);
    void this.checkClock();
    void this.checkDirect();
    try {
      const stream = await this.audio.start(testTone);
      const { joinRoom, selfId } = await loadChunk(STRATEGIES[invite.via]);
      log('room', `own peer id ${shortId(selfId)}`);
      const room = joinRoom({ appId: APP_ID, password: invite.password }, invite.room, {
        onJoinError: ({ peerId, error }) => {
          log('trystero', `${shortId(peerId)}: ${error}`);
          // A VPN extension may have been switched on since we joined.
          void this.checkDirect();
        },
      });
      this.room = room;

      this.messages = openMessages(room, {
        info: (peerId, info) => this.receiveInfo(peerId, info),
        channel: (message) => this.applyChannel(message),
        roster: (peerId, roster) => this.receiveRoster(peerId, roster),
        bye: (peerId) => this.receiveBye(peerId),
        setup: (peerId) => this.receiveSetupRequest(peerId),
        kick: (peerId) => this.receiveKick(peerId),
        watch: (peerId, on) => this.watchRequests.next({ peerId, on }),
        text: (peerId, { channel, text }) => {
          // One of us may have changed the channel while it was on its way.
          if (this.inOwnChannel(channel)) this.texts.next({ peerId, text });
        },
        move: (peerId, { to, channel }) => this.receiveMove(peerId, to, channel),
      });

      room.onPeerJoin = (peerId) => this.welcome(peerId, stream);
      room.onPeerLeave = (peerId) => this.peerLeft(peerId);
      room.onPeerStream = (remote, peerId, metadata) => {
        if (isScreen(metadata)) this.screens.next({ peerId, stream: remote });
        else this.attachStream(peerId, remote);
      };

      this.statsTimer = setInterval(() => this.tick(), STATS_INTERVAL_MS);
      this.relayLogTimer = setInterval(
        () => log('relay', formatRelayStatus(takeRelayStatus())),
        RELAY_LOG_INTERVAL_MS,
      );
      this.searching.set(true);
      this.searchTimer = setTimeout(() => this.searching.set(false), SEARCH_MS);
      this.invite.set(invite);
      this.status.set('joined');
      this.joinedAt = performance.now();
      this.audio.playCue('join');
      log('room', 'joined, looking for others');
    } catch (error) {
      log('room', `joining failed: ${error instanceof Error ? error.message : String(error)}`);
      await this.teardown();
      throw error;
    }
  }

  async leave(): Promise<void> {
    log('room', 'leaving');
    this.leaving = true;
    forgetRoom();
    this.audio.playCue('leave');
    await this.sayGoodbye();
    await this.teardown();
  }

  /** Tells everyone this is a real leave, so they drop us right away instead of waiting. */
  private async sayGoodbye(): Promise<void> {
    const sent = this.messages?.bye.send('').catch(() => undefined);
    if (!sent) return;
    await Promise.race([sent, new Promise((resolve) => setTimeout(resolve, GOODBYE_WAIT_MS))]);
  }

  private async checkClock(): Promise<void> {
    const offset = await measureClockOffset();
    this.clockOffset.set(offset);
    log(
      'clock',
      offset === null
        ? 'offset unknown'
        : `own clock is ${Math.abs(offset).toFixed(1)} s ${offset < 0 ? 'behind' : 'ahead of'} the server`,
    );
  }

  private async checkDirect(): Promise<void> {
    const blocked = await directConnectionsBlocked();
    if (this.status() === 'idle') return;
    this.directBlocked.set(blocked === true);
    log(
      'net',
      blocked === null
        ? 'direct connections: unknown'
        : `direct connections: ${blocked ? 'blocked by the browser' : 'possible'}`,
    );
  }

  /** Name and short id, for the log. */
  private label(peerId: string): string {
    const name = this.peers().get(peerId)?.name ?? this.expected().get(peerId)?.name;
    return name ? `${name} (${shortId(peerId)})` : shortId(peerId);
  }

  private receiveRoster(from: string, roster: RosterEntry[]): void {
    const before = this.expected();
    const after = expectFrom(before, roster, this.peers(), performance.now() + EXPECT_MS);
    this.expected.set(after);
    const added = [...after.keys()].filter((id) => !before.has(id));
    if (added.length) {
      const names = added.map((id) => this.label(id)).join(', ');
      log('roster', `${this.label(from)} knows ${names}; connecting to them`);
    }
  }

  private async teardown(): Promise<void> {
    clearInterval(this.statsTimer);
    clearInterval(this.relayLogTimer);
    clearTimeout(this.searchTimer);
    if (this.room) log('relay', formatRelayStatus(takeRelayStatus()));
    // We are the one leaving: the closing connections must not chime as if the others left.
    if (this.room) this.room.onPeerLeave = () => undefined;
    await this.room?.leave().catch(() => undefined);
    this.room = null;
    this.messages = null;
    this.removed = false;
    this.setupAskedAt.clear();
    this.departing.clear();
    this.volumeByName.clear();
    this.expected.set(new Map());
    this.speakingPeers.set(new Set());
    this.searching.set(false);
    this.runtime.forEach((r) => r.playback?.dispose());
    this.runtime.clear();
    await this.audio.stop();
    this.peers.set(new Map());
    this.traffic.set([]);
    this.channelState.set(EMPTY_CHANNEL_STATE);
    this.selectedChannel.set(LOBBY);
    this.invite.set(null);
    this.clockOffset.set(null);
    this.directBlocked.set(false);
    this.status.set('idle');
  }

  setSpeaking(peerId: string, speaking: boolean): void {
    if (this.speakingPeers().has(peerId) === speaking) return;
    this.speakingPeers.update((current) => {
      const next = new Set(current);
      if (speaking) next.add(peerId);
      else next.delete(peerId);
      return next;
    });
  }

  enterChannel(id: string): void {
    this.selectedChannel.set(id);
  }

  /** Returns the id of the new channel. */
  createChannel(): string {
    const channel = newChannel(this.channelState(), `g${randomId(10)}`, Date.now());
    this.broadcastChannel({ op: 'create', channel });
    return channel.id;
  }

  /** An empty name brings the number back. */
  renameChannel(id: string, name: string): void {
    const channel = renamedChannel(this.channelState(), id, name);
    if (channel) this.broadcastChannel({ op: 'create', channel });
  }

  deleteChannel(id: string): void {
    this.broadcastChannel({ op: 'delete', id });
  }

  setVolume(peerId: string, volume: number): void {
    this.patchPeer(peerId, { volume });
    this.keepVolume(peerId);
  }

  /** The volume stays as it is now, rather than being on its way while the slider is pulled. */
  settleVolume(peerId: string): void {
    const volume = this.peers().get(peerId)?.volume;
    if (volume) this.runtimeFor(peerId).volumeBefore = volume;
    this.keepVolume(peerId);
  }

  private keepVolume(peerId: string): void {
    const peer = this.peers().get(peerId);
    const { anonymous, volumeBefore: before } = this.runtimeFor(peerId);
    if (peer?.name && !anonymous) this.volumeByName.set(peer.name, { volume: peer.volume, before });
  }

  /** Stops hearing them, or hears them again as before. The others are not affected. */
  toggleSilence(peerId: string): void {
    this.settleVolume(peerId);
    const silent = this.peers().get(peerId)?.volume === 0;
    this.setVolume(peerId, silent ? (this.runtimeFor(peerId).volumeBefore ?? 100) : 0);
  }

  /** Asks a peer to run the recording setup. Older versions just ignore it. */
  requestSetup(peerId: string): void {
    void this.messages?.setup.send('', { target: peerId });
  }

  private receiveSetupRequest(peerId: string): void {
    const name = this.peers().get(peerId)?.name;
    const now = performance.now();
    const last = this.setupAskedAt.get(peerId);
    if (!name || (last !== undefined && now - last < SETUP_REQUEST_QUIET_MS)) return;
    this.setupAskedAt.set(peerId, now);
    this.setupRequests.next(name);
  }

  /**
   * Asks a peer's app to leave the room. There is no host or server to enforce it: older versions
   * just ignore it, and whoever has the invite link can come back.
   */
  kick(peerId: string): void {
    if (!this.peers().has(peerId)) return;
    log('peer', `removing ${this.label(peerId)} from the room`);
    void this.messages?.kick.send('', { target: peerId });
  }

  private receiveKick(peerId: string): void {
    if (this.removed) return;
    this.removed = true;
    log('room', `removed by ${this.label(peerId)}`);
    this.kicked.next(this.peers().get(peerId)?.name ?? this.i18n.text('peer.anonymous'));
    void this.leave();
  }

  /** Asks a peer's app to change to a channel. Older versions just ignore it. */
  movePeer(peerId: string, to: string): void {
    const peer = this.peers().get(peerId);
    const state = this.channelState();
    if (!peer || resolveChannel(state, peer.channel) === to) return;
    log('peer', `moving ${this.label(peerId)} to another channel`);
    const channel = state.channels.find(({ id }) => id === to) ?? null;
    void this.messages?.move.send({ to, channel }, { target: peerId });
  }

  private receiveMove(peerId: string, to: string, channel: Channel | null): void {
    if (channel) this.applyChannel({ op: 'create', channel });
    const from = this.channel();
    // Someone else may have deleted the channel in the meantime.
    if (to === from || resolveChannel(this.channelState(), to) !== to) return;
    log('room', `moved to another channel by ${this.label(peerId)}`);
    this.enterChannel(to);
    const name = this.peers().get(peerId)?.name ?? this.i18n.text('peer.anonymous');
    this.moved.next({ name, from });
  }

  /** Asks someone who shares their screen to send it to us, or to stop. */
  askToWatch(peerId: string, on: boolean): void {
    if (!this.peers().has(peerId)) return;
    void this.messages?.watch.send({ on }, { target: peerId });
  }

  /**
   * Sends a text to the people in our channel and tells how many of them it went out to. Older
   * versions just ignore it.
   */
  async sendText(text: string): Promise<Reach> {
    const messages = this.messages;
    const here = this.roster().filter((peer) => this.inOwnChannel(peer.channel));
    // Without a name they have not told us their channel yet.
    const connected = here.filter((peer) => !peer.connecting && peer.name !== null);
    const message = { channel: this.channel(), text };
    const sends = messages
      ? connected.map(({ id }) => messages.text.send(message, { target: id }))
      : [];
    const results = await Promise.allSettled(sends);
    const sent = results.filter(({ status }) => status === 'fulfilled').length;
    if (!sent) return 'nobody';
    return sent === here.length ? 'all' : 'some';
  }

  connectionTo(peerId: string): RTCPeerConnection | undefined {
    return this.room?.getPeers()[peerId];
  }

  /**
   * Sends a screen to someone who asked for it, and only to them: older versions would take it
   * for a new voice.
   */
  async sendScreen(peerId: string, stream: MediaStream): Promise<void> {
    markOneWay(stream.getTracks());
    await Promise.all(this.room?.addStream(stream, { target: peerId, metadata: SCREEN }) ?? []);
  }

  analyserFor(peerId: string): AnalyserNode | null {
    return this.runtime.get(peerId)?.playback?.analyser ?? null;
  }

  private broadcastChannel(message: ChannelMessage): void {
    this.applyChannel(message);
    void this.messages?.channel.send(message);
  }

  private applyChannel(message: ChannelMessage): void {
    this.channelState.update((state) => applyChannelMessage(state, message));
  }

  private receiveBye(peerId: string): void {
    log('peer', `${this.label(peerId)} says goodbye`);
    this.departing.add(peerId);
  }

  private welcome(peerId: string, stream: MediaStream): void {
    const announced = this.expected().get(peerId);
    const how = announced ? (announced.lost ? ' again' : ' (others had named them)') : '';
    log('peer', `${this.label(peerId)} connected${how}`);
    const settling = performance.now() - this.joinedAt <= JOIN_CUE_QUIET_MS;
    this.runtimeFor(peerId).arriving = !announced && !settling;
    if (announced) this.forgetExpected(peerId);
    // Until their own info arrives, show what we knew instead of "connecting".
    this.patchPeer(
      peerId,
      announced
        ? {
            name: announced.name,
            muted: announced.muted,
            channel: announced.channel,
            volume: announced.volume,
          }
        : {},
    );
    this.searching.set(false);
    this.watchReachability(peerId);
    const sends = this.room?.addStream(stream, { target: peerId }) ?? [];
    void Promise.allSettled(sends).then(() => this.router.route());
    const target = { target: peerId };
    void this.messages?.channel.send(snapshot(this.channelState()), target);
    void this.messages?.info.send(this.ownInfo(), target);
    void this.messages?.roster.send(rosterFor(this.peers().values(), peerId), target);
  }

  private receiveInfo(peerId: string, raw: PeerInfo): void {
    const info = readInfo(raw);
    if (!info) return;
    if (info.created) this.applyChannel(info.created);
    const { name, muted, channel, sharing } = info;
    const patch: Partial<Peer> = { name, muted, channel, sharing };
    const runtime = this.runtimeFor(peerId);
    const firstInfo = !runtime.introduced;
    runtime.introduced = true;
    runtime.anonymous = info.anonymous;
    if (firstInfo) log('peer', `${shortId(peerId)} is ${name ?? 'unnamed'}`);
    if (firstInfo && name) {
      const twin = lostTwin(this.expected(), name);
      if (twin && twin.id !== peerId) this.forgetExpected(twin.id);
      const kept = info.anonymous ? undefined : this.volumeByName.get(name);
      if (kept) {
        patch.volume = kept.volume;
        runtime.volumeBefore = kept.before;
      }
    }
    this.patchPeer(peerId, patch);
    if (firstInfo && runtime.arriving && this.inOwnChannel(channel)) {
      this.audio.playCue('join');
    }
  }

  private attachStream(peerId: string, stream: MediaStream): void {
    const runtime = this.runtimeFor(peerId);
    log('peer', `${this.label(peerId)} audio ${runtime.playback ? 'replaced' : 'arrived'}`);
    runtime.playback?.dispose();
    runtime.playback = this.audio.createPlayback(stream);
    this.patchPeer(peerId, { hasAudio: true });
    // A replaced stream leaves hasAudio as it was; its new playback still needs the right gain.
    void this.router.route();
  }

  /**
   * A closed or reloaded page ends the connection cleanly, right away. A network drop first
   * goes silent; Trystero keeps announcing until both sides find each other again, and until
   * then the peer stays, marked as connecting.
   */
  private peerLeft(peerId: string): void {
    const peer = this.peers().get(peerId);
    const said = this.departing.delete(peerId);
    const dropped = this.runtime.get(peerId)?.unreachable === true;
    const name = peer?.name;
    if (said || !dropped || !peer || !name) {
      log('peer', `${this.label(peerId)} left${said ? '' : ' without goodbye'}`);
      this.removePeer(peerId);
      return;
    }
    log('peer', `${this.label(peerId)} dropped; keeping the place for a reconnect`);
    this.removePeer(peerId, false);
    this.expected.update((expected) =>
      new Map(expected).set(peerId, {
        id: peerId,
        name,
        muted: peer.muted,
        channel: peer.channel,
        volume: peer.volume,
        lost: true,
        until: performance.now() + RECONNECT_MS,
      }),
    );
  }

  private watchReachability(peerId: string): void {
    const connection = this.room?.getPeers()[peerId];
    if (!connection) return;
    const runtime = this.runtimeFor(peerId);
    const update = () => {
      const state = connection.iceConnectionState;
      log('ice', `${this.label(peerId)} ${state}`);
      if (state === 'disconnected' || state === 'failed') runtime.unreachable = true;
      else if (state === 'connected' || state === 'completed') runtime.unreachable = false;
    };
    connection.addEventListener('iceconnectionstatechange', update);
  }

  private forgetExpected(peerId: string): void {
    this.expected.update((expected) => without(expected, peerId));
  }

  private removePeer(peerId: string, cue = true): void {
    const peer = this.peers().get(peerId);
    if (cue && peer && this.inOwnChannel(peer.channel)) this.audio.playCue('leave');
    this.runtime.get(peerId)?.playback?.dispose();
    this.runtime.delete(peerId);
    this.setSpeaking(peerId, false);
    this.peers.update((peers) => without(peers, peerId));
  }

  /** Chimes are only for what happens in the channel we are in. */
  private inOwnChannel(channel: string): boolean {
    return resolveChannel(this.channelState(), channel) === this.channel();
  }

  private cueChannelMoves(
    joined: boolean,
    own: string,
    state: ChannelState,
    peers: ReadonlyMap<string, Peer>,
  ): void {
    if (!joined) {
      this.presence = null;
      return;
    }
    const next = presenceIn(own, state, peers.values());
    const cue = channelCue(this.presence, next);
    if (cue) this.audio.playCue(cue);
    this.presence = next;
  }

  private runtimeFor(peerId: string): PeerRuntime {
    let runtime = this.runtime.get(peerId);
    if (!runtime) {
      runtime = {};
      this.runtime.set(peerId, runtime);
    }
    return runtime;
  }

  private patchPeer(peerId: string, patch: Partial<Peer>): void {
    this.runtimeFor(peerId);
    this.peers.update((peers) => {
      const current = peers.get(peerId) ?? {
        id: peerId,
        name: null,
        muted: false,
        channel: LOBBY,
        sharing: false,
        hasAudio: false,
        volume: 100,
        stats: null,
        connecting: false,
      };
      return new Map(peers).set(peerId, { ...current, ...patch });
    });
  }

  /** Who hears whom right now, for the audio router. */
  private routing(): Routing {
    const connections = this.room?.getPeers() ?? {};
    return {
      track: this.audio.sendStream()?.getAudioTracks()[0],
      peers: this.peerList().map(({ id, channel, volume }) => ({
        audible: this.inOwnChannel(channel),
        volume,
        playback: this.runtime.get(id)?.playback,
        connection: connections[id],
      })),
    };
  }

  private tick(): void {
    this.giveUpOnStale();
    void this.updateStats();
  }

  /** Stops waiting for peers whose time to connect is up. */
  private giveUpOnStale(): void {
    const { kept, gone } = dropStale(this.expected(), performance.now());
    if (!gone.length) return;
    for (const peer of gone) {
      const who = `${peer.name} (${shortId(peer.id)})`;
      log(
        'roster',
        peer.lost
          ? `${who} did not come back`
          : `gave up on ${who}: others see them, but no connection to us came up`,
      );
    }
    this.expected.set(kept);
    // Only now is it clear that a dropped peer is not coming back.
    if (gone.some((peer) => peer.lost && this.inOwnChannel(peer.channel))) {
      this.audio.playCue('leave');
    }
  }

  private async updateStats(): Promise<void> {
    const room = this.room;
    if (!room) return;
    const connections = room.getPeers();
    const updates = await this.statsPoller.poll(connections);
    if (this.room !== room) return;
    // Alone in the room nothing flows, which is worth showing; otherwise there was no round.
    if (updates.size || !Object.keys(connections).length) {
      const links = [...updates.values()].map(({ link }) => link);
      this.traffic.update((traffic) => addRound(traffic, links));
    }
    if (!updates.size) return;
    this.peers.update((peers) => {
      const next = new Map(peers);
      updates.forEach((stats, peerId) => {
        const peer = next.get(peerId);
        if (!peer) return;
        if (stats.route && stats.route !== peer.stats?.route) {
          log('peer', `${this.label(peerId)} route ${stats.route}`);
        }
        next.set(peerId, { ...peer, stats });
      });
      return next;
    });
  }
}

function isScreen(metadata: unknown): boolean {
  return (metadata as Partial<typeof SCREEN> | undefined)?.kind === SCREEN.kind;
}

function without<T>(map: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> {
  const next = new Map(map);
  next.delete(key);
  return next;
}
