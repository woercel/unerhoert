import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { HAS_PRIVACY_PAGES } from '../../core/deployment';
import { flushLog, formatLog } from '../../core/diagnostics/log';
import { I18n, Language } from '../../core/i18n/language';
import { ChunkLoadError } from '../../core/load-chunk';
import { NetworkCheck } from '../../core/net/network-check';
import { Peers } from '../../core/net/peers';
import { formatRelayStatus, takeRelayStatus } from '../../core/net/relay-sockets';
import { RoomService } from '../../core/net/room';
import { BUILD_INFO } from '../../core/release/build-info';
import { CURRENT_RELEASE, beastPicture, shortVersion } from '../../core/release/releases';
import { Settings, ThemeMode } from '../../core/settings';
import { News } from '../news/news';
import { Feedback } from '../shared/feedback';

/** What is about the app itself: language, theme, engine room, connection log and version. */
@Component({
  selector: 'app-app-settings',
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSlideToggleModule,
    MatTooltipModule,
    TranslatePipe,
  ],
  templateUrl: './app-settings.html',
  styleUrls: ['./settings-tab.scss', './app-settings.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppSettings {
  protected readonly settings = inject(Settings);
  protected readonly i18n = inject(I18n);
  protected readonly news = inject(News);
  private readonly peers = inject(Peers);
  private readonly network = inject(NetworkCheck);
  private readonly room = inject(RoomService);
  private readonly feedback = inject(Feedback);
  private readonly build = inject(BUILD_INFO);

  protected readonly languages: { value: Language; label: string; short: string }[] = [
    { value: 'de', label: 'Deutsch', short: 'DE' },
    { value: 'en', label: 'English', short: 'EN' },
  ];
  protected readonly themes: { value: ThemeMode; icon: string }[] = [
    { value: 'system', icon: 'brightness_auto' },
    { value: 'light', icon: 'light_mode' },
    { value: 'dark', icon: 'dark_mode' },
  ];
  protected readonly release = CURRENT_RELEASE;
  protected readonly version = shortVersion(CURRENT_RELEASE);
  protected readonly picture = beastPicture(CURRENT_RELEASE);
  protected readonly hasPrivacyPages = HAS_PRIVACY_PAGES;

  protected async switchLanguage(language: Language): Promise<void> {
    try {
      await this.i18n.switch(language);
    } catch (error) {
      if (!(error instanceof ChunkLoadError)) throw error;
      this.feedback.offer('outdated.message', 'outdated.reload', {
        onAction: () => location.reload(),
      });
    }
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
    const offset = this.network.clockOffset();
    return formatLog(flushLog(), [
      `Unerhört log, exported ${new Date().toString()}`,
      `Version: ${CURRENT_RELEASE.version}, commit ${this.build?.commit ?? 'unknown'}`,
      `Page: ${location.origin}${location.pathname}`,
      `Browser: ${navigator.userAgent}`,
      `Time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
      `Room: ${this.room.status()}, ${this.peers.byId().size} connected`,
      `Clock offset: ${offset === null ? 'unknown' : `${offset.toFixed(1)} s`}`,
      `Relays now: ${formatRelayStatus(takeRelayStatus(false))}`,
    ]);
  }
}
