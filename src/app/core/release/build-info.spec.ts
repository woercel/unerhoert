import { parseBuildInfo } from './build-info';

describe('parseBuildInfo', () => {
  it('reads what the build wrote', () => {
    expect(parseBuildInfo('88a023d 3 2026-12-25T13:20:00.000Z')).toEqual({
      commit: '88a023d',
      ahead: 3,
      time: new Date(Date.UTC(2026, 11, 25, 13, 20)),
    });
  });

  it('knows nothing about a build made by hand', () => {
    expect(parseBuildInfo('')).toBeNull();
    expect(parseBuildInfo('88a023d')).toBeNull();
    expect(parseBuildInfo('88a023d x 2026-12-25T13:20:00.000Z')).toBeNull();
  });
});
