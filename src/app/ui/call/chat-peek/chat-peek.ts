import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { avatarUri } from '../../../core/avatar';
import { Chat } from '../../../core/chat/chat';

/** Shows a new message for a moment while the chat is closed; a click opens the chat. */
@Component({
  selector: 'app-chat-peek',
  templateUrl: './chat-peek.html',
  styleUrl: './chat-peek.scss',
  host: { role: 'status' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPeek {
  readonly open = output<void>();
  private readonly chat = inject(Chat);

  protected readonly message = computed(() => {
    const message = this.chat.fresh();
    return message && { ...message, avatar: avatarUri(message.name.trim()) };
  });
}
