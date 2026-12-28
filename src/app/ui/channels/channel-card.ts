import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe, translate } from '@ngx-translate/core';
import { AudioEngine } from '../../core/audio/audio-engine';
import { CHANNEL_NAME_MAX_LENGTH } from '../../core/channels/channel-state';
import { Settings } from '../../core/settings';
import { ChannelView } from './channel-view';
import { DragUser } from './moving/drag-user';
import { SELF, UserMover } from './moving/user-mover';
import { PeerRow } from './peer-row';
import { UserRow } from './user-row';

/** A channel surface; clicking anywhere on it moves you there. */
@Component({
  selector: 'app-channel-card',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
    DragUser,
    UserRow,
    PeerRow,
  ],
  templateUrl: './channel-card.html',
  styleUrl: './channel-card.scss',
  host: {
    '[class.here]': 'channel().here',
    '[class.target]': 'target()',
    '[class.over]': 'over()',
    '[attr.data-drop]': 'target() ? channel().id : null',
    '[attr.role]': 'channel().here ? null : "button"',
    '[attr.tabindex]': 'channel().here ? null : 0',
    '[attr.aria-label]': 'channel().here ? null : joinLabel() + " " + channel().name',
    '(click)': 'join($event)',
    '(keydown.enter)': 'join($event)',
    '(keydown.space)': 'join($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelCard {
  readonly channel = input.required<ChannelView>();
  /** All channels, to move people to. */
  readonly channels = input.required<ChannelView[]>();
  readonly selfName = input.required<string>();
  readonly enter = output<void>();
  readonly rename = output<string>();
  readonly remove = output<void>();

  protected readonly audio = inject(AudioEngine);
  protected readonly settings = inject(Settings);
  protected readonly joinLabel = translate('channel.join');
  protected readonly nameMaxLength = CHANNEL_NAME_MAX_LENGTH;
  protected readonly self = SELF;
  private readonly mover = inject(UserMover);
  /** The user being dragged could go here. */
  protected readonly target = computed(() => {
    const user = this.mover.dragged();
    if (!user) return false;
    const { here, members } = this.channel();
    return user.id === SELF ? !here : !members.some(({ id }) => id === user.id);
  });
  protected readonly over = computed(
    () => this.target() && this.mover.over() === this.channel().id,
  );
  protected readonly renaming = signal(false);
  /** The name as it was when renaming started; someone else may change it meanwhile. */
  private nameBefore = '';
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('nameField');

  constructor() {
    effect(() => {
      const field = this.nameField()?.nativeElement;
      if (!field) return;
      field.value = this.nameBefore;
      field.focus();
      field.select();
    });
  }

  protected join(event: Event): void {
    if (this.channel().here) return;
    event.preventDefault();
    this.enter.emit();
  }

  protected startRenaming(event: Event): void {
    event.stopPropagation();
    this.nameBefore = this.channel().givenName;
    this.renaming.set(true);
  }

  /** Also called when the field loses the focus, which happens once more as it goes away. */
  protected finishRenaming(name: string): void {
    if (!this.renaming()) return;
    this.renaming.set(false);
    if (name !== this.nameBefore) this.rename.emit(name);
  }

  protected onNameKey(event: KeyboardEvent, name: string): void {
    // The card itself would take Enter and Space for a click.
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === 'Enter') this.finishRenaming(name);
    else if (event.key === 'Escape') this.renaming.set(false);
  }

  protected removeChannel(event: Event): void {
    event.stopPropagation();
    this.remove.emit();
  }
}
