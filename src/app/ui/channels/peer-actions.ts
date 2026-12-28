import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { MatButtonModule, MatIconButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { PEER_VOLUME_MAX } from '../../core/audio/levels';
import { I18n } from '../../core/i18n/language';
import { Peer, Peers } from '../../core/net/peers';
import { RoomService } from '../../core/net/room';
import { Feedback } from '../shared/feedback';
import { ChannelView } from './channel-view';
import { NEW_CHANNEL, UserMover } from './moving/user-mover';

/** Pulled this close to the original volume, the slider takes it. */
const SNAP_PERCENT = 8;

/**
 * What can be done with a peer, within their row: how loud they are, and moving them, asking them
 * to set up their recording or removing them. Whoever is in another channel can only be moved.
 */
@Component({
  selector: 'app-peer-actions',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  templateUrl: './peer-actions.html',
  styleUrl: './peer-actions.scss',
  host: {
    'data-no-drag': '',
    // The row and the channel card would take a click, Enter or Space for themselves.
    '(click)': '$event.stopPropagation()',
    '(keydown.enter)': '$event.stopPropagation()',
    '(keydown.space)': '$event.stopPropagation()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PeerActions {
  readonly peer = input.required<Peer>();
  readonly name = input.required<string>();
  /** All channels, to move them to. */
  readonly channels = input.required<ChannelView[]>();
  readonly away = input(false);
  readonly done = output<void>();

  protected readonly peers = inject(Peers);
  private readonly room = inject(RoomService);
  private readonly i18n = inject(I18n);
  private readonly feedback = inject(Feedback);
  private readonly mover = inject(UserMover);
  private readonly injector = inject(Injector);
  private readonly back = viewChild('back', { read: MatIconButton });
  private readonly move = viewChild('move', { read: MatIconButton });

  protected readonly newChannel = NEW_CHANNEL;
  protected readonly volumeMax = PEER_VOLUME_MAX;
  /** Shows where they can be moved. */
  protected readonly choosing = linkedSignal(() => this.away());
  protected readonly destinations = computed(() => {
    const id = this.peer().id;
    return this.channels().filter(({ members }) => !members.some((peer) => peer.id === id));
  });
  protected readonly silenceLabel = computed(() =>
    this.i18n.text(this.peer().volume === 0 ? 'peer.unsilence' : 'peer.silence'),
  );
  protected readonly unfilled = computed(
    () => `inset(0 ${100 - (this.peer().volume / PEER_VOLUME_MAX) * 100}% 0 0)`,
  );
  /** The slider follows the pointer. With the keys, snapping would never let it leave 100 %. */
  private pulling = false;

  /** Not assigned in the template: a handler that yields false keeps the key from the slider. */
  protected pull(pulling: boolean): void {
    this.pulling = pulling;
  }

  protected setVolume(slider: HTMLInputElement): void {
    const volume = slider.valueAsNumber;
    const snaps = this.pulling && Math.abs(volume - 100) < SNAP_PERCENT;
    if (snaps) slider.value = '100';
    this.peers.setVolume(this.peer().id, snaps ? 100 : volume);
  }

  protected choose(choosing: boolean): void {
    this.choosing.set(choosing);
    // The button that had the focus is gone.
    afterNextRender(() => (choosing ? this.back() : this.move())?.focus(), {
      injector: this.injector,
    });
  }

  protected moveTo(channel: string): void {
    this.done.emit();
    this.mover.move(this.peer().id, channel);
  }

  /** A wheel that only turns up and down reaches all channels too. */
  protected scrollAcross(event: WheelEvent): void {
    const list = event.currentTarget as HTMLElement;
    if (event.deltaX || list.scrollWidth <= list.clientWidth) return;
    event.preventDefault();
    list.scrollLeft += event.deltaY;
  }

  protected requestSetup(): void {
    this.done.emit();
    this.room.requestSetup(this.peer().id);
    this.feedback.tell('setup.asked', { name: this.name() });
  }

  protected async kick(): Promise<void> {
    this.done.emit();
    const { id } = this.peer();
    const question = { title: 'kick.title', message: 'kick.message', confirm: 'kick.confirm' };
    if (await this.feedback.confirm(question, { name: this.name() })) this.room.kick(id);
  }
}
