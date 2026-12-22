import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AudioEngine } from '../audio/audio-engine';
import { RoomService } from '../net/room';
import { Settings } from '../settings';
import { MuteHotkey } from './mute-hotkey';

describe('MuteHotkey', () => {
  const audio = { muted: signal(false), holdBack: signal(false) };
  let hotkey: MuteHotkey;
  let host: HTMLElement;
  /** The service lives as long as the page; here every test gets its own. */
  let listeners: (() => void)[];

  const press = (target: Element, key: string) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        code: `Key${key.toUpperCase()}`,
        bubbles: true,
        cancelable: true,
      }),
    );
  const add = (html: string): Element => {
    host.innerHTML = html;
    return host.querySelector('[data-target]')!;
  };

  beforeEach(() => {
    localStorage.clear();
    audio.muted.set(false);
    audio.holdBack.set(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: AudioEngine, useValue: audio },
        { provide: RoomService, useValue: { status: signal('joined') } },
      ],
    });
    listeners = [];
    const listen = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation(
      (type: string, listener: EventListenerOrEventListenerObject, options?: unknown) => {
        listen(type, listener, options as AddEventListenerOptions);
        listeners.push(() =>
          document.removeEventListener(type, listener, options as AddEventListenerOptions),
        );
      },
    );
    hotkey = TestBed.inject(MuteHotkey);
    host = document.body.appendChild(document.createElement('div'));
  });

  afterEach(() => {
    host.remove();
    listeners.forEach((remove) => remove());
    vi.restoreAllMocks();
  });

  it('works with the focus on a slider and inside a menu that keeps its keys', () => {
    press(add('<input type="range" data-target />'), 'm');
    expect(audio.muted()).toBe(true);
    const button = add('<div><button data-target></button></div>');
    button.parentElement?.addEventListener('keydown', (event) => event.stopPropagation());
    press(button, 'm');
    expect(audio.muted()).toBe(false);
  });

  it('leaves the mute state alone during the recording setup', () => {
    audio.holdBack.set(true);
    press(document.body, 'm');
    expect(audio.muted()).toBe(false);
  });

  it('stays out of the way while typing', () => {
    press(add('<input data-target />'), 'm');
    press(add('<textarea data-target></textarea>'), 'm');
    expect(audio.muted()).toBe(false);
  });

  it('gives up on a new key once something else is clicked', () => {
    hotkey.startCapture();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(hotkey.capturing()).toBe(false);
    press(add('<input data-target />'), 'a');
    expect(TestBed.inject(Settings).muteKey().code).toBe('KeyM');
  });

  it('takes the next key while waiting for one', () => {
    hotkey.startCapture();
    press(document.body, 'k');
    expect(TestBed.inject(Settings).muteKey().code).toBe('KeyK');
    expect(hotkey.capturing()).toBe(false);
  });
});
