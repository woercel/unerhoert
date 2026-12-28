import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n/language';
import { ScreenShare } from '../../core/screen/screen-share';

/** Reminds us that we are sharing our screen and tells how many are watching. */
@Component({
  selector: 'app-screen-sharing-banner',
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <mat-icon>screen_share</mat-icon>
    <div>
      <strong>{{ 'screen.sharing' | translate }}</strong>
      <span>{{ viewers() }}</span>
    </div>
    <button matButton="filled" (click)="screen.stop()">{{ 'screen.end' | translate }}</button>
  `,
  styleUrl: './screen-sharing-banner.scss',
  host: { role: 'status' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenSharingBanner {
  protected readonly screen = inject(ScreenShare);
  private readonly i18n = inject(I18n);

  protected readonly viewers = computed(() => {
    const count = this.screen.viewerCount();
    const key = count === 0 ? 'none' : count === 1 ? 'one' : 'many';
    return this.i18n.text(`screen.viewers.${key}`, { count });
  });
}
