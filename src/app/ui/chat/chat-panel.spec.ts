import { TestBed } from '@angular/core/testing';
import { Channels } from '../../core/channels/channels';
import { RoomService } from '../../core/net/room';
import { ChatPanel } from './chat-panel';

describe('ChatPanel', () => {
  beforeEach(() => {
    localStorage.clear();
    // Missing in the test environment, as it has no layout.
    const observer = class {
      observe = vi.fn();
      disconnect = vi.fn();
    };
    vi.stubGlobal('ResizeObserver', observer);
    const query = { matches: false, addListener: vi.fn(), removeListener: vi.fn() };
    vi.stubGlobal('matchMedia', () => query);
  });
  afterEach(() => vi.unstubAllGlobals());

  async function open() {
    const room = TestBed.inject(RoomService);
    room.status.set('joined');
    const sendText = vi.spyOn(room, 'sendText').mockResolvedValue('all');
    const channels = TestBed.inject(Channels);
    channels.apply({ op: 'create', channel: { id: 'g1', number: 1, createdAt: 1 } });

    const fixture = TestBed.createComponent(ChatPanel);
    fixture.componentRef.setInput('channelName', 'Lobby');
    const closed = vi.fn();
    fixture.componentInstance.close.subscribe(closed);
    const panel: HTMLElement = fixture.nativeElement;
    document.body.append(panel);
    await fixture.whenStable();
    const field = panel.querySelector('input')!;
    const type = async (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const send = async () => {
      panel.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await fixture.whenStable();
    };
    const enter = async (channel: string) => {
      channels.enter(channel);
      await fixture.whenStable();
    };
    return { fixture, panel, field, channels, closed, sendText, type, send, enter };
  }

  it('sends what is typed and empties the field', async () => {
    const { panel, field, sendText, type, send } = await open();
    await type('hello');
    await send();
    expect(sendText).toHaveBeenCalledExactlyOnceWith('hello');
    expect(field.value).toBe('');
    expect(panel.querySelector('[role="log"]')!.textContent).toContain('hello');
  });

  it('leaves the field alone when there is nothing to send', async () => {
    const { field, sendText, type, send } = await open();
    await type('  ');
    await send();
    expect(sendText).not.toHaveBeenCalled();
    expect(field.value).toBe('  ');
  });

  it('keeps what is typed for the channel it is meant for', async () => {
    const { field, type, enter } = await open();
    await type('for the lobby');
    await enter('g1');
    expect(field.value).toBe('');
    await type('for the channel');
    await enter('lobby');
    expect(field.value).toBe('for the lobby');
    await enter('g1');
    expect(field.value).toBe('for the channel');
  });

  it('keeps text and cursor when the channel is deleted while typing', async () => {
    const { fixture, field, channels, type, enter } = await open();
    await enter('g1');
    await type('in the middle');
    field.setSelectionRange(3, 3);
    channels.apply({ op: 'delete', id: 'g1' });
    await fixture.whenStable();
    expect(channels.current()).toBe('lobby');
    expect(field.value).toBe('in the middle');
    expect(field.selectionStart).toBe(3);
  });

  it('closes with Escape, and nothing else does along with it', async () => {
    const { field, closed } = await open();
    const reached = vi.fn();
    document.addEventListener('keydown', reached);
    const escape = (isComposing: boolean) =>
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing });
    field.dispatchEvent(escape(true));
    expect(closed).not.toHaveBeenCalled();
    reached.mockClear();

    field.dispatchEvent(escape(false));
    document.removeEventListener('keydown', reached);
    expect(closed).toHaveBeenCalledOnce();
    expect(reached).not.toHaveBeenCalled();
  });
});
