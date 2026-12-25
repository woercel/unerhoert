import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatSliderModule } from '@angular/material/slider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { PEER_VOLUME_MAX } from '../../../core/audio/levels';
import { routeLabel } from '../../../core/i18n/labels';
import { I18n } from '../../../core/i18n/language';
import { Peer, RoomService } from '../../../core/net/room';
import { PeerStats } from '../../../core/net/peer-stats';
import { ScreenShare } from '../../../core/screen/screen-share';
import { Feedback } from '../../feedback';
import { ChannelView } from '../channel-view';
import { MemberRow } from '../member-row/member-row';
import { Moving, NEW_CHANNEL } from '../moving/moving';

@Component({
  selector: 'app-peer-tile',
  imports: [
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSliderModule,
    MatTooltipModule,
    TranslatePipe,
    MemberRow,
  ],
  templateUrl: './peer-tile.html',
  styleUrl: './peer-tile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PeerTile {
  readonly peer = input.required<Peer>();
  /** All channels, to move them to. */
  readonly channels = input.required<ChannelView[]>();
  readonly away = input(false);

  private readonly room = inject(RoomService);
  private readonly i18n = inject(I18n);
  private readonly feedback = inject(Feedback);
  private readonly screen = inject(ScreenShare);
  private readonly moving = inject(Moving);
  private readonly injector = inject(Injector);
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');
  private readonly trigger = viewChild(MatMenuTrigger);
  protected readonly newChannel = NEW_CHANNEL;
  /**
   * Set while the menu shows where they can be moved: the height it had before. An open menu is not
   * placed anew, so a longer list could end up outside the window.
   */
  protected readonly choosing = signal<number | null>(null);
  protected readonly destinations = computed(() => {
    const id = this.peer().id;
    return this.channels().filter(({ members }) => !members.some((peer) => peer.id === id));
  });
  protected readonly volumeMax = PEER_VOLUME_MAX;
  protected readonly watching = computed(() => this.screen.watched() === this.peer().id);
  protected readonly speaking = computed(() => this.room.speakingPeers().has(this.peer().id));

  constructor() {
    // Only the meter of a peer we hear reports speaking; a tile that stops hearing it says so.
    effect(() => {
      const id = this.peer().id;
      if (this.away() || this.peer().connecting) untracked(() => this.room.setSpeaking(id, false));
    });
    inject(DestroyRef).onDestroy(() => this.room.setSpeaking(this.peer().id, false));
  }

  protected reportSpeaking(speaking: boolean): void {
    this.room.setSpeaking(this.peer().id, speaking);
  }

  protected readonly analyser = computed(() => {
    const peer = this.peer();
    return peer.hasAudio ? this.room.analyserFor(peer.id) : null;
  });

  protected readonly name = computed(() => this.peer().name ?? this.i18n.text('peer.connecting'));

  protected readonly details = computed(() => describeStats(this.i18n, this.peer().stats));

  protected setVolume(volume: number): void {
    this.room.setVolume(this.peer().id, volume);
  }

  protected toggleWatching(): void {
    if (this.watching()) this.screen.stopWatching();
    else this.screen.watch(this.peer().id);
  }

  protected requestSetup(): void {
    this.room.requestSetup(this.peer().id);
    this.feedback.tell('setup.asked', { name: this.name() });
  }

  /** The menu would take keys for itself that the slider and the buttons need. */
  protected onMenuKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape') event.stopPropagation();
  }

  protected chooseDestination(): void {
    this.choosing.set(this.content()?.nativeElement.offsetHeight ?? null);
    // The button that had the focus is gone.
    this.focusMenu();
  }

  /** From here Tab reaches what is in the menu. */
  protected focusMenu(): void {
    afterNextRender(() => this.content()?.nativeElement.focus(), { injector: this.injector });
  }

  protected moveTo(channel: string): void {
    this.trigger()?.closeMenu();
    this.moving.move(this.peer().id, channel);
  }

  protected async kick(): Promise<void> {
    this.trigger()?.closeMenu();
    const id = this.peer().id;
    const question = { title: 'kick.title', message: 'kick.message', confirm: 'kick.confirm' };
    if (await this.feedback.confirm(question, { name: this.name() })) this.room.kick(id);
  }
}

function describeStats(i18n: I18n, stats: PeerStats | null): string[] {
  if (!stats) return [];
  const parts: string[] = [];
  if (stats.inKbps !== null) parts.push(`↓ ${stats.inKbps} kbit/s`);
  if (stats.outKbps !== null) parts.push(`↑ ${stats.outKbps} kbit/s`);
  if (stats.rttMs !== null) parts.push(`${stats.rttMs} ms`);
  if (stats.lossPercent !== null) {
    const loss = stats.lossPercent.toLocaleString(i18n.language(), { maximumFractionDigits: 1 });
    parts.push(i18n.text('stats.loss', { loss }));
  }
  if (stats.route) parts.push(routeLabel(i18n, stats.route));
  return parts;
}
