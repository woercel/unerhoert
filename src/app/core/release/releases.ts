import data from './releases.json';

/** What a release brought, told for the people who use the app. */
export type ReleaseNews = {
  /** The new things in a few words, for the card at the entrance. */
  summary: string;
  features: { title: string; text: string }[];
  fixes: string[];
};

export type Release = {
  version: string;
  date: string;
  beast: { name: string; background: string; accent: string };
  news: { de: ReleaseNews; en: ReleaseNews };
};

/** All releases, the newest first. `npm run release` adds them. */
export const RELEASES: readonly Release[] = data;

export const CURRENT_RELEASE = RELEASES[0];

/** The last release with something new to show; one with nothing but fixes is not announced. */
export const LATEST_NEWS =
  RELEASES.find(({ news }) => news.en.features.length > 0) ?? CURRENT_RELEASE;

/** 1.1 for 1.1.0, but 1.1.1 in full. */
export function shortVersion({ version }: Release): string {
  return version.replace(/\.0$/, '');
}

export function beastPicture({ version }: Release): string {
  return `beasts/${version}.svg`;
}
