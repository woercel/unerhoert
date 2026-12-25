import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AudioEngine } from '../audio/audio-engine';
import { resolveChannel } from '../channels/channel-state';
import { I18n } from '../i18n/language';
import { RoomService } from '../net/room';
import { Settings } from '../settings';
import { ChatMessage, append, cleanText } from './chat-log';

/** Several messages at once chime once. */
const CUE_QUIET_MS = 1000;

/**
 * Text messages within the own channel. They reach whoever is in the channel at that moment and
 * are kept nowhere but in the open tabs, until each of them leaves the room.
 */
@Injectable({ providedIn: 'root' })
export class Chat {
  private readonly room = inject(RoomService);
  private readonly settings = inject(Settings);
  private readonly audio = inject(AudioEngine);
  private readonly i18n = inject(I18n);

  private readonly log = signal<readonly ChatMessage[]>([]);
  private lastId = 0;
  private lastCueAt = -Infinity;
  /** What is typed but not sent yet, and the channel it is meant for. */
  private draft = { channel: '', text: '' };
  /** The cursor is in the field. */
  typing = false;
  private movedWhileTyping = false;

  /**
   * What was written in the channel we are in, as far as we were there. Messages of a deleted
   * channel go to the lobby, like the people.
   */
  readonly messages = computed(() => this.log().filter(({ channel }) => this.isHere(channel)));

  constructor() {
    this.room.texts.subscribe(({ peerId, text }) => {
      const name = this.room.peers().get(peerId)?.name;
      this.add(peerId, name ?? this.i18n.text('peer.anonymous'), text);
      this.cue();
    });
    effect(() => {
      if (this.room.status() !== 'joined') untracked(() => this.forget());
    });
    // Runs before the page is drawn anew, so the field of the old channel is still there.
    effect(() => {
      this.room.channel();
      this.movedWhileTyping = this.typing;
    });
  }

  /** Returns whether there was anything to send. */
  send(input: string): boolean {
    const text = cleanText(input);
    if (!text) return false;
    this.saveDraft('');
    const id = this.add(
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
    this.draft = { channel: this.room.channel(), text };
  }

  /** What was typed here before, also if it was in a channel that is deleted by now. */
  savedDraft(): string {
    return this.isHere(this.draft.channel) ? this.draft.text : '';
  }

  /**
   * Whether the field of a new channel has to take over the cursor: someone else deleted the
   * channel in the middle of a word. True only once per move.
   */
  takeOverTyping(): boolean {
    const moved = this.movedWhileTyping;
    this.movedWhileTyping = false;
    return moved;
  }

  private isHere(channel: string): boolean {
    return resolveChannel(this.room.channelState(), channel) === this.room.channel();
  }

  private forget(): void {
    this.log.set([]);
    this.saveDraft('');
  }

  private markMissed(id: number, missed: 'some' | 'nobody'): void {
    this.log.update((log) => log.map((entry) => (entry.id === id ? { ...entry, missed } : entry)));
  }

  private add(from: string | null, name: string, text: string): number {
    const channel = this.room.channel();
    const message = { id: ++this.lastId, channel, from, name, text, at: Date.now() };
    this.log.update((log) => append(log, message));
    return message.id;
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
