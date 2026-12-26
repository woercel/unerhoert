import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../../core/i18n/language';
import { Peer, RoomService } from '../../../core/net/room';
import { ScreenShare } from '../../../core/screen/screen-share';
import { ChannelView } from '../channel-view';
import { MemberRow } from '../member-row/member-row';
import { PersonBar } from '../person-bar/person-bar';

/** Someone else in a channel. Their row turns into a bar with what can be done with them. */
@Component({
  selector: 'app-peer-tile',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    NgTemplateOutlet,
    TranslatePipe,
    MemberRow,
    PersonBar,
  ],
  templateUrl: './peer-tile.html',
  styleUrl: './peer-tile.scss',
  host: { '[class.open]': 'open()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PeerTile {
  readonly peer = input.required<Peer>();
  /** All channels, to move them to. */
  readonly channels = input.required<ChannelView[]>();
  readonly away = input(false);

  private readonly room = inject(RoomService);
  private readonly i18n = inject(I18n);
  private readonly screen = inject(ScreenShare);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly trigger = viewChild('trigger', { read: ElementRef<HTMLElement> });

  private readonly whereabouts = computed(() =>
    this.peer().connecting ? 'connecting' : this.away() ? 'away' : 'here',
  );
  /** Their row shows the bar. Closes once they or we change the channel, or the connection drops. */
  protected readonly open = linkedSignal({ source: this.whereabouts, computation: () => false });
  protected readonly watching = computed(() => this.screen.watched() === this.peer().id);
  protected readonly speaking = computed(() => this.room.speakingPeers().has(this.peer().id));

  constructor() {
    // Only the meter of a peer we hear reports speaking; a tile that stops hearing it says so.
    effect(() => {
      const id = this.peer().id;
      if (this.away() || this.peer().connecting) untracked(() => this.room.setSpeaking(id, false));
    });
    inject(DestroyRef).onDestroy(() => this.room.setSpeaking(this.peer().id, false));

    effect((onCleanup) => {
      if (this.open()) onCleanup(this.closeFromOutside());
    });
  }

  protected reportSpeaking(speaking: boolean): void {
    this.room.setSpeaking(this.peer().id, speaking);
  }

  protected readonly analyser = computed(() => {
    const peer = this.peer();
    return peer.hasAudio ? this.room.analyserFor(peer.id) : null;
  });

  protected readonly name = computed(() => this.peer().name ?? this.i18n.text('peer.connecting'));

  protected toggleWatching(): void {
    if (this.watching()) this.screen.stopWatching();
    else this.screen.watch(this.peer().id);
  }

  protected close(): void {
    // What has the focus goes away with the bar.
    const focused = this.host.contains(this.document.activeElement);
    this.open.set(false);
    if (focused) this.trigger()?.nativeElement.focus();
  }

  /** A click on their row closes the open bar. Otherwise the channel card takes it for joining. */
  protected closeInstead(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.close();
  }

  /** Listens for whatever closes the bar without touching it. Returns how to stop that. */
  private closeFromOutside(): () => void {
    const listening = new AbortController();
    const { signal } = listening;
    const outside = (event: Event) => !this.host.contains(event.target as Node);

    const onClick = (event: Event) => {
      if (!outside(event)) return;
      this.open.set(false);
      // A click beside it only closes it. A channel card there would take it for joining.
      const hit = (event.target as Element).closest('button, a, input, app-channel-card');
      if (hit?.localName === 'app-channel-card') event.stopPropagation();
    };
    this.document.addEventListener('click', onClick, { capture: true, signal });

    // Left with the keyboard. A click moves the focus as well, but is dealt with above.
    const onFocus = (event: Event) => {
      if (outside(event) && (event.target as Element).matches(':focus-visible')) {
        this.open.set(false);
      }
    };
    this.document.addEventListener('focusin', onFocus, { signal });

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      this.open.set(false);
      this.trigger()?.nativeElement.focus();
    };
    this.document.addEventListener('keydown', onKey, { signal });
    return () => listening.abort();
  }
}
