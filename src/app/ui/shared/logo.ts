import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** One of the two quotation marks on the Ö, 38 wide and 63 high around its dot. */
const QUOTE_MARK =
  'M-19 8 a19 19 0 1 1 38 0 a19 19 0 1 1 -38 0z M-19 8 C-19 -18 -4 -32 14 -36 L18 -26 C6 -20 0 -12 0 0z';

/** An Ö that speaks: its dots are quotation marks. */
@Component({
  selector: 'app-logo',
  template: `
    <svg viewBox="-99 -99 198 198" aria-hidden="true">
      <circle class="mouth" cy="36" r="46" />
      <g transform="translate(-31 -62)"><path class="quote" [attr.d]="quoteMark" /></g>
      <g transform="translate(31 -62)"><path class="quote" [attr.d]="quoteMark" /></g>
    </svg>
  `,
  styleUrl: './logo.scss',
  host: { '[class.animated]': 'animated()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Logo {
  readonly animated = input(false);

  protected readonly quoteMark = QUOTE_MARK;
}
