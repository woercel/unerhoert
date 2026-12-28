import { Injectable, computed, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ChunkLoadError, loadChunk } from '../../core/load-chunk';
import { LATEST_NEWS, Release } from '../../core/release/releases';
import { Settings } from '../../core/settings';
import { Feedback } from '../shared/feedback';

/** Announces a release once and shows what it brought. The dialog is loaded on first use. */
@Injectable({ providedIn: 'root' })
export class News {
  private readonly settings = inject(Settings);
  private readonly dialog = inject(MatDialog);
  private readonly feedback = inject(Feedback);

  readonly unseen = computed(() => this.settings.seenNews() !== LATEST_NEWS.version);

  constructor() {
    // Everything is new to a newcomer, there is nothing to announce.
    if (!this.settings.setupOffered()) this.markSeen();
  }

  markSeen(): void {
    this.settings.seenNews.set(LATEST_NEWS.version);
  }

  async open(release: Release): Promise<void> {
    try {
      const { NewsDialog } = await loadChunk(() => import('./news-dialog'));
      this.dialog.open(NewsDialog, {
        data: release,
        width: '420px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: 'calc(100dvh - 32px)',
        autoFocus: 'dialog',
        ariaLabelledBy: 'news-title',
      });
      // Only now, as loading can fail. Reading about the fixes since then does not count.
      if (release === LATEST_NEWS) this.markSeen();
    } catch (error) {
      if (!(error instanceof ChunkLoadError)) throw error;
      this.feedback.offer('outdated.message', 'outdated.reload', {
        onAction: () => location.reload(),
      });
    }
  }
}
