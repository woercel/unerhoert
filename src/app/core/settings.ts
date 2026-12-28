import { Injectable, WritableSignal, computed, effect, signal } from '@angular/core';
import { GATE_DEFAULT_DB, isGateEnabled } from './audio/levels';
import { DEFAULT_MUTE_KEY, KeyBinding } from './hotkey/key-binding';
import { ScreenHeight } from './screen/screen-size';
import { readStored, writeStored } from './storage';

export type ThemeMode = 'system' | 'light' | 'dark';

export const BITRATES = [510_000, 256_000, 128_000, 64_000] as const;

function persisted<T>(key: string, fallback: T): WritableSignal<T> {
  const value = signal<T>(readStored(key, fallback));
  effect(() => writeStored(key, value()));
  return value;
}

@Injectable({ providedIn: 'root' })
export class Settings {
  readonly name = persisted('name', '');
  readonly bitrate = persisted<number>('bitrate', 128_000);
  readonly headphoneMode = persisted('headphones', true);
  readonly microphoneId = persisted('microphone', '');
  readonly outputId = persisted('output', '');
  /** Master output gain applied to all received voices, in percent. */
  readonly outputVolume = persisted('outputVolume', 100);
  /** Chime when someone writes something in the channel. */
  readonly chatSound = persisted('chatSound', true);
  readonly gateDb = persisted('gateDb', GATE_DEFAULT_DB);
  /** The voice threshold, null while the gate is off. */
  readonly activeGateDb = computed(() => (isGateEnabled(this.gateDb()) ? this.gateDb() : null));
  /** Gain applied to the microphone before the gate, in percent. */
  readonly micVolume = persisted('micVolume', 100);
  /** The recording setup was offered once after joining; it is not offered again unasked. */
  readonly setupOffered = persisted('setupOffered', false);
  /**
   * The last release whose news were shown or do not have to be. Whoever has nothing stored was here
   * before there were news to show, that was in 1.0.
   */
  readonly seenNews = persisted('seenNews', '1.0.0');
  readonly muteKey = persisted<KeyBinding>('muteKey', DEFAULT_MUTE_KEY);
  /** The most the shorter side of a shared screen is sent with, in pixels. */
  readonly screenHeight = persisted<ScreenHeight>('screenHeight', 1080);
  /** Ask the browser for the sound along with the picture. */
  readonly screenSound = persisted('screenSound', false);
  /**
   * Shows what is measured about the connections, for those who want to know. This and the next one
   * keep the names they were first stored under, or everyone would have to switch them on again.
   */
  readonly engineRoom = persisted('techMode', false);
  /** The card with all of it is open. */
  readonly engineRoomCard = persisted('techCard', false);
  readonly theme = persisted<ThemeMode>('theme', 'system');
}
