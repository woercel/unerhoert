import { TestBed } from '@angular/core/testing';
import { AudioEngine } from '../audio/audio-engine';
import { Peer, RoomService } from './room';

describe('RoomService', () => {
  it('lets someone be heard again as loud as they were set before', () => {
    TestBed.configureTestingModule({ providers: [{ provide: AudioEngine, useValue: {} }] });
    const room = TestBed.inject(RoomService);
    room.peers.set(new Map([['p1', { id: 'p1', name: 'Mia', volume: 100 } as Peer]]));
    const volume = () => room.peers().get('p1')?.volume;

    room.setVolume('p1', 40);
    room.settleVolume('p1');
    room.toggleSilence('p1');
    expect(volume()).toBe(0);
    room.toggleSilence('p1');
    expect(volume()).toBe(40);

    // Pulled down to nothing: what the slider passed on the way does not count.
    for (const passed of [20, 5, 0]) room.setVolume('p1', passed);
    room.settleVolume('p1');
    room.toggleSilence('p1');
    expect(volume()).toBe(40);
  });
});
