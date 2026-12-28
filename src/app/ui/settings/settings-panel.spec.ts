import { TestBed } from '@angular/core/testing';
import { AudioEngine } from '../../core/audio/audio-engine';
import { I18n } from '../../core/i18n/language';
import { ChunkLoadError } from '../../core/load-chunk';
import { RoomService } from '../../core/net/room';
import { RecordingSetupLauncher } from '../recording-setup/recording-setup-launcher';
import { Feedback } from '../shared/feedback';
import { SettingsPanel } from './settings-panel';

describe('SettingsPanel', () => {
  beforeEach(() => localStorage.clear());

  async function open() {
    const fixture = TestBed.createComponent(SettingsPanel);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const text = () => element.querySelector('mat-tab-nav-panel')?.textContent ?? '';
    const choose = async (index: number) => {
      element.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index].click();
      await fixture.whenStable();
    };
    return { fixture, element, text, choose };
  }

  it('opens with input and output', async () => {
    const { text } = await open();
    expect(text()).toContain('Input');
    expect(text()).toContain('Output');
    expect(text()).not.toContain('Your name');
  });

  it('shows the rest in the other tabs', async () => {
    const { text, choose } = await open();

    await choose(1);
    expect(text()).toContain('Your name');
    expect(text()).toContain('Mute key');
    expect(text()).not.toContain('Input');

    await choose(2);
    expect(text()).toContain('Language');
    expect(text()).toContain('Connection log');
    expect(text()).not.toContain('Your name');
  });

  it('starts each tab at the top', async () => {
    const { element, choose } = await open();
    const panel = element.querySelector('mat-tab-nav-panel')!;
    panel.scrollTop = 200;

    await choose(2);
    expect(panel.scrollTop).toBe(0);
  });

  it('offers to reload if a language is gone since a new version is out', async () => {
    vi.spyOn(TestBed.inject(I18n), 'switch').mockRejectedValue(new ChunkLoadError());
    const offer = vi.spyOn(TestBed.inject(Feedback), 'offer').mockReturnValue(null as never);
    const { fixture, element, choose } = await open();
    await choose(2);

    element.querySelector<HTMLElement>('mat-button-toggle[lang="de"] button')!.click();
    await fixture.whenStable();
    expect(offer).toHaveBeenCalledExactlyOnceWith(
      'outdated.message',
      'outdated.reload',
      expect.anything(),
    );
  });

  it('offers the recording setup again, also once another tab is open', async () => {
    TestBed.inject(RoomService).status.set('joined');
    vi.spyOn(TestBed.inject(AudioEngine), 'reopenInput').mockResolvedValue();
    const offer = vi.spyOn(TestBed.inject(Feedback), 'offer').mockReturnValue(null as never);
    const setup = vi.spyOn(TestBed.inject(RecordingSetupLauncher), 'open').mockResolvedValue();
    const { fixture, element, choose } = await open();
    const closed = vi.fn();
    fixture.componentInstance.close.subscribe(closed);

    element.querySelector<HTMLElement>('mat-slide-toggle button')!.click();
    await choose(1);
    expect(offer).toHaveBeenCalledOnce();

    offer.mock.calls[0][2]?.onAction?.();
    expect(closed).toHaveBeenCalledOnce();
    expect(setup).toHaveBeenCalledOnce();
  });
});
