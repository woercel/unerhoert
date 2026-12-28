import { chartBars, chartTop } from './chart-bars';

describe('chartTop', () => {
  it('finds a round number above everything shown', () => {
    expect(chartTop([])).toBe(100);
    expect(chartTop([{ in: 101, out: 5 }])).toBe(200);
    expect(chartTop([{ in: 10, out: 480 }])).toBe(500);
    expect(chartTop([{ in: 6_100, out: 0 }])).toBe(10_000);
    expect(chartTop([{ in: 1_000, out: 0 }])).toBe(1_000);
  });
});

describe('chartBars', () => {
  it('fills up in front, however short the history is', () => {
    expect(chartBars([{ in: 100, out: 50 }], 3)).toEqual([
      { in: 0, out: 0 },
      { in: 0, out: 0 },
      { in: 100, out: 50 },
    ]);
  });

  it('shows the latest rounds on their own scale', () => {
    const history = [
      { in: 5_000, out: 0 },
      { in: 100, out: 200 },
      { in: 200, out: 20 },
    ];
    expect(chartBars(history, 2)).toEqual([
      { in: 50, out: 100 },
      { in: 100, out: 10 },
    ]);
  });
});
