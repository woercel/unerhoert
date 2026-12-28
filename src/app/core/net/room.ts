import { DOCUMENT, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Room } from '@trystero-p2p/nostr';
import { Subject } from 'rxjs';
import { AudioEngine } from '../audio/audio-engine';
import { ChannelPresence, channelCue, presenceIn } from '../channels/channel-cues';
import {
  Channel,
  ChannelMessage,
  ChannelState,
  LOBBY,
  newChannel,
  renamedChannel,
  snapshot,
} from '../channels/channel-state';
import { Channels } from '../channels/channels';
import { log, shortId } from '../diagnostics/log';
import { I18n } from '../i18n/language';
import { Invite, Rendezvous, randomId } from '../invite';
import { Resume, forgetRoom, rememberRoom } from '../last-room';
import { loadChunk } from '../load-chunk';
import { Settings } from '../settings';
import { AudioRouter, Routing } from './audio-router';
import { NetworkCheck } from './network-check';
import { Peer, Peers } from './peers';
import {
  enterSignalling,
  expireOffers,
  formatRelayStatus,
  installRelaySocketPatches,
  leaveSignalling,
  takeRelayStatus,
} from './relay-sockets';
import { PeerInfo, RoomMessages, openMessages, readInfo } from './room-messages';
import { rosterFor } from './roster';
import { RoomStats } from './stats/room-stats';
import { installOneWayPatch, markOneWay } from './webrtc/one-way';
import { installRemoteSdpPatches } from './webrtc/remote-sdp';

const APP_ID = 'hifi-p2p-voice/v1';
const STATS_INTERVAL_MS = 1000;
/** Peers already in the room are discovered one by one right after joining; no chime for those. */
const JOIN_CUE_QUIET_MS = 4000;
/** How long a fresh join counts as still looking around before it says nobody is here. */
const SEARCH_MS = 5000;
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

@Injectable({ providedIn: 'root' })
export class RoomService {
  private readonly settings = inject(Settings);
  private readonly audio = inject(AudioEngine);
  private readonly i18n = inject(I18n);
  private readonly channels = inject(Channels);
  private readonly peers = inject(Peers);
  private readonly network = inject(NetworkCheck);
  private readonly stats = inject(RoomStats);

  private room: Room | null = null;
  private messages: RoomMessages | null = null;
  private readonly router = new AudioRouter(() => this.routing());
  /** Two people may remove us at the same time; we only leave once. */
  private removed = false;
  /** On our way out; changes from then on must not bring the forgotten room back. */
  private leaving = false;
  /** When each peer last asked us to set up the recording. */
  private readonly setupAskedAt = new Map<string, number>();
  private statsTimer: ReturnType<typeof setInterval> | undefined;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private relayLogTimer: ReturnType<typeof setInterval> | undefined;
  private joinedAt = 0;
  private presence: ChannelPresence | null = null;

  readonly status = signal<RoomStatus>('idle');
  readonly invite = signal<Invite | null>(null);
  /** Right after joining nobody has answered yet; that does not mean the room is empty. */
  readonly searching = signal(false);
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

  /** How the connection to the room is doing, for the status dot in the header. */
  readonly health = computed<'offline' | 'connecting' | 'connected'>(() => {
    if (this.network.offline()) return 'offline';
    const connecting = this.searching() || this.peers.roster().some((peer) => peer.connecting);
    return connecting ? 'connecting' : 'connected';
  });
  /**
   * Everything the audio routing depends on, as one comparable value: who we hear, how loud,
   * and whether there is playback to set. Stats arriving every second leave it unchanged.
   */
  private readonly routeInputs = computed(() => {
    return this.peers
      .list()
      .map((peer) => {
        const audible = this.channels.isCurrent(peer.channel);
        return `${peer.id}:${audible}:${peer.volume}:${peer.hasAudio}`;
      })
      .join('|');
  });
  private readonly ownInfo = computed<PeerInfo>(() => {
    const channel = this.channels.currentChannel();
    const name = this.settings.name().trim();
    return {
      name: name || this.i18n.text('peer.anonymous'),
      anonymous: !name,
      muted: this.audio.silent(),
      channel: this.channels.current(),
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
      const own = this.channels.current();
      const state = this.channels.state();
      const peers = this.peers.byId();
      untracked(() => this.cueChannelMoves(joined, own, state, peers));
    });

    effect(() => {
      const invite = this.invite();
      const resume = { muted: this.audio.muted(), channel: this.channels.currentChannel() };
      if (this.status() === 'joined' && invite && !this.leaving) rememberRoom(invite, resume);
    });

    const window = inject(DOCUMENT).defaultView;
    window?.addEventListener('pagehide', () => {
      const room = this.room;
      void this.sayGoodbye().then(() => room?.leave());
    });
  }

  /** With `resume` we come back the way we were before a reload, before anyone can hear us. */
  async join(invite: Invite, testTone: boolean, resume: Resume | null = null): Promise<void> {
    this.status.set('joining');
    this.leaving = false;
    if (resume) this.audio.muted.set(resume.muted);
    if (resume?.channel) {
      // Waiting for the others to tell us about it would leave us talking in the lobby until then.
      this.channels.apply({ op: 'create', channel: resume.channel });
      this.channels.enter(resume.channel.id);
    }
    log('room', `joining via ${invite.via}${testTone ? ' with test tone' : ''}`);
    this.network.start();
    try {
      const stream = await this.audio.start(testTone);
      const { joinRoom, selfId } = await loadChunk(STRATEGIES[invite.via]);
      log('room', `own peer id ${shortId(selfId)}`);
      enterSignalling();
      const room = joinRoom({ appId: APP_ID, password: invite.password }, invite.room, {
        onJoinError: ({ peerId, error }) => {
          log('trystero', `${shortId(peerId)}: ${error}`);
          // A VPN extension may have been switched on since we joined.
          void this.network.checkDirect();
        },
      });
      this.room = room;

      this.messages = openMessages(room, {
        info: (peerId, info) => this.receiveInfo(peerId, info),
        channel: (message) => this.channels.apply(message),
        roster: (peerId, roster) => this.peers.expectOthers(peerId, roster),
        bye: (peerId) => this.peers.noteGoodbye(peerId),
        setup: (peerId) => this.receiveSetupRequest(peerId),
        kick: (peerId) => this.receiveKick(peerId),
        watch: (peerId, on) => this.watchRequests.next({ peerId, on }),
        text: (peerId, { channel, text }) => {
          // One of us may have changed the channel while it was on its way.
          if (this.channels.isCurrent(channel)) this.texts.next({ peerId, text });
        },
        move: (peerId, { to, channel }) => this.receiveMove(peerId, to, channel),
      });

      room.onPeerJoin = (peerId) => this.welcome(peerId, stream);
      room.onPeerLeave = (peerId) => this.peerLeft(peerId);
      room.onPeerStream = (remote, peerId, metadata) => {
        if (isScreen(metadata)) this.screens.next({ peerId, stream: remote });
        else this.receiveVoice(peerId, remote);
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
    leaveSignalling();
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
    this.searching.set(false);
    this.peers.stop();
    await this.audio.stop();
    this.peers.clear();
    this.stats.reset();
    this.channels.reset();
    this.invite.set(null);
    this.network.reset();
    this.status.set('idle');
  }

  /** Returns the id of the new channel. */
  createChannel(): string {
    const channel = newChannel(this.channels.state(), `g${randomId(10)}`, Date.now());
    this.broadcastChannel({ op: 'create', channel });
    return channel.id;
  }

  /** An empty name brings the number back. */
  renameChannel(id: string, name: string): void {
    const channel = renamedChannel(this.channels.state(), id, name);
    if (channel) this.broadcastChannel({ op: 'create', channel });
  }

  deleteChannel(id: string): void {
    this.broadcastChannel({ op: 'delete', id });
  }

  /** Asks a peer to run the recording setup. Older versions just ignore it. */
  requestSetup(peerId: string): void {
    void this.messages?.setup.send('', { target: peerId });
  }

  private receiveSetupRequest(peerId: string): void {
    const name = this.peers.byId().get(peerId)?.name;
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
    if (!this.peers.byId().has(peerId)) return;
    log('peer', `removing ${this.peers.label(peerId)} from the room`);
    void this.messages?.kick.send('', { target: peerId });
  }

  private receiveKick(peerId: string): void {
    if (this.removed) return;
    this.removed = true;
    log('room', `removed by ${this.peers.label(peerId)}`);
    this.kicked.next(this.peers.byId().get(peerId)?.name ?? this.i18n.text('peer.anonymous'));
    void this.leave();
  }

  /** Asks a peer's app to change to a channel. Older versions just ignore it. */
  movePeer(peerId: string, to: string): void {
    const peer = this.peers.byId().get(peerId);
    if (!peer || this.channels.resolve(peer.channel) === to) return;
    log('peer', `moving ${this.peers.label(peerId)} to another channel`);
    const channel = this.channels.state().channels.find(({ id }) => id === to) ?? null;
    void this.messages?.move.send({ to, channel }, { target: peerId });
  }

  private receiveMove(peerId: string, to: string, channel: Channel | null): void {
    if (channel) this.channels.apply({ op: 'create', channel });
    const from = this.channels.current();
    // Someone else may have deleted the channel in the meantime.
    if (to === from || this.channels.resolve(to) !== to) return;
    log('room', `moved to another channel by ${this.peers.label(peerId)}`);
    this.channels.enter(to);
    const name = this.peers.byId().get(peerId)?.name ?? this.i18n.text('peer.anonymous');
    this.moved.next({ name, from });
  }

  /** Asks someone who shares their screen to send it to us, or to stop. */
  askToWatch(peerId: string, on: boolean): void {
    if (!this.peers.byId().has(peerId)) return;
    void this.messages?.watch.send({ on }, { target: peerId });
  }

  /**
   * Sends a text to the people in our channel and tells how many of them it went out to. Older
   * versions just ignore it.
   */
  async sendText(text: string): Promise<Reach> {
    const messages = this.messages;
    const here = this.peers.roster().filter((peer) => this.channels.isCurrent(peer.channel));
    // Without a name they have not told us their channel yet.
    const connected = here.filter((peer) => !peer.connecting && peer.name !== null);
    const message = { channel: this.channels.current(), text };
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

  private broadcastChannel(message: ChannelMessage): void {
    this.channels.apply(message);
    void this.messages?.channel.send(message);
  }

  private welcome(peerId: string, stream: MediaStream): void {
    const room = this.room;
    const settling = performance.now() - this.joinedAt <= JOIN_CUE_QUIET_MS;
    this.peers.add(peerId, room?.getPeers()[peerId], settling);
    this.searching.set(false);
    const sends = room?.addStream(stream, { target: peerId }) ?? [];
    void Promise.allSettled(sends).then(() => this.router.route());
    const target = { target: peerId };
    void this.messages?.channel.send(snapshot(this.channels.state()), target);
    void this.messages?.info.send(this.ownInfo(), target);
    void this.messages?.roster.send(rosterFor(this.peers.list(), peerId), target);
  }

  private receiveInfo(peerId: string, raw: PeerInfo): void {
    const info = readInfo(raw);
    if (!info) return;
    if (info.created) this.channels.apply(info.created);
    const isNew = this.peers.introduce(peerId, info);
    if (isNew && this.channels.isCurrent(info.channel)) this.audio.playCue('join');
  }

  private receiveVoice(peerId: string, stream: MediaStream): void {
    this.peers.attachAudio(peerId, stream);
    // A replaced stream leaves hasAudio as it was; its new playback still needs the right gain.
    void this.router.route();
  }

  private peerLeft(peerId: string): void {
    expireOffers(peerId);
    const gone = this.peers.disconnect(peerId);
    if (gone && this.channels.isCurrent(gone.channel)) this.audio.playCue('leave');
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

  /** Who hears whom right now, for the audio router. */
  private routing(): Routing {
    const connections = this.room?.getPeers() ?? {};
    return {
      track: this.audio.sendStream()?.getAudioTracks()[0],
      peers: this.peers.list().map(({ id, channel, volume }) => ({
        audible: this.channels.isCurrent(channel),
        volume,
        playback: this.peers.playbackFor(id),
        connection: connections[id],
      })),
    };
  }

  private tick(): void {
    const gone = this.peers.giveUpOnStale();
    // Only now is it clear that a dropped peer is not coming back.
    if (gone.some((peer) => this.channels.isCurrent(peer.channel))) this.audio.playCue('leave');
    void this.measure();
  }

  private async measure(): Promise<void> {
    const room = this.room;
    if (!room) return;
    this.peers.setStats(await this.stats.measure(room.getPeers(), () => this.room === room));
  }
}

function isScreen(metadata: unknown): boolean {
  return (metadata as Partial<typeof SCREEN> | undefined)?.kind === SCREEN.kind;
}
