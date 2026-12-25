import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n/language';
import {
  LATEST_NEWS,
  RELEASES,
  Release,
  beastPicture,
  shortVersion,
} from '../../core/release/releases';

/** What a release brought, and all beasts so far to look back at the others. */
@Component({
  selector: 'app-news-dialog',
  imports: [MatButtonModule, MatDialogModule, TranslatePipe],
  templateUrl: './news-dialog.html',
  styleUrl: './news-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsDialog {
  private readonly i18n = inject(I18n);

  protected readonly release = signal(inject<Release>(MAT_DIALOG_DATA));
  protected readonly showsAll = signal(false);
  protected readonly releases = RELEASES;
  protected readonly picture = beastPicture;
  protected readonly version = shortVersion;

  protected readonly news = computed(() => this.release().news[this.i18n.language()]);
  /** The latest one is new, the others have a date. */
  protected readonly date = computed(() => {
    const { version, date } = this.release();
    if (version === LATEST_NEWS.version) return null;
    return new Intl.DateTimeFormat(this.i18n.language(), {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(new Date(date));
  });

  protected choose(release: Release): void {
    this.release.set(release);
    this.showsAll.set(false);
  }
}
