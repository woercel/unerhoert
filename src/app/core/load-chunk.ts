/** A part of the app that is loaded on demand did not arrive. */
export class ChunkLoadError extends Error {
  override readonly name = 'ChunkLoadError';
}

/**
 * Loads a part of the app on demand. A deployment replaces those files under new names, so a tab
 * opened before it cannot get them anymore; that has to be told apart from other errors, because
 * only a reload helps.
 */
export async function loadChunk<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (cause) {
    throw new ChunkLoadError(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}
