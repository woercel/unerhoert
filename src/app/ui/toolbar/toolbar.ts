import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n/language';
import { inviteLink } from '../../core/invite';
import { Peers } from '../../core/net/peers';
import { RoomService } from '../../core/net/room';
import { ScreenShare } from '../../core/screen/screen-share';
import { Settings } from '../../core/settings';
import { EngineRoomPill } from '../engine-room/engine-room-pill';
import { Feedback } from '../shared/feedback';
import { Logo } from '../shared/logo';

/** The bar at the top: which room we are in, the invite link and the way to the settings. */
@Component({
  selector: 'app-toolbar',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe, EngineRoomPill, Logo],
  templateUrl: './toolbar.html',
  styleUrl: './toolbar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Toolbar {
  /** The page has been scrolled and runs below the bar. */
  readonly scrolled = input(false);
  readonly toggleSettings = output<void>();

  protected readonly room = inject(RoomService);
  protected readonly peers = inject(Peers);
  protected readonly screen = inject(ScreenShare);
  protected readonly settings = inject(Settings);
  private readonly clipboard = inject(Clipboard);
  private readonly feedback = inject(Feedback);
  private readonly i18n = inject(I18n);

  /** Everyone in the room, us included. */
  protected readonly peopleCount = computed(() => this.peers.roster().length + 1);
  protected readonly healthLabel = computed(() =>
    this.i18n.text(`toolbar.health.${this.room.health()}`),
  );

  protected copyInvite(): void {
    const invite = this.room.invite();
    this.clipboard.copy(invite ? inviteLink(invite, location) : '');
    this.feedback.tell('call.copied', undefined, 2000);
  }
}
