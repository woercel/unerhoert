import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { ScreenShare, deniedBySystem } from '../../core/screen/screen-share';
import { SCREEN_HEIGHTS } from '../../core/screen/screen-size';
import { Settings } from '../../core/settings';
import { Feedback } from '../shared/feedback';

/** Starts sharing after a short choice of how, or ends it. */
@Component({
  selector: 'app-screen-share-button',
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatMenuModule,
    MatSlideToggleModule,
    MatTooltipModule,
    TranslatePipe,
  ],
  templateUrl: './screen-share-button.html',
  styleUrl: './screen-share-button.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenShareButton {
  protected readonly screen = inject(ScreenShare);
  protected readonly settings = inject(Settings);
  private readonly feedback = inject(Feedback);
  protected readonly heights = SCREEN_HEIGHTS;

  protected async start(): Promise<void> {
    try {
      await this.screen.start();
    } catch (error) {
      if (deniedBySystem(error)) this.feedback.tell('screen.denied', undefined, 10_000);
      else this.feedback.tell('screen.failed', undefined, 5000);
    }
  }

  /** The menu would take arrows and Tab for itself; only Escape is meant for it. */
  protected keepKeys(event: KeyboardEvent): void {
    if (event.key !== 'Escape') event.stopPropagation();
  }
}
