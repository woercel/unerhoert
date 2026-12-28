import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { AudioEngine } from '../audio/audio-engine';
import { ChannelState, EMPTY_CHANNEL_STATE } from '../channels/channel-state';
import { Peer, Reach, RoomService, RoomStatus } from '../net/room';
import { Settings } from '../settings';
import { Chat } from './chat';

function setup() {
  const room = {
    peers: signal<ReadonlyMap<string, Peer>>(new Map([['p1', { name: 'Mia' } as Peer]])),
    channel: signal('lobby'),
    channelState: signal<ChannelState>({
      channels: [{ id: 'g1', number: 1, createdAt: 1 }],
      deleted: [],
    }),
    status: signal<RoomStatus>('joined'),
    texts: new Subject<{ peerId: string; text: string }>(),
    sendText: vi.fn(async (): Promise<Reach> => 'all'),
  };
  const audio = { playCue: vi.fn(), holdBack: signal(false) };
  const settings = { name: signal(' Ben '), chatSound: signal(true) };
  TestBed.configureTestingModule({
    providers: [
      { provide: RoomService, useValue: room },
      { provide: AudioEngine, useValue: audio },
      { provide: Settings, useValue: settings },
    ],
  });
  const chat = TestBed.inject(Chat);
  const shown = () => chat.messages().map(({ name, text }) => `${name}: ${text}`);
  return { room, audio, settings, chat, shown };
}

describe('Chat', () => {
  it('shows what we and the others write', () => {
    const { room, chat, shown } = setup();
    room.texts.next({ peerId: 'p1', text: 'hi' });
    expect(chat.send(' hello ')).toBe(true);
    expect(room.sendText).toHaveBeenCalledWith('hello');
    expect(shown()).toEqual(['Mia: hi', 'Ben: hello']);
  });

  it('sends nothing for an empty input', () => {
    const { room, chat, shown } = setup();
    expect(chat.send('  ')).toBe(false);
    expect(room.sendText).not.toHaveBeenCalled();
    expect(shown()).toEqual([]);
  });

  it('keeps the channels apart and forgets everything on leaving', () => {
    const { room, chat, shown } = setup();
    chat.send('in the lobby');
    room.channel.set('g1');
    chat.send('in the channel');
    expect(shown()).toEqual(['Ben: in the channel']);
    room.channel.set('lobby');
    expect(shown()).toEqual(['Ben: in the lobby']);

    room.status.set('idle');
    TestBed.tick();
    expect(shown()).toEqual([]);
  });

  it('chimes once for several messages, never for our own or when switched off', () => {
    const { room, audio, settings, chat } = setup();
    chat.send('hello');
    expect(audio.playCue).not.toHaveBeenCalled();
    settings.chatSound.set(false);
    room.texts.next({ peerId: 'p1', text: 'a' });
    expect(audio.playCue).not.toHaveBeenCalled();
    settings.chatSound.set(true);
    room.texts.next({ peerId: 'p1', text: 'b' });
    room.texts.next({ peerId: 'p1', text: 'c' });
    expect(audio.playCue).toHaveBeenCalledExactlyOnceWith('message');
  });

  it('stays silent while the recording is being set up', () => {
    const { room, audio } = setup();
    audio.holdBack.set(true);
    room.texts.next({ peerId: 'p1', text: 'a' });
    expect(audio.playCue).not.toHaveBeenCalled();
    audio.holdBack.set(false);
    room.texts.next({ peerId: 'p1', text: 'b' });
    expect(audio.playCue).toHaveBeenCalledOnce();
  });

  it('marks what did not reach everyone', async () => {
    const { room, chat } = setup();
    for (const reach of ['nobody', 'some', 'all'] as const) {
      room.sendText.mockResolvedValueOnce(reach);
      chat.send(reach);
    }
    await Promise.resolve();
    await Promise.resolve();
    expect(chat.messages().map(({ missed }) => missed)).toEqual(['nobody', 'some', undefined]);
  });

  it('takes messages and the draft of a deleted channel along to the lobby', () => {
    const { room, chat, shown } = setup();
    room.channel.set('g1');
    chat.send('a link');
    chat.saveDraft('half a sen');
    room.channelState.set({ ...EMPTY_CHANNEL_STATE, deleted: ['g1'] });
    room.channel.set('lobby');
    expect(shown()).toEqual(['Ben: a link']);
    expect(chat.savedDraft()).toBe('half a sen');
  });

  it('counts what came in while closed, channel by channel, until the chat is opened there', () => {
    const { room, chat } = setup();
    chat.open.set(true);
    TestBed.tick();
    room.texts.next({ peerId: 'p1', text: 'seen' });
    TestBed.tick();
    chat.open.set(false);
    expect(chat.unread()).toBe(0);
    room.texts.next({ peerId: 'p1', text: 'a' });
    room.texts.next({ peerId: 'p1', text: 'b' });
    expect(chat.unread()).toBe(2);

    room.channel.set('g1');
    expect(chat.unread()).toBe(0);
    chat.open.set(true);
    TestBed.tick();
    chat.open.set(false);
    room.channel.set('lobby');
    expect(chat.unread()).toBe(2);
    chat.open.set(true);
    TestBed.tick();
    expect(chat.unread()).toBe(0);
  });

  it('shows a new message for a while, only when closed', () => {
    vi.useFakeTimers();
    try {
      const { room, chat } = setup();
      TestBed.tick();
      room.texts.next({ peerId: 'p1', text: 'a' });
      vi.advanceTimersByTime(5000);
      room.texts.next({ peerId: 'p1', text: 'b' });
      vi.advanceTimersByTime(5000);
      expect(chat.fresh()?.text).toBe('b');
      vi.advanceTimersByTime(3000);
      expect(chat.fresh()).toBeNull();

      room.texts.next({ peerId: 'p1', text: 'c' });
      chat.open.set(true);
      TestBed.tick();
      expect(chat.fresh()).toBeNull();
      room.texts.next({ peerId: 'p1', text: 'd' });
      expect(chat.fresh()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not take the last message along into the next room', () => {
    const { room, chat } = setup();
    TestBed.tick();
    room.texts.next({ peerId: 'p1', text: 'old' });
    room.status.set('idle');
    TestBed.tick();
    expect(chat.fresh()).toBeNull();
  });

  it('starts closed in the next room', () => {
    const { room, chat } = setup();
    chat.open.set(true);
    room.status.set('idle');
    TestBed.tick();
    expect(chat.open()).toBe(false);
  });

  it('keeps a draft while another one is typed in the next channel', () => {
    const { room, chat } = setup();
    chat.saveDraft('for the lobby');
    room.channel.set('g1');
    chat.saveDraft('for the channel');
    room.channel.set('lobby');
    expect(chat.savedDraft()).toBe('for the lobby');
    chat.saveDraft('');
    expect(chat.savedDraft()).toBe('');
    room.channel.set('g1');
    expect(chat.savedDraft()).toBe('for the channel');
  });

  it('keeps a draft in its channel and drops it once sent', () => {
    const { room, chat } = setup();
    chat.saveDraft('for the lobby');
    room.channel.set('g1');
    expect(chat.savedDraft()).toBe('');
    room.channel.set('lobby');
    expect(chat.savedDraft()).toBe('for the lobby');
    chat.send('for the lobby');
    expect(chat.savedDraft()).toBe('');
  });
});
