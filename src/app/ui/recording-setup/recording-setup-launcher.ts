import { Injectable, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { AudioEngine } from '../../core/audio/audio-engine';
import { microphoneErrorKey } from '../../core/audio/microphone-error';
import { parseInvite } from '../../core/invite';
import { ChunkLoadError, loadChunk } from '../../core/load-chunk';
import { RoomService } from '../../core/net/room';
import { Feedback } from '../shared/feedback';

/**
 * Opens the recording setup; a second request while it is open does nothing. Outside a call
 * the microphone is opened just for the setup and closed again afterwards. The dialog is
 * loaded on first use, it is not needed to get into a call.
 */
@Injectable({ providedIn: 'root' })
export class RecordingSetupLauncher {
  private readonly dialog = inject(MatDialog);
  private readonly audio = inject(AudioEngine);
  private readonly room = inject(RoomService);
  private readonly feedback = inject(Feedback);

  /** Stays true until a microphone opened only for the setup is closed again. */
  readonly isOpen = signal(false);

  async open(): Promise<void> {
    if (this.isOpen()) return;
    this.isOpen.set(true);
    const ownEngine = this.room.status() === 'idle';
    try {
      const { RecordingSetupDialog } = await loadChunk(() => import('./recording-setup-dialog'));
      if (ownEngine) await this.audio.start(parseInvite(location.hash).testTone);
      const ref = this.dialog.open(RecordingSetupDialog, {
        width: '480px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'dialog',
      });
      await firstValueFrom(ref.afterClosed());
    } catch (error) {
      if (error instanceof ChunkLoadError) {
        this.feedback.offer('outdated.message', 'outdated.reload', {
          onAction: () => location.reload(),
        });
        return;
      }
      this.feedback.tell(microphoneErrorKey(error) ?? 'devices.reopenFailed', undefined, 4000);
    } finally {
      if (ownEngine) await this.audio.stop();
      this.isOpen.set(false);
    }
  }
}
