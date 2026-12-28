import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { ScreenShare } from '../../core/screen/screen-share';
import { Settings } from '../../core/settings';
import { ScreenDetails } from './screen-details';

/** The screen we watch, in its own proportions. Its sound runs through the audio engine. */
@Component({
  selector: 'app-screen-video',
  imports: [MatProgressSpinnerModule, TranslatePipe, ScreenDetails],
  template: `
    <video
      autoplay
      playsinline
      [muted]="true"
      [srcObject]="screen.picture()"
      (loadeddata)="shown.set(screen.picture())"
      [class.loading]="loading()"
      [attr.aria-label]="'screen.of' | translate: { name: screen.watchedPeer()?.name }"
    ></video>
    @if (loading()) {
      <div class="wait" role="status" [attr.aria-label]="'screen.loading' | translate">
        <mat-progress-spinner mode="indeterminate" diameter="40" />
      </div>
    } @else if (settings.engineRoom()) {
      <app-screen-details />
    }
  `,
  styleUrl: './screen-video.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenVideo {
  protected readonly screen = inject(ScreenShare);
  protected readonly settings = inject(Settings);
  /** The stream whose first frame is there. */
  protected readonly shown = signal<MediaStream | null>(null);
  protected readonly loading = computed(
    () => !this.screen.picture() || this.shown() !== this.screen.picture(),
  );
}
