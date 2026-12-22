import { forgetRoom, lastRoom, rememberRoom } from './last-room';

describe('last room', () => {
  const invite = { room: 'testroom', password: 'secret', via: 'mqtt' } as const;
  const inLobby = { muted: false, channel: null };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('recognises the remembered room until it is forgotten', () => {
    expect(lastRoom(invite)).toBeNull();
    rememberRoom(invite, inLobby);
    expect(lastRoom(invite)).toEqual(inLobby);
    forgetRoom();
    expect(lastRoom(invite)).toBeNull();
  });

  it('brings back the mute state and the channel', () => {
    const resume = { muted: true, channel: { id: 'g1', number: 2, createdAt: 5 } };
    rememberRoom(invite, resume);
    expect(lastRoom(invite)).toEqual(resume);
  });

  it('is kept for this tab only', () => {
    rememberRoom(invite, inLobby);
    expect(localStorage.length).toBe(0);
  });

  it('needs room, password and rendezvous to match', () => {
    rememberRoom(invite, inLobby);
    expect(lastRoom({ ...invite, room: 'other' })).toBeNull();
    expect(lastRoom({ ...invite, password: 'other' })).toBeNull();
    expect(lastRoom({ ...invite, via: 'nostr' })).toBeNull();
    expect(lastRoom({})).toBeNull();
  });
});
