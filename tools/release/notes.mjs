/**
 * Prints the text of a release for GitHub, or with --title its title.
 *
 *   node tools/release/notes.mjs v1.1.0 [--title]
 */
import { readFileSync } from 'node:fs';

const [tag, option] = process.argv.slice(2);
const releases = JSON.parse(
  readFileSync(new URL('../../src/app/core/release/releases.json', import.meta.url), 'utf8'),
);
const index = releases.findIndex(({ version }) => `v${version}` === tag);
if (index < 0) throw new Error(`releases.json has no ${tag}`);

const { version, beast, news } = releases[index];
const { features, fixes } = news.en;
const repository = process.env.GITHUB_REPOSITORY ?? 'woercel/unerhoert';

if (option === '--title') {
  console.log(`Unerhört ${version.replace(/\.0$/, '')} “${beast.name}”`);
} else {
  const picture = `https://raw.githubusercontent.com/${repository}/${tag}/public/beasts/${version}.svg`;
  const parts = [`<img src="${picture}" alt="${beast.name}" width="200" align="right">`];
  if (features.length) {
    parts.push("## What's new", features.map((f) => `- **${f.title}:** ${f.text}`).join('\n'));
  }
  if (fixes.length) parts.push('## Fixed', fixes.map((fix) => `- ${fix}`).join('\n'));
  const before = releases[index + 1];
  if (before) {
    const compare = `https://github.com/${repository}/compare/v${before.version}...${tag}`;
    parts.push(`[All changes since ${before.version}](${compare})`);
  }
  console.log(parts.join('\n\n'));
}
