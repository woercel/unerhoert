import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { log } from '../diagnostics/log';
import { measureClockOffset } from './clock';
import { directConnectionsBlocked } from './connectivity';

/** What about our own network, browser or clock keeps us from reaching the others. */
@Injectable({ providedIn: 'root' })
export class NetworkCheck {
  /** The browser says the network is gone; peers drop and come back once it returns. */
  readonly offline = signal(typeof navigator !== 'undefined' && navigator.onLine === false);
  /** How far our clock is ahead (+) or behind (−) in seconds, measured on joining. */
  readonly clockOffset = signal<number | null>(null);
  /** The browser offers no way to connect directly, most likely because of a VPN extension. */
  readonly directBlocked = signal(false);
  private started = false;

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    window?.addEventListener('online', () => {
      log('net', 'browser online');
      this.offline.set(false);
    });
    window?.addEventListener('offline', () => {
      log('net', 'browser offline');
      this.offline.set(true);
    });
  }

  /** Measures what is only of interest in a room, until `reset`. */
  start(): void {
    this.started = true;
    void this.checkClock();
    void this.checkDirect();
  }

  reset(): void {
    this.started = false;
    this.clockOffset.set(null);
    this.directBlocked.set(false);
  }

  private async checkClock(): Promise<void> {
    const offset = await measureClockOffset();
    this.clockOffset.set(offset);
    log(
      'clock',
      offset === null
        ? 'offset unknown'
        : `own clock is ${Math.abs(offset).toFixed(1)} s ${offset < 0 ? 'behind' : 'ahead of'} the server`,
    );
  }

  async checkDirect(): Promise<void> {
    const blocked = await directConnectionsBlocked();
    if (!this.started) return;
    this.directBlocked.set(blocked === true);
    log(
      'net',
      blocked === null
        ? 'direct connections: unknown'
        : `direct connections: ${blocked ? 'blocked by the browser' : 'possible'}`,
    );
  }
}
