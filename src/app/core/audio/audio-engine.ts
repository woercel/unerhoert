import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { Settings } from '../settings';
import { Cue, playCue } from './cues';
import { MIC_VOLUME_MAX, OUTPUT_VOLUME_MAX, dbToLinear, percentToGain } from './levels';
import { createTestTone, playTones } from './tones';

export type Playback = {
  readonly analyser: AnalyserNode;
  setGain(value: number): void;
  dispose(): void;
};

/** A microphone together with the settings it was opened with. */
type OpenInput = { stream: MediaStream; microphoneId: string; headphoneMode: boolean };

const HIDDEN_DEVICE_IDS = ['', 'default', 'communications'];
const RESUME_WAIT_MS = 500;

/** An `exact` device id that matches no device fails with one of these, depending on the browser. */
const isMissingDevice = (error: unknown): boolean => {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'OverconstrainedError' || name === 'NotFoundError';
};

const stopTracks = (stream: MediaStream | null | undefined): void =>
  stream?.getTracks().forEach((track) => track.stop());

@Injectable({ providedIn: 'root' })
export class AudioEngine {
  private readonly settings = inject(Settings);

  private context: AudioContext | null = null;
  private gate: AudioWorkletNode | null = null;
  private inputGain: GainNode | null = null;
  private outputGain: GainNode | null = null;
  private input: MediaStreamAudioSourceNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private opened: OpenInput | null = null;
  /** Changes of the microphone, one after the other. */
  private inputChanges: Promise<void> = Promise.resolve();
  /** The microphone that went away during the call, to return to once it is plugged in again. */
  private lostMicrophoneId: string | null = null;
  private testTone = false;
  /** Context time at which the last cue has faded out. */
  private cueEnd = 0;

  readonly sendStream = signal<MediaStream | null>(null);
  readonly selfAnalyser = signal<AnalyserNode | null>(null);
  /** The microphone as it comes in, before volume and gate. */
  readonly rawAnalyser = signal<AnalyserNode | null>(null);
  /**
   * The same, but left and right apart: an analyser averages the two, so a microphone on only one
   * of them would measure 6 dB too quiet.
   */
  readonly rawChannels = signal<readonly AnalyserNode[]>([]);
  /** The microphone went away and no other could be opened; nobody hears us. */
  readonly inputLost = signal(false);
  /** The microphone was swapped without asking: for another one, or back to the chosen one. */
  readonly inputSwapped = new Subject<'replaced' | 'restored'>();
  readonly muted = signal(false);
  /**
   * Nothing is sent while the recording is being set up. Kept apart from `muted`, so the mute
   * key cannot let the test noises through and the own mute state stays as it was.
   */
  readonly holdBack = signal(false);
  readonly silent = computed(() => this.muted() || this.holdBack());
  readonly gateOpen = signal(true);
  readonly voiceActive = signal(false);
  /** The browser holds audio back until the next click or key press. */
  readonly soundBlocked = signal(false);
  readonly speaking = computed(() => this.voiceActive() && this.gateOpen() && !this.silent());
  /** The input is the built-in test tone instead of a microphone. */
  readonly usingTestTone = signal(false);
  readonly devices = signal<MediaDeviceInfo[]>([]);
  readonly inputs = computed(() => this.devices().filter((d) => d.kind === 'audioinput'));
  readonly outputs = computed(() => this.devices().filter((d) => d.kind === 'audiooutput'));
  readonly canSelectOutput =
    typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;

  constructor() {
    effect(() => {
      const db = this.settings.activeGateDb();
      if (!this.sendStream() || !this.gate || !this.context) return;
      const threshold = db === null ? 0 : dbToLinear(db);
      this.gate.parameters.get('threshold')?.setValueAtTime(threshold, this.context.currentTime);
    });
    effect(() => {
      const gain = percentToGain(this.settings.micVolume(), MIC_VOLUME_MAX);
      if (!this.sendStream() || !this.inputGain || !this.context) return;
      this.inputGain.gain.setTargetAtTime(gain, this.context.currentTime, 0.01);
    });
    effect(() => {
      const gain = percentToGain(this.settings.outputVolume(), OUTPUT_VOLUME_MAX);
      if (!this.outputGain || !this.context) return;
      this.outputGain.gain.setTargetAtTime(gain, this.context.currentTime, 0.01);
    });
    effect(() => {
      const muted = this.silent();
      this.sendStream()
        ?.getAudioTracks()
        .forEach((track) => (track.enabled = !muted));
    });
    effect(() => {
      const outputId = this.settings.outputId();
      if (this.sendStream()) void this.applyOutput(outputId);
    });

    const unlock = () => {
      if (this.context?.state === 'suspended') void this.context.resume();
    };
    for (const type of ['pointerdown', 'keydown']) {
      document.addEventListener(type, unlock, { capture: true });
    }

    navigator.mediaDevices?.addEventListener('devicechange', () => void this.devicesChanged());
    void this.refreshDevices();
  }

  async start(testTone: boolean): Promise<MediaStream> {
    const context = new AudioContext({ latencyHint: 'interactive' });
    this.context = context;
    this.testTone = testTone;
    this.usingTestTone.set(testTone);
    context.onstatechange = () => this.soundBlocked.set(context.state === 'suspended');
    // Rejoining after a reload has no click behind it, and browsers may then hold audio back
    // until the next gesture. Waiting for that would stall the join, so only wait briefly.
    const resumed = context.resume();
    try {
      await context.audioWorklet.addModule('worklets/gate.js');
      this.gate = new AudioWorkletNode(context, 'gate', { outputChannelCount: [2] });
      this.gate.port.onmessage = (event: MessageEvent<boolean>) => this.gateOpen.set(event.data);

      const destination = context.createMediaStreamDestination();
      destination.channelCount = 2;
      this.gate.connect(destination);

      // The volume comes before the meter and the gate, so both see what is actually sent.
      this.inputGain = context.createGain();
      this.inputGain.gain.value = percentToGain(this.settings.micVolume(), MIC_VOLUME_MAX);
      this.inputGain.connect(this.gate);

      this.outputGain = context.createGain();
      this.outputGain.gain.value = percentToGain(this.settings.outputVolume(), OUTPUT_VOLUME_MAX);
      this.outputGain.connect(context.destination);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      this.inputGain.connect(analyser);
      this.selfAnalyser.set(analyser);
      const raw = context.createAnalyser();
      raw.fftSize = 2048;
      raw.smoothingTimeConstant = 0;
      this.rawAnalyser.set(raw);
      const splitter = context.createChannelSplitter(2);
      this.splitter = splitter;
      this.rawChannels.set(
        [0, 1].map((channel) => {
          const side = context.createAnalyser();
          side.fftSize = raw.fftSize;
          splitter.connect(side, channel);
          return side;
        }),
      );

      await this.reopenInput();
      this.sendStream.set(destination.stream);
      await this.refreshDevices();
      await Promise.race([resumed, new Promise((resolve) => setTimeout(resolve, RESUME_WAIT_MS))]);
      this.soundBlocked.set(context.state === 'suspended');
      return destination.stream;
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  /** Picked by hand, so a microphone lost before is no longer waited for. */
  chooseMicrophone(id: string): Promise<void> {
    this.lostMicrophoneId = null;
    this.settings.microphoneId.set(id);
    return this.reopenInput();
  }

  /**
   * Opens the microphone as the settings say. The sent track stays the same; only the gate input
   * is rewired, so peers notice nothing. The old microphone keeps running until the new one is
   * open; if that fails, it stays and the settings go back to match it.
   */
  reopenInput(): Promise<void> {
    const context = this.context;
    if (!context) return Promise.resolve();
    // Every change waits for the one before, so the last one always wins and none is left open.
    const change = this.inputChanges.then(() => this.switchInput(context));
    this.inputChanges = change.catch(() => undefined);
    return change;
  }

  private async switchInput(context: AudioContext): Promise<void> {
    if (this.context !== context) return;
    const microphoneId = this.settings.microphoneId();
    const headphoneMode = this.settings.headphoneMode();
    try {
      const opened = await this.openInput(microphoneId, headphoneMode);
      // Left the room while the browser was opening the device.
      if (this.context !== context) stopTracks(opened.stream);
      else this.connectInput(opened);
    } catch (error) {
      const current = this.opened;
      const unchanged =
        this.settings.microphoneId() === microphoneId &&
        this.settings.headphoneMode() === headphoneMode;
      // Changed again in the meantime: the next change is already waiting and takes care of it.
      if (current && unchanged && this.context === context) {
        this.settings.microphoneId.set(current.microphoneId);
        this.settings.headphoneMode.set(current.headphoneMode);
      }
      throw error;
    }
  }

  /** The device was unplugged or the browser took it away; `stop()` on a track does not count. */
  private async inputEnded(ended: OpenInput): Promise<void> {
    if (this.opened !== ended) return;
    this.lostMicrophoneId = ended.microphoneId;
    try {
      await this.reopenInput();
      if (this.opened && this.opened !== ended) this.inputSwapped.next('replaced');
    } catch {
      if (this.opened === ended) this.inputLost.set(true);
    }
    // It may have been back before we were done.
    await this.devicesChanged();
  }

  private async devicesChanged(): Promise<void> {
    await this.refreshDevices();
    const { context, lostMicrophoneId: lost } = this;
    if (lost === null || !context) return;
    // Without a chosen microphone any will do, but only if we have none at all.
    const back = lost
      ? this.inputs().some((device) => device.deviceId === lost)
      : this.inputLost() && this.inputs().length > 0;
    if (!back) return;
    this.lostMicrophoneId = null;
    this.settings.microphoneId.set(lost);
    try {
      await this.reopenInput();
      if (this.context === context) this.inputSwapped.next('restored');
    } catch {
      // Listed, but not ready yet; the next change of devices tries again.
      if (this.context === context) this.lostMicrophoneId = lost;
    }
  }

  createPlayback(stream: MediaStream): Playback {
    const context = this.context;
    if (!context || !this.outputGain) throw new Error('Audio engine not started');

    // Chrome only feeds remote WebRTC audio into Web Audio while a media element holds the stream.
    const element = new Audio();
    element.muted = true;
    element.srcObject = stream;
    void element.play().catch(() => undefined);

    const source = context.createMediaStreamSource(stream);
    const gain = context.createGain();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    // The meter shows what they send, not how loud we turned them: someone turned down still
    // shows as talking.
    source.connect(analyser);
    source.connect(gain);
    gain.connect(this.outputGain);

    return {
      analyser,
      setGain: (value) => gain.gain.setTargetAtTime(value, context.currentTime, 0.01),
      dispose: () => {
        source.disconnect();
        gain.disconnect();
        element.srcObject = null;
      },
    };
  }

  playCue(cue: Cue): void {
    if (this.context?.state !== 'running') return;
    this.cueEnd = Math.max(this.cueEnd, playCue(this.context, cue));
  }

  /**
   * Plays quiet tones on the output only, never into the sent stream, so the setup can hear
   * whether the microphone picks up the speakers. Resolves once they have faded out.
   */
  async playProbe(frequencies: readonly number[], durationMs: number): Promise<void> {
    if (this.context) await playTones(this.context, frequencies, durationMs);
  }

  async stop(): Promise<void> {
    stopTracks(this.opened?.stream);
    stopTracks(this.sendStream());
    const context = this.context;
    if (context) {
      // A cue still ringing (the own leave chime) gets to finish; the microphone is off already.
      const ringing = context.state === 'running' ? this.cueEnd - context.currentTime : 0;
      if (ringing > 0) {
        context.onstatechange = null;
        setTimeout(() => void context.close().catch(() => undefined), ringing * 1000);
      } else {
        await context.close().catch(() => undefined);
      }
    }
    this.cueEnd = 0;
    this.context = null;
    this.gate = null;
    this.inputGain = null;
    this.outputGain = null;
    this.input = null;
    this.splitter = null;
    this.opened = null;
    this.inputChanges = Promise.resolve();
    this.lostMicrophoneId = null;
    this.inputLost.set(false);
    this.sendStream.set(null);
    this.selfAnalyser.set(null);
    this.rawAnalyser.set(null);
    this.rawChannels.set([]);
    this.muted.set(false);
    this.holdBack.set(false);
    this.usingTestTone.set(false);
    this.gateOpen.set(true);
    this.soundBlocked.set(false);
  }

  private async refreshDevices(): Promise<void> {
    const devices = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
    this.devices.set(devices.filter((d) => !HIDDEN_DEVICE_IDS.includes(d.deviceId)));
  }

  private async applyOutput(deviceId: string): Promise<void> {
    if (!this.canSelectOutput || !this.context) return;
    const context = this.context as AudioContext & { setSinkId(id: string): Promise<void> };
    await context.setSinkId(deviceId).catch(() => undefined);
  }

  private async openInput(microphoneId: string, headphoneMode: boolean): Promise<OpenInput> {
    if (this.testTone && this.context) {
      return { stream: createTestTone(this.context), microphoneId, headphoneMode };
    }
    const filters = !headphoneMode;
    const open = (deviceId: string) =>
      navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: filters,
          noiseSuppression: filters,
          autoGainControl: filters,
          channelCount: { ideal: 2 },
          sampleRate: { ideal: 48_000 },
          sampleSize: { ideal: 24 },
        },
      });

    try {
      return { stream: await open(microphoneId), microphoneId, headphoneMode };
    } catch (error) {
      if (!microphoneId || !isMissingDevice(error)) throw error;
      // The remembered microphone is gone (unplugged, or ids reset); use the default instead.
      const stream = await open('');
      if (this.settings.microphoneId() === microphoneId) this.settings.microphoneId.set('');
      return { stream, microphoneId: '', headphoneMode };
    }
  }

  private connectInput(opened: OpenInput): void {
    if (!this.context || !this.inputGain) return;
    const previous = this.opened;
    this.input?.disconnect();
    this.opened = opened;
    this.inputLost.set(false);
    this.input = this.context.createMediaStreamSource(opened.stream);
    this.input.connect(this.inputGain);
    if (this.splitter) this.input.connect(this.splitter);
    const raw = this.rawAnalyser();
    if (raw) this.input.connect(raw);
    for (const track of opened.stream.getAudioTracks()) {
      track.addEventListener('ended', () => void this.inputEnded(opened));
    }
    stopTracks(previous?.stream);
  }
}
