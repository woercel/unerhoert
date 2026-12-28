import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { AudioEngine } from '../../core/audio/audio-engine';
import { RoomService } from '../../core/net/room';
import { Settings } from '../../core/settings';
import { RecordingSetupDialog } from './recording-setup-dialog';

const SILENCE_MS = 3000;
const SPEAKERS_MS = 2200;
const TYPING_MS = 5000;
const SPEECH_MS = 8000;

/** Loudness of the microphone, from 0 to 1. */
const QUIET = 0.0001;
const TYPING = 0.002;
const SPEECH = 0.05;
/** What these three lead to. */
const RESULT = { micVolume: 140, gateDb: -48 };
const BEFORE = { micVolume: 80, gateDb: -60 };

class Microphone {
  level = QUIET;
  /** The speakers are playing, and the microphone picks them up. */
  tones = false;
  readonly left = this.side(() => this.level);
  readonly right = this.side(() => this.level);
  readonly both = this.side(() => this.level);

  /** Plugged in so that only the right side has a signal. */
  rightOnly(): void {
    this.left.getFloatTimeDomainData = (buffer) => void buffer.fill(0);
  }

  private side(level: () => number): AnalyserNode {
    return {
      fftSize: 2048,
      frequencyBinCount: 1024,
      context: { sampleRate: 48_000 },
      getFloatTimeDomainData: (buffer: Float32Array) => void buffer.fill(level()),
      getFloatFrequencyData: (buffer: Float32Array) => void buffer.fill(this.tones ? -50 : -100),
    } as unknown as AnalyserNode;
  }
}

describe('RecordingSetupDialog', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(async () => {
    TestBed.inject(MatDialog).closeAll();
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
  });

  async function open({
    headphones = true,
    testTone = false,
    leaking = false,
    inCall = false,
  } = {}) {
    const audio = TestBed.inject(AudioEngine);
    const settings = TestBed.inject(Settings);
    const room = TestBed.inject(RoomService);
    const microphone = new Microphone();
    audio.rawAnalyser.set(microphone.both);
    audio.rawChannels.set([microphone.left, microphone.right]);
    audio.usingTestTone.set(testTone);
    const playProbe = vi.spyOn(audio, 'playProbe').mockImplementation(async (_, ms) => {
      microphone.tones = leaking;
      await new Promise((resolve) => setTimeout(resolve, ms));
      microphone.tones = false;
    });
    settings.headphoneMode.set(headphones);
    settings.micVolume.set(BEFORE.micVolume);
    settings.gateDb.set(BEFORE.gateDb);
    if (inCall) room.status.set('joined');

    const closed = vi.fn();
    TestBed.inject(MatDialog).open(RecordingSetupDialog).afterClosed().subscribe(closed);
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
    await pass(100);

    const dialog = () => document.querySelector('app-recording-setup-dialog');
    const text = () => dialog()?.textContent?.replace(/\s+/g, ' ') ?? '';
    const button = (label: string) =>
      [...(dialog()?.querySelectorAll('button') ?? [])].find(
        (found) => found.textContent?.trim() === label,
      );
    const click = async (label: string) => {
      button(label)!.click();
      await pass(20);
    };
    const values = () => ({ micVolume: settings.micVolume(), gateDb: settings.gateDb() });
    /** Goes through all recordings, up to the result. */
    const record = async (levels: { silence?: number; typing?: number; speech?: number } = {}) => {
      microphone.level = levels.silence ?? QUIET;
      await pass(SILENCE_MS + (headphones && !testTone ? SPEAKERS_MS : 0));
      microphone.level = levels.typing ?? TYPING;
      await pass(TYPING_MS);
      microphone.level = levels.speech ?? SPEECH;
      await pass(SPEECH_MS + 200);
    };
    return {
      ...{ audio, settings, room, microphone, playProbe, closed },
      ...{ pass, text, button, click, values, record },
    };
  }

  it('sets volume and threshold from what it measured', async () => {
    const { settings, text, click, values, record, closed } = await open();
    await click("Let's go");
    await record();
    expect(text()).toContain('140 %');
    expect(text()).toContain('-48 dB');
    // Already in use, so that one can try how it sounds.
    expect(values()).toEqual(RESULT);

    await click('Apply');
    await vi.advanceTimersByTimeAsync(500);
    expect(closed).toHaveBeenCalledExactlyOnceWith(true);
    expect(values()).toEqual(RESULT);
    expect(settings.setupOffered()).toBe(true);
  });

  it('brings the old values back when cancelled at the end', async () => {
    const { settings, click, values, record, pass } = await open();
    await click("Let's go");
    await record();
    await click('Cancel');
    await pass(500);
    expect(values()).toEqual(BEFORE);
    expect(settings.setupOffered()).toBe(false);
  });

  it('leads through one recording after the other', async () => {
    const { text, click, pass } = await open();
    expect(text()).toContain('In 4 short steps');
    await click("Let's go");
    expect(text()).toContain('Stay quiet for a moment.');
    expect(text()).toContain('Step 1 of 4');
    await pass(SILENCE_MS);
    expect(text()).toContain('A few quiet tones are coming up.');
    expect(text()).toContain('Step 2 of 4');
    await pass(SPEAKERS_MS);
    expect(text()).toContain('Now type and click as usual');
    expect(document.activeElement?.localName).toBe('textarea');
    await pass(TYPING_MS);
    expect(text()).toContain('Read the sentence aloud');
    expect(text()).toContain('Step 4 of 4');
  });

  it('sends nothing from the start until it is closed', async () => {
    const { audio, click, record, pass } = await open({ inCall: true });
    expect(audio.holdBack()).toBe(false);
    await click("Let's go");
    expect(audio.holdBack()).toBe(true);
    await record();
    expect(audio.holdBack()).toBe(true);
    await click('Apply');
    await pass(500);
    expect(audio.holdBack()).toBe(false);
  });

  it('stops measuring when it is closed in between', async () => {
    const { audio, playProbe, click, values, pass } = await open();
    await click("Let's go");
    await pass(1000);
    await click('Cancel');
    await pass(30_000);
    expect(playProbe).not.toHaveBeenCalled();
    expect(audio.holdBack()).toBe(false);
    expect(values()).toEqual(BEFORE);
  });

  it('does not go on when it is closed while the tones fade out', async () => {
    const { microphone, click, values, pass } = await open();
    await click("Let's go");
    // It takes a moment to close, and by then the last measurement is over.
    await pass(SILENCE_MS + SPEAKERS_MS - 150);
    await click('Cancel');
    microphone.level = TYPING;
    await pass(TYPING_MS);
    microphone.level = SPEECH;
    await pass(SPEECH_MS + 1000);
    expect(values()).toEqual(BEFORE);
  });

  it('says so when it heard nobody, and changes nothing', async () => {
    const { text, button, click, values, record } = await open();
    await click("Let's go");
    await record({ speech: QUIET });
    expect(text()).toContain('I could hardly hear you.');
    expect(button('Apply')).toBeUndefined();
    expect(values()).toEqual(BEFORE);
  });

  it('forgets the first result when measuring again', async () => {
    const { button, click, values, record } = await open();
    await click("Let's go");
    await record();
    expect(values()).toEqual(RESULT);
    await click('Again');
    expect(values()).toEqual(BEFORE);
    await record({ speech: QUIET });
    expect(values()).toEqual(BEFORE);
    expect(button('Apply')).toBeUndefined();
  });

  it('measures a microphone on one side at its real level', async () => {
    const { microphone, click, values, record } = await open();
    microphone.rightOnly();
    await click("Let's go");
    await record();
    expect(values()).toEqual(RESULT);
  });

  it('leaves the threshold off in a loud room', async () => {
    const { settings, text, click, record } = await open();
    await click("Let's go");
    await record({ silence: 0.02, typing: 0.03, speech: 0.1 });
    expect(settings.activeGateDb()).toBeNull();
    expect(text()).toContain('Voice threshold Off');
    expect(text()).toContain('The background is too loud');
  });

  describe('speakers', () => {
    const WARNING = 'Your microphone picks up your speakers.';

    it('are found when the microphone hears them', async () => {
      const { text, click, record } = await open({ leaking: true });
      await click("Let's go");
      await record();
      expect(text()).toContain(WARNING);
    });

    it('are no topic with headphones', async () => {
      const { playProbe, text, click, record } = await open();
      await click("Let's go");
      await record();
      expect(playProbe).toHaveBeenCalledOnce();
      expect(text()).not.toContain(WARNING);
    });

    it.each([
      ['with the filters of the browser', { headphones: false }],
      ['with the test tone', { testTone: true }],
    ])('are not checked %s', async (_, options) => {
      const { playProbe, text, click, record, values } = await open(options);
      expect(text()).toContain('In 3 short steps');
      await click("Let's go");
      await record();
      expect(values()).toEqual(RESULT);
      expect(playProbe).not.toHaveBeenCalled();
    });
  });

  it('closes when we leave the room it was opened in', async () => {
    const { room, text, click, closed, pass, values } = await open({ inCall: true });
    expect(text()).toContain('While it runs, the others cannot hear you.');
    await click("Let's go");
    room.status.set('idle');
    await pass(500);
    expect(closed).toHaveBeenCalledOnce();
    expect(values()).toEqual(BEFORE);
  });
});
