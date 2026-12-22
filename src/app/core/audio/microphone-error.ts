/** Translation key for why the microphone could not be opened, null for any other error. */
export function microphoneErrorKey(error: unknown): string | null {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'NotAllowedError') return 'join.micDenied';
  if (name === 'NotFoundError') return 'join.micMissing';
  return null;
}
