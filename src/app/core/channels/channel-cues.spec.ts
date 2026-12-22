import { ChannelPresence, channelCue, presenceIn } from './channel-cues';
import { EMPTY_CHANNEL_STATE } from './channel-state';

const presence = (channel: string, members: string[], placed: string[]): ChannelPresence => ({
  channel,
  members: new Set(members),
  placed: new Set(placed),
});

describe('presenceIn', () => {
  it('leaves out peers whose channel is not known yet', () => {
    const peers = [
      { id: 'a', name: 'Mia', channel: 'lobby' },
      { id: 'b', name: null, channel: 'lobby' },
    ];
    expect(presenceIn('lobby', EMPTY_CHANNEL_STATE, peers)).toEqual(
      presence('lobby', ['a'], ['a']),
    );
  });

  it('counts peers in another channel as placed, but not as members', () => {
    const state = { channels: [{ id: 'g1', number: 1, createdAt: 1 }], deleted: [] };
    const peers = [{ id: 'a', name: 'Mia', channel: 'g1' }];
    expect(presenceIn('lobby', state, peers)).toEqual(presence('lobby', [], ['a']));
  });
});

describe('channelCue', () => {
  it('stays quiet for the first snapshot', () => {
    expect(channelCue(null, presence('lobby', ['a'], ['a']))).toBeNull();
  });

  it('chimes when you switch channels yourself', () => {
    expect(channelCue(presence('lobby', ['a'], ['a']), presence('g1', [], ['a']))).toBe('join');
  });

  it('chimes when someone moves into or out of your channel', () => {
    const before = presence('lobby', ['a'], ['a', 'b']);
    expect(channelCue(before, presence('lobby', ['a', 'b'], ['a', 'b']))).toBe('join');
    expect(channelCue(before, presence('lobby', [], ['a', 'b']))).toBe('leave');
  });

  it('leaves room arrivals and departures to the room chime', () => {
    const before = presence('lobby', ['a'], ['a']);
    expect(channelCue(before, presence('lobby', ['a', 'b'], ['a', 'b']))).toBeNull();
    expect(channelCue(before, presence('lobby', [], []))).toBeNull();
  });
});
