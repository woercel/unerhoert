import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { avatarUri } from '../../../core/avatar';
import { Chat } from '../../../core/chat/chat';
import { CHAT_MAX_LENGTH, blocks } from '../../../core/chat/chat-log';
import { linkParts } from '../../../core/chat/links';
import { I18n } from '../../../core/i18n/language';
import { RoomService } from '../../../core/net/room';

/** This close to the end still counts as being there. */
const AT_END_PX = 40;

/**
 * The text chat of the channel we are in: a column at the right edge, part of the channel list
 * next to a watched screen, the whole window on a phone. Content passed in shows in its head on a
 * phone, where the dock is covered.
 */
@Component({
  selector: 'app-chat-panel',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  templateUrl: './chat-panel.html',
  styleUrl: './chat-panel.scss',
  host: {
    role: 'complementary',
    '[attr.aria-label]': 'title()',
    '[class.in-list]': 'inList()',
    '(keydown.escape)': 'onEscape($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPanel {
  readonly channelName = input.required<string>();
  /** Next to a watched screen it is part of the channel list. */
  readonly inList = input(false);
  readonly close = output<void>();

  private readonly chat = inject(Chat);
  private readonly room = inject(RoomService);
  private readonly i18n = inject(I18n);
  protected readonly maxLength = CHAT_MAX_LENGTH;
  protected readonly title = computed(() => this.i18n.text('chat.title'));
  protected readonly blocks = computed(() =>
    blocks(this.chat.messages()).map((block) => ({
      id: block.id,
      name: block.name,
      avatar: avatarUri(block.name.trim()),
      time: this.time(block.at),
      messages: block.messages.map(({ id, text, missed }) => ({
        id,
        missed,
        parts: linkParts(text),
      })),
    })),
  );
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly form = viewChild.required<ElementRef<HTMLElement>>('form');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  /** Whoever scrolled up to read is left there when a message arrives. */
  private atEnd = true;

  constructor() {
    afterRenderEffect(() => {
      this.room.channel();
      untracked(() => this.showChannel());
    });
    afterRenderEffect(() => {
      this.blocks();
      this.settle();
    });
    // In a narrower column the texts take more lines.
    const resized = new ResizeObserver(() => this.settle());
    afterNextRender(() => {
      resized.observe(this.list().nativeElement);
      if (this.inList()) this.host.scrollIntoView({ block: 'nearest' });
      this.revealField();
      // On a phone the keyboard would cover what is to be read.
      if (!matchMedia('(pointer: coarse)').matches) {
        this.field().nativeElement.focus({ preventScroll: true });
      }
    });
    inject(DestroyRef).onDestroy(() => resized.disconnect());
  }

  protected send(event: Event, field: HTMLInputElement): void {
    event.preventDefault();
    if (!this.chat.send(field.value)) return;
    field.value = '';
    this.atEnd = true;
  }

  protected saveDraft(text: string): void {
    this.chat.saveDraft(text);
    // Someone who joined meanwhile may have pushed it out of sight.
    this.revealField();
  }

  protected onScroll(list: HTMLElement): void {
    this.atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < AT_END_PX;
  }

  protected onEscape(event: Event): void {
    // It may only be meant for the suggestions of an input method.
    if ((event as KeyboardEvent).isComposing) return;
    // Otherwise it would end the cinema as well.
    event.stopPropagation();
    this.close.emit();
  }

  /** In the list, the page may have to scroll for it. */
  private revealField(): void {
    if (this.inList()) this.form().nativeElement.scrollIntoView({ block: 'nearest' });
  }

  private showChannel(): void {
    const field = this.field().nativeElement;
    const draft = this.chat.savedDraft();
    // Setting the same text again would move the cursor, in the middle of a word when someone
    // else deletes the channel.
    if (field.value !== draft) field.value = draft;
    this.atEnd = true;
  }

  /** Shows the newest message, at the bottom. */
  private settle(): void {
    const list = this.list().nativeElement;
    if (this.atEnd) list.scrollTop = list.scrollHeight;
  }

  private time(at: number): string {
    const format = { hour: '2-digit', minute: '2-digit' } as const;
    return new Date(at).toLocaleTimeString(this.i18n.language(), format);
  }
}
