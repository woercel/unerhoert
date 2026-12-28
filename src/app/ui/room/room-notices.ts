import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioEngine } from '../../core/audio/audio-engine';
import { CLOCK_WARN_S } from '../../core/net/clock';
import { NetworkCheck } from '../../core/net/network-check';

type Notice = { icon: string; key: string; params?: Record<string, number> };

/** What currently keeps us from connecting to others or from being heard. */
@Component({
  selector: 'app-room-notices',
  imports: [MatIconModule, TranslatePipe],
  template: `
    @for (notice of notices(); track notice.key) {
      <p class="notice" role="status">
        <mat-icon>{{ notice.icon }}</mat-icon>
        {{ notice.key | translate: notice.params }}
      </p>
    }
  `,
  styleUrl: './room-notices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomNotices {
  private readonly network = inject(NetworkCheck);
  private readonly audio = inject(AudioEngine);

  protected readonly notices = computed<Notice[]>(() => {
    const notices: Notice[] = [];
    if (this.audio.inputLost()) notices.push({ icon: 'mic_off', key: 'call.inputLost' });
    if (this.network.offline()) notices.push({ icon: 'wifi_off', key: 'call.offline' });
    else if (this.network.directBlocked()) {
      notices.push({ icon: 'link_off', key: 'call.directBlocked' });
    }
    // A clock this far off keeps some relays from passing on our connection requests.
    const offset = this.network.clockOffset();
    if (offset !== null && Math.abs(offset) >= CLOCK_WARN_S) {
      notices.push({
        icon: 'schedule',
        key: offset < 0 ? 'call.clockBehind' : 'call.clockAhead',
        params: { seconds: Math.round(Math.abs(offset)) },
      });
    }
    return notices;
  });
}
