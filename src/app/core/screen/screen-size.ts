/** What can be chosen: the longest the picture's shorter side gets, in pixels. */
export const SCREEN_HEIGHTS = [720, 1080] as const;
export type ScreenHeight = (typeof SCREEN_HEIGHTS)[number];

export const SCREEN_FPS = 30;

/** Enough for a moving 16:9 picture at 30 fps; the browser stays below it when it can. */
const BITRATES: Record<ScreenHeight, number> = { 720: 2_500_000, 1080: 6_000_000 };
/** The widest screens would otherwise ask for more than most uploads can give. */
const MAX_BITRATE_FACTOR = 2;

type Size = { readonly width?: number; readonly height?: number };

/**
 * How much smaller the picture is sent. Both sides shrink by the same factor, so an ultrawide
 * screen stays ultrawide: 3440x1440 becomes 2580x1080. Nothing is ever enlarged. Going by the
 * shorter side keeps upright screens as readable as the others.
 */
export function downscaleFactor({ width, height }: Size, limit: ScreenHeight): number {
  if (!width || !height) return 1;
  return Math.max(1, Math.min(width, height) / limit);
}

/** The bitrate limit for one viewer. Wider pictures have more pixels to fill, so they get more. */
export function screenBitrate({ width, height }: Size, limit: ScreenHeight): number {
  const base = BITRATES[limit];
  if (!width || !height) return base;
  const factor = downscaleFactor({ width, height }, limit);
  const pixels = (width / factor) * (height / factor);
  const usual = ((limit * 16) / 9) * limit;
  return Math.round(base * Math.min(MAX_BITRATE_FACTOR, Math.max(1, pixels / usual)));
}
