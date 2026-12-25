import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { avatarUri } from '../../../core/avatar';
import { Moving } from './moving';

/** The dragged person below the pointer. */
@Component({
  selector: 'app-drag-ghost',
  template: `
    @if (moving.dragged(); as person) {
      <div class="ghost" [style.transform]="place()">
        <img [src]="avatar()" alt="" />
        {{ person.name }}
      </div>
    }
  `,
  styleUrl: './drag-ghost.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DragGhost {
  protected readonly moving = inject(Moving);
  protected readonly avatar = computed(() => avatarUri(this.moving.dragged()?.name.trim() ?? ''));
  /** The pointer holds them by the avatar. */
  protected readonly place = computed(() => {
    const { x, y } = this.moving.pointer();
    return `translate(${x - 26}px, ${y - 26}px)`;
  });
}
