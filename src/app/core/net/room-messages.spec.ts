import { readInfo } from './room-messages';

describe('readInfo', () => {
  const lobby = { name: 'Mia', muted: false, channel: 'lobby' };

  it('takes over name, mute state and channel', () => {
    const info = { ...lobby, muted: true, channelNumber: null, channelCreatedAt: null };
    expect(readInfo(info)).toEqual({
      name: 'Mia',
      anonymous: false,
      muted: true,
      channel: 'lobby',
      sharing: false,
      created: null,
    });
  });

  it('knows who shares their screen', () => {
    expect(readInfo({ ...lobby, sharing: true })?.sharing).toBe(true);
    expect(readInfo({ ...lobby, sharing: 'yes' })?.sharing).toBe(false);
  });

  it('knows a stand-in from a real name', () => {
    expect(readInfo({ ...lobby, name: 'Anonymous', anonymous: true })?.anonymous).toBe(true);
  });

  it('announces the channel someone is in', () => {
    const info = { ...lobby, channel: 'g1', channelNumber: 2, channelCreatedAt: 5 };
    expect(readInfo(info)?.created).toEqual({
      op: 'create',
      channel: { id: 'g1', number: 2, createdAt: 5 },
    });
  });

  it('cuts long names and copes with nonsense', () => {
    expect(readInfo({ ...lobby, name: 'x'.repeat(100) })?.name).toHaveLength(32);
    expect(readInfo({ name: '', channel: 7 })).toEqual({
      name: null,
      anonymous: false,
      muted: false,
      channel: 'lobby',
      sharing: false,
      created: null,
    });
    expect(readInfo(null)).toBeNull();
    expect(readInfo('text')).toBeNull();
  });
});
