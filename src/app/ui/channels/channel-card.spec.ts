import { TestBed } from '@angular/core/testing';
import { Peer } from '../../core/net/peers';
import { ChannelCard } from './channel-card';
import { ChannelView } from './channel-view';
import { SELF, UserMover } from './moving/user-mover';

const games: ChannelView = {
  ...{ id: 'g1', name: 'Games', givenName: 'Games', defaultName: 'Channel 1' },
  ...{ members: [], here: false, count: 0, editable: true },
};
const mia = { id: 'p1', name: 'Mia', connecting: true, muted: false } as Peer;

describe('ChannelCard', () => {
  beforeEach(() => localStorage.clear());

  async function open(channel: ChannelView = games) {
    const fixture = TestBed.createComponent(ChannelCard);
    fixture.componentRef.setInput('channel', channel);
    fixture.componentRef.setInput('channels', [channel]);
    fixture.componentRef.setInput('selfName', 'Ben');
    const [enter, rename] = [vi.fn(), vi.fn()];
    fixture.componentInstance.enter.subscribe(enter);
    fixture.componentInstance.rename.subscribe(rename);
    const card: HTMLElement = fixture.nativeElement;
    document.body.append(card);
    await fixture.whenStable();
    const button = (label: string) =>
      card.querySelector<HTMLElement>(`button[aria-label="${label}"]`);
    const field = () => card.querySelector<HTMLInputElement>('.name-field');
    const startRenaming = async () => {
      button('Rename')!.click();
      await fixture.whenStable();
    };
    const press = async (key: string, options: KeyboardEventInit = {}) => {
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...options }));
      await fixture.whenStable();
    };
    return { fixture, card, enter, rename, button, field, startRenaming, press };
  }

  describe('renaming', () => {
    it('starts with the name it has, ready to be typed over', async () => {
      const { field, enter, startRenaming } = await open();
      await startRenaming();
      expect(document.activeElement).toBe(field());
      expect(field()!.value).toBe('Games');
      expect(field()!.selectionEnd).toBe('Games'.length);
      expect(enter).not.toHaveBeenCalled();
    });

    it('sends the new name once, although the field loses the focus as it goes', async () => {
      const { field, enter, rename, startRenaming, press } = await open();
      await startRenaming();
      field()!.value = 'Music';
      const saved = press('Enter');
      // A browser does this by itself.
      field()!.dispatchEvent(new FocusEvent('blur'));
      await saved;
      expect(field()).toBeNull();
      expect(rename).toHaveBeenCalledExactlyOnceWith('Music');
      expect(enter).not.toHaveBeenCalled();
    });

    it('saves when one clicks elsewhere', async () => {
      const { fixture, field, rename, startRenaming } = await open();
      await startRenaming();
      field()!.value = 'Music';
      field()!.blur();
      await fixture.whenStable();
      expect(rename).toHaveBeenCalledExactlyOnceWith('Music');
    });

    it('is dropped with Escape', async () => {
      const { field, rename, startRenaming, press } = await open();
      await startRenaming();
      field()!.value = 'Music';
      await press('Escape');
      expect(field()).toBeNull();
      expect(rename).not.toHaveBeenCalled();
    });

    it('leaves Enter to the suggestions of an input method', async () => {
      const { field, rename, startRenaming, press } = await open();
      await startRenaming();
      await press('Enter', { isComposing: true });
      expect(field()).not.toBeNull();
      expect(rename).not.toHaveBeenCalled();
    });

    it('does not undo the name someone else gave it meanwhile', async () => {
      const { fixture, field, rename, startRenaming, press } = await open();
      await startRenaming();
      const renamed = { ...games, name: 'Films', givenName: 'Films' };
      fixture.componentRef.setInput('channel', renamed);
      await fixture.whenStable();
      expect(field()!.value).toBe('Games');
      await press('Enter');
      expect(rename).not.toHaveBeenCalled();
    });
  });

  it('is entered with a click or a key, unless we are in it', async () => {
    const { fixture, card, enter } = await open();
    card.click();
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(enter).toHaveBeenCalledTimes(2);
    fixture.componentRef.setInput('channel', { ...games, here: true });
    await fixture.whenStable();
    card.click();
    expect(enter).toHaveBeenCalledTimes(2);
  });

  it('takes only people who are not in it yet', async () => {
    const { fixture, card } = await open({ ...games, members: [mia] });
    const mover = TestBed.inject(UserMover);
    const takes = async (id: string) => {
      mover.dragged.set({ id, name: 'someone' });
      await fixture.whenStable();
      return card.dataset['drop'] === 'g1';
    };
    expect(await takes('p1')).toBe(false);
    expect(await takes('p2')).toBe(true);
    expect(await takes(SELF)).toBe(true);
    fixture.componentRef.setInput('channel', { ...games, here: true });
    expect(await takes(SELF)).toBe(false);
  });
});
