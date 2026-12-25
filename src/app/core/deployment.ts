/** Filled in by the build, see `define` in angular.json. */
declare const PRIVACY_PAGES: boolean;

/**
 * Whether this build comes with the privacy policy from `deploy/`. It names who runs the site, so
 * only the build for unerhört.app has it, not every copy of the app.
 */
export const HAS_PRIVACY_PAGES = PRIVACY_PAGES;
