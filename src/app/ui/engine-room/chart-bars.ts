import { TrafficPoint } from '../../core/net/stats/traffic';

const LOWEST_TOP = 100;

/** The top of the scale: the next 1, 2 or 5 with zeros above everything shown. */
export function chartTop(history: readonly TrafficPoint[]): number {
  const highest = Math.max(LOWEST_TOP, ...history.map((point) => Math.max(point.in, point.out)));
  const power = 10 ** Math.floor(Math.log10(highest));
  return [1, 2, 5, 10].map((step) => step * power).find((top) => top >= highest) ?? highest;
}

/**
 * The latest rounds in percent of the scale, the newest last. Always as many as asked for: what
 * lies before the first round counts as nothing.
 */
export function chartBars(history: readonly TrafficPoint[], count: number): TrafficPoint[] {
  const shown = history.slice(-count);
  const top = chartTop(shown);
  const share = (kbps: number) => (kbps / top) * 100;
  const before = Array.from({ length: count - shown.length }, () => ({ in: 0, out: 0 }));
  return [...before, ...shown.map((point) => ({ in: share(point.in), out: share(point.out) }))];
}
