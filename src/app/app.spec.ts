import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { AudioEngine } from './core/audio/audio-engine';
import { Channels } from './core/channels/channels';
import { RoomService } from './core/net/room';
import { RecordingSetupLauncher } from './ui/recording-setup/recording-setup-launcher';
import { Feedback } from './ui/shared/feedback';

describe('App', () => {
  beforeEach(() => localStorage.clear());

  async function start() {
    // Only what it tells us about; the parts it shows have tests of their own.
    TestBed.overrideComponent(App, { set: { template: '', imports: [] } });
    const dismiss = vi.fn();
    const offer = vi.spyOn(TestBed.inject(Feedback), 'offer').mockReturnValue({ dismiss } as never);
    const room = TestBed.inject(RoomService);
    const channels = TestBed.inject(Channels);
    [1, 2].forEach((number) =>
      channels.apply({ op: 'create', channel: { id: `g${number}`, number, createdAt: number } }),
    );
    const fixture = TestBed.createComponent(App);
    room.status.set('joined');
    await fixture.whenStable();
    const act = () => offer.mock.calls[0][2]!.onAction!();
    return { fixture, room, channels, offer, dismiss, act };
  }

  describe('when someone moved us', () => {
    async function moved(to: string) {
      const app = await start();
      app.channels.enter(to);
      app.room.moved.next({ name: 'Mia', from: 'g2' });
      await app.fixture.whenStable();
      return app;
    }

    it('says where to and offers the way back', async () => {
      const { channels, offer, dismiss, act } = await moved('g1');
      expect(offer).toHaveBeenCalledExactlyOnceWith(
        'move.moved',
        'move.back',
        expect.objectContaining({ params: { name: 'Mia', channel: 'Channel 1' } }),
      );
      expect(dismiss).not.toHaveBeenCalled();
      act();
      expect(channels.current()).toBe('g2');
    });

    it('has its own words for the lobby', async () => {
      const { offer } = await moved('lobby');
      expect(offer.mock.calls[0][0]).toBe('move.movedToLobby');
    });

    it('takes the offer back once we go on ourselves', async () => {
      const { fixture, channels, dismiss } = await moved('g1');
      channels.enter('lobby');
      await fixture.whenStable();
      expect(dismiss).toHaveBeenCalledOnce();
    });

    it('takes the offer back once we leave', async () => {
      const { fixture, room, dismiss } = await moved('g1');
      room.status.set('idle');
      await fixture.whenStable();
      expect(dismiss).toHaveBeenCalledOnce();
    });
  });

  it('tells who removed us until we join again', async () => {
    const { fixture, room, offer, dismiss } = await start();
    room.kicked.next('Mia');
    room.status.set('idle');
    await fixture.whenStable();
    expect(offer).toHaveBeenCalledExactlyOnceWith('kick.kicked', 'kick.dismiss', {
      params: { name: 'Mia' },
    });
    expect(dismiss).not.toHaveBeenCalled();

    room.status.set('joining');
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnce();
  });

  it('hints at blocked sound only in a room and only while it lasts', async () => {
    const { fixture, room, offer, dismiss } = await start();
    const { soundBlocked } = TestBed.inject(AudioEngine);
    room.status.set('idle');
    soundBlocked.set(true);
    await fixture.whenStable();
    expect(offer).not.toHaveBeenCalled();

    room.status.set('joined');
    await fixture.whenStable();
    expect(offer).toHaveBeenCalledExactlyOnceWith('call.soundBlocked', 'call.soundOn');
    soundBlocked.set(false);
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnce();
  });

  it('opens the recording setup only if we agree to it', async () => {
    const { room, offer, act } = await start();
    const setup = vi.spyOn(TestBed.inject(RecordingSetupLauncher), 'open').mockResolvedValue();
    room.setupRequests.next('Mia');
    expect(offer).toHaveBeenCalledOnce();
    expect(setup).not.toHaveBeenCalled();
    act();
    expect(setup).toHaveBeenCalledOnce();
  });
});
