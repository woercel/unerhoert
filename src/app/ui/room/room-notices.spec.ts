import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AudioEngine } from '../../core/audio/audio-engine';
import { NetworkCheck } from '../../core/net/network-check';
import { RoomNotices } from './room-notices';

describe('RoomNotices', () => {
  async function open() {
    const network = {
      offline: signal(false),
      directBlocked: signal(false),
      clockOffset: signal<number | null>(null),
    };
    const audio = { inputLost: signal(false) };
    TestBed.configureTestingModule({
      providers: [
        { provide: NetworkCheck, useValue: network },
        { provide: AudioEngine, useValue: audio },
      ],
    });
    const fixture = TestBed.createComponent(RoomNotices);
    const notices = async () => {
      await fixture.whenStable();
      const found = (fixture.nativeElement as HTMLElement).querySelectorAll('.notice');
      return [...found].map((notice) => notice.textContent);
    };
    return { network, audio, notices };
  }

  it('is silent while all is well', async () => {
    const { network, notices } = await open();
    expect(await notices()).toEqual([]);
    network.clockOffset.set(1);
    expect(await notices()).toEqual([]);
  });

  it('tells when the microphone is gone', async () => {
    const { audio, notices } = await open();
    audio.inputLost.set(true);
    expect(await notices()).toEqual([expect.stringContaining('Your microphone is gone')]);
  });

  it('tells of blocked connections only while online', async () => {
    const { network, notices } = await open();
    network.directBlocked.set(true);
    expect(await notices()).toEqual([expect.stringContaining('blocks direct connections')]);
    network.offline.set(true);
    expect(await notices()).toEqual([expect.stringContaining('Connection lost.')]);
  });

  it.each([
    [-90.4, 'is 90 seconds behind'],
    [90.4, 'is 90 seconds ahead'],
  ])('tells which way the clock is off (%i s)', async (offset, text) => {
    const { network, notices } = await open();
    network.clockOffset.set(offset);
    expect(await notices()).toEqual([expect.stringContaining(text)]);
  });
});
