import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ScreenShare } from '../../core/screen/screen-share';
import { ScreenDetails } from './screen-details';

describe('ScreenDetails', () => {
  async function linesFor(stats: object | null) {
    const watchedPeer = signal(stats && { stats });
    TestBed.configureTestingModule({
      providers: [{ provide: ScreenShare, useValue: { watchedPeer } }],
    });
    const fixture = TestBed.createComponent(ScreenDetails);
    await fixture.whenStable();
    const lines = (fixture.nativeElement as HTMLElement).querySelectorAll('div');
    return [...lines].map((line) => line.textContent);
  }

  it('tells what is measured, and leaves out what is not known', async () => {
    const screenIn = {
      ...{ width: 1920, height: 1080, fps: 30, kbps: 4600, codec: 'VP9' },
      ...{ bufferMs: null, freezes: 2, dropped: null },
    };
    expect(await linesFor({ screenIn, rttMs: 24 })).toEqual([
      '1920×1080 · 30 fps',
      '4.6 Mbit/s · VP9',
      'freezes: 2',
      'Ping 24 ms',
    ]);
  });

  it('is empty without a measurement', async () => {
    expect(await linesFor({ screenIn: null, rttMs: 24 })).toEqual([]);
  });
});
