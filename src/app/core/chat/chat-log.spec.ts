import { ChatMessage, append, blocks } from './chat-log';

const MINUTE = 60_000;
let id = 0;
const said = (from: string | null, minute: number, name = from ?? 'Me'): ChatMessage => ({
  id: ++id,
  channel: 'lobby',
  from,
  name,
  text: 'text',
  at: minute * MINUTE,
});
const sizes = (messages: ChatMessage[]) => blocks(messages).map((block) => block.messages.length);

describe('chat log', () => {
  it('puts together what one person writes in one go', () => {
    expect(sizes([said('a', 0), said('a', 1), said('b', 1), said('a', 2)])).toEqual([2, 1, 1]);
  });

  it('starts anew after a break, for a namesake and after a rename', () => {
    expect(sizes([said('a', 0), said('a', 5)])).toEqual([1, 1]);
    expect(sizes([said('a', 0, 'Mia'), said('b', 0, 'Mia')])).toEqual([1, 1]);
    expect(sizes([said('a', 0, 'Mia'), said('a', 0, 'Mia B')])).toEqual([1, 1]);
  });

  it('forgets the oldest messages', () => {
    let log: readonly ChatMessage[] = [];
    for (let i = 0; i < 250; i++) log = append(log, said('a', i));
    expect(log).toHaveLength(200);
    expect(log[0].at).toBe(50 * MINUTE);
  });
});
