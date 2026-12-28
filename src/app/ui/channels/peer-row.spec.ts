import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Peer, Peers } from '../../core/net/peers';
import { RoomService } from '../../core/net/room';
import { ScreenShare } from '../../core/screen/screen-share';
import { ChannelView } from './channel-view';
import { PeerRow } from './peer-row';

const mia = { id: 'p1', name: 'Mia', volume: 120, connecting: false, muted: false } as Peer;
const channels = [
  { id: 'lobby', name: 'Lobby', members: [mia] },
  { id: 'g1', name: 'Games', members: [] as Peer[] },
] as ChannelView[];

async function setup(away = false) {
  const peers = {
    speaking: signal(new Set<string>()),
    setSpeaking: vi.fn(),
    setVolume: vi.fn(),
    settleVolume: vi.fn(),
    toggleSilence: vi.fn(),
  };
  const room = {
    requestSetup: vi.fn(),
    movePeer: vi.fn(),
    createChannel: vi.fn(() => 'g9'),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: RoomService, useValue: room },
      { provide: Peers, useValue: peers },
      { provide: ScreenShare, useValue: { watched: signal(null) } },
    ],
  });
  const fixture = TestBed.createComponent(PeerRow);
  fixture.componentRef.setInput('peer', mia);
  fixture.componentRef.setInput('channels', channels);
  fixture.componentRef.setInput('away', away);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  const row: HTMLElement = fixture.nativeElement;
  const find = <T extends HTMLElement>(selector: string) => row.querySelector<T>(selector)!;
  const click = async (element: HTMLElement) => {
    element.click();
    await fixture.whenStable();
  };
  const bar = () => row.querySelector('app-peer-actions');
  return { room, peers, fixture, row, find, click, bar };
}

describe('PeerRow', () => {
  it('opens and closes the bar with a click on the row', async () => {
    const { find, click, bar } = await setup();
    expect(bar()).toBeNull();
    await click(find('.trigger'));
    expect(bar()).not.toBeNull();
    await click(find('.trigger'));
    expect(bar()).toBeNull();
  });

  it('stays open when something else about them changes, not when the channel does', async () => {
    const { fixture, find, click, bar } = await setup();
    await click(find('.trigger'));
    fixture.componentRef.setInput('peer', { ...mia, muted: true });
    await fixture.whenStable();
    expect(bar()).not.toBeNull();
    fixture.componentRef.setInput('away', true);
    await fixture.whenStable();
    expect(bar()).toBeNull();
  });

  it('only closes with a click beside it, but lets buttons work', async () => {
    const { find, click, bar } = await setup();
    const clicked = vi.fn();
    const card = document.createElement('app-channel-card');
    const button = document.createElement('button');
    const select = document.createElement('mat-select');
    for (const element of [card, button, select]) {
      element.addEventListener('click', clicked);
      document.body.append(element);
    }

    await click(find('.trigger'));
    await click(card);
    expect(bar()).toBeNull();
    expect(clicked).not.toHaveBeenCalled();
    await click(card);
    expect(clicked).toHaveBeenCalledOnce();

    await click(find('.trigger'));
    await click(button);
    expect(bar()).toBeNull();
    expect(clicked).toHaveBeenCalledTimes(2);

    await click(find('.trigger'));
    await click(select);
    expect(bar()).toBeNull();
    expect(clicked).toHaveBeenCalledTimes(3);
    for (const element of [card, button, select]) element.remove();
  });

  it('closes with Escape', async () => {
    const { fixture, find, click, bar } = await setup();
    await click(find('.trigger'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(bar()).toBeNull();
    expect(document.activeElement).toBe(find('.trigger'));
  });

  it('gives the focus back when something in the bar closes it', async () => {
    const { room, row, find, click, bar } = await setup();
    await click(find('.trigger'));
    const ask = row.querySelectorAll<HTMLElement>('app-peer-actions button')[2];
    ask.focus();
    await click(ask);
    expect(room.requestSetup).toHaveBeenCalledExactlyOnceWith('p1');
    expect(bar()).toBeNull();
    expect(document.activeElement).toBe(find('.trigger'));
  });

  it('only closes with a click on someone in another channel, instead of joining', async () => {
    const { row, find, click, bar } = await setup(true);
    const joined = vi.fn();
    row.addEventListener('click', joined);
    await click(find('.more'));
    await click(find('.avatar'));
    expect(bar()).toBeNull();
    expect(joined).not.toHaveBeenCalled();
    await click(find('.avatar'));
    expect(joined).toHaveBeenCalledOnce();
  });

  it('snaps to the original volume when pulled there, but not with the keys', async () => {
    const { peers, find, click } = await setup();
    await click(find('.trigger'));
    const slider = find<HTMLInputElement>('input[type=range]');
    const set = (volume: string) => {
      slider.value = volume;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    };

    slider.dispatchEvent(new PointerEvent('pointerdown'));
    set('105');
    expect(peers.setVolume).toHaveBeenLastCalledWith('p1', 100);
    expect(slider.value).toBe('100');
    set('110');
    expect(peers.setVolume).toHaveBeenLastCalledWith('p1', 110);

    const key = new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true });
    slider.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(false);
    set('95');
    expect(peers.setVolume).toHaveBeenLastCalledWith('p1', 95);
  });

  it('moves someone from another channel right away', async () => {
    const { room, row, find, click, bar } = await setup(true);
    await click(find('.more'));
    const names = [...row.querySelectorAll('.destination')].map((e) => e.textContent?.trim());
    expect(names).toEqual(['Games', 'add']);
    expect(row.querySelector('input')).toBeNull();
    await click(find('.destination'));
    expect(room.movePeer).toHaveBeenCalledExactlyOnceWith('p1', 'g1');
    expect(bar()).toBeNull();
  });
});
