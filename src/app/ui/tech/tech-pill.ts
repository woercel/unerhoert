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
import { RoomService } from '../../core/net/room';
import { Settings } from '../../core/settings';
import { rate, shortRate } from './format';
import { RateChart } from './rate-chart';
import { TECH_CARD_ID } from './tech-card';

/** The rates of all connections together. Opens and closes the card with the details. */
@Component({
  selector: 'app-tech-pill',
  imports: [MatTooltipModule, TranslatePipe, RateChart],
  template: `
    <button
      (click)="toggle()"
      [matTooltip]="'tech.title' | translate"
      [attr.aria-label]="label()"
      [attr.aria-expanded]="settings.techCard()"
      [attr.aria-controls]="settings.techCard() ? cardId : null"
    >
      <app-rate-chart [history]="room.traffic()" [bars]="15" />
      <span>↓ {{ received() }}</span>
      <span>↑ {{ sent() }}</span>
    </button>
  `,
  styleUrl: './tech-pill.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TechPill {
  protected readonly room = inject(RoomService);
  protected readonly settings = inject(Settings);
  private readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly cardId = TECH_CARD_ID;

  private readonly now = computed(() => this.room.traffic().at(-1) ?? { in: 0, out: 0 });
  protected readonly received = computed(() => shortRate(this.i18n.language(), this.now().in));
  protected readonly sent = computed(() => shortRate(this.i18n.language(), this.now().out));
  protected readonly label = computed(() =>
    this.i18n.text('tech.pill', {
      in: rate(this.i18n.language(), this.now().in),
      out: rate(this.i18n.language(), this.now().out),
    }),
  );

  protected toggle(): void {
    this.settings.techCard.update((open) => !open);
    if (!this.settings.techCard()) return;
    // With many channels the card would open out of sight.
    const show = () =>
      this.document.getElementById(TECH_CARD_ID)?.scrollIntoView({ block: 'nearest' });
    afterNextRender({ read: show }, { injector: this.injector });
  }
}
