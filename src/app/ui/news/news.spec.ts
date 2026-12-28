import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { ChunkLoadError } from '../../core/load-chunk';
import { CURRENT_RELEASE, LATEST_NEWS, Release } from '../../core/release/releases';
import { Settings } from '../../core/settings';
import { readStored, writeStored } from '../../core/storage';
import { Entrance } from '../entrance/entrance';
import { Feedback } from '../shared/feedback';
import { NewsDialog } from './news-dialog';

describe('News', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => localStorage.clear());

  const card = async () => {
    const fixture = TestBed.createComponent(Entrance);
    await fixture.whenStable();
    return () => (fixture.nativeElement as HTMLElement).querySelector('app-news-card');
  };
  const comeBack = () => {
    writeStored('setupOffered', true);
    writeStored('seenNews', '0.9.0');
  };

  it('tells those who come back about the last release', async () => {
    comeBack();
    expect((await card())()?.textContent).toContain(LATEST_NEWS.beast.name);
  });

  it('has nothing to announce to a newcomer, not even after joining', async () => {
    writeStored('seenNews', '0.9.0');
    expect((await card())()).toBeNull();
    TestBed.inject(Settings).setupOffered.set(true);
    await vi.waitFor(() => expect(readStored('seenNews', '')).toBe(LATEST_NEWS.version));
  });

  it('is gone for good once it was hidden', async () => {
    comeBack();
    const find = await card();
    find()?.querySelector<HTMLButtonElement>('button[matIconButton]')?.click();
    await vi.waitFor(() => expect(find()).toBeNull());
    expect(readStored('seenNews', '')).toBe(LATEST_NEWS.version);
  });

  it('opens what is new and counts as seen then', async () => {
    comeBack();
    const find = await card();
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue(undefined as never);
    find()?.querySelector<HTMLButtonElement>('.open')?.click();
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    expect(open.mock.calls[0][1]?.data).toBe(LATEST_NEWS);
    await vi.waitFor(() => expect(readStored('seenNews', '')).toBe(LATEST_NEWS.version));
  });

  it('comes back if the dialog could not be loaded', async () => {
    comeBack();
    const find = await card();
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(() => {
      throw new ChunkLoadError();
    });
    const offer = vi.spyOn(TestBed.inject(Feedback), 'offer');
    find()?.querySelector<HTMLButtonElement>('.open')?.click();
    await vi.waitFor(() => expect(offer).toHaveBeenCalled());
    expect(open).toHaveBeenCalled();
    expect(TestBed.inject(Settings).seenNews()).toBe('0.9.0');
  });

  describe('dialog', () => {
    const show = async (release: Release) => {
      TestBed.configureTestingModule({
        providers: [{ provide: MAT_DIALOG_DATA, useValue: release }],
      });
      const fixture = TestBed.createComponent(NewsDialog);
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).textContent;
    };

    it('shows the new features', async () => {
      expect(await show(LATEST_NEWS)).toContain(LATEST_NEWS.news.en.features[0].title);
    });

    it('shows the fixes of a release with nothing else', async () => {
      const news = { summary: 'Bug fixes', features: [], fixes: ['No more crackling'] };
      const text = await show({
        ...CURRENT_RELEASE,
        version: '9.9.9',
        news: { de: news, en: news },
      });
      expect(text).toContain('Fixed');
      expect(text).toContain('No more crackling');
    });
  });
});
