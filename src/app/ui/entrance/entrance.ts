import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { microphoneErrorKey } from '../../core/audio/microphone-error';
import { HAS_PRIVACY_PAGES } from '../../core/deployment';
import {
  DEFAULT_RENDEZVOUS,
  ParsedInvite,
  RENDEZVOUS,
  Rendezvous,
  inviteHash,
  parseInvite,
  randomId,
} from '../../core/invite';
import { lastRoom } from '../../core/last-room';
import { ChunkLoadError } from '../../core/load-chunk';
import { RoomService } from '../../core/net/room';
import { NAME_MAX_LENGTH } from '../../core/net/roster';
import { Settings } from '../../core/settings';
import { News } from '../news/news';
import { NewsCard } from '../news/news-card';
import { RecordingSetupLauncher } from '../recording-setup/recording-setup-launcher';
import { Logo } from '../shared/logo';
import { TalkingAvatars } from './talking-avatars';

type JoinError = { key: string; params?: Record<string, string> };

@Component({
  selector: 'app-entrance',
  imports: [
    FormsModule,
    MatButtonModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    TranslatePipe,
    Logo,
    TalkingAvatars,
    NewsCard,
  ],
  templateUrl: './entrance.html',
  styleUrl: './entrance.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Entrance {
  protected readonly settings = inject(Settings);
  private readonly room = inject(RoomService);
  private readonly link = signal(parseInvite(location.hash));

  protected readonly invited = computed(() => !!this.link().room);
  protected readonly roomName = linkedSignal(() => this.link().room ?? randomId(10));
  protected readonly password = linkedSignal(() => passwordFor(this.link()));
  protected readonly via = linkedSignal<Rendezvous>(() => this.link().via ?? DEFAULT_RENDEZVOUS);
  protected readonly joining = computed(() => this.room.status() === 'joining');
  protected readonly error = signal<JoinError | null>(null);
  protected readonly nameMaxLength = NAME_MAX_LENGTH;
  protected readonly hasPrivacyPages = HAS_PRIVACY_PAGES;
  protected readonly rendezvous = RENDEZVOUS;
  protected readonly setup = inject(RecordingSetupLauncher);
  protected readonly news = inject(News);

  constructor() {
    // A reload inside a call lands here with the same link; go straight back in.
    if (lastRoom(this.link())) afterNextRender(() => void this.join());
    this.followPastedLinks();
  }

  /** A link pasted into the address bar of an open tab only changes the hash, nothing reloads. */
  private followPastedLinks(): void {
    const window = inject(DOCUMENT).defaultView;
    const follow = () => {
      const link = parseInvite(location.hash);
      if (!link.room || this.joining()) return;
      this.link.set(link);
      this.error.set(null);
    };
    window?.addEventListener('hashchange', follow);
    inject(DestroyRef).onDestroy(() => window?.removeEventListener('hashchange', follow));
  }

  protected async join(): Promise<void> {
    const room = this.roomName().trim();
    // The setup holds the microphone until it is closed; the room needs it for itself.
    if (!room || this.joining() || this.setup.isOpen()) return;
    const invite = { room, password: this.password(), via: this.via() };
    const { testTone } = this.link();
    const resume = lastRoom(invite);
    this.error.set(null);
    try {
      await this.room.join(invite, testTone, resume);
      // Whoever joined has seen the setup hint here; it is not pushed on them later.
      this.settings.setupOffered.set(true);
      // After a reload the entrance is gone too fast to have read anything.
      if (!resume) this.news.markSeen();
      history.replaceState(null, '', `#${inviteHash(invite)}${testTone ? '&tone=1' : ''}`);
    } catch (error) {
      this.error.set(joinError(error));
    }
  }
}

/** A link to a room without a password must not get a made-up one: nobody else would have it. */
function passwordFor(link: ParsedInvite): string {
  return link.password ?? (link.room ? '' : randomId(16));
}

function joinError(error: unknown): JoinError {
  const key = microphoneErrorKey(error);
  if (key) return { key };
  if (error instanceof ChunkLoadError) return { key: 'outdated.message' };
  const detail = error instanceof Error ? error.message : String(error);
  return { key: 'join.failed', params: { detail } };
}
