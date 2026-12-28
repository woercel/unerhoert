import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AudioEngine } from '../audio/audio-engine';
import { Channels } from '../channels/channels';
import { I18n } from '../i18n/language';
import { Peers } from '../net/peers';
import { RoomService } from '../net/room';
import { Settings } from '../settings';
import { ChatMessage, append, cleanText } from './chat-log';

/** Several messages at once chime once. */
const CUE_QUIET_MS = 1000;
/** How long a new message shows while the chat is closed. */
const FRESH_MS = 8000;

/**
 * Text messages within the own channel. They reach whoever is in the channel at that moment and
 * are kept nowhere but in the open tabs, until each of them leaves the room.
 */
@Injectable({ providedIn: 'root' })
export class Chat {
  private readonly room = inject(RoomService);
  private readonly peers = inject(Peers);
  private readonly channels = inject(Channels);
  private readonly settings = inject(Settings);
  private readonly audio = inject(AudioEngine);
  private readonly i18n = inject(I18n);

  private readonly log = signal<readonly ChatMessage[]>([]);
  private lastId = 0;
  private lastCueAt = -Infinity;
  /** What is typed but not sent yet, and the channel it is meant for; the latest comes first. */
  private drafts: { channel: string; text: string }[] = [];
  private freshTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * What was written in the channel we are in, as far as we were there. Messages of a deleted
   * channel go to the lobby, like the people.
   */
  readonly messages = computed(() =>
    this.log().filter(({ channel }) => this.channels.isCurrent(channel)),
  );
  readonly open = signal(false);
  readonly unread = computed(() => this.messages().filter(({ unread }) => unread).length);
  /** The message that has just come in while the chat is closed. */
  readonly fresh = signal<ChatMessage | null>(null);

  constructor() {
    this.room.texts.subscribe(({ peerId, text }) => {
      const name = this.peers.byId().get(peerId)?.name;
      const message = this.add(peerId, name ?? this.i18n.text('peer.anonymous'), text);
      if (!this.open()) this.showFresh(message);
      this.cue();
    });
    effect(() => {
      if (this.room.status() !== 'joined') untracked(() => this.forget());
    });
    effect(() => {
      if (this.open() && this.unread()) untracked(() => this.markRead());
    });
    effect(() => {
      this.channels.current();
      this.open();
      this.fresh.set(null);
    });
  }

  /** Returns whether there was anything to send. */
  send(input: string): boolean {
    const text = cleanText(input);
    if (!text) return false;
    this.saveDraft('');
    const { id } = this.add(
      null,
      this.settings.name().trim() || this.i18n.text('peer.anonymous'),
      text,
    );
    void this.room.sendText(text).then((reach) => {
      if (reach !== 'all') this.markMissed(id, reach);
    });
    return true;
  }

  saveDraft(text: string): void {
    const shown = this.draftHere();
    this.drafts = this.drafts.filter((draft) => draft !== shown);
    if (text) this.drafts.unshift({ channel: this.channels.current(), text });
  }

  /** What was typed here before, also if it was in a channel that is deleted by now. */
  savedDraft(): string {
    return this.draftHere()?.text ?? '';
  }

  private draftHere() {
    return this.drafts.find(({ channel }) => this.channels.isCurrent(channel));
  }

  private forget(): void {
    this.log.set([]);
    this.drafts = [];
    this.open.set(false);
    this.fresh.set(null);
  }

  private markRead(): void {
    this.log.update((log) =>
      log.map((entry) =>
        this.channels.isCurrent(entry.channel) ? { ...entry, unread: false } : entry,
      ),
    );
  }

  private showFresh(message: ChatMessage): void {
    this.fresh.set(message);
    clearTimeout(this.freshTimer);
    this.freshTimer = setTimeout(() => this.fresh.set(null), FRESH_MS);
  }

  private markMissed(id: number, missed: 'some' | 'nobody'): void {
    this.log.update((log) => log.map((entry) => (entry.id === id ? { ...entry, missed } : entry)));
  }

  private add(from: string | null, name: string, text: string): ChatMessage {
    const channel = this.channels.current();
    const unread = from !== null;
    const message = { id: ++this.lastId, channel, from, name, text, at: Date.now(), unread };
    this.log.update((log) => append(log, message));
    return message;
  }

  private cue(): void {
    // Over speakers it would end up in the measurement of the recording setup.
    if (this.audio.holdBack()) return;
    const now = performance.now();
    if (!this.settings.chatSound() || now - this.lastCueAt < CUE_QUIET_MS) return;
    this.lastCueAt = now;
    this.audio.playCue('message');
  }
}
