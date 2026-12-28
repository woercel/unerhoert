import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { inviteHash } from '../../core/invite';
import { rememberRoom } from '../../core/last-room';
import { RoomService } from '../../core/net/room';
import { Entrance } from './entrance';

describe('Lobby', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    const hash = inviteHash({ room: 'testroom', password: 'secret', via: 'mqtt' });
    history.replaceState(null, '', `/#${hash}`);
  });

  it('prefills the room from the invite link and shows the invitation', async () => {
    const fixture = TestBed.createComponent(Entrance);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain("You've been invited");
    const inputs = [...element.querySelectorAll<HTMLInputElement>('input[matInput]')];
    expect(inputs.map((input) => input.value)).toEqual(['', 'testroom', 'secret']);
  });

  it('disables joining without a room name', async () => {
    const fixture = TestBed.createComponent(Entrance);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const roomInput = element.querySelectorAll<HTMLInputElement>('input[matInput]')[1];

    roomInput.value = '  ';
    roomInput.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    const join = element.querySelector<HTMLButtonElement>('button.join');
    expect(join?.disabled).toBe(true);
  });

  it('leaves the password empty for a room without one', async () => {
    const hash = inviteHash({ room: 'openroom', password: '', via: 'nostr' });
    history.replaceState(null, '', `/#${hash}`);
    const fixture = TestBed.createComponent(Entrance);
    await fixture.whenStable();
    const inputs = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>(
      'input[matInput]',
    );
    expect([...inputs].map((input) => input.value)).toEqual(['', 'openroom', '']);
  });

  it('follows a link pasted into the open tab', async () => {
    const fixture = TestBed.createComponent(Entrance);
    await fixture.whenStable();
    const hash = inviteHash({ room: 'pasted', password: 'p', via: 'nostr' });
    history.replaceState(null, '', `/#${hash}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await fixture.whenStable();
    const inputs = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>(
      'input[matInput]',
    );
    expect([...inputs].map((input) => input.value)).toEqual(['', 'pasted', 'p']);
  });

  describe('after a reload', () => {
    const invite = { room: 'testroom', password: 'secret', via: 'mqtt' } as const;
    let join: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      join = vi.fn().mockResolvedValue(undefined);
      TestBed.configureTestingModule({
        providers: [{ provide: RoomService, useValue: { join, status: signal('idle') } }],
      });
    });

    const resume = { muted: true, channel: { id: 'g1', number: 1, createdAt: 5 } };

    it('rejoins the room it was in, muted and in the same channel', async () => {
      rememberRoom(invite, resume);
      const fixture = TestBed.createComponent(Entrance);
      await fixture.whenStable();
      expect(join).toHaveBeenCalledWith(invite, false, resume);
    });

    it('stays with the test tone', async () => {
      history.replaceState(null, '', `/#${inviteHash(invite)}&tone=1`);
      rememberRoom(invite, resume);
      const fixture = TestBed.createComponent(Entrance);
      await fixture.whenStable();
      expect(join).toHaveBeenCalledWith(invite, true, resume);
      await vi.waitFor(() => expect(location.hash).toBe(`#${inviteHash(invite)}&tone=1`));
    });

    it('waits for a click when the link points elsewhere', async () => {
      rememberRoom({ ...invite, room: 'otherroom' }, resume);
      const fixture = TestBed.createComponent(Entrance);
      await fixture.whenStable();
      expect(join).not.toHaveBeenCalled();
    });
  });
});
