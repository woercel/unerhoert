import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { I18n } from '../../core/i18n/language';
import { ScreenShare } from '../../core/screen/screen-share';
import { screenGroups } from '../engine-room/engine-room-rows';
import { milliseconds } from '../engine-room/format';

/** What is measured about the screen we watch, on top of its picture. */
@Component({
  selector: 'app-screen-details',
  template: `
    @for (line of lines(); track $index) {
      <div>{{ line }}</div>
    }
  `,
  styleUrl: './screen-details.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenDetails {
  private readonly screen = inject(ScreenShare);
  private readonly i18n = inject(I18n);

  protected readonly lines = computed(() => {
    const stats = this.screen.watchedPeer()?.stats;
    if (!stats?.screenIn) return [];
    const groups = [
      ...screenGroups(this.i18n, stats.screenIn),
      [`Ping ${milliseconds(stats.rttMs)}`],
    ];
    return groups.map((group) => group.join(' · '));
  });
}
