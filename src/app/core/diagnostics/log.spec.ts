import {
  LOG_MAX_ENTRIES,
  clearLog,
  describe as describeValue,
  flushLog,
  formatLog,
  log,
} from './log';

describe('log', () => {
  beforeEach(() => {
    localStorage.clear();
    clearLog();
  });

  it('keeps only the newest entries', () => {
    for (let i = 0; i < LOG_MAX_ENTRIES + 5; i++) log('test', `entry ${i}`);
    const entries = flushLog();
    expect(entries.length).toBe(LOG_MAX_ENTRIES);
    expect(entries[0].msg).toBe('entry 5');
  });

  it('keeps what another tab saved in the meantime', () => {
    log('test', 'mine');
    localStorage.setItem('p2pv.log', JSON.stringify([{ t: 1, tag: 'other', msg: 'theirs' }]));
    expect(flushLog().map((entry) => entry.msg)).toEqual(['theirs', 'mine']);
  });

  it('is saved so it survives a reload', () => {
    log('test', 'before reload');
    flushLog();
    expect(localStorage.getItem('p2pv.log')).toContain('before reload');
  });

  it('formats one line per entry under the header', () => {
    const text = formatLog(
      [{ t: new Date(2026, 11, 12, 9, 5, 7, 42).getTime(), tag: 'peer', msg: 'hi' }],
      ['Header'],
    );
    expect(text).toBe('Header\n\n2026-12-12 09:05:07.042 [peer] hi\n');
  });

  it('describes errors and objects readably', () => {
    expect(describeValue(new TypeError('boom'))).toBe('TypeError: boom');
    expect(describeValue({ a: 1 })).toBe('{"a":1}');
    expect(describeValue('text')).toBe('text');
  });
});
