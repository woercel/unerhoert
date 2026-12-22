const PROBE_GAIN = 0.08;
const PROBE_FADE_S = 0.03;
const TEST_TONE_GAIN = 0.15;

/** Plays quiet tones on the output of `context`. Resolves once they have faded out. */
export async function playTones(
  context: AudioContext,
  frequencies: readonly number[],
  durationMs: number,
): Promise<void> {
  const start = context.currentTime;
  const end = start + durationMs / 1000;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(PROBE_GAIN, start + PROBE_FADE_S);
  gain.gain.setValueAtTime(PROBE_GAIN, end - PROBE_FADE_S);
  gain.gain.linearRampToValueAtTime(0, end);
  gain.connect(context.destination);
  const oscillators = frequencies.map((frequency) => {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    oscillator.start(start);
    oscillator.stop(end);
    return oscillator;
  });
  await new Promise<void>((resolve) => (oscillators[0].onended = () => resolve()));
  gain.disconnect();
}

/** Stands in for a microphone: a different tone on each side, so stereo can be checked as well. */
export function createTestTone(context: AudioContext): MediaStream {
  const destination = context.createMediaStreamDestination();
  destination.channelCount = 2;
  const merger = context.createChannelMerger(2);
  [440, 660].forEach((frequency, channel) => {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.value = TEST_TONE_GAIN;
    oscillator.connect(gain).connect(merger, 0, channel);
    oscillator.start();
  });
  merger.connect(destination);
  return destination.stream;
}
