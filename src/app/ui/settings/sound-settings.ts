import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioEngine } from '../../core/audio/audio-engine';
import {
  GATE_OFF_DB,
  METER_CEIL_DB,
  MIC_VOLUME_MAX,
  OUTPUT_VOLUME_MAX,
} from '../../core/audio/levels';
import { I18n } from '../../core/i18n/language';
import { RoomService } from '../../core/net/room';
import { Settings } from '../../core/settings';
import { LevelMeter } from '../shared/level-meter';

/** What we send and hear: microphone, voice threshold, output and sounds. */
@Component({
  selector: 'app-sound-settings',
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatSliderModule,
    MatTooltipModule,
    TranslatePipe,
    LevelMeter,
  ],
  templateUrl: './sound-settings.html',
  styleUrls: ['./settings-tab.scss', './sound-settings.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SoundSettings {
  /**
   * The microphone is about to be opened anew. What comes of it is left to the panel, as this tab
   * may be gone by then.
   */
  readonly inputChange = output<Promise<void>>();
  readonly openSetup = output<void>();

  protected readonly settings = inject(Settings);
  protected readonly audio = inject(AudioEngine);
  protected readonly room = inject(RoomService);
  private readonly i18n = inject(I18n);

  protected readonly micVolumeMax = MIC_VOLUME_MAX;
  protected readonly outputVolumeMax = OUTPUT_VOLUME_MAX;
  protected readonly gateOffDb = GATE_OFF_DB;
  protected readonly meterCeilDb = METER_CEIL_DB;
  protected readonly gateLabel = computed(() => {
    const db = this.settings.activeGateDb();
    return db === null ? this.i18n.text('self.gateOff') : `${db} dB`;
  });

  protected changeMicrophone(id: string): void {
    this.inputChange.emit(this.audio.chooseMicrophone(id));
  }

  protected changeHeadphoneMode(enabled: boolean): void {
    this.settings.headphoneMode.set(enabled);
    this.inputChange.emit(this.audio.reopenInput());
  }
}
