import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { AudioEngine } from '../audio/audio-engine';
import { keyLabels } from '../i18n/labels';
import { I18n } from '../i18n/language';
import { RoomService } from '../net/room';
import { Settings } from '../settings';
import {
  bindingFromEvent,
  describeBinding,
  isModifierKey,
  matchesBinding,
  modifierBinding,
  worksWhileTyping,
} from './key-binding';

/** Sliders and the like are inputs too, and keep the focus after use, but nobody types there. */
const NOT_TYPED_INTO = ['range', 'checkbox', 'radio', 'button'];

function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !NOT_TYPED_INTO.includes(target.type);
  return target instanceof Element && !!target.closest('textarea, [contenteditable="true"]');
}

@Injectable({ providedIn: 'root' })
export class MuteHotkey {
  private readonly settings = inject(Settings);
  private readonly audio = inject(AudioEngine);
  private readonly room = inject(RoomService);
  private readonly i18n = inject(I18n);
  private pendingModifier: string | null = null;

  readonly capturing = signal(false);
  readonly label = computed(() => describeBinding(this.settings.muteKey(), keyLabels(this.i18n)));

  constructor() {
    const document = inject(DOCUMENT);
    // In the capture phase, so menus and dialogs that keep their keys to themselves do not block it.
    const options = { capture: true };
    document.addEventListener('keydown', (event) => this.onKeyDown(event), options);
    document.addEventListener('keyup', (event) => this.onKeyUp(event), options);
    // Turning to something else gives up on a new key; otherwise the next one typed would be it.
    const giveUp = () => this.capturing.set(false);
    document.addEventListener('pointerdown', giveUp, options);
    document.defaultView?.addEventListener('blur', giveUp);
  }

  startCapture(): void {
    this.pendingModifier = null;
    this.capturing.set(true);
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (this.capturing()) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') this.capturing.set(false);
      else if (isModifierKey(event.key)) this.pendingModifier = event.code;
      else this.bind(bindingFromEvent(event));
      return;
    }

    // The recording setup asks for typing, and nothing is sent meanwhile anyway.
    if (this.audio.holdBack()) return;
    const binding = this.settings.muteKey();
    if (this.room.status() !== 'joined' || event.repeat || !matchesBinding(binding, event)) return;
    if (isTyping(event.target) && !worksWhileTyping(binding)) return;
    event.preventDefault();
    this.audio.muted.update((muted) => !muted);
  }

  /** A modifier pressed and released on its own (e.g. right Ctrl) becomes the binding. */
  private onKeyUp(event: KeyboardEvent): void {
    if (this.capturing() && this.pendingModifier === event.code) this.bind(modifierBinding(event));
  }

  private bind(binding: ReturnType<typeof bindingFromEvent>): void {
    this.settings.muteKey.set(binding);
    this.pendingModifier = null;
    this.capturing.set(false);
  }
}
