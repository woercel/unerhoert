import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { I18n } from '../../core/i18n/language';
import { Peers } from '../../core/net/peers';
import { RoomStats } from '../../core/net/stats/room-stats';
import { BUILD_INFO } from '../../core/release/build-info';
import { CURRENT_RELEASE, beastPicture } from '../../core/release/releases';
import { Settings } from '../../core/settings';
import { chartTop } from './chart-bars';
import { ENGINE_ROOM_COLUMNS, ownCells, peerCells } from './engine-room-rows';
import { rate } from './format';
import { RateChart } from './rate-chart';

export const ENGINE_ROOM_CARD_ID = 'engine-room-card';
/** Stands in the place of a peer id. */
const SELF = 'self';

/** Everything measured about the connections: the last minute as a chart, then each person. */
@Component({
  selector: 'app-engine-room-card',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe, RateChart],
  templateUrl: './engine-room-card.html',
  styleUrl: './engine-room-card.scss',
  host: {
    '[id]': 'id',
    role: 'region',
    '[attr.aria-label]': "i18n.text('engineRoom.title')",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EngineRoomCard {
  protected readonly i18n = inject(I18n);
  protected readonly settings = inject(Settings);
  private readonly peers = inject(Peers);
  protected readonly build = inject(BUILD_INFO);
  protected readonly release = CURRENT_RELEASE;
  protected readonly picture = beastPicture(CURRENT_RELEASE);
  protected readonly id = ENGINE_ROOM_CARD_ID;
  protected readonly columns = ENGINE_ROOM_COLUMNS;
  protected readonly self = SELF;

  protected readonly traffic = inject(RoomStats).traffic;
  private readonly now = computed(() => this.traffic().at(-1) ?? { in: 0, out: 0 });
  protected readonly received = computed(() => rate(this.i18n.language(), this.now().in));
  protected readonly sent = computed(() => rate(this.i18n.language(), this.now().out));
  protected readonly top = computed(() => rate(this.i18n.language(), chartTop(this.traffic())));

  protected readonly buildTime = computed(() =>
    new Intl.DateTimeFormat(this.i18n.language(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(this.build?.time),
  );

  /** Only our channel: hardly anything is sent to people elsewhere, as nobody hears it. */
  protected readonly rows = computed(() => {
    const peers = this.peers.inChannel();
    if (!peers.length) return [];
    const others = peers.map(({ id, name, stats }) => ({
      id,
      name: name ?? this.i18n.text('peer.connecting'),
      cells: peerCells(this.i18n, stats),
    }));
    const own = ownCells(
      this.i18n,
      peers.map(({ stats }) => stats),
    );
    return [{ id: SELF, name: this.i18n.text('engineRoom.you'), cells: own }, ...others];
  });
}
