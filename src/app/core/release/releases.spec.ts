import packageJson from '../../../../package.json';
import { CURRENT_RELEASE, LATEST_NEWS, RELEASES, shortVersion } from './releases';

describe('releases', () => {
  it('start with the version in package.json', () => {
    expect(CURRENT_RELEASE.version).toBe(packageJson.version);
  });

  it('go from new to old', () => {
    const dates = RELEASES.map(({ date }) => date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('tell the same in German and English', () => {
    for (const { version, news } of RELEASES) {
      expect(news.de.features.length, version).toBe(news.en.features.length);
      expect(news.de.fixes.length, version).toBe(news.en.fixes.length);
    }
  });

  it('announce only what has something new', () => {
    expect(LATEST_NEWS.news.en.features.length).toBeGreaterThan(0);
  });

  it('shorten the version of a release with new features', () => {
    expect(shortVersion({ ...CURRENT_RELEASE, version: '1.10.0' })).toBe('1.10');
    expect(shortVersion({ ...CURRENT_RELEASE, version: '2.0.0' })).toBe('2.0');
    expect(shortVersion({ ...CURRENT_RELEASE, version: '1.1.10' })).toBe('1.1.10');
  });
});
