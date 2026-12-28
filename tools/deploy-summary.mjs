/**
 * Prints what just went live, for the page of the run on GitHub. Runs in the CI after the
 * deployment, needs the whole history with its tags and the `gh` command.
 *
 *   node tools/deploy-summary.mjs >> "$GITHUB_STEP_SUMMARY"
 *
 * PAGE_URL, UNIT_TESTS, COVERAGE and BROWSER_TESTS come from the other jobs.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { domainToUnicode } from 'node:url';

const {
  GITHUB_REPOSITORY: repository,
  GITHUB_RUN_ID: run,
  GITHUB_SHA: sha,
  PAGE_URL,
  UNIT_TESTS,
  COVERAGE,
  BROWSER_TESTS,
} = process.env;
const github = `https://github.com/${repository}`;

const output = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();
const git = (...args) => output('git', ...args);
const api = (path) => JSON.parse(output('gh', 'api', `repos/${repository}/actions/${path}`));

const { version, beast } = JSON.parse(
  readFileSync(new URL('../src/app/core/release/releases.json', import.meta.url), 'utf8'),
)[0];

function headline() {
  const picture = `https://raw.githubusercontent.com/${repository}/${sha}/public/beasts/${version}.svg`;
  const { hostname, pathname } = new URL(PAGE_URL);
  const address = `${domainToUnicode(hostname)}${pathname}`.replace(/\/$/, '');
  return [
    `<img src="${picture}" alt="${beast.name}" width="160" align="right">`,
    `## Unerhört ${version} “${beast.name}” is live`,
    [
      `**[${address}](https://${address}/)**`,
      sinceRelease(),
      `[\`${sha.slice(0, 7)}\`](${github}/commit/${sha})`,
    ]
      .filter(Boolean)
      .join(' · '),
  ];
}

function sinceRelease() {
  const tag = `v${version}`;
  // A copy of the repo does not have to come with the tags.
  if (!git('tag', '--list', tag)) return '';
  const count = Number(git('rev-list', '--count', `${tag}..${sha}`));
  return count
    ? `${count} commit${count === 1 ? '' : 's'} since the release`
    : 'the release itself';
}

function jobTable() {
  const { jobs } = api(`runs/${run}/jobs`);
  const duration = (name) => {
    const job = jobs.find((found) => found.name.endsWith(name));
    if (!job?.completed_at) return '';
    const seconds = Math.round((new Date(job.completed_at) - new Date(job.started_at)) / 1000);
    return seconds < 60
      ? `${seconds} s`
      : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} min`;
  };
  const passed = (count) => `✅ ${count ? `${count} ` : ''}passed`;
  // Lines that the unit tests run through; those in the browser do not count.
  const coverage = COVERAGE ? `${Math.round(Number(COVERAGE))} %` : '';
  return [
    '| | Result | Coverage | Time |',
    '|---|---|--:|--:|',
    `| 🧪 Unit tests | ${passed(UNIT_TESTS)} | ${coverage} | ${duration('Unit tests')} |`,
    `| 🎭 Browser tests | ${passed(BROWSER_TESTS)} | | ${duration('Browser tests')} |`,
    `| 📦 Build | ✅ done | | ${duration('Build')} |`,
  ].join('\n');
}

/** Everything since the last run that went live: one that failed did not bring its commits out. */
function news() {
  const { workflow_id } = api(`runs/${run}`);
  const query = 'branch=main&status=success&per_page=20';
  const before = api(`workflows/${workflow_id}/runs?${query}`).workflow_runs.find(
    ({ event, id }) => event !== 'pull_request' && id < Number(run),
  )?.head_sha;
  if (!before) return [];
  const commits = git('log', '--format=%h %s', `${before}..${sha}`).split('\n').filter(Boolean);
  if (!commits.length) return [];
  const list = commits.map((commit) => {
    const [, hash, subject] = commit.match(/^(\S+) (.*)$/);
    return `- [\`${hash}\`](${github}/commit/${hash}) ${subject.replaceAll('<', '&lt;')}`;
  });
  return ['### New since the last deployment', list.join('\n')];
}

console.log([...headline(), jobTable(), ...news()].join('\n\n'));
