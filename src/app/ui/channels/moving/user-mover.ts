import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { Channels } from '../../../core/channels/channels';
import { RoomService } from '../../../core/net/room';

/** Stands for ourselves and for a channel yet to be created; no peer and no channel has it as id. */
export const SELF = '';
export const NEW_CHANNEL = '';

/** Someone in the room; `id` is a peer id or `SELF`. */
export type User = { id: string; name: string };

type Point = { x: number; y: number };

/** Moves people to other channels and keeps track of who is being dragged there. */
@Injectable({ providedIn: 'root' })
export class UserMover {
  private readonly room = inject(RoomService);
  private readonly channels = inject(Channels);
  private readonly document = inject(DOCUMENT);

  readonly dragged = signal<User | null>(null);
  /** The channel below the pointer, if the dragged user can go there. */
  readonly over = signal<string | null>(null);
  readonly pointer = signal<Point>({ x: 0, y: 0 });
  /** Who was moved last, until their row shows up in the new channel. */
  readonly last = signal<string | null>(null);

  move(user: string, channel: string): void {
    const to = channel === NEW_CHANNEL ? this.room.createChannel() : channel;
    this.last.set(user);
    if (user === SELF) this.channels.enter(to);
    else this.room.movePeer(user, to);
  }

  drag(user: User, pointer: Point): void {
    this.dragged.set(user);
    // For the cursor and so that nothing on the page reacts to the pointer passing by.
    this.document.documentElement.classList.add('dragging');
    this.follow(pointer);
  }

  follow(pointer: Point): void {
    this.pointer.set(pointer);
    const target = this.document
      .elementFromPoint(pointer.x, pointer.y)
      ?.closest<HTMLElement>('[data-drop]');
    this.over.set(target?.dataset['drop'] ?? null);
  }

  drop(): void {
    const user = this.dragged();
    const channel = this.over();
    this.stop();
    if (user && channel !== null) this.move(user.id, channel);
  }

  stop(): void {
    this.dragged.set(null);
    this.over.set(null);
    this.document.documentElement.classList.remove('dragging');
  }
}
