const PREFIX = 'p2pv.';

/** `browser` is shared by all tabs and stays; `tab` survives a reload but ends with the tab. */
export type StorageScope = 'browser' | 'tab';

const storageFor = (scope: StorageScope): Storage =>
  scope === 'tab' ? sessionStorage : localStorage;

export function readStored<T>(key: string, fallback: T, scope: StorageScope = 'browser'): T {
  try {
    const raw = storageFor(scope).getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: unknown, scope: StorageScope = 'browser'): void {
  try {
    storageFor(scope).setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode, blocked site data); settings then live in memory.
  }
}

export function removeStored(key: string, scope: StorageScope = 'browser'): void {
  try {
    storageFor(scope).removeItem(PREFIX + key);
  } catch {
    // See writeStored.
  }
}
