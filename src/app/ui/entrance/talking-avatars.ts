import { ChangeDetectionStrategy, Component } from '@angular/core';
import { avatarUri } from '../../core/avatar';

const RADIUS = 38;
const RING_WIDTH = 9;
const OUTER_RADIUS = RADIUS + RING_WIDTH;
const AVATAR_SIZE = 64;
const BAR_GAP = 7;
const BAR_SPACING = 7.5;
const BAR_MAX_HEIGHT = 44;

const PEERS = [
  { x: 150, y: 42, seed: 'c' },
  { x: 253, y: 160, seed: 'Benni' },
  { x: 47, y: 160, seed: 'Alex' },
];

/** Uneven like speech, small at both ends. Fixed, so it looks the same every time. */
function loudness(position: number, seed: number): number {
  const syllables =
    Math.abs(Math.sin(position * 7.3 + seed)) * 0.6 +
    Math.abs(Math.sin(position * 17.1 + seed * 2.3)) * 0.4;
  return 0.16 + 0.84 * syllables * Math.sin(Math.PI * position) ** 0.7;
}

function linkBetween(index: number) {
  const next = (index + 1) % PEERS.length;
  const from = PEERS[index];
  const to = PEERS[next];
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const start = OUTER_RADIUS + BAR_GAP;
  const span = Math.hypot(dx, dy) - 2 * start;
  const steps = Math.round(span / BAR_SPACING);
  return {
    transform: `translate(${from.x} ${from.y}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`,
    from: `var(--voice-${index})`,
    to: `var(--voice-${next})`,
    bars: Array.from({ length: steps + 1 }, (_, i) => ({
      x: start + (span * i) / steps,
      height: BAR_MAX_HEIGHT * loudness(i / steps, index * 1.7 + 0.6),
      mix: `${(100 * i) / steps}%`,
      delay: i * 90,
    })),
  };
}

/** Three people talking over direct links: their voices flow from one to the other. */
@Component({
  selector: 'app-talking-avatars',
  template: `
    <svg viewBox="0 -5 300 212" aria-hidden="true">
      @for (link of links; track $index) {
        <g [attr.transform]="link.transform" [style.--from]="link.from" [style.--to]="link.to">
          @for (bar of link.bars; track $index) {
            <rect
              class="bar"
              [attr.x]="bar.x - 2"
              [attr.y]="-bar.height / 2"
              width="4"
              [attr.height]="bar.height"
              rx="2"
              [style.--mix]="bar.mix"
              [style.animation-delay.ms]="bar.delay"
            />
          }
        </g>
      }

      <clipPath id="direct-links-seat" clipPathUnits="objectBoundingBox">
        <path [attr.d]="seatClip" />
      </clipPath>
      @for (peer of peers; track peer.seed) {
        <g [style.color]="peer.color">
          <circle
            class="halo"
            [attr.cx]="peer.x"
            [attr.cy]="peer.y"
            [attr.r]="outerRadius"
            [style.animation-delay.ms]="$index * 1000"
          />
          <circle class="ring" [attr.cx]="peer.x" [attr.cy]="peer.y" [attr.r]="outerRadius" />
          <circle class="seat" [attr.cx]="peer.x" [attr.cy]="peer.y" [attr.r]="radius" />
          <image
            clip-path="url(#direct-links-seat)"
            [attr.href]="peer.avatar"
            [attr.x]="peer.x - avatarSize / 2"
            [attr.y]="peer.y + radius - avatarSize"
            [attr.width]="avatarSize"
            [attr.height]="avatarSize"
          />
        </g>
      }
    </svg>
  `,
  styleUrl: './talking-avatars.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkingAvatars {
  protected readonly radius = RADIUS;
  protected readonly outerRadius = OUTER_RADIUS;
  protected readonly avatarSize = AVATAR_SIZE;
  protected readonly links = PEERS.map((_, index) => linkBetween(index));
  protected readonly peers = PEERS.map((peer, index) => ({
    ...peer,
    avatar: avatarUri(peer.seed),
    color: `var(--voice-${index})`,
  }));

  /** The seat's circle as seen from the avatar, which stands on its lower edge. */
  protected readonly seatClip = (() => {
    const r = RADIUS / AVATAR_SIZE;
    return `M${0.5 - r} ${1 - r} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
  })();
}
