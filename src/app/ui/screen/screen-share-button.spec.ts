import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ScreenShare } from '../../core/screen/screen-share';
import { Settings } from '../../core/settings';
import { Feedback } from '../shared/feedback';
import { ScreenShareButton } from './screen-share-button';

describe('ScreenShareButton', () => {
  beforeEach(() => localStorage.clear());

  async function open() {
    const screen = { sharing: signal(false), start: vi.fn(async () => {}), stop: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: ScreenShare, useValue: screen }] });
    const tell = vi.spyOn(TestBed.inject(Feedback), 'tell').mockReturnValue();
    const fixture = TestBed.createComponent(ScreenShareButton);
    await fixture.whenStable();
    const trigger = () => (fixture.nativeElement as HTMLElement).querySelector('button')!;
    trigger().click();
    await fixture.whenStable();
    const menu = document.querySelector<HTMLElement>('.mat-mdc-menu-panel .menu')!;
    const pick = async () => {
      menu.querySelector<HTMLElement>(':scope > button')!.click();
      await fixture.whenStable();
    };
    return { screen, tell, fixture, trigger, menu, pick };
  }

  it('shares with what was chosen', async () => {
    const { screen, tell, fixture, menu, pick } = await open();
    const settings = TestBed.inject(Settings);
    menu.querySelector<HTMLElement>('mat-button-toggle button')!.click();
    menu.querySelector<HTMLElement>('mat-slide-toggle button')!.click();
    await fixture.whenStable();
    expect(settings.screenHeight()).toBe(720);
    expect(settings.screenSound()).toBe(true);
    expect(screen.start).not.toHaveBeenCalled();

    await pick();
    expect(screen.start).toHaveBeenCalledOnce();
    expect(tell).not.toHaveBeenCalled();
  });

  it.each([
    ['the system forbids it', 'Permission denied by system', 'screen.denied', 10_000],
    ['it fails otherwise', 'Could not start', 'screen.failed', 5000],
  ])('tells when %s', async (_, message, key, duration) => {
    const { screen, tell, pick } = await open();
    screen.start.mockRejectedValue(new DOMException(message, 'NotAllowedError'));
    await pick();
    expect(tell).toHaveBeenCalledExactlyOnceWith(key, undefined, duration);
  });

  it('ends sharing with one click', async () => {
    const { screen, fixture, trigger } = await open();
    screen.sharing.set(true);
    await fixture.whenStable();
    trigger().click();
    expect(screen.stop).toHaveBeenCalledOnce();
  });

  it('leaves the keys to what is in the menu, except for Escape', async () => {
    const { menu } = await open();
    const reached = vi.fn();
    menu.parentElement!.addEventListener('keydown', (event) => reached(event.key));
    for (const key of ['ArrowDown', 'Tab', 'Escape']) {
      menu.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
    expect(reached.mock.calls).toEqual([['Escape']]);
  });
});
