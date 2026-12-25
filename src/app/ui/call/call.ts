import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AudioEngine } from '../../core/audio/audio-engine';
import { Channel, LOBBY, numbered, resolveChannel } from '../../core/channels/channel-state';
import { Chat } from '../../core/chat/chat';
import { MuteHotkey } from '../../core/hotkey/mute-hotkey';
import { TranslatePipe } from '@ngx-translate/core';
import { defaultChannelName } from '../../core/i18n/labels';
import { I18n } from '../../core/i18n/language';
import { CLOCK_WARN_S } from '../../core/net/clock';
import { RoomService } from '../../core/net/room';
import { ScreenShare } from '../../core/screen/screen-share';
import { Settings } from '../../core/settings';
import { Feedback } from '../feedback';
import { TechCard } from '../tech/tech-card';
import { ChannelCard } from './channel-card/channel-card';
import { ChannelView } from './channel-view';
import { ChatPanel } from './chat-panel/chat-panel';
import { ChatPeek } from './chat-peek/chat-peek';
import { Cinema } from './cinema/cinema';
import { DragGhost } from './moving/drag-ghost';
import { Moving, NEW_CHANNEL } from './moving/moving';
import { ShareButton } from './share-button/share-button';
import { Stage } from './stage/stage';

/**
 * Whether a screen we watch first shows on the stage next to the channels. Without it, watching
 * opens the cinema right away and closing the cinema ends it; the `stage` folder can then go.
 */
const WITH_STAGE: boolean = true;

type Notice = { icon: string; key: string; params?: Record<string, number> };

@Component({
  selector: 'app-call',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    NgTemplateOutlet,
    TranslatePipe,
    ChannelCard,
    ChatPanel,
    ChatPeek,
    Cinema,
    DragGhost,
    ShareButton,
    Stage,
    TechCard,
  ],
  templateUrl: './call.html',
  styleUrl: './call.scss',
  host: {
    '[class.wide]': "view() === 'stage'",
    '[class.beside-chat]': "chat.open() && view() !== 'stage'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Call {
  protected readonly room = inject(RoomService);
  protected readonly audio = inject(AudioEngine);
  protected readonly hotkey = inject(MuteHotkey);
  protected readonly screen = inject(ScreenShare);
  protected readonly settings = inject(Settings);
  protected readonly chat = inject(Chat);
  protected readonly moving = inject(Moving);
  protected readonly newChannel = NEW_CHANNEL;
  private readonly feedback = inject(Feedback);
  private readonly i18n = inject(I18n);
  private readonly chatButton = viewChild<unknown, ElementRef<HTMLElement>>('chatButton', {
    read: ElementRef,
  });

  /** The cinema was opened from the stage. */
  protected readonly expanded = signal(false);
  /** Where the screen we watch is shown. */
  protected readonly view = computed<'stage' | 'cinema' | null>(() => {
    if (!this.screen.watchedPeer()) return null;
    return WITH_STAGE && !this.expanded() ? 'stage' : 'cinema';
  });

  protected readonly viewersLabel = computed(() => {
    const count = this.screen.viewerCount();
    const key = count === 0 ? 'none' : count === 1 ? 'one' : 'many';
    return this.i18n.text(`screen.viewers.${key}`, { count });
  });

  protected readonly selfName = computed(
    () => this.settings.name().trim() || this.i18n.text('peer.anonymous'),
  );

  /** What currently keeps us from connecting to others or from being heard. */
  protected readonly notices = computed<Notice[]>(() => {
    const notices: Notice[] = [];
    if (this.audio.inputLost()) notices.push({ icon: 'mic_off', key: 'call.inputLost' });
    if (this.room.offline()) notices.push({ icon: 'wifi_off', key: 'call.offline' });
    else if (this.room.directBlocked()) {
      notices.push({ icon: 'link_off', key: 'call.directBlocked' });
    }
    // A clock this far off keeps some relays from passing on our connection requests.
    const offset = this.room.clockOffset();
    if (offset !== null && Math.abs(offset) >= CLOCK_WARN_S) {
      notices.push({
        icon: 'schedule',
        key: offset < 0 ? 'call.clockBehind' : 'call.clockAhead',
        params: { seconds: Math.round(Math.abs(offset)) },
      });
    }
    return notices;
  });

  protected readonly muteLabel = computed(() =>
    this.i18n.text(this.audio.muted() ? 'dock.unmute' : 'dock.mute', {
      key: this.hotkey.label(),
    }),
  );

  protected readonly chatLabel = computed(() => {
    const count = this.chat.unread();
    if (this.chat.open()) return this.i18n.text('chat.close');
    return this.i18n.text(count ? 'chat.openUnread' : 'chat.open', { count });
  });

  protected readonly channels = computed<ChannelView[]>(() => {
    const state = this.room.channelState();
    const own = this.room.channel();
    const peers = this.room.roster();
    const entries: (typeof LOBBY | Channel)[] = [LOBBY, ...numbered(state)];
    return entries.map((channel) => {
      const id = channel === LOBBY ? LOBBY : channel.id;
      const members = peers.filter((peer) => resolveChannel(state, peer.channel) === id);
      const here = id === own;
      const givenName = channel === LOBBY ? '' : (channel.name?.text ?? '');
      const defaultName = defaultChannelName(this.i18n, channel);
      return {
        id,
        name: givenName || defaultName,
        givenName,
        defaultName,
        members,
        here,
        count: members.length + (here ? 1 : 0),
        editable: id !== LOBBY,
      };
    });
  });

  protected readonly channelName = computed(
    () => this.channels().find(({ here }) => here)?.name ?? '',
  );

  constructor() {
    // The next screen starts on the stage again.
    effect(() => {
      if (!this.screen.watchedPeer()) this.expanded.set(false);
    });
  }

  protected closeCinema(): void {
    if (WITH_STAGE) this.expanded.set(false);
    else this.screen.stopWatching();
  }

  protected closeChat(): void {
    this.chat.open.set(false);
    this.chatButton()?.nativeElement.focus({ preventScroll: true });
  }

  protected toggleMute(): void {
    this.audio.muted.update((muted) => !muted);
  }

  protected async deleteGroup(channel: ChannelView): Promise<void> {
    const question = {
      title: 'call.deleteTitle',
      message: 'call.deleteMessage',
      confirm: 'call.deleteConfirm',
    };
    if (channel.count === 0 || (await this.feedback.confirm(question, { name: channel.name }))) {
      this.room.deleteGroup(channel.id);
    }
  }
}
