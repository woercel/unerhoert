import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { InterpolationParameters } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { I18n } from '../core/i18n/language';
import { ConfirmData, ConfirmDialog } from './confirm-dialog/confirm-dialog';

type OfferOptions = {
  params?: InterpolationParameters;
  /** Without it the message stays until it is dismissed. */
  duration?: number;
  /** Leaves the buttons of the call free, for messages that may make you want to use them. */
  aboveDock?: boolean;
  onAction?: () => void;
};

/** Short messages and questions to the user. All texts are given as translation keys. */
@Injectable({ providedIn: 'root' })
export class Feedback {
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly i18n = inject(I18n);

  /** A message that goes away by itself. */
  tell(key: string, params?: InterpolationParameters, duration = 3000): void {
    this.snackBar.open(this.i18n.text(key, params), undefined, { duration });
  }

  /** A message with a button. */
  offer(key: string, action: string, options: OfferOptions = {}): MatSnackBarRef<TextOnlySnackBar> {
    const { params, duration, aboveDock, onAction } = options;
    const ref = this.snackBar.open(this.i18n.text(key, params), this.i18n.text(action), {
      duration,
      panelClass: aboveDock ? 'above-dock' : undefined,
    });
    if (onAction) ref.onAction().subscribe(onAction);
    return ref;
  }

  /** Asks before doing something; false if the question is cancelled or closed. */
  async confirm(question: ConfirmData, params?: InterpolationParameters): Promise<boolean> {
    const data: ConfirmData = {
      title: this.i18n.text(question.title, params),
      message: this.i18n.text(question.message, params),
      confirm: this.i18n.text(question.confirm, params),
    };
    const ref = this.dialog.open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, { data });
    return (await firstValueFrom(ref.afterClosed())) === true;
  }
}
