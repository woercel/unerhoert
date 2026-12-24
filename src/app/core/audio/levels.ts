const METER_FLOOR_DB = -70;
export const METER_CEIL_DB = -6;
/** The threshold is set right on the meter; at its lower end the gate is off. */
export const GATE_OFF_DB = METER_FLOOR_DB;
/** Until someone sets their own: above the noise of a quiet room, well below any speech. */
export const GATE_DEFAULT_DB = -60;
/**
 * Anything above this counts as talking: whatever arrives from someone, however quiet. A closed
 * gate or mute sends silence, which stays far below; the line sits just under the smallest
 * step of 16-bit audio, so codec rounding does not count.
 */
export const SPEAKING_DB = -90;
export const SPEAKING_HOLD_MS = 300;
/** The microphone volume goes up to this, in percent. */
export const MIC_VOLUME_MAX = 200;
/** The master output volume goes up to this, in percent. */
export const OUTPUT_VOLUME_MAX = 200;
/** Each person's volume goes up to this, in percent. */
export const PEER_VOLUME_MAX = 200;

/** Percent to linear gain, clamped to `[0, max]`; a broken stored value falls back to 1. */
export const percentToGain = (percent: number, max: number): number =>
  Number.isFinite(percent) ? Math.min(max, Math.max(0, percent)) / 100 : 1;

export const dbToLinear = (db: number): number => 10 ** (db / 20);

export const linearToDb = (value: number): number => 20 * Math.log10(Math.max(value, 1e-6));

export function meterPercent(db: number): number {
  const percent = ((db - METER_FLOOR_DB) / (METER_CEIL_DB - METER_FLOOR_DB)) * 100;
  return Math.min(100, Math.max(0, percent));
}

export function rmsDb(samples: Float32Array, length = samples.length): number {
  let sum = 0;
  for (let i = 0; i < length; i++) sum += samples[i] * samples[i];
  return linearToDb(Math.sqrt(sum / length));
}

export function analyserDb(analyser: AnalyserNode, buffer: Float32Array<ArrayBuffer>): number {
  analyser.getFloatTimeDomainData(buffer);
  return rmsDb(buffer, Math.min(buffer.length, analyser.fftSize));
}

export const isGateEnabled = (db: number): boolean => db > GATE_OFF_DB;
