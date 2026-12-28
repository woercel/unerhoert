import {
  ChannelState,
  EMPTY_CHANNEL_STATE,
  LOBBY,
  applyChannelMessage,
  newChannel,
  numbered,
  renamedChannel,
  resolveChannel,
  snapshot,
} from './channel-state';

const channel = (id: string, number: number, createdAt = number) => ({ id, number, createdAt });

describe('channel state', () => {
  it('creates channels sorted by creation time and ignores duplicates', () => {
    let state = applyChannelMessage(EMPTY_CHANNEL_STATE, {
      op: 'create',
      channel: channel('b', 2, 20),
    });
    state = applyChannelMessage(state, { op: 'create', channel: channel('a', 1, 10) });
    state = applyChannelMessage(state, { op: 'create', channel: channel('a', 1, 10) });
    expect(state.channels.map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('never resurrects deleted channels', () => {
    let state = applyChannelMessage(EMPTY_CHANNEL_STATE, {
      op: 'create',
      channel: channel('a', 1),
    });
    state = applyChannelMessage(state, { op: 'delete', id: 'a' });
    state = applyChannelMessage(state, { op: 'create', channel: channel('a', 1) });
    expect(state.channels).toEqual([]);
    expect(state.deleted).toEqual(['a']);
  });

  it('merges a sync snapshot, applying deletions first', () => {
    const local: ChannelState = { channels: [channel('a', 1), channel('b', 2)], deleted: [] };
    const remote = snapshot({ channels: [channel('c', 3)], deleted: ['a'] });
    const merged = applyChannelMessage(local, remote);
    expect(merged.channels.map((c) => c.id)).toEqual(['b', 'c']);
    expect(merged.deleted).toEqual(['a']);
  });

  it('rejects malformed input and the lobby id', () => {
    const inputs: unknown[] = [
      null,
      'nope',
      { op: 'create', channel: { id: LOBBY, number: 1, createdAt: 0 } },
      { op: 'create', channel: { id: 'x', number: 0, createdAt: 0 } },
      { op: 'create', channel: { id: 42, number: 1, createdAt: 0 } },
      { op: 'delete', id: LOBBY },
      { op: 'unknown' },
    ];
    for (const input of inputs) {
      expect(applyChannelMessage(EMPTY_CHANNEL_STATE, input)).toBe(EMPTY_CHANNEL_STATE);
    }
  });

  it('numbers new channels after the highest existing one', () => {
    const state: ChannelState = { channels: [channel('a', 1), channel('b', 4)], deleted: [] };
    expect(newChannel(state, 'c', 99)).toEqual({ id: 'c', number: 5, createdAt: 99 });
    expect(newChannel(EMPTY_CHANNEL_STATE, 'd', 1).number).toBe(1);
  });

  it('gives channels created at the same moment different numbers, in any arrival order', () => {
    const older = channel('a', 2, 10);
    const newer = channel('b', 2, 11);
    const show = (first: typeof older, second: typeof older) => {
      let state = applyChannelMessage(EMPTY_CHANNEL_STATE, { op: 'create', channel: first });
      state = applyChannelMessage(state, { op: 'create', channel: second });
      return numbered(state).map((c) => `${c.id}${c.number}`);
    };
    expect(show(older, newer)).toEqual(['a2', 'b3']);
    expect(show(newer, older)).toEqual(['a2', 'b3']);
  });

  it('numbers a new channel after the highest number on show', () => {
    const state: ChannelState = {
      channels: [channel('a', 2, 10), channel('b', 2, 11)],
      deleted: [],
    };
    expect(newChannel(state, 'c', 99).number).toBe(4);
  });

  describe('names', () => {
    const start: ChannelState = { channels: [channel('a', 1), channel('b', 2)], deleted: [] };
    const create = (state: ChannelState, channel: unknown) =>
      applyChannelMessage(state, { op: 'create', channel });
    const rename = (state: ChannelState, text: string) =>
      create(state, renamedChannel(state, 'a', text));
    const nameOf = (state: ChannelState) => state.channels[0].name?.text;

    it('renames a channel and leaves everything else as it was', () => {
      const state = rename(start, '  Den  ');
      expect(state.channels).toEqual([
        { ...channel('a', 1), name: { text: 'Den', revision: 1 } },
        channel('b', 2),
      ]);
    });

    it('does nothing for the same name or an unknown channel', () => {
      expect(renamedChannel(start, 'a', ' ')).toBeNull();
      expect(renamedChannel(rename(start, 'Den'), 'a', 'Den ')).toBeNull();
      expect(renamedChannel(start, 'x', 'Den')).toBeNull();
    });

    it('keeps the latest name when someone brings an older one, or none', () => {
      const older = rename(start, 'Old');
      const latest = rename(older, 'New');
      expect(nameOf(applyChannelMessage(latest, snapshot(older)))).toBe('New');
      expect(nameOf(applyChannelMessage(latest, snapshot(start)))).toBe('New');
      expect(nameOf(applyChannelMessage(start, snapshot(latest)))).toBe('New');
    });

    it('takes a name back, also for those who still have it', () => {
      const named = rename(start, 'Den');
      const reset = rename(named, '');
      expect(nameOf(applyChannelMessage(named, snapshot(reset)))).toBe('');
      expect(nameOf(applyChannelMessage(reset, snapshot(named)))).toBe('');
    });

    it('settles on one name when two people rename at the same moment', () => {
      const one = rename(start, 'One');
      const two = rename(start, 'Two');
      expect(nameOf(applyChannelMessage(one, snapshot(two)))).toBe('Two');
      expect(nameOf(applyChannelMessage(two, snapshot(one)))).toBe('Two');
    });

    it('cuts long names and ignores malformed ones', () => {
      const named = (name: unknown) => create(start, { ...channel('a', 1), name });
      expect(nameOf(named({ text: 'x'.repeat(99), revision: 1 }))).toHaveLength(32);
      for (const name of ['Den', null, { text: 5, revision: 1 }, { text: 'Den', revision: 0 }]) {
        expect(named(name)).toBe(start);
      }
    });

    it('does not bring a deleted channel back', () => {
      const deleted = applyChannelMessage(start, { op: 'delete', id: 'a' });
      expect(create(deleted, renamedChannel(start, 'a', 'Den'))).toBe(deleted);
    });
  });

  it('resolves unknown or deleted channels to the lobby', () => {
    const state: ChannelState = { channels: [channel('a', 1)], deleted: ['b'] };
    expect(resolveChannel(state, 'a')).toBe('a');
    expect(resolveChannel(state, 'b')).toBe(LOBBY);
    expect(resolveChannel(state, undefined)).toBe(LOBBY);
  });
});
