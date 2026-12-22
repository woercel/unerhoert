import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AudioEngine } from '../../core/audio/audio-engine';
import { Channel, LOBBY, numbered, resolveChannel } from '../../core/channels/channel-state';
import { MuteHotkey } from '../../core/hotkey/mute-hotkey';
import { TranslatePipe } from '@ngx-translate/core';
import { channelName } from '../../core/i18n/labels';
import { I18n } from '../../core/i18n/language';
import { CLOCK_WARN_S } from '../../core/net/clock';
import { RoomService } from '../../core/net/room';
import { Settings } from '../../core/settings';
import { Feedback } from '../feedback';
import { ChannelCard, ChannelView } from './channel-card/channel-card';

type Notice = { icon: string; key: string; params?: Record<string, number> };

@Component({
  selector: 'app-call',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    TranslatePipe,
    ChannelCard,
  ],
  templateUrl: './call.html',
  styleUrl: './call.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Call {
  protected readonly room = inject(RoomService);
  protected readonly audio = inject(AudioEngine);
  protected readonly hotkey = inject(MuteHotkey);
  private readonly settings = inject(Settings);
  private readonly feedback = inject(Feedback);
  private readonly i18n = inject(I18n);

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

  protected readonly channels = computed<ChannelView[]>(() => {
    const state = this.room.channelState();
    const own = this.room.channel();
    const peers = this.room.roster();
    const entries: (typeof LOBBY | Channel)[] = [LOBBY, ...numbered(state)];
    return entries.map((channel) => {
      const id = channel === LOBBY ? LOBBY : channel.id;
      const members = peers.filter((peer) => resolveChannel(state, peer.channel) === id);
      const here = id === own;
      return {
        id,
        name: channelName(this.i18n, channel),
        members,
        here,
        count: members.length + (here ? 1 : 0),
        deletable: id !== LOBBY,
      };
    });
  });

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
