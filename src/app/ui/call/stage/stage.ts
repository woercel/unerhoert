import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { avatarUri } from '../../../core/avatar';
import { ScreenShare } from '../../../core/screen/screen-share';
import { ScreenPicture } from '../screen-picture/screen-picture';

/** The screen we watch, large next to the channels. */
@Component({
  selector: 'app-stage',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe, ScreenPicture],
  templateUrl: './stage.html',
  styleUrl: './stage.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Stage {
  readonly expand = output<void>();
  protected readonly screen = inject(ScreenShare);

  protected readonly avatar = (name: string | null) => avatarUri(name?.trim() ?? '');
}
