import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HISTORY_LENGTH, TrafficPoint } from '../../core/net/stats/traffic';
import { chartBars } from './chart-bars';

/** What came in, upwards, and what went out, downwards; one bar per second like a waveform. */
@Component({
  selector: 'app-rate-chart',
  template: `
    @for (bar of shown(); track $index) {
      <div>
        <i class="in" [style.height.%]="bar.in / 2"></i>
        <i class="out" [style.height.%]="bar.out / 2"></i>
      </div>
    }
  `,
  styleUrl: './rate-chart.scss',
  host: { 'aria-hidden': 'true' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RateChart {
  readonly history = input.required<readonly TrafficPoint[]>();
  /** How many of the latest seconds are shown. */
  readonly bars = input(HISTORY_LENGTH);

  protected readonly shown = computed(() => chartBars(this.history(), this.bars()));
}
