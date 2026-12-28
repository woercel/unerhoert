import { routeLabel } from '../../core/i18n/labels';
import { I18n } from '../../core/i18n/language';
import { PeerStats, ScreenStats } from '../../core/net/stats/peer-stats';
import { milliseconds, percent, rate } from './format';

/** From here on a loss can be heard. */
const LOSS_WARN_PERCENT = 1;

export const ENGINE_ROOM_COLUMNS = ['in', 'out', 'ping', 'jitter', 'loss', 'way'] as const;

export type EngineRoomCell = {
  key: (typeof ENGINE_ROOM_COLUMNS)[number];
  value: string;
  bad?: boolean;
};

/**
 * The connection to one person, told from their side: what we receive is what they send. So whoever
 * speaks sends, and with only two people the rows do not say the same thing twice.
 */
export function peerCells(i18n: I18n, stats: PeerStats | null): EngineRoomCell[] {
  return cells(i18n, {
    in: stats?.link.outKbps ?? null,
    out: stats?.link.inKbps ?? null,
    ping: milliseconds(stats?.rttMs ?? null),
    jitter: stats?.jitterMs ?? null,
    loss: stats?.lossPercent ?? null,
    way: stats?.route ? routeLabel(i18n, stats.route) : '–',
  });
}

/**
 * All our connections together: the rates add up, the ping is the average. Of jitter and loss the
 * worst counts, as an average would hide one bad connection among many good ones.
 */
export function ownCells(i18n: I18n, all: readonly (PeerStats | null)[]): EngineRoomCell[] {
  const known = (of: (stats: PeerStats) => number | null) =>
    all.map((stats) => stats && of(stats)).filter((value) => value !== null);
  const sum = (values: number[]) =>
    values.length ? values.reduce((total, value) => total + value, 0) : null;
  const worst = (values: number[]) => (values.length ? Math.max(...values) : null);

  const pings = known((stats) => stats.rttMs);
  const average = pings.length ? Math.round((sum(pings) ?? 0) / pings.length) : null;
  const ways = new Set(all.flatMap((stats) => stats?.route ?? []));
  const [way] = ways;
  return cells(i18n, {
    in: sum(known((stats) => stats.link.inKbps)),
    out: sum(known((stats) => stats.link.outKbps)),
    ping: pings.length > 1 ? `Ø ${milliseconds(average)}` : milliseconds(average),
    jitter: worst(known((stats) => stats.jitterMs)),
    loss: worst(known((stats) => stats.lossPercent)),
    way: ways.size > 1 ? i18n.text('engineRoom.mixed') : way ? routeLabel(i18n, way) : '–',
  });
}

type Values = {
  in: number | null;
  out: number | null;
  ping: string;
  jitter: number | null;
  loss: number | null;
  way: string;
};

function cells(i18n: I18n, values: Values): EngineRoomCell[] {
  const language = i18n.language();
  return [
    { key: 'in', value: rate(language, values.in) },
    { key: 'out', value: rate(language, values.out) },
    { key: 'ping', value: values.ping },
    { key: 'jitter', value: milliseconds(values.jitter) },
    {
      key: 'loss',
      value: percent(language, values.loss),
      bad: values.loss !== null && values.loss >= LOSS_WARN_PERCENT,
    },
    { key: 'way', value: values.way },
  ];
}

/** What there is to say about a shared screen, one group per line. */
export function screenGroups(i18n: I18n, screen: ScreenStats): string[][] {
  const text = (key: string, value: number | string | null) =>
    value === null ? null : i18n.text(`engineRoom.${key}`, { value });
  const groups = [
    [
      screen.width && screen.height ? `${screen.width}×${screen.height}` : null,
      screen.fps === null ? null : `${screen.fps} fps`,
    ],
    [rate(i18n.language(), screen.kbps), screen.codec],
    [text('buffer', screen.bufferMs === null ? null : milliseconds(screen.bufferMs))],
    [text('freezes', screen.freezes), text('dropped', screen.dropped)],
  ];
  return groups.map((group) => group.filter((part) => part !== null)).filter((g) => g.length);
}
