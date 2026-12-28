import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { MuteHotkey } from '../../core/hotkey/mute-hotkey';
import { RoomService } from '../../core/net/room';
import { NAME_MAX_LENGTH } from '../../core/net/roster';
import { BITRATES, Settings } from '../../core/settings';

/** What is about ourselves: name, quality of what we send and the mute key. */
@Component({
  selector: 'app-user-settings',
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
  ],
  templateUrl: './user-settings.html',
  styleUrl: './settings-tab.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserSettings {
  protected readonly settings = inject(Settings);
  protected readonly hotkey = inject(MuteHotkey);
  private readonly room = inject(RoomService);

  protected readonly nameMaxLength = NAME_MAX_LENGTH;
  protected readonly joined = computed(() => this.room.status() !== 'idle');
  protected readonly bitrates = BITRATES.map((value) => ({
    value,
    key: bitrateKey(value),
    params: { kbps: value / 1000 },
  }));
}

function bitrateKey(bitrate: number): string {
  switch (bitrate) {
    case 510_000:
      return 'quality.max';
    case 256_000:
      return 'quality.veryHigh';
    case 128_000:
      return 'quality.high';
    default:
      return 'quality.standard';
  }
}
