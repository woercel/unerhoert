import { ChunkLoadError, loadChunk } from './load-chunk';

describe('loadChunk', () => {
  it('passes on what was loaded', async () => {
    await expect(loadChunk(async () => 'part')).resolves.toBe('part');
  });

  it('marks a failed load, whatever the browser calls it', async () => {
    const load = () => Promise.reject(new TypeError('Importing a module script failed.'));
    await expect(loadChunk(load)).rejects.toBeInstanceOf(ChunkLoadError);
  });
});
