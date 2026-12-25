/** Longer texts are cut, in the input as well as when they arrive. Links can be long. */
export const CHAT_MAX_LENGTH = 2000;
/** The oldest messages make room for new ones. */
const MAX_MESSAGES = 200;
/** What one person writes within this time stands together under one name. */
const TOGETHER_MS = 3 * 60_000;

export type ChatMessage = {
  id: number;
  /** The channel it was written in. */
  channel: string;
  /** The peer who wrote it, null for ourselves. */
  from: string | null;
  name: string;
  text: string;
  /** When it arrived here; the clocks of the others may be off. */
  at: number;
  /** Our own message did not go out to everyone who was in the channel. */
  missed?: 'some' | 'nobody';
  /** From someone else, and the chat was not open since. */
  unread?: boolean;
};

/** What one person wrote in one go. */
export type ChatBlock = Pick<ChatMessage, 'id' | 'name' | 'at'> & { messages: ChatMessage[] };

/** What to send for an input, empty if there is nothing to say. */
export const cleanText = (text: string) => text.trim().slice(0, CHAT_MAX_LENGTH).trim();

export function append(log: readonly ChatMessage[], message: ChatMessage): readonly ChatMessage[] {
  return [...log, message].slice(-MAX_MESSAGES);
}

export function blocks(messages: readonly ChatMessage[]): ChatBlock[] {
  const result: ChatBlock[] = [];
  for (const message of messages) {
    const last = result.at(-1)?.messages.at(-1);
    const together =
      last &&
      last.from === message.from &&
      last.name === message.name &&
      message.at - last.at < TOGETHER_MS;
    if (together) result.at(-1)!.messages.push(message);
    else {
      result.push({ id: message.id, name: message.name, at: message.at, messages: [message] });
    }
  }
  return result;
}
