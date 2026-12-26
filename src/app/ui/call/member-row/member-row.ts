import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { avatarUri } from '../../../core/avatar';
import { LevelMeter } from '../../level-meter/level-meter';

/** One person in a channel. Looks the same for yourself and everybody else. */
@Component({
  selector: 'app-member-row',
  imports: [MatIconModule, TranslatePipe, LevelMeter],
  template: `
    <img class="avatar" [src]="avatar()" alt="" draggable="false" />
    <span class="name">
      {{ name() }}
      @if (self()) {
        <span class="note">{{ 'self.youShort' | translate }}</span>
      }
      @if (note(); as note) {
        <span class="note">{{ note }}</span>
      }
    </span>
    <!-- What belongs to the person stands before the meter, so that all meters stay in line. -->
    <ng-content />
    @if (!away()) {
      <div
        class="meter"
        [appLevelMeter]="analyser()"
        [silenced]="muted()"
        [belowDb]="belowDb()"
        (speakingChange)="levelSpeaking.emit($event)"
      ></div>
    }
    <span class="status">
      @if (muted()) {
        <mat-icon>mic_off</mat-icon>
      }
    </span>
  `,
  styleUrl: './member-row.scss',
  host: {
    '[class.speaking]': 'speaking() && !away()',
    '[class.away]': 'away()',
    '[class.with-bar]': 'withBar()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemberRow {
  readonly name = input.required<string>();
  readonly muted = input(false);
  readonly speaking = input(false);
  readonly away = input(false);
  readonly self = input(false);
  /** A short remark after the name, such as that the connection is still being set up. */
  readonly note = input<string | null>(null);
  /** What is passed in takes the place of the meter, and of the name where it is narrow. */
  readonly withBar = input(false);
  readonly analyser = input<AnalyserNode | null>(null);
  readonly belowDb = input<number | null>(null);
  readonly levelSpeaking = output<boolean>();

  protected readonly avatar = computed(() => avatarUri(this.name().trim()));
}
