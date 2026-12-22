import { readStored, removeStored, writeStored } from '../storage';

/**
 * A small connection log for finding out afterwards why something did not work. It survives a
 * reload, because reloading is usually what people do first when a connection fails.
 */
export type LogEntry = { readonly t: number; readonly tag: string; readonly msg: string };

const KEY = 'log';
export const LOG_MAX_ENTRIES = 2000;
const MAX_MESSAGE_LENGTH = 600;
const SAVE_DELAY_MS = 1000;

/** Entries not saved yet. Saving appends them to what is stored, so two open tabs both keep theirs. */
let pending: LogEntry[] = [];
let saveTimer: ReturnType<typeof setTimeout> | undefined;

const isEntry = (value: unknown): value is LogEntry => {
  const entry = value as Partial<LogEntry> | null;
  return (
    typeof entry?.t === 'number' && typeof entry.tag === 'string' && typeof entry.msg === 'string'
  );
};

function stored(): LogEntry[] {
  const value = readStored<unknown>(KEY, []);
  return Array.isArray(value) ? value.filter(isEntry) : [];
}

export function log(tag: string, msg: string): void {
  pending.push({ t: Date.now(), tag, msg: msg.slice(0, MAX_MESSAGE_LENGTH) });
  if (pending.length > LOG_MAX_ENTRIES) pending.splice(0, pending.length - LOG_MAX_ENTRIES);
  saveTimer ??= setTimeout(flushLog, SAVE_DELAY_MS);
}

/** Saves pending entries and returns the whole log, oldest first. */
export function flushLog(): readonly LogEntry[] {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const all = [...stored(), ...pending].sort((a, b) => a.t - b.t).slice(-LOG_MAX_ENTRIES);
  if (pending.length) writeStored(KEY, all);
  pending = [];
  return all;
}

export function clearLog(): void {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  pending = [];
  removeStored(KEY);
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** Local time with milliseconds, so logs from several people can be laid side by side. */
function formatTime(t: number): string {
  const d = new Date(t);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  );
}

export function formatLog(list: readonly LogEntry[], header: readonly string[] = []): string {
  const lines = list.map((entry) => `${formatTime(entry.t)} [${entry.tag}] ${entry.msg}`);
  return [...header, ...(header.length ? [''] : []), ...lines].join('\n') + '\n';
}

/** Turns console arguments into one line; objects as JSON where that works. */
export function describe(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/** A peer id shortened to what is enough to tell people apart in one room. */
export const shortId = (id: string): string => id.slice(0, 6);

let captured = false;

/**
 * Library warnings (Trystero reports relay trouble this way) and uncaught errors go into the
 * log as well as the console. Angular's own listeners for uncaught errors are left out of the
 * app config, they would put every error in here twice. Pending entries are saved when the page
 * goes away.
 */
export function installLogCapture(): void {
  if (captured || typeof window === 'undefined') return;
  captured = true;
  for (const level of ['warn', 'error'] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      log(level, args.map(describe).join(' '));
      original(...args);
    };
  }
  window.addEventListener('error', (event) =>
    log('error', `${event.message} (${event.filename}:${event.lineno})`),
  );
  window.addEventListener('unhandledrejection', (event) =>
    log('error', `unhandled rejection: ${describe(event.reason)}`),
  );
  window.addEventListener('pagehide', () => {
    log('page', 'closed or reloaded');
    void flushLog();
  });
  document.addEventListener('visibilitychange', () => {
    log('page', document.visibilityState === 'hidden' ? 'hidden' : 'visible');
    if (document.visibilityState === 'hidden') void flushLog();
  });
  log('page', 'loaded');
}
