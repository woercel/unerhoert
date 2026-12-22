import { TestBed } from '@angular/core/testing';
import { Settings } from '../settings';
import { AudioEngine } from './audio-engine';

class FakeTrack extends EventTarget {
  enabled = true;
  readonly stop = vi.fn();
}

class FakeStream {
  readonly track = new FakeTrack();
  getTracks = () => [this.track];
  getAudioTracks = () => [this.track];
}

const node = () => ({
  gain: { value: 1, setTargetAtTime: vi.fn() },
  connect: vi.fn(),
  disconnect: vi.fn(),
});

class FakeContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  audioWorklet = { addModule: async () => undefined };
  resume = async () => undefined;
  close = async () => undefined;
  createGain = node;
  createAnalyser = node;
  createChannelSplitter = node;
  createMediaStreamSource = node;
  createMediaStreamDestination = () => ({ stream: new FakeStream() });
}

const missing = () => Object.assign(new Error('missing'), { name: 'NotFoundError' });

describe('AudioEngine input', () => {
  let engine: AudioEngine;
  let settings: Settings;
  let plugged: string[];
  let opened: { id: string; stream: FakeStream }[];
  let changed: () => void;

  const running = () => opened.filter(({ stream }) => !stream.track.stop.mock.calls.length);
  const unplug = (id: string) => {
    plugged = plugged.filter((other) => other !== id);
    running().forEach(({ stream }) => stream.track.dispatchEvent(new Event('ended')));
    changed();
  };

  beforeEach(() => {
    localStorage.clear();
    plugged = ['a', 'b', 'c'];
    opened = [];
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        port = {};
        parameters = new Map();
        connect = vi.fn();
      },
    );
    vi.stubGlobal('navigator', {
      languages: ['en'],
      mediaDevices: {
        addEventListener: (_: string, listener: () => void) => (changed = listener),
        enumerateDevices: async () =>
          plugged.map((deviceId) => ({ kind: 'audioinput', deviceId, label: deviceId })),
        getUserMedia: async ({ audio }: { audio: { deviceId?: { exact: string } } }) => {
          const id = audio.deviceId?.exact ?? plugged[0];
          await Promise.resolve();
          if (!id || !plugged.includes(id)) throw missing();
          const stream = new FakeStream();
          opened.push({ id, stream });
          return stream;
        },
      },
    });
    engine = TestBed.inject(AudioEngine);
    settings = TestBed.inject(Settings);
    settings.microphoneId.set('a');
  });

  afterEach(async () => {
    await engine.stop();
    vi.unstubAllGlobals();
  });

  it('leaves only the last one running after quick changes', async () => {
    await engine.start(false);
    await Promise.all([engine.chooseMicrophone('b'), engine.chooseMicrophone('c')]);
    expect(running().map(({ id }) => id)).toEqual(['c']);
    await engine.stop();
    expect(running()).toEqual([]);
  });

  it('keeps the old one, in the settings too, when the new one fails', async () => {
    await engine.start(false);
    plugged = [];
    await expect(engine.chooseMicrophone('b')).rejects.toThrow('missing');
    expect(running().map(({ id }) => id)).toEqual(['a']);
    expect(settings.microphoneId()).toBe('a');
  });

  it('falls back when the microphone is unplugged and returns once it is back', async () => {
    const swaps: string[] = [];
    engine.inputSwapped.subscribe((change) => swaps.push(change));
    await engine.start(false);

    unplug('a');
    await vi.waitFor(() => expect(swaps).toEqual(['replaced']));
    expect(opened.at(-1)?.id).toBe('b');
    expect(engine.inputLost()).toBe(false);

    plugged.push('a');
    changed();
    await vi.waitFor(() => expect(swaps).toEqual(['replaced', 'restored']));
    expect(opened.at(-1)?.id).toBe('a');
    expect(settings.microphoneId()).toBe('a');
  });

  it('says so when no microphone is left', async () => {
    await engine.start(false);
    plugged = [];
    unplug('a');
    await vi.waitFor(() => expect(engine.inputLost()).toBe(true));

    plugged = ['a'];
    changed();
    await vi.waitFor(() => expect(engine.inputLost()).toBe(false));
    expect(opened.at(-1)?.id).toBe('a');
  });
});
