import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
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

/** How many of the last messages always show. */
const RECENT = 2;
/** This close to the end still counts as being there. */
const AT_END_PX = 40;
/** This share of the field has to show for it to be in sight. */
const MOSTLY = 0.9;
/** The dock covers this much at the bottom; the same as scroll-margin-bottom of the form. */
const DOCK_PX = 100;

/** The text chat of the channel we are in, at the bottom of its card. */
@Component({
  selector: 'app-channel-chat',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  templateUrl: './channel-chat.html',
  styleUrl: './channel-chat.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelChat {
  readonly channelName = input.required<string>();

  private readonly chat = inject(Chat);
  private readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
  protected readonly maxLength = CHAT_MAX_LENGTH;
  protected readonly unfolded = signal(false);
  protected readonly olderCount = computed(() => Math.max(0, this.chat.messages().length - RECENT));
  protected readonly blocks = computed(() => {
    const messages = this.chat.messages();
    return blocks(this.unfolded() ? messages : messages.slice(-RECENT)).map((block) => ({
      id: block.id,
      name: block.name,
      avatar: avatarUri(block.name.trim()),
      time: this.time(block.at),
      messages: block.messages.map(({ id, text, missed }) => ({
        id,
        missed,
        parts: linkParts(text),
      })),
    }));
  });
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly form = viewChild.required<ElementRef<HTMLElement>>('form');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  /** Whoever scrolled up to read is left there when a message arrives. */
  private atEnd = true;
  /** The field was in sight when the page was last drawn. */
  private inSight = false;

  constructor() {
    afterRenderEffect(() => {
      this.blocks();
      this.settle();
    });
    // When a channel is deleted, its card goes and another one takes over in the middle of a word.
    const typing = this.chat.takeOverTyping();
    afterNextRender(() => {
      const field = this.field().nativeElement;
      field.value = this.chat.savedDraft();
      if (typing) field.focus();
    });
    // In a narrower card the texts take more lines.
    const resized = new ResizeObserver(() => this.settle());
    const sighted = new IntersectionObserver(
      (entries) => (this.inSight = entries.at(-1)!.intersectionRatio >= MOSTLY),
      { threshold: MOSTLY, rootMargin: `0px 0px -${DOCK_PX}px` },
    );
    afterNextRender(() => {
      resized.observe(this.list().nativeElement);
      sighted.observe(this.form().nativeElement);
    });
    inject(DestroyRef).onDestroy(() => {
      resized.disconnect();
      sighted.disconnect();
      this.chat.typing = false;
    });
  }

  protected toggleOlder(): void {
    this.unfolded.update((unfolded) => !unfolded);
    this.atEnd = true;
    afterNextRender(() => this.revealField(), { injector: this.injector });
  }

  /** Scrolls the page if the field is out of sight or behind the dock. */
  protected revealField(): void {
    this.form().nativeElement.scrollIntoView({ block: 'nearest' });
  }

  /**
   * Shows the newest message, at the bottom. The field someone types in stays in sight, unless they
   * have scrolled away from it.
   */
  private settle(): void {
    const list = this.list().nativeElement;
    if (this.atEnd) list.scrollTop = list.scrollHeight;
    if (this.inSight && this.form().nativeElement.matches(':focus-within')) this.revealField();
  }

  protected send(event: Event, field: HTMLInputElement): void {
    event.preventDefault();
    if (!this.chat.send(field.value)) return;
    field.value = '';
    this.atEnd = true;
    this.inSight = true;
  }

  protected setTyping(typing: boolean): void {
    this.chat.typing = typing;
    if (typing) this.revealField();
  }

  protected saveDraft(text: string): void {
    this.chat.saveDraft(text);
    // Someone who joined meanwhile may have pushed the field behind the dock.
    this.revealField();
  }

  protected onScroll(list: HTMLElement): void {
    this.atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < AT_END_PX;
  }

  private time(at: number): string {
    const format = { hour: '2-digit', minute: '2-digit' } as const;
    return new Date(at).toLocaleTimeString(this.i18n.language(), format);
  }
}
