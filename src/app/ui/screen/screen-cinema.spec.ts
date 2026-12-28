import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Peer, Peers } from '../../core/net/peers';
import { ScreenShare } from '../../core/screen/screen-share';
import { ScreenCinema } from './screen-cinema';

const IDLE_MS = 2500;
const peer = (id: string) => ({ id, name: id }) as Peer;

describe('ScreenCinema', () => {
  let fullscreen: Element | null;
  const page = document.documentElement;
  const request = vi.fn(async () => void (fullscreen = page));
  const exit = vi.fn(async () => void (fullscreen = null));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    fullscreen = null;
    Object.defineProperty(page, 'requestFullscreen', { value: request, configurable: true });
    Object.defineProperty(document, 'exitFullscreen', { value: exit, configurable: true });
    Object.defineProperty(document, 'fullscreenElement', {
      get: () => fullscreen,
      configurable: true,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(page, 'requestFullscreen');
    Reflect.deleteProperty(document, 'exitFullscreen');
    Reflect.deleteProperty(document, 'fullscreenElement');
  });

  async function open(...sharers: string[]) {
    const screen = {
      sharers: signal(sharers.map(peer)),
      watched: signal(sharers[0]),
      watchedPeer: signal(peer(sharers[0])),
      picture: signal(null),
      hasSound: signal(false),
      silenced: signal(false),
      watch: vi.fn(),
    };
    const peers = { inChannel: signal([peer('Ben'), peer('Mia')]), speaking: signal(new Set()) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ScreenShare, useValue: screen },
        { provide: Peers, useValue: peers },
      ],
    });
    const fixture = TestBed.createComponent(ScreenCinema);
    const closed = vi.fn();
    fixture.componentInstance.close.subscribe(closed);
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
    await pass(100);
    const element = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      element.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    const isIdle = () => element.classList.contains('idle');
    return { fixture, screen, closed, pass, element, button, isIdle };
  }

  it('fades the controls out until something moves', async () => {
    const { pass, isIdle } = await open('Ben');
    expect(isIdle()).toBe(false);
    await pass(IDLE_MS);
    expect(isIdle()).toBe(true);

    document.dispatchEvent(new Event('pointermove'));
    await pass(100);
    expect(isIdle()).toBe(false);
    await pass(IDLE_MS - 200);
    expect(isIdle()).toBe(false);
    await pass(200);
    expect(isIdle()).toBe(true);
  });

  it('keeps the controls as long as things move', async () => {
    const { pass, isIdle } = await open('Ben');
    for (let i = 0; i < 3; i++) {
      await pass(IDLE_MS - 500);
      document.dispatchEvent(new Event('pointermove'));
    }
    await pass(IDLE_MS - 500);
    expect(isIdle()).toBe(false);
  });

  it('fills the screen and gives it back at the end', async () => {
    const { fixture, closed } = await open('Ben');
    expect(fullscreen).toBe(page);
    fixture.destroy();
    expect(exit).toHaveBeenCalledOnce();
    expect(closed).not.toHaveBeenCalled();
  });

  it('gives the screen back when closed before it was filled', async () => {
    let fill = () => {};
    request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          fill = () => {
            fullscreen = page;
            resolve(undefined);
          };
        }),
    );
    const { fixture, pass } = await open('Ben');
    fixture.destroy();
    expect(exit).not.toHaveBeenCalled();
    fill();
    await pass(0);
    expect(exit).toHaveBeenCalledOnce();
  });

  it('closes when the browser ends the full screen', async () => {
    const { closed } = await open('Ben');
    fullscreen = null;
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(closed).toHaveBeenCalledOnce();
  });

  it('stays open where nothing but the window can be filled', async () => {
    request.mockRejectedValueOnce(new TypeError('not on an iPhone'));
    const { fixture, closed } = await open('Ben');
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(closed).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closed).toHaveBeenCalledOnce();
    fixture.destroy();
    expect(exit).not.toHaveBeenCalled();
  });

  it('switches to the next one who shares, and from the last to the first', async () => {
    const { screen, pass, button } = await open('Ben', 'Mia');
    button('Screen of Mia')!.click();
    expect(screen.watch).toHaveBeenLastCalledWith('Mia');

    screen.watched.set('Mia');
    await pass(100);
    button('Screen of Ben')!.click();
    expect(screen.watch).toHaveBeenLastCalledWith('Ben');
  });

  it('has nothing to switch to while only one shares', async () => {
    const { element } = await open('Ben');
    expect(element.querySelector('button[aria-label^="Screen of"]')).toBeNull();
  });
});
