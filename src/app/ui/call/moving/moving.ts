import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { RoomService } from '../../../core/net/room';

/** Stands for ourselves and for a channel yet to be created; no peer and no channel has it as id. */
export const SELF = '';
export const NEW_CHANNEL = '';

/** Someone in the room; `id` is a peer id or `SELF`. */
export type Person = { id: string; name: string };

type Point = { x: number; y: number };

/** Moves people to other channels and keeps track of who is being dragged there. */
@Injectable({ providedIn: 'root' })
export class Moving {
  private readonly room = inject(RoomService);
  private readonly document = inject(DOCUMENT);

  readonly dragged = signal<Person | null>(null);
  /** The channel below the pointer, if the dragged person can go there. */
  readonly over = signal<string | null>(null);
  readonly pointer = signal<Point>({ x: 0, y: 0 });
  /** Who was moved last, until their row shows up in the new channel. */
  readonly last = signal<string | null>(null);

  move(person: string, channel: string): void {
    const to = channel === NEW_CHANNEL ? this.room.createGroup() : channel;
    this.last.set(person);
    if (person === SELF) this.room.enterChannel(to);
    else this.room.movePeer(person, to);
  }

  drag(person: Person, pointer: Point): void {
    this.dragged.set(person);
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
    const person = this.dragged();
    const channel = this.over();
    this.stop();
    if (person && channel !== null) this.move(person.id, channel);
  }

  stop(): void {
    this.dragged.set(null);
    this.over.set(null);
    this.document.documentElement.classList.remove('dragging');
  }
}
