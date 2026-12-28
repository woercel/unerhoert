import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Channels } from '../../../core/channels/channels';
import { RoomService } from '../../../core/net/room';
import { DragUser } from './drag-user';
import { NEW_CHANNEL, SELF, User, UserMover } from './user-mover';

@Component({
  imports: [DragUser],
  template: `<div class="row" [appDragUser]="user()"><button data-no-drag></button></div>`,
})
class Host {
  readonly user = signal<User | null>({ id: 'p1', name: 'Mia' });
}

function setup() {
  const room = { movePeer: vi.fn(), createChannel: vi.fn(() => 'g9') };
  TestBed.configureTestingModule({ providers: [{ provide: RoomService, useValue: room }] });
  TestBed.inject(Channels).apply({ op: 'create', channel: { id: 'g1', number: 1, createdAt: 1 } });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const row: HTMLElement = fixture.nativeElement.querySelector('.row');
  const target = document.createElement('div');
  target.dataset['drop'] = 'g1';
  // Nothing has a place on the page here, so everything beyond 100 counts as the target.
  document.elementFromPoint = (x) => (x > 100 ? target : null);
  const mouse = (type: string, x: number, init: PointerEventInit = {}, on: Element = row) =>
    on.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerType: 'mouse',
        buttons: 1,
        clientX: x,
        ...init,
      }),
    );
  return { room, fixture, row, target, mouse, mover: TestBed.inject(UserMover) };
}

describe('DragUser', () => {
  // The click after a drag is swallowed until the next task.
  afterEach(() => new Promise((resolve) => setTimeout(resolve)));

  it('moves someone to the channel they are dropped on', () => {
    const { room, mouse, mover } = setup();
    mouse('pointerdown', 10);
    mouse('pointermove', 50);
    expect(mover.dragged()?.name).toBe('Mia');
    expect(mover.over()).toBeNull();
    mouse('pointermove', 150);
    expect(mover.over()).toBe('g1');
    mouse('pointerup', 150);
    expect(room.movePeer).toHaveBeenCalledExactlyOnceWith('p1', 'g1');
    expect(mover.dragged()).toBeNull();
    expect(document.documentElement.classList).not.toContain('dragging');
  });

  it('puts them into a new channel', () => {
    const { room, mouse, target } = setup();
    target.dataset['drop'] = NEW_CHANNEL;
    mouse('pointerdown', 10);
    mouse('pointermove', 150);
    mouse('pointerup', 150);
    expect(room.movePeer).toHaveBeenCalledWith('p1', 'g9');
  });

  it('changes the channel when we drag ourselves', () => {
    const { room, fixture, mouse } = setup();
    fixture.componentInstance.user.set({ id: SELF, name: 'Ben' });
    fixture.detectChanges();
    mouse('pointerdown', 10);
    mouse('pointermove', 150);
    mouse('pointerup', 150);
    expect(TestBed.inject(Channels).current()).toBe('g1');
    expect(room.movePeer).not.toHaveBeenCalled();
  });

  it('leaves a click alone, but not the one that ends a drag', () => {
    const { row, mouse } = setup();
    const clicked = vi.fn();
    row.addEventListener('click', clicked);
    mouse('pointerdown', 10);
    mouse('pointermove', 13);
    mouse('pointerup', 13);
    row.click();
    expect(clicked).toHaveBeenCalledTimes(1);
    mouse('pointerdown', 10);
    mouse('pointermove', 50);
    mouse('pointerup', 50);
    row.click();
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('is cancelled by Escape and stays so until the button is released', () => {
    const { room, mouse, mover } = setup();
    mouse('pointerdown', 10);
    mouse('pointermove', 150);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(mover.dragged()).toBeNull();
    mouse('pointermove', 160);
    expect(mover.dragged()).toBeNull();
    mouse('pointerup', 160);
    expect(room.movePeer).not.toHaveBeenCalled();
  });

  it('ends when the user leaves or the button was released unnoticed', () => {
    const { room, fixture, mouse, mover } = setup();
    mouse('pointerdown', 10);
    mouse('pointermove', 150);
    mouse('pointermove', 160, { buttons: 0 });
    expect(mover.dragged()).toBeNull();
    mouse('pointerdown', 10);
    mouse('pointermove', 150);
    fixture.destroy();
    expect(mover.dragged()).toBeNull();
    expect(room.movePeer).not.toHaveBeenCalled();
  });

  it('ends as well when the connection to the user drops first', () => {
    const { fixture, mouse, mover } = setup();
    mouse('pointerdown', 10);
    mouse('pointermove', 150);
    fixture.componentInstance.user.set(null);
    fixture.detectChanges();
    fixture.destroy();
    expect(mover.dragged()).toBeNull();
    expect(document.documentElement.classList).not.toContain('dragging');
  });

  it('is only for the mouse, for people who can be moved and not from a button', () => {
    const { fixture, row, mouse, mover } = setup();
    mouse('pointerdown', 10, { pointerType: 'touch' });
    mouse('pointermove', 150);
    expect(mover.dragged()).toBeNull();
    mouse('pointerdown', 10, {}, row.querySelector('button')!);
    mouse('pointermove', 150);
    expect(mover.dragged()).toBeNull();
    fixture.componentInstance.user.set(null);
    fixture.detectChanges();
    mouse('pointerdown', 10);
    mouse('pointermove', 150);
    expect(mover.dragged()).toBeNull();
  });
});
