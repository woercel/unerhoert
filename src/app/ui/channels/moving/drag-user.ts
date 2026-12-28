import { DOCUMENT, DestroyRef, Directive, OnInit, computed, inject, input } from '@angular/core';
import { User, UserMover } from './user-mover';

/** Below this a press is still a click. */
const DRAG_DISTANCE_PX = 6;

/**
 * Lets the mouse drag a user to another channel. Fingers scroll instead; for them and for the
 * keyboard there is the bar in the row.
 */
@Directive({
  selector: '[appDragUser]',
  host: {
    '[class.draggable]': 'user() !== null',
    '[class.dragged]': 'dragged()',
    '[class.arrived]': 'arrived',
    '(pointerdown)': 'press($event)',
  },
})
export class DragUser implements OnInit {
  /** Null while they cannot be moved. */
  readonly user = input.required<User | null>({ alias: 'appDragUser' });

  private readonly mover = inject(UserMover);
  private readonly document = inject(DOCUMENT);
  protected readonly dragged = computed(() => {
    const dragged = this.mover.dragged();
    return dragged !== null && dragged.id === this.user()?.id;
  });
  /** This row is new in its channel because they were just moved. */
  protected arrived = false;
  /** Takes back what a press in progress listens to. */
  private release: AbortController | null = null;
  private phase: 'pressed' | 'dragging' | 'cancelled' = 'pressed';

  constructor() {
    inject(DestroyRef).onDestroy(() => this.finish());
  }

  ngOnInit(): void {
    this.arrived = this.mover.last() === this.user()?.id;
    if (this.arrived) this.mover.last.set(null);
  }

  protected press(event: PointerEvent): void {
    const user = this.user();
    if (!user || event.pointerType !== 'mouse' || event.button !== 0) return;
    if ((event.target as Element).closest('[data-no-drag]')) return;
    this.finish();
    this.release = new AbortController();
    const listen = <K extends keyof DocumentEventMap>(
      type: K,
      listener: (event: DocumentEventMap[K]) => void,
    ) =>
      this.document.addEventListener(type, listener, {
        capture: true,
        signal: this.release!.signal,
      });

    const from = { x: event.clientX, y: event.clientY };
    this.phase = 'pressed';
    listen('pointermove', ({ clientX: x, clientY: y, buttons }) => {
      // Released where the page did not notice.
      if (!buttons) this.finish();
      else if (this.phase === 'dragging') this.mover.follow({ x, y });
      else if (this.phase === 'pressed' && Math.hypot(x - from.x, y - from.y) >= DRAG_DISTANCE_PX) {
        this.phase = 'dragging';
        this.mover.drag(user, { x, y });
      }
    });
    // The wheel still scrolls, which brings another channel below the pointer.
    listen('scroll', () => {
      if (this.phase === 'dragging') this.mover.follow(this.mover.pointer());
    });
    listen('keydown', (key) => {
      if (this.phase !== 'dragging' || key.key !== 'Escape') return;
      key.preventDefault();
      key.stopPropagation();
      this.phase = 'cancelled';
      this.mover.stop();
    });
    listen('pointerup', ({ clientX: x, clientY: y }) => {
      if (this.phase !== 'pressed') this.swallowClick();
      if (this.phase === 'dragging') {
        this.mover.follow({ x, y });
        this.mover.drop();
      }
      this.finish();
    });
    listen('pointercancel', () => this.finish());
  }

  private finish(): void {
    this.release?.abort();
    this.release = null;
    // Not told by the user: they are gone from here once their connection drops.
    if (this.phase === 'dragging') this.mover.stop();
    this.phase = 'pressed';
  }

  /** Letting go of a user is no click on whatever they are above. */
  private swallowClick(): void {
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    this.document.addEventListener('click', swallow, true);
    setTimeout(() => this.document.removeEventListener('click', swallow, true));
  }
}
