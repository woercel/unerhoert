import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { avatarUri } from '../../core/avatar';
import { ScreenShare } from '../../core/screen/screen-share';
import { ScreenVideo } from './screen-video';

/** The screen we watch, large next to the channels. */
@Component({
  selector: 'app-screen-stage',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe, ScreenVideo],
  templateUrl: './screen-stage.html',
  styleUrl: './screen-stage.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenStage {
  readonly expand = output<void>();
  protected readonly screen = inject(ScreenShare);

  protected readonly avatar = (name: string | null) => avatarUri(name?.trim() ?? '');
}
