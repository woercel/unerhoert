import { milliseconds, percent, rate, shortRate } from './format';

describe('format', () => {
  it('changes the unit of a rate where it gets long', () => {
    expect(rate('de', 128)).toBe('128 kbit/s');
    expect(rate('de', 4_620)).toBe('4,6 Mbit/s');
    expect(rate('en', 4_620)).toBe('4.6 Mbit/s');
    expect(shortRate('en', 999)).toBe('999 k');
    expect(shortRate('en', 1_000)).toBe('1.0 M');
  });

  it('keeps small losses visible and marks what is unknown', () => {
    expect(percent('en', 0)).toBe('0 %');
    expect(percent('en', 1.84)).toBe('1.8 %');
    expect(percent('en', 30.2)).toBe('30 %');
    expect(percent('en', null)).toBe('–');
    expect(milliseconds(null)).toBe('–');
    expect(rate('en', null)).toBe('–');
  });
});
