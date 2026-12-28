import type { WebSocketRoute } from '@playwright/test';

type NostrEvent = { id: string; kind: number; created_at: number; tags: string[][] };
type Filter = { kinds?: number[]; since?: number; '#x'?: string[] };
type Client = { socket: WebSocketRoute; subscriptions: Map<string, Filter[]> };

/**
 * Stands in for the public Nostr relays, so that the tests need no network and nobody else can
 * make them fail. It knows just what Trystero uses: publishing, subscribing and unsubscribing.
 */
export class Relay {
  private readonly events: NostrEvent[] = [];
  private readonly clients = new Set<Client>();

  /** `delayMs` is how long an event takes to reach the others. */
  constructor(private readonly delayMs = 0) {}

  connect(socket: WebSocketRoute): void {
    const client: Client = { socket, subscriptions: new Map() };
    this.clients.add(client);
    socket.onMessage((message) => this.receive(client, JSON.parse(String(message))));
    socket.onClose(() => this.clients.delete(client));
  }

  private receive(client: Client, [type, ...rest]: [string, ...unknown[]]): void {
    if (type === 'EVENT')
      setTimeout(() => this.publish(client, rest[0] as NostrEvent), this.delayMs);
    else if (type === 'REQ') this.subscribe(client, rest[0] as string, rest.slice(1) as Filter[]);
    else if (type === 'CLOSE') client.subscriptions.delete(rest[0] as string);
  }

  private publish(from: Client, event: NostrEvent): void {
    this.events.push(event);
    send(from, 'OK', event.id, true, '');
    for (const client of this.clients) {
      for (const [id, filters] of client.subscriptions) {
        if (matches(event, filters)) send(client, 'EVENT', id, event);
      }
    }
  }

  private subscribe(client: Client, id: string, filters: Filter[]): void {
    client.subscriptions.set(id, filters);
    for (const event of this.events) {
      if (matches(event, filters)) send(client, 'EVENT', id, event);
    }
    send(client, 'EOSE', id);
  }
}

function send({ socket }: Client, ...message: unknown[]): void {
  socket.send(JSON.stringify(message));
}

function matches(event: NostrEvent, filters: Filter[]): boolean {
  return filters.some(
    ({ kinds, since, '#x': topics }) =>
      (!kinds || kinds.includes(event.kind)) &&
      (since === undefined || event.created_at >= since) &&
      (!topics || event.tags.some(([name, value]) => name === 'x' && topics.includes(value))),
  );
}
