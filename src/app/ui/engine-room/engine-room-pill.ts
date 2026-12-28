import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  inject,
} from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n/language';
import { RoomStats } from '../../core/net/stats/room-stats';
import { Settings } from '../../core/settings';
import { ENGINE_ROOM_CARD_ID } from './engine-room-card';
import { rate, shortRate } from './format';
import { RateChart } from './rate-chart';

/** The rates of all connections together. Opens and closes the card with the details. */
@Component({
  selector: 'app-engine-room-pill',
  imports: [MatTooltipModule, TranslatePipe, RateChart],
  template: `
    <button
      (click)="toggle()"
      [matTooltip]="'engineRoom.title' | translate"
      [attr.aria-label]="label()"
      [attr.aria-expanded]="settings.engineRoomCard()"
      [attr.aria-controls]="settings.engineRoomCard() ? cardId : null"
    >
      <app-rate-chart [history]="stats.traffic()" [bars]="15" />
      <span>↓ {{ received() }}</span>
      <span>↑ {{ sent() }}</span>
    </button>
  `,
  styleUrl: './engine-room-pill.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EngineRoomPill {
  protected readonly stats = inject(RoomStats);
  protected readonly settings = inject(Settings);
  private readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly cardId = ENGINE_ROOM_CARD_ID;

  private readonly now = computed(() => this.stats.traffic().at(-1) ?? { in: 0, out: 0 });
  protected readonly received = computed(() => shortRate(this.i18n.language(), this.now().in));
  protected readonly sent = computed(() => shortRate(this.i18n.language(), this.now().out));
  protected readonly label = computed(() =>
    this.i18n.text('engineRoom.pill', {
      in: rate(this.i18n.language(), this.now().in),
      out: rate(this.i18n.language(), this.now().out),
    }),
  );

  protected toggle(): void {
    this.settings.engineRoomCard.update((open) => !open);
    if (!this.settings.engineRoomCard()) return;
    // With many channels the card would open out of sight.
    const show = () =>
      this.document.getElementById(ENGINE_ROOM_CARD_ID)?.scrollIntoView({ block: 'nearest' });
    afterNextRender({ read: show }, { injector: this.injector });
  }
}
