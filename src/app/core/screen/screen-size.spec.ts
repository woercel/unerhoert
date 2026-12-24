import { downscaleFactor, screenBitrate } from './screen-size';

/** What arrives, rounded like the browser does it. */
const sent = (width: number, height: number, limit: 720 | 1080) => {
  const factor = downscaleFactor({ width, height }, limit);
  return [Math.round(width / factor), Math.round(height / factor)];
};

describe('downscaleFactor', () => {
  it('keeps the proportions, whatever they are', () => {
    expect(sent(3840, 2160, 1080)).toEqual([1920, 1080]);
    expect(sent(3440, 1440, 1080)).toEqual([2580, 1080]);
    expect(sent(3440, 1440, 720)).toEqual([1720, 720]);
    expect(sent(5120, 1440, 1080)).toEqual([3840, 1080]);
  });

  it('goes by the shorter side of upright screens', () => {
    expect(sent(1440, 2560, 1080)).toEqual([1080, 1920]);
  });

  it('never enlarges', () => {
    expect(downscaleFactor({ width: 800, height: 600 }, 1080)).toBe(1);
  });

  it('leaves the picture alone while its size is unknown', () => {
    expect(downscaleFactor({}, 720)).toBe(1);
  });
});

describe('screenBitrate', () => {
  it('depends on the chosen resolution', () => {
    expect(screenBitrate({ width: 1920, height: 1080 }, 720)).toBe(2_500_000);
    expect(screenBitrate({ width: 1920, height: 1080 }, 1080)).toBe(6_000_000);
    expect(screenBitrate({}, 1080)).toBe(6_000_000);
  });

  it('gives wide pictures more, up to a limit', () => {
    expect(screenBitrate({ width: 3440, height: 1440 }, 1080)).toBe(8_062_500);
    expect(screenBitrate({ width: 7680, height: 1080 }, 1080)).toBe(12_000_000);
  });
});
