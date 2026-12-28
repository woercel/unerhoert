import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { avatarUri } from '../../../core/avatar';
import { UserMover } from './user-mover';

/** The dragged user below the pointer. */
@Component({
  selector: 'app-drag-ghost',
  template: `
    @if (mover.dragged(); as user) {
      <div class="ghost" [style.transform]="place()">
        <img [src]="avatar()" alt="" />
        {{ user.name }}
      </div>
    }
  `,
  styleUrl: './drag-ghost.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DragGhost {
  protected readonly mover = inject(UserMover);
  protected readonly avatar = computed(() => avatarUri(this.mover.dragged()?.name.trim() ?? ''));
  /** The pointer holds them by the avatar. */
  protected readonly place = computed(() => {
    const { x, y } = this.mover.pointer();
    return `translate(${x - 26}px, ${y - 26}px)`;
  });
}
