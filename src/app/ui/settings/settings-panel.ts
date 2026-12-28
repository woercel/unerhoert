import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioEngine } from '../../core/audio/audio-engine';
import {
  GATE_OFF_DB,
  METER_CEIL_DB,
  MIC_VOLUME_MAX,
  OUTPUT_VOLUME_MAX,
} from '../../core/audio/levels';
import { HAS_PRIVACY_PAGES } from '../../core/deployment';
import { flushLog, formatLog } from '../../core/diagnostics/log';
import { MuteHotkey } from '../../core/hotkey/mute-hotkey';
import { I18n, Language } from '../../core/i18n/language';
import { formatRelayStatus, takeRelayStatus } from '../../core/net/relay-sockets';
import { RoomService } from '../../core/net/room';
import { NAME_MAX_LENGTH } from '../../core/net/roster';
import { BUILD_INFO } from '../../core/release/build-info';
import { CURRENT_RELEASE, beastPicture, shortVersion } from '../../core/release/releases';
import { BITRATES, Settings, ThemeMode } from '../../core/settings';
import { News } from '../news/news';
import { RecordingSetupLauncher } from '../recording-setup/recording-setup-launcher';
import { Feedback } from '../shared/feedback';
import { LevelMeter } from '../shared/level-meter';

type Tab = 'sound' | 'me' | 'app';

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
    MatTabsModule,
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
  private readonly feedback = inject(Feedback);
  protected readonly i18n = inject(I18n);
  private readonly setup = inject(RecordingSetupLauncher);
  private readonly build = inject(BUILD_INFO);
  protected readonly news = inject(News);

  protected readonly tabs: { id: Tab; icon: string }[] = [
    { id: 'sound', icon: 'graphic_eq' },
    { id: 'me', icon: 'person' },
    { id: 'app', icon: 'settings' },
  ];
  protected readonly tab = signal<Tab>('sound');
  private readonly panel = viewChild.required<string, ElementRef<HTMLElement>>('panel', {
    read: ElementRef,
  });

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
  protected readonly release = CURRENT_RELEASE;
  protected readonly version = shortVersion(CURRENT_RELEASE);
  protected readonly picture = beastPicture(CURRENT_RELEASE);
  protected readonly hasPrivacyPages = HAS_PRIVACY_PAGES;
  protected readonly micVolumeMax = MIC_VOLUME_MAX;
  protected readonly outputVolumeMax = OUTPUT_VOLUME_MAX;
  protected readonly gateOffDb = GATE_OFF_DB;
  protected readonly meterCeilDb = METER_CEIL_DB;
  protected readonly gateLabel = computed(() => {
    const db = this.settings.activeGateDb();
    return db === null ? this.i18n.text('self.gateOff') : `${db} dB`;
  });

  /** All tabs share one scroll area, so a new one would open where the last was scrolled to. */
  protected openTab(tab: Tab): void {
    this.panel().nativeElement.scrollTop = 0;
    this.tab.set(tab);
  }

  protected changeMicrophone(id: string): void {
    this.offerSetupAfter(this.audio.chooseMicrophone(id));
  }

  protected changeHeadphoneMode(enabled: boolean): void {
    this.settings.headphoneMode.set(enabled);
    this.offerSetupAfter(this.audio.reopenInput());
  }

  protected copyLog(): void {
    navigator.clipboard.writeText(this.logText()).then(
      () => this.feedback.tell('diagnostics.copied'),
      () => this.feedback.tell('diagnostics.copyFailed', undefined, 4000),
    );
  }

  protected saveLog(): void {
    const url = URL.createObjectURL(new Blob([this.logText()], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `unerhoert-log-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** The log with what helps reading it: when, which browser, how far off the clock is. */
  private logText(): string {
    const offset = this.room.clockOffset();
    return formatLog(flushLog(), [
      `Unerhört log, exported ${new Date().toString()}`,
      `Version: ${CURRENT_RELEASE.version}, commit ${this.build?.commit ?? 'unknown'}`,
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

  /** A new microphone or mode changes the levels, so the setup is offered again. */
  private offerSetupAfter(change: Promise<void>): void {
    change.then(
      () => {
        if (!this.joined()) return;
        this.feedback.offer('setup.offerAgain', 'setup.open', {
          duration: 8000,
          onAction: () => this.openSetup(),
        });
      },
      () => this.feedback.tell('devices.reopenFailed', undefined, 4000),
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
