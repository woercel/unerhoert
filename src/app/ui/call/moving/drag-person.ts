import { DOCUMENT, DestroyRef, Directive, OnInit, computed, inject, input } from '@angular/core';
import { Moving, Person } from './moving';

/** Below this a press is still a click. */
const DRAG_DISTANCE_PX = 6;

/**
 * Lets the mouse drag a person to another channel. Fingers scroll instead; for them and for the
 * keyboard there is the bar in the row.
 */
@Directive({
  selector: '[appDragPerson]',
  host: {
    '[class.draggable]': 'person() !== null',
    '[class.dragged]': 'dragged()',
    '[class.arrived]': 'arrived',
    '(pointerdown)': 'press($event)',
  },
})
export class DragPerson implements OnInit {
  /** Null while they cannot be moved. */
  readonly person = input.required<Person | null>({ alias: 'appDragPerson' });

  private readonly moving = inject(Moving);
  private readonly document = inject(DOCUMENT);
  protected readonly dragged = computed(() => {
    const dragged = this.moving.dragged();
    return dragged !== null && dragged.id === this.person()?.id;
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
    this.arrived = this.moving.last() === this.person()?.id;
    if (this.arrived) this.moving.last.set(null);
  }

  protected press(event: PointerEvent): void {
    const person = this.person();
    if (!person || event.pointerType !== 'mouse' || event.button !== 0) return;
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
      else if (this.phase === 'dragging') this.moving.follow({ x, y });
      else if (this.phase === 'pressed' && Math.hypot(x - from.x, y - from.y) >= DRAG_DISTANCE_PX) {
        this.phase = 'dragging';
        this.moving.drag(person, { x, y });
      }
    });
    // The wheel still scrolls, which brings another channel below the pointer.
    listen('scroll', () => {
      if (this.phase === 'dragging') this.moving.follow(this.moving.pointer());
    });
    listen('keydown', (key) => {
      if (this.phase !== 'dragging' || key.key !== 'Escape') return;
      key.preventDefault();
      key.stopPropagation();
      this.phase = 'cancelled';
      this.moving.stop();
    });
    listen('pointerup', ({ clientX: x, clientY: y }) => {
      if (this.phase !== 'pressed') this.swallowClick();
      if (this.phase === 'dragging') {
        this.moving.follow({ x, y });
        this.moving.drop();
      }
      this.finish();
    });
    listen('pointercancel', () => this.finish());
  }

  private finish(): void {
    this.release?.abort();
    this.release = null;
    // Not told by the person: they are gone from here once their connection drops.
    if (this.phase === 'dragging') this.moving.stop();
    this.phase = 'pressed';
  }

  /** Letting go of a person is no click on whatever they are above. */
  private swallowClick(): void {
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    this.document.addEventListener('click', swallow, true);
    setTimeout(() => this.document.removeEventListener('click', swallow, true));
  }
}
