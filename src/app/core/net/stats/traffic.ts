import { LinkStats } from './peer-stats';

/** How many rounds the history keeps, one per second. */
export const HISTORY_LENGTH = 60;

/** The rates of one round, all connections together, in kbit/s. */
export type TrafficPoint = { readonly in: number; readonly out: number };

/** Oldest first. */
export type Traffic = readonly TrafficPoint[];

/** Adds what all connections report for one round. */
export function addRound(traffic: Traffic, links: readonly LinkStats[]): Traffic {
  const point = {
    in: links.reduce((sum, link) => sum + (link.inKbps ?? 0), 0),
    out: links.reduce((sum, link) => sum + (link.outKbps ?? 0), 0),
  };
  return [...traffic, point].slice(-HISTORY_LENGTH);
}
