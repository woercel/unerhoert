import { DOCUMENT, InjectionToken, inject } from '@angular/core';

export type BuildInfo = {
  commit: string;
  /** Commits since the release. */
  ahead: number;
  time: Date;
};

/**
 * Which commit is running, null for a build made by hand. `tools/build-info.mjs` writes it into
 * index.html after the build: every push goes live, not only the releases.
 */
export const BUILD_INFO = new InjectionToken<BuildInfo | null>('BUILD_INFO', {
  factory: () =>
    parseBuildInfo(
      inject(DOCUMENT).querySelector<HTMLMetaElement>('meta[name="build"]')?.content ?? '',
    ),
});

export function parseBuildInfo(content: string): BuildInfo | null {
  const [commit, ahead, time] = content.split(' ');
  const date = new Date(time);
  if (!commit || !/^\d+$/.test(ahead) || Number.isNaN(date.getTime())) return null;
  return { commit, ahead: Number(ahead), time: date };
}
