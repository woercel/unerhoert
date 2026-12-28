import { TestBed } from '@angular/core/testing';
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
    return { element, text, choose };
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
});
