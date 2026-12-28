import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { Chat } from '../../core/chat/chat';
import { I18n } from '../../core/i18n/language';
import { RoomService } from '../../core/net/room';
import { ScreenShare } from '../../core/screen/screen-share';
import { UserMover } from '../channels/moving/user-mover';
import { ScreenShareButton } from '../screen/screen-share-button';
import { MuteButton } from './mute-button';

/** The buttons at the bottom that are always in reach: mute, share, chat and leave. */
@Component({
  selector: 'app-room-dock',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
    MuteButton,
    ScreenShareButton,
  ],
  templateUrl: './room-dock.html',
  styleUrl: './room-dock.scss',
  host: { '[class.aside]': 'mover.dragged()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomDock {
  protected readonly room = inject(RoomService);
  protected readonly screen = inject(ScreenShare);
  protected readonly chat = inject(Chat);
  protected readonly mover = inject(UserMover);
  private readonly i18n = inject(I18n);
  private readonly chatButton = viewChild.required<unknown, ElementRef<HTMLElement>>('chatButton', {
    read: ElementRef,
  });

  protected readonly chatLabel = computed(() => {
    const count = this.chat.unread();
    if (this.chat.open()) return this.i18n.text('chat.close');
    return this.i18n.text(count ? 'chat.openUnread' : 'chat.open', { count });
  });

  /** For when the chat was closed from within, which takes away what had the focus. */
  focusChat(): void {
    this.chatButton().nativeElement.focus({ preventScroll: true });
  }
}
