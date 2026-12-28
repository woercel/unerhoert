import { TestBed } from '@angular/core/testing';
import { I18n } from '../../core/i18n/language';
import { PeerStats } from '../../core/net/stats/peer-stats';
import { ownCells, peerCells, screenGroups } from './engine-room-rows';

const stats: PeerStats = {
  inKbps: 128,
  outKbps: 127,
  rttMs: 24,
  lossPercent: 1.8,
  route: 'direct',
  jitterMs: 3,
  screenIn: null,
  link: { inKbps: 140, outKbps: 4_800 },
};

const other: PeerStats = {
  ...stats,
  rttMs: 61,
  lossPercent: 0,
  route: 'direct-ipv6',
  jitterMs: 11,
  link: { inKbps: 100, outKbps: 200 },
};

const values = (cells: { value: string }[]) => cells.map(({ value }) => value);

describe('technical details', () => {
  const i18n = () => TestBed.inject(I18n);

  it('show the connection from the side of the person and mark an audible loss', () => {
    const cells = peerCells(i18n(), stats);
    expect(values(cells)).toEqual(['4.8 Mbit/s', '140 kbit/s', '24 ms', '3 ms', '1.8 %', 'direct']);
    expect(cells.filter(({ bad }) => bad).map(({ key }) => key)).toEqual(['loss']);
  });

  it('put all connections together for ourselves', () => {
    expect(values(ownCells(i18n(), [stats, other, null]))).toEqual([
      '240 kbit/s',
      '5.0 Mbit/s',
      'Ø 43 ms',
      '11 ms',
      '1.8 %',
      'mixed',
    ]);
  });

  it('need no average with a single connection', () => {
    expect(values(ownCells(i18n(), [stats]))).toEqual([
      '140 kbit/s',
      '4.8 Mbit/s',
      '24 ms',
      '3 ms',
      '1.8 %',
      'direct',
    ]);
  });

  it('have a place for everything before the first round', () => {
    expect(values(peerCells(i18n(), null))).toEqual(Array(6).fill('–'));
    expect(values(ownCells(i18n(), [null]))).toEqual(Array(6).fill('–'));
  });

  it('leave out what the browser does not tell about a screen', () => {
    const screen = {
      kbps: 4_600,
      width: 2580,
      height: 1080,
      fps: 30,
      codec: 'VP8',
      bufferMs: null,
      freezes: 0,
      dropped: null,
    };
    expect(screenGroups(i18n(), screen)).toEqual([
      ['2580×1080', '30 fps'],
      ['4.6 Mbit/s', 'VP8'],
      ['freezes: 0'],
    ]);
  });
});
