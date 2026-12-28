import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { TranslatePipe } from '@ngx-translate/core';
import { RoomService } from '../../core/net/room';
import { RecordingSetupLauncher } from '../recording-setup/recording-setup-launcher';
import { Feedback } from '../shared/feedback';
import { AppSettings } from './app-settings';
import { SoundSettings } from './sound-settings';
import { UserSettings } from './user-settings';

type Tab = 'sound' | 'me' | 'app';

/** The settings at the side, one component for each tab. */
@Component({
  selector: 'app-settings-panel',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    TranslatePipe,
    AppSettings,
    SoundSettings,
    UserSettings,
  ],
  templateUrl: './settings-panel.html',
  styleUrl: './settings-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPanel {
  readonly close = output<void>();

  private readonly room = inject(RoomService);
  private readonly feedback = inject(Feedback);
  private readonly setup = inject(RecordingSetupLauncher);

  protected readonly tabs: { id: Tab; icon: string }[] = [
    { id: 'sound', icon: 'graphic_eq' },
    { id: 'me', icon: 'person' },
    { id: 'app', icon: 'settings' },
  ];
  protected readonly tab = signal<Tab>('sound');
  private readonly panel = viewChild.required<string, ElementRef<HTMLElement>>('panel', {
    read: ElementRef,
  });

  /** All tabs share one scroll area, so a new one would open where the last was scrolled to. */
  protected openTab(tab: Tab): void {
    this.panel().nativeElement.scrollTop = 0;
    this.tab.set(tab);
  }

  protected openSetup(): void {
    this.close.emit();
    void this.setup.open();
  }

  /** A new microphone or mode changes the levels, so the setup is offered again. */
  protected offerSetupAfter(change: Promise<void>): void {
    change.then(
      () => {
        if (this.room.status() === 'idle') return;
        this.feedback.offer('setup.offerAgain', 'setup.open', {
          duration: 8000,
          onAction: () => this.openSetup(),
        });
      },
      () => this.feedback.tell('devices.reopenFailed', undefined, 4000),
    );
  }
}
