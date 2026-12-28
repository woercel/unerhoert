import { Injectable, computed, inject, signal } from '@angular/core';
import { AudioEngine, Playback } from '../audio/audio-engine';
import { LOBBY } from '../channels/channel-state';
import { Channels } from '../channels/channels';
import { log, shortId } from '../diagnostics/log';
import type { ReceivedInfo } from './room-messages';
import { ExpectedPeer, RosterEntry, dropStale, expectFrom, lostTwin } from './roster';
import { PeerStats } from './stats/peer-stats';

/** A peer named in a roster that has not connected by then is given up on. */
const EXPECT_MS = 15_000;
/**
 * How long a peer whose connection dropped keeps its place. Trystero has already waited about
 * 5 s of silence by then, so this covers network outages of up to about 20 s.
 */
const RECONNECT_MS = 15_000;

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

/**
 * Everyone else in the room: who is here, still connecting or gone for a moment, who is speaking
 * and how loud we hear them. The room tells what happens on the connections.
 */
@Injectable({ providedIn: 'root' })
export class Peers {
  private readonly audio = inject(AudioEngine);
  private readonly channels = inject(Channels);

  private readonly runtime = new Map<string, PeerRuntime>();
  /** Peers that said goodbye; their connection closing is a real leave, not a drop. */
  private readonly departing = new Set<string>();
  /** A reloaded page comes back under a new peer id; its volume follows the name. */
  private readonly volumeByName = new Map<string, { volume: number; before?: number }>();
  /** Peers others told us about that we are still connecting to. */
  private readonly expected = signal<ReadonlyMap<string, ExpectedPeer>>(new Map());

  /** Everyone we are connected to. */
  readonly byId = signal<ReadonlyMap<string, Peer>>(new Map());
  readonly list = computed(() => [...this.byId().values()]);
  /** The others in our channel. */
  readonly inChannel = computed(() =>
    this.list().filter((peer) => this.channels.isCurrent(peer.channel)),
  );
  /** Everyone in the room as far as we know, including those still connecting. */
  readonly roster = computed<Peer[]>(() => [
    ...this.list(),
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
  readonly speaking = signal<ReadonlySet<string>>(new Set());
  /** Someone in our channel, us included, is talking right now. */
  readonly anyoneSpeaking = computed(() => {
    if (this.audio.speaking()) return true;
    const speaking = this.speaking();
    return this.inChannel().some((peer) => speaking.has(peer.id));
  });

  setSpeaking(peerId: string, speaking: boolean): void {
    if (this.speaking().has(peerId) === speaking) return;
    this.speaking.update((current) => {
      const next = new Set(current);
      if (speaking) next.add(peerId);
      else next.delete(peerId);
      return next;
    });
  }

  setVolume(peerId: string, volume: number): void {
    this.patch(peerId, { volume });
    this.keepVolume(peerId);
  }

  /** The volume stays as it is now, rather than being on its way while the slider is pulled. */
  settleVolume(peerId: string): void {
    const volume = this.byId().get(peerId)?.volume;
    if (volume) this.runtimeFor(peerId).volumeBefore = volume;
    this.keepVolume(peerId);
  }

  /** Stops hearing them, or hears them again as before. The others are not affected. */
  toggleSilence(peerId: string): void {
    this.settleVolume(peerId);
    const silent = this.byId().get(peerId)?.volume === 0;
    this.setVolume(peerId, silent ? (this.runtimeFor(peerId).volumeBefore ?? 100) : 0);
  }

  playbackFor(peerId: string): Playback | undefined {
    return this.runtime.get(peerId)?.playback;
  }

  /** Name and short id, for the log. */
  label(peerId: string): string {
    const name = this.byId().get(peerId)?.name ?? this.expected().get(peerId)?.name;
    return name ? `${name} (${shortId(peerId)})` : shortId(peerId);
  }

  /** The connection to them is up. With `quiet` they do not count as new to the room. */
  add(peerId: string, connection: RTCPeerConnection | undefined, quiet: boolean): void {
    const announced = this.expected().get(peerId);
    const how = announced ? (announced.lost ? ' again' : ' (others had named them)') : '';
    log('peer', `${this.label(peerId)} connected${how}`);
    this.runtimeFor(peerId).arriving = !announced && !quiet;
    if (announced) this.forgetExpected(peerId);
    // Until their own info arrives, show what we knew instead of "connecting".
    this.patch(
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
    if (connection) this.watchReachability(peerId, connection);
  }

  /** They told us about themselves. Returns whether they are new to the room. */
  introduce(peerId: string, info: ReceivedInfo): boolean {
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
    this.patch(peerId, patch);
    return firstInfo && runtime.arriving === true;
  }

  /** They told us who else is here. */
  expectOthers(peerId: string, roster: RosterEntry[]): void {
    const before = this.expected();
    const after = expectFrom(before, roster, this.byId(), performance.now() + EXPECT_MS);
    this.expected.set(after);
    const added = [...after.keys()].filter((id) => !before.has(id));
    if (added.length) {
      const names = added.map((id) => this.label(id)).join(', ');
      log('roster', `${this.label(peerId)} knows ${names}; connecting to them`);
    }
  }

  attachAudio(peerId: string, stream: MediaStream): void {
    const runtime = this.runtimeFor(peerId);
    log('peer', `${this.label(peerId)} audio ${runtime.playback ? 'replaced' : 'arrived'}`);
    runtime.playback?.dispose();
    runtime.playback = this.audio.createPlayback(stream);
    this.patch(peerId, { hasAudio: true });
  }

  setStats(measured: ReadonlyMap<string, PeerStats>): void {
    if (!measured.size) return;
    this.byId.update((peers) => {
      const next = new Map(peers);
      measured.forEach((stats, peerId) => {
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

  noteGoodbye(peerId: string): void {
    log('peer', `${this.label(peerId)} says goodbye`);
    this.departing.add(peerId);
  }

  /**
   * A closed or reloaded page ends the connection cleanly, right away. A network drop first
   * goes silent; Trystero keeps announcing until both sides find each other again, and until
   * then the peer stays, marked as connecting. Returns the peer if they are gone for good.
   */
  disconnect(peerId: string): Peer | undefined {
    const peer = this.byId().get(peerId);
    const said = this.departing.delete(peerId);
    const dropped = this.runtime.get(peerId)?.unreachable === true;
    const name = peer?.name;
    if (said || !dropped || !peer || !name) {
      log('peer', `${this.label(peerId)} left${said ? '' : ' without goodbye'}`);
      this.remove(peerId);
      return peer;
    }
    log('peer', `${this.label(peerId)} dropped; keeping the place for a reconnect`);
    this.remove(peerId);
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
    return undefined;
  }

  /** Stops waiting for peers whose time to connect is up. Returns those who had been here. */
  giveUpOnStale(): ExpectedPeer[] {
    const { kept, gone } = dropStale(this.expected(), performance.now());
    if (!gone.length) return [];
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
    return gone.filter((peer) => peer.lost);
  }

  /** Stops hearing everyone. The list stays for as long as the room is still on screen. */
  stop(): void {
    this.departing.clear();
    this.volumeByName.clear();
    this.expected.set(new Map());
    this.speaking.set(new Set());
    this.runtime.forEach((runtime) => runtime.playback?.dispose());
    this.runtime.clear();
  }

  clear(): void {
    this.byId.set(new Map());
  }

  private keepVolume(peerId: string): void {
    const peer = this.byId().get(peerId);
    const { anonymous, volumeBefore: before } = this.runtimeFor(peerId);
    if (peer?.name && !anonymous) this.volumeByName.set(peer.name, { volume: peer.volume, before });
  }

  private watchReachability(peerId: string, connection: RTCPeerConnection): void {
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

  private remove(peerId: string): void {
    this.runtime.get(peerId)?.playback?.dispose();
    this.runtime.delete(peerId);
    this.setSpeaking(peerId, false);
    this.byId.update((peers) => without(peers, peerId));
  }

  private runtimeFor(peerId: string): PeerRuntime {
    let runtime = this.runtime.get(peerId);
    if (!runtime) {
      runtime = {};
      this.runtime.set(peerId, runtime);
    }
    return runtime;
  }

  private patch(peerId: string, patch: Partial<Peer>): void {
    this.runtimeFor(peerId);
    this.byId.update((peers) => {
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
}

function without<T>(map: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> {
  const next = new Map(map);
  next.delete(key);
  return next;
}
