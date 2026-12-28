import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { Channel, LOBBY, numbered } from '../../core/channels/channel-state';
import { Channels } from '../../core/channels/channels';
import { Chat } from '../../core/chat/chat';
import { defaultChannelName } from '../../core/i18n/labels';
import { I18n } from '../../core/i18n/language';
import { NetworkCheck } from '../../core/net/network-check';
import { Peers } from '../../core/net/peers';
import { RoomService } from '../../core/net/room';
import { ScreenShare } from '../../core/screen/screen-share';
import { Settings } from '../../core/settings';
import { ChannelCard } from '../channels/channel-card';
import { ChannelView } from '../channels/channel-view';
import { DragGhost } from '../channels/moving/drag-ghost';
import { NEW_CHANNEL, UserMover } from '../channels/moving/user-mover';
import { ChatPanel } from '../chat/chat-panel';
import { ChatPeek } from '../chat/chat-peek';
import { EngineRoomCard } from '../engine-room/engine-room-card';
import { ScreenCinema } from '../screen/screen-cinema';
import { ScreenSharingBanner } from '../screen/screen-sharing-banner';
import { ScreenStage } from '../screen/screen-stage';
import { Feedback } from '../shared/feedback';
import { MuteButton } from './mute-button';
import { RoomDock } from './room-dock';
import { RoomNotices } from './room-notices';

/**
 * Whether a screen we watch first shows on the stage next to the channels. Without it, watching
 * opens the cinema right away and closing the cinema ends it; `ScreenStage` can then go.
 */
const WITH_STAGE: boolean = true;

@Component({
  selector: 'app-voice-room',
  imports: [
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    ChannelCard,
    DragGhost,
    ChatPanel,
    ChatPeek,
    EngineRoomCard,
    ScreenCinema,
    ScreenSharingBanner,
    ScreenStage,
    MuteButton,
    RoomDock,
    RoomNotices,
  ],
  templateUrl: './voice-room.html',
  styleUrl: './voice-room.scss',
  host: {
    '[class.wide]': "view() === 'stage'",
    '[class.beside-chat]': "chat.open() && view() !== 'stage'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoiceRoom {
  protected readonly room = inject(RoomService);
  protected readonly peers = inject(Peers);
  protected readonly roomChannels = inject(Channels);
  protected readonly network = inject(NetworkCheck);
  protected readonly screen = inject(ScreenShare);
  protected readonly settings = inject(Settings);
  protected readonly chat = inject(Chat);
  protected readonly mover = inject(UserMover);
  protected readonly newChannel = NEW_CHANNEL;
  private readonly feedback = inject(Feedback);
  private readonly i18n = inject(I18n);
  private readonly dock = viewChild(RoomDock);

  /** The cinema was opened from the stage. */
  protected readonly expanded = signal(false);
  /** Where the screen we watch is shown. */
  protected readonly view = computed<'stage' | 'cinema' | null>(() => {
    if (!this.screen.watchedPeer()) return null;
    return WITH_STAGE && !this.expanded() ? 'stage' : 'cinema';
  });

  protected readonly selfName = computed(
    () => this.settings.name().trim() || this.i18n.text('peer.anonymous'),
  );

  protected readonly channels = computed<ChannelView[]>(() => {
    const peers = this.peers.roster();
    const entries: (typeof LOBBY | Channel)[] = [LOBBY, ...numbered(this.roomChannels.state())];
    return entries.map((channel) => {
      const id = channel === LOBBY ? LOBBY : channel.id;
      const members = peers.filter((peer) => this.roomChannels.resolve(peer.channel) === id);
      const here = id === this.roomChannels.current();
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
    this.dock()?.focusChat();
  }

  protected async deleteChannel(channel: ChannelView): Promise<void> {
    const question = {
      title: 'call.deleteTitle',
      message: 'call.deleteMessage',
      confirm: 'call.deleteConfirm',
    };
    if (channel.count === 0 || (await this.feedback.confirm(question, { name: channel.name }))) {
      this.room.deleteChannel(channel.id);
    }
  }
}
