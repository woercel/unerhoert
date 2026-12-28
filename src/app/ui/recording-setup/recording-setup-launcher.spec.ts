import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { AudioEngine } from '../../core/audio/audio-engine';
import { ChunkLoadError } from '../../core/load-chunk';
import { RoomService } from '../../core/net/room';
import { Feedback } from '../shared/feedback';
import { RecordingSetupLauncher } from './recording-setup-launcher';

function setup() {
  const audio = TestBed.inject(AudioEngine);
  const start = vi.spyOn(audio, 'start').mockResolvedValue({} as MediaStream);
  const stop = vi.spyOn(audio, 'stop').mockResolvedValue();
  const closed = new Subject<void>();
  const open = vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockReturnValue({ afterClosed: () => closed } as never);
  const feedback = TestBed.inject(Feedback);
  const tell = vi.spyOn(feedback, 'tell').mockReturnValue();
  const offer = vi.spyOn(feedback, 'offer').mockReturnValue(null as never);
  const launcher = TestBed.inject(RecordingSetupLauncher);
  return { start, stop, closed, open, tell, offer, launcher };
}

describe('RecordingSetupLauncher', () => {
  beforeEach(() => history.replaceState(null, '', '/'));

  it('opens the microphone for the setup only', async () => {
    const { start, stop, closed, open, launcher } = setup();
    history.replaceState(null, '', '/#abc&tone=1');
    const done = launcher.open();
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
    expect(start).toHaveBeenCalledExactlyOnceWith(true);
    expect(stop).not.toHaveBeenCalled();
    expect(launcher.isOpen()).toBe(true);

    closed.next();
    await done;
    expect(stop).toHaveBeenCalledOnce();
    expect(launcher.isOpen()).toBe(false);
  });

  it('leaves the microphone of a call alone', async () => {
    const { start, stop, closed, open, launcher } = setup();
    TestBed.inject(RoomService).status.set('joined');
    const done = launcher.open();
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
    closed.next();
    await done;
    expect(start).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
  });

  it('opens only once at a time', async () => {
    const { closed, open, launcher } = setup();
    const done = launcher.open();
    await launcher.open();
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    closed.next();
    await done;
    expect(open).toHaveBeenCalledOnce();
  });

  it.each([
    ['access was denied', new DOMException('', 'NotAllowedError'), 'join.micDenied'],
    ['it fails otherwise', new Error('no idea'), 'devices.reopenFailed'],
  ])('tells why there is no microphone when %s', async (_, error, key) => {
    const { start, stop, open, tell, launcher } = setup();
    start.mockRejectedValue(error);
    await launcher.open();
    expect(tell).toHaveBeenCalledExactlyOnceWith(key, undefined, 4000);
    expect(open).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
    expect(launcher.isOpen()).toBe(false);
  });

  it('offers to reload if a part is gone since a new version is out', async () => {
    const { start, tell, offer, launcher } = setup();
    start.mockRejectedValue(new ChunkLoadError());
    await launcher.open();
    expect(offer).toHaveBeenCalledExactlyOnceWith(
      'outdated.message',
      'outdated.reload',
      expect.anything(),
    );
    expect(tell).not.toHaveBeenCalled();
    expect(launcher.isOpen()).toBe(false);
  });
});
