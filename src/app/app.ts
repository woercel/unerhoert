import { Clipboard } from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  afterNextRender,
  computed,
  effect,
  signal,
  inject,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioEngine } from './core/audio/audio-engine';
import { LOBBY } from './core/channels/channel-state';
import { MuteHotkey } from './core/hotkey/mute-hotkey';
import { channelName } from './core/i18n/labels';
import { I18n } from './core/i18n/language';
import { inviteLink, parseInvite, sameRoom } from './core/invite';
import { RoomService } from './core/net/room';
import { ScreenShare } from './core/screen/screen-share';
import { Settings } from './core/settings';
import { Theme } from './core/theme';
import { EngineRoomPill } from './ui/engine-room/engine-room-pill';
import { Entrance } from './ui/entrance/entrance';
import { RecordingSetupLauncher } from './ui/recording-setup/recording-setup-launcher';
import { VoiceRoom } from './ui/room/voice-room';
import { SettingsPanel } from './ui/settings/settings-panel';
import { Feedback } from './ui/shared/feedback';
import { Logo } from './ui/shared/logo';

const SETUP_OFFER_MS = 10_000;
const MOVE_BACK_MS = 10_000;

const SPLASH_MIN_MS = 900;
const SPLASH_FADE_MS = 400;

@Component({
  selector: 'app-root',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatSidenavModule,
    MatTooltipModule,
    TranslatePipe,
    VoiceRoom,
    Entrance,
    Logo,
    SettingsPanel,
    EngineRoomPill,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly room = inject(RoomService);
  protected readonly screen = inject(ScreenShare);
  protected readonly preferences = inject(Settings);
  private readonly clipboard = inject(Clipboard);
  private readonly feedback = inject(Feedback);
  private readonly i18n = inject(I18n);

  protected readonly scrolled = signal(false);

  /** Everyone in the room, us included. */
  protected readonly peopleCount = computed(() => this.room.roster().length + 1);
  protected readonly healthLabel = computed(() =>
    this.i18n.text(`toolbar.health.${this.room.health()}`),
  );

  protected readonly inviteLink = computed(() => {
    const invite = this.room.invite();
    return invite ? inviteLink(invite, location) : '';
  });

  constructor() {
    inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-outlined');
    inject(MuteHotkey);
    inject(Theme);
    this.hintAtBlockedSound();
    this.passOnSetupRequests();
    this.tellWhenRemoved();
    this.tellWhenMoved();
    this.tellWhenMicrophoneSwapped();
    this.followPastedLinks();
    this.fadeOutSplash();
  }

  protected copyInvite(): void {
    this.clipboard.copy(this.inviteLink());
    this.feedback.tell('call.copied', undefined, 2000);
  }

  protected onScroll(event: Event): void {
    this.scrolled.set((event.target as HTMLElement).scrollTop > 0);
  }

  private hintAtBlockedSound(): void {
    const audio = inject(AudioEngine);
    let hint: MatSnackBarRef<TextOnlySnackBar> | null = null;
    effect(() => {
      const blocked = this.room.status() === 'joined' && audio.soundBlocked();
      untracked(() => {
        if (blocked) {
          // Any click resumes audio, the button just gives that click an obvious place.
          hint = this.feedback.offer('call.soundBlocked', 'call.soundOn');
        } else {
          hint?.dismiss();
          hint = null;
        }
      });
    });
  }

  /** The first-time offer lives at the entrance; in the call only others ask. */
  private passOnSetupRequests(): void {
    const setup = inject(RecordingSetupLauncher);
    this.room.setupRequests.subscribe((name) =>
      this.feedback.offer('setup.requested', 'setup.open', {
        params: { name },
        duration: SETUP_OFFER_MS,
        onAction: () => void setup.open(),
      }),
    );
  }

  /** Whoever was removed may be away from the screen, so this stays until dismissed or rejoining. */
  private tellWhenRemoved(): void {
    let notice: MatSnackBarRef<TextOnlySnackBar> | null = null;
    this.room.kicked.subscribe((name) => {
      notice = this.feedback.offer('kick.kicked', 'kick.dismiss', { params: { name } });
    });
    effect(() => {
      if (this.room.status() === 'joining') untracked(() => notice?.dismiss());
    });
  }

  /** The way back is only offered while we are still where they moved us. */
  private tellWhenMoved(): void {
    let notice: MatSnackBarRef<TextOnlySnackBar> | null = null;
    let movedTo = '';
    this.room.moved.subscribe(({ name, from }) => {
      movedTo = this.room.channel();
      const channel = channelName(this.i18n, this.room.channelState(), movedTo);
      notice = this.feedback.offer(
        movedTo === LOBBY ? 'move.movedToLobby' : 'move.moved',
        'move.back',
        {
          params: { name, channel },
          duration: MOVE_BACK_MS,
          aboveDock: true,
          onAction: () => this.room.enterChannel(from),
        },
      );
    });
    effect(() => {
      const there = this.room.status() === 'joined' && this.room.channel() === movedTo;
      if (!there) untracked(() => notice?.dismiss());
    });
  }

  private tellWhenMicrophoneSwapped(): void {
    inject(AudioEngine).inputSwapped.subscribe((change) =>
      this.feedback.tell(`devices.${change}`, undefined, 6000),
    );
  }

  /** Another room's link pasted into the address bar during a call; the entrance has its own way. */
  private followPastedLinks(): void {
    let asking = false;
    inject(DOCUMENT).defaultView?.addEventListener('hashchange', async ({ oldURL }) => {
      const current = this.room.invite();
      if (asking || this.room.status() !== 'joined' || !current) return;
      const link = parseInvite(location.hash);
      let moving = false;
      if (link.room && !sameRoom(link, current)) {
        const question = {
          title: 'switchRoom.title',
          message: 'switchRoom.message',
          confirm: 'switchRoom.confirm',
        };
        asking = true;
        moving = await this.feedback.confirm(question, { name: link.room });
        asking = false;
      }
      if (this.room.status() !== 'joined') return;
      // The entrance then opens with the pasted link; staying, the address shows our room again.
      if (moving) await this.room.leave();
      else history.replaceState(null, '', oldURL);
    });
  }

  private fadeOutSplash(): void {
    const document = inject(DOCUMENT);
    afterNextRender(() => {
      const splash = document.getElementById('splash');
      if (!splash) return;
      const fade = () => {
        splash.classList.add('done');
        setTimeout(() => splash.remove(), SPLASH_FADE_MS);
      };
      setTimeout(fade, Math.max(0, SPLASH_MIN_MS - performance.now()));
    });
  }
}
