import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioEngine } from '../../core/audio/audio-engine';
import {
  GATE_OFF_DB,
  METER_CEIL_DB,
  MIC_VOLUME_MAX,
  OUTPUT_VOLUME_MAX,
  isGateEnabled,
} from '../../core/audio/levels';
import { flushLog, formatLog } from '../../core/diagnostics/log';
import { MuteHotkey } from '../../core/hotkey/mute-hotkey';
import { I18n, Language } from '../../core/i18n/language';
import { formatRelayStatus, takeRelayStatus } from '../../core/net/relay-sockets';
import { RoomService } from '../../core/net/room';
import { NAME_MAX_LENGTH } from '../../core/net/roster';
import { BITRATES, Settings, ThemeMode } from '../../core/settings';
import { LevelMeter } from '../level-meter/level-meter';
import { RecordingSetupLauncher } from '../recording-setup/recording-setup-launcher';

@Component({
  selector: 'app-settings-panel',
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatSliderModule,
    MatTooltipModule,
    TranslatePipe,
    LevelMeter,
  ],
  templateUrl: './settings-panel.html',
  styleUrl: './settings-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPanel {
  readonly close = output<void>();

  protected readonly settings = inject(Settings);
  protected readonly audio = inject(AudioEngine);
  protected readonly hotkey = inject(MuteHotkey);
  protected readonly room = inject(RoomService);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly i18n = inject(I18n);
  private readonly setup = inject(RecordingSetupLauncher);

  protected readonly languages: { value: Language; label: string; short: string }[] = [
    { value: 'de', label: 'Deutsch', short: 'DE' },
    { value: 'en', label: 'English', short: 'EN' },
  ];
  protected readonly themes: { value: ThemeMode; icon: string }[] = [
    { value: 'system', icon: 'brightness_auto' },
    { value: 'light', icon: 'light_mode' },
    { value: 'dark', icon: 'dark_mode' },
  ];
  protected readonly bitrates = BITRATES.map((value) => ({
    value,
    key: bitrateKey(value),
    params: { kbps: value / 1000 },
  }));

  protected readonly joined = computed(() => this.room.status() !== 'idle');
  protected readonly nameMaxLength = NAME_MAX_LENGTH;
  protected readonly micVolumeMax = MIC_VOLUME_MAX;
  protected readonly outputVolumeMax = OUTPUT_VOLUME_MAX;
  protected readonly gateOffDb = GATE_OFF_DB;
  protected readonly gateEnabled = computed(() => isGateEnabled(this.settings.gateDb()));
  protected readonly meterCeilDb = METER_CEIL_DB;
  protected readonly gateLabel = computed(() =>
    this.gateEnabled() ? `${this.settings.gateDb()} dB` : this.i18n.text('self.gateOff'),
  );

  protected changeMicrophone(id: string): void {
    const previous = this.settings.microphoneId();
    this.settings.microphoneId.set(id);
    this.reopen(() => this.settings.microphoneId.set(previous));
  }

  protected changeHeadphoneMode(enabled: boolean): void {
    const previous = this.settings.headphoneMode();
    this.settings.headphoneMode.set(enabled);
    this.reopen(() => this.settings.headphoneMode.set(previous));
  }

  protected copyLog(): void {
    navigator.clipboard.writeText(this.logText()).then(
      () => this.snackBar.open(this.i18n.text('diagnostics.copied'), undefined, { duration: 3000 }),
      () =>
        this.snackBar.open(this.i18n.text('diagnostics.copyFailed'), undefined, { duration: 4000 }),
    );
  }

  protected saveLog(): void {
    const url = URL.createObjectURL(new Blob([this.logText()], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `p2p-voice-log-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** The log with what helps reading it: when, which browser, how far off the clock is. */
  private logText(): string {
    const offset = this.room.clockOffset();
    return formatLog(flushLog(), [
      `P2P Voice log, exported ${new Date().toString()}`,
      `Page: ${location.origin}${location.pathname}`,
      `Browser: ${navigator.userAgent}`,
      `Time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
      `Room: ${this.room.status()}, ${this.room.peers().size} connected`,
      `Clock offset: ${offset === null ? 'unknown' : `${offset.toFixed(1)} s`}`,
      `Relays now: ${formatRelayStatus(takeRelayStatus(false))}`,
    ]);
  }

  protected openSetup(): void {
    this.close.emit();
    void this.setup.open();
  }

  /**
   * The old microphone stays open when the new one fails, so the setting goes back to match it.
   * A new microphone or mode changes the levels, so the setup is offered again.
   */
  private reopen(revert: () => void): void {
    this.audio.reopenInput().then(
      () => {
        if (!this.joined()) return;
        this.snackBar
          .open(this.i18n.text('setup.offerAgain'), this.i18n.text('setup.open'), {
            duration: 8000,
          })
          .onAction()
          .subscribe(() => this.openSetup());
      },
      () => {
        revert();
        this.snackBar.open(this.i18n.text('devices.reopenFailed'), undefined, { duration: 4000 });
      },
    );
  }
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
