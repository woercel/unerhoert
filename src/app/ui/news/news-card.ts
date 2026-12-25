import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n/language';
import { LATEST_NEWS, beastPicture, shortVersion } from '../../core/release/releases';
import { News } from './news';

/** Tells those who come back about the last release, without getting in their way. */
@Component({
  selector: 'app-news-card',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  template: `
    <button class="open" (click)="news.open(release)">
      <img [src]="picture" alt="" width="52" height="52" />
      <span>
        <strong>{{
          'news.card' | translate: { version: version, beast: release.beast.name }
        }}</strong>
        {{ summary() }}
      </span>
    </button>
    <button
      matIconButton
      (click)="news.markSeen()"
      [matTooltip]="'news.hide' | translate"
      [attr.aria-label]="'news.hide' | translate"
    >
      <mat-icon>close</mat-icon>
    </button>
  `,
  styleUrl: './news-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsCard {
  protected readonly news = inject(News);
  private readonly i18n = inject(I18n);

  protected readonly release = LATEST_NEWS;
  protected readonly picture = beastPicture(LATEST_NEWS);
  protected readonly version = shortVersion(LATEST_NEWS);
  protected readonly summary = computed(() => LATEST_NEWS.news[this.i18n.language()].summary);
}
