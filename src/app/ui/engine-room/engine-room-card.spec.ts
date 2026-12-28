import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Peer, Peers } from '../../core/net/peers';
import { PeerStats } from '../../core/net/stats/peer-stats';
import { RoomStats } from '../../core/net/stats/room-stats';
import { BUILD_INFO, BuildInfo } from '../../core/release/build-info';
import { CURRENT_RELEASE } from '../../core/release/releases';
import { Settings } from '../../core/settings';
import { EngineRoomCard } from './engine-room-card';

const stats = (inKbps: number, outKbps: number, rttMs: number, lossPercent: number) =>
  ({ link: { inKbps, outKbps }, rttMs, lossPercent, jitterMs: 3, route: 'direct' }) as PeerStats;
const ben = { id: 'p1', name: 'Ben', stats: stats(130, 60, 20, 0) } as Peer;
const mia = { id: 'p2', name: null, stats: stats(10, 60, 40, 2.5) } as Peer;

describe('EngineRoomCard', () => {
  beforeEach(() => localStorage.clear());

  async function open(peers: Peer[], build: BuildInfo | null = null) {
    const traffic = signal([
      { in: 900, out: 20 },
      { in: 140, out: 120 },
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: Peers, useValue: { inChannel: signal(peers) } },
        { provide: RoomStats, useValue: { traffic } },
        { provide: BUILD_INFO, useValue: build },
      ],
    });
    const fixture = TestBed.createComponent(EngineRoomCard);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const texts = (selector: string, within: ParentNode = element) =>
      [...within.querySelectorAll(selector)].map((found) => found.textContent!.trim());
    const rows = () => [...element.querySelectorAll('tbody tr')].map((row) => texts('th, td', row));
    return { element, texts, rows };
  }

  it('adds up our own row and tells the others from their side', async () => {
    const { rows } = await open([ben, mia]);
    expect(rows()).toEqual([
      ['You', '140 kbit/s', '120 kbit/s', 'Ø 30 ms', '3 ms', '2.5 %', 'direct'],
      ['Ben', '60 kbit/s', '130 kbit/s', '20 ms', '3 ms', '0 %', 'direct'],
      ['Connecting…', '60 kbit/s', '10 kbit/s', '40 ms', '3 ms', '2.5 %', 'direct'],
    ]);
  });

  it('marks a loss that can be heard', async () => {
    const { texts } = await open([ben, mia]);
    expect(texts('tbody tr:nth-child(2) .bad')).toEqual([]);
    expect(texts('tbody tr:nth-child(3) .bad')).toEqual(['2.5 %']);
  });

  it('shows the latest rates and a scale that fits all of them', async () => {
    const { texts } = await open([ben]);
    expect(texts('.now')).toEqual(['↓ 140 kbit/s', '↑ 120 kbit/s']);
    expect(texts('.scale span')).toEqual(['1.0 Mbit/s', '0', '1.0 Mbit/s']);
  });

  it('says so when nobody is in our channel', async () => {
    const { element, rows } = await open([]);
    expect(rows()).toEqual([]);
    expect(element.textContent).toContain('Nobody is in your channel right now.');
  });

  it.each([
    [0, []],
    [1, ['1 commit ahead']],
    [7, ['7 commits ahead']],
  ])('tells which version is running, %i commits after the release', async (ahead, expected) => {
    const time = new Date(2026, 11, 24, 18, 30);
    const { texts } = await open([], { commit: 'abc1234', ahead, time });
    expect(texts('footer strong')[0]).toContain(CURRENT_RELEASE.version);
    expect(texts('footer code')).toEqual(['abc1234']);
    const spans = texts('footer span');
    expect(spans.slice(0, -1)).toEqual(expected);
    expect(spans.at(-1)).toContain('Dec 24, 2026');
  });

  it('can be closed', async () => {
    const { element } = await open([]);
    const settings = TestBed.inject(Settings);
    settings.engineRoomCard.set(true);
    element.querySelector<HTMLElement>('.head button')!.click();
    expect(settings.engineRoomCard()).toBe(false);
  });
});
