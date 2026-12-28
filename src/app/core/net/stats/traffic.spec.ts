import { HISTORY_LENGTH, Traffic, addRound } from './traffic';

const link = (inKbps: number | null) => ({ inKbps, outKbps: 10 });

describe('addRound', () => {
  it('adds up all connections', () => {
    const first = addRound([], [link(100), link(null)]);
    expect(addRound(first, [link(50)])).toEqual([
      { in: 100, out: 20 },
      { in: 50, out: 10 },
    ]);
  });

  it('keeps only the latest rounds', () => {
    let traffic: Traffic = [];
    for (let i = 0; i < HISTORY_LENGTH + 5; i++) traffic = addRound(traffic, [link(i)]);
    expect(traffic).toHaveLength(HISTORY_LENGTH);
    expect(traffic.at(-1)?.in).toBe(HISTORY_LENGTH + 4);
  });

  it('shows nothing flowing without connections', () => {
    expect(addRound([], [])).toEqual([{ in: 0, out: 0 }]);
  });
});
