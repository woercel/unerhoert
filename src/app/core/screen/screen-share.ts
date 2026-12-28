import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AudioEngine, Playback } from '../audio/audio-engine';
import { log, shortId } from '../diagnostics/log';
import { Peers } from '../net/peers';
import { RoomService } from '../net/room';
import { Settings } from '../settings';
import { ScreenSender, Viewers } from './screen-sender';
import { SCREEN_FPS } from './screen-size';

/** A shared window can be resized at any time and no event tells us. */
const FIT_INTERVAL_MS = 1000;

/** Options newer than TypeScript's own types; browsers without them ignore them. */
type DisplayOptions = DisplayMediaStreamOptions & {
  selfBrowserSurface?: 'include' | 'exclude';
  surfaceSwitching?: 'include' | 'exclude';
  systemAudio?: 'include' | 'exclude';
  windowAudio?: 'exclude' | 'window' | 'system';
};

function displayOptions(sound: boolean): DisplayOptions {
  return {
    // No size here: asking for one could crop or stretch. The sender scales it down instead.
    video: { frameRate: { ideal: SCREEN_FPS, max: SCREEN_FPS } },
    audio: sound && { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    selfBrowserSurface: 'exclude',
    surfaceSwitching: 'include',
    // The sound of the whole system contains everyone's voices; they would hear themselves.
    systemAudio: 'exclude',
    windowAudio: 'exclude',
  };
}

const sameViewers = (a: Viewers, b: Viewers) =>
  a.size === b.size && [...a].every(([id, request]) => b.get(id) === request);

/** On a Mac the system can keep the browser from recording. Cancelling has the same error name. */
export function deniedBySystem(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    error.name === 'NotAllowedError' &&
    /by system/i.test(error.message)
  );
}

/**
 * Showing our screen and watching someone else's, both only within the own channel. A picture is
 * sent once someone asks to see it. Everyone watches one screen at a time.
 */
@Injectable({ providedIn: 'root' })
export class ScreenShare {
  private readonly room = inject(RoomService);
  private readonly peers = inject(Peers);
  private readonly settings = inject(Settings);
  private readonly audio = inject(AudioEngine);

  /** Phones on Android can watch but not share. */
  readonly supported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);

  private readonly capture = signal<MediaStream | null>(null);
  private picking = false;
  /** Who asked to see our screen. They may be in another channel by now. */
  private readonly asked = signal<Viewers>(new Map());
  private requests = 0;
  private readonly sender = new ScreenSender({
    connection: (peerId) => this.room.connectionTo(peerId),
    add: (peerId, stream) => this.room.sendScreen(peerId, stream),
  });

  readonly sharing = computed(() => this.capture() !== null);
  private readonly viewers = computed<Viewers>(
    () => {
      if (!this.sharing()) return new Map();
      const here = new Set(this.peers.inChannel().map(({ id }) => id));
      return new Map([...this.asked()].filter(([id]) => here.has(id)));
    },
    { equal: sameViewers },
  );
  readonly viewerCount = computed(() => this.viewers().size);

  /** Everyone in our channel who shows their screen right now. */
  readonly sharers = computed(() => this.peers.inChannel().filter((peer) => peer.sharing));
  /** Whose screen we look at. */
  readonly watched = signal<string | null>(null);
  readonly watchedPeer = computed(
    () => this.sharers().find((peer) => peer.id === this.watched()) ?? null,
  );
  /** Their picture, null until it arrives. */
  readonly picture = signal<MediaStream | null>(null);
  private readonly sound = signal<Playback | null>(null);
  readonly hasSound = computed(() => this.sound() !== null);
  readonly silenced = signal(false);

  constructor() {
    this.room.watchRequests.subscribe(({ peerId, on }) => this.receiveRequest(peerId, on));
    this.room.screens.subscribe(({ peerId, stream }) => this.receivePicture(peerId, stream));

    effect(() => {
      const [capture, viewers] = [this.capture(), this.viewers()];
      untracked(() => void this.sender.update(capture, viewers));
    });
    effect((onCleanup) => {
      if (!this.sharing()) return;
      const fit = () => void this.sender.fit(this.settings.screenHeight());
      untracked(fit);
      const timer = setInterval(fit, FIT_INTERVAL_MS);
      onCleanup(() => clearInterval(timer));
    });
    // They stopped, left or one of us changed the channel.
    effect(() => {
      if (this.watched() !== null && !this.watchedPeer()) untracked(() => this.stopWatching());
    });
    effect(() => {
      const silenced = this.silenced();
      this.sound()?.setGain(silenced ? 0 : 1);
    });
    effect(() => {
      const present = this.peers.byId();
      untracked(() => {
        const asked = this.asked();
        const left = new Map([...asked].filter(([id]) => present.has(id)));
        if (left.size !== asked.size) this.asked.set(left);
      });
    });
    effect(() => {
      if (this.room.status() !== 'joined') untracked(() => this.stop());
    });
  }

  /** Lets the browser ask what to show. Rejects if that fails; cancelling is not a failure. */
  async start(): Promise<void> {
    if (this.sharing() || this.picking) return;
    this.picking = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia(
        displayOptions(this.settings.screenSound()),
      );
      if (this.room.status() !== 'joined') {
        stopTracks(stream);
        return;
      }
      const [track] = stream.getVideoTracks();
      const { width, height } = track.getSettings();
      const sound = stream.getAudioTracks().length ? ' with sound' : '';
      log('screen', `sharing ${width}x${height}${sound}`);
      // The browser has its own button to end it.
      track.addEventListener('ended', () => {
        if (this.capture() === stream) this.stop();
      });
      this.capture.set(stream);
      this.room.sharing.set(true);
    } catch (error) {
      const refused = error instanceof DOMException && error.name === 'NotAllowedError';
      if (refused && !deniedBySystem(error)) return;
      log('screen', `capture failed: ${String(error)}`);
      throw error;
    } finally {
      this.picking = false;
    }
  }

  stop(): void {
    const capture = this.capture();
    if (!capture) return;
    log('screen', 'stopped sharing');
    this.capture.set(null);
    this.asked.set(new Map());
    this.room.sharing.set(false);
    stopTracks(capture);
  }

  watch(peerId: string): void {
    if (this.watched() === peerId) return;
    this.stopWatching();
    log('screen', `watching ${shortId(peerId)}`);
    this.watched.set(peerId);
    this.room.askToWatch(peerId, true);
  }

  stopWatching(): void {
    const peerId = this.watched();
    if (peerId === null) return;
    this.watched.set(null);
    this.show(null);
    this.room.askToWatch(peerId, false);
  }

  private receiveRequest(peerId: string, on: boolean): void {
    if (!this.sharing()) return;
    this.asked.update((asked) => {
      const next = new Map(asked);
      // Off and on can both arrive before an effect runs, as those are slow in a hidden tab.
      if (on) next.set(peerId, ++this.requests);
      else next.delete(peerId);
      return next;
    });
  }

  /** Only what we asked for is shown; anything else came too late or uninvited. */
  private receivePicture(peerId: string, stream: MediaStream): void {
    if (peerId === this.watched()) this.show(stream);
  }

  private show(stream: MediaStream | null): void {
    this.sound()?.dispose();
    const audio = stream?.getAudioTracks() ?? [];
    this.sound.set(audio.length ? this.audio.createPlayback(new MediaStream(audio)) : null);
    this.picture.set(stream);
  }
}

function stopTracks(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}
