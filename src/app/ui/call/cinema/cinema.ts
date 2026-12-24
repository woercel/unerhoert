import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { avatarUri } from '../../../core/avatar';
import { RoomService } from '../../../core/net/room';
import { ScreenShare } from '../../../core/screen/screen-share';
import { ScreenPicture } from '../screen-picture/screen-picture';

const IDLE_MS = 2500;

/**
 * The screen we watch, filling everything. Controls and faces lie on top and fade out while
 * nothing moves. What is put inside the element, the dock, fades along.
 */
@Component({
  selector: 'app-cinema',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe, ScreenPicture],
  templateUrl: './cinema.html',
  styleUrl: './cinema.scss',
  host: {
    '[class.idle]': 'idle()',
    // Not pointerdown: a tap that only wakes the controls must not press the one under it.
    '(document:pointermove)': 'wake()',
    '(document:click)': 'wake()',
    '(document:keydown)': 'wake()',
    '(document:keydown.escape)': 'close.emit()',
    '(document:fullscreenchange)': 'fullscreenChanged()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Cinema {
  readonly close = output<void>();
  protected readonly screen = inject(ScreenShare);
  protected readonly room = inject(RoomService);
  private readonly document = inject(DOCUMENT);

  protected readonly idle = signal(false);
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private fullscreen = false;
  private closed = false;

  /** The next person to switch to, null if only one shares. */
  protected readonly next = computed(() => {
    const sharers = this.screen.sharers();
    const current = sharers.findIndex((peer) => peer.id === this.screen.watched());
    return sharers.length > 1 ? sharers[(current + 1) % sharers.length] : null;
  });
  protected readonly faces = computed(() =>
    this.room.channelPeers().map(({ id, name }) => ({ id, name, avatar: avatarUri(name ?? '') })),
  );

  constructor() {
    this.wake();
    void this.enterFullscreen();
    inject(DestroyRef).onDestroy(() => {
      this.closed = true;
      clearTimeout(this.idleTimer);
      this.leaveFullscreen();
    });
  }

  protected wake(): void {
    this.idle.set(false);
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.idle.set(true), IDLE_MS);
  }

  /** The whole page, so that menus and messages stay visible. iPhones only fill the window. */
  private async enterFullscreen(): Promise<void> {
    try {
      await this.document.documentElement.requestFullscreen();
      this.fullscreen = true;
      if (this.closed) this.leaveFullscreen();
    } catch {
      // Filling the window has to do.
    }
  }

  private leaveFullscreen(): void {
    if (!this.fullscreen || !this.document.fullscreenElement) return;
    this.fullscreen = false;
    void this.document.exitFullscreen().catch(() => undefined);
  }

  /** The browser has its own ways out of fullscreen; they lead out of here as well. */
  protected fullscreenChanged(): void {
    if (!this.fullscreen || this.document.fullscreenElement) return;
    this.fullscreen = false;
    this.close.emit();
  }
}
