import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AudioEngine } from '../../core/audio/audio-engine';
import { MuteHotkey } from '../../core/hotkey/mute-hotkey';
import { I18n } from '../../core/i18n/language';

/** Mutes our microphone. In the dock, and on a phone in the chat that covers the dock. */
@Component({
  selector: 'app-mute-button',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <button
      matIconButton
      class="mute"
      [class.off]="audio.muted()"
      (click)="toggle()"
      [matTooltip]="label()"
      [attr.aria-label]="label()"
      [attr.aria-pressed]="audio.muted()"
    >
      <mat-icon>{{ audio.muted() ? 'mic_off' : 'mic' }}</mat-icon>
    </button>
  `,
  styleUrl: './mute-button.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MuteButton {
  protected readonly audio = inject(AudioEngine);
  private readonly hotkey = inject(MuteHotkey);
  private readonly i18n = inject(I18n);

  protected readonly label = computed(() =>
    this.i18n.text(this.audio.muted() ? 'dock.unmute' : 'dock.mute', {
      key: this.hotkey.label(),
    }),
  );

  protected toggle(): void {
    this.audio.muted.update((muted) => !muted);
  }
}
