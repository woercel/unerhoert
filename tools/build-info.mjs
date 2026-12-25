/**
 * Writes the commit, the commits since the release and the time into a built index.html, for the
 * line at the bottom of the engine room. Needs the whole history with its tags.
 *
 *   node tools/build-info.mjs dist/unerhoert/browser/index.html
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const EMPTY = /<meta name="build" content(="")?>/;
const file = process.argv[2];
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
if (!git('tag', '--list', `v${version}`)) {
  // A copy of the repo does not have to come with the tags.
  console.log(`No tag v${version}, the build stays without its commit.`);
  process.exit();
}

const html = readFileSync(file, 'utf8');
if (!EMPTY.test(html)) throw new Error(`${file} has no empty meta tag for the build`);
const commit = git('rev-parse', '--short=7', 'HEAD');
const ahead = git('rev-list', '--count', `v${version}..HEAD`);
const info = `${commit} ${ahead} ${new Date().toISOString()}`;
writeFileSync(file, html.replace(EMPTY, `<meta name="build" content="${info}">`));
console.log(`Build: ${info}`);
