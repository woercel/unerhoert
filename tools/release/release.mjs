/**
 * Makes a release: `npm run release`, or `npm run release -- patch|minor|major` to set the step
 * instead of having it worked out from the commits. See "Releases" in the README.
 */
import { exec, execFileSync, execSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { promisify, styleText } from 'node:util';
import { BEASTS, drawBeast } from './beasts.mjs';
import { showBeasts } from './readme.mjs';

const RELEASES = 'src/app/core/release/releases.json';
const README = 'README.md';
const DRAFT = 'release-draft.json';
const STEPS = ['patch', 'minor', 'major'];
const TODO = 'TODO';

process.chdir(fileURLToPath(new URL('../..', import.meta.url)));

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
const green = (text) => styleText('green', text);
const yellow = (text) => styleText('yellow', text);
const done = (text) => console.log(`${green('✓')} ${text}`);

/** Something the person at the keyboard has to sort out, told without a stack trace. */
class Stop extends Error {}

try {
  await release();
} catch (error) {
  if (!(error instanceof Stop)) throw error;
  console.error(`\n${styleText('red', error.message)}`);
  process.exitCode = 1;
}

async function release() {
  const wanted = process.argv[2];
  if (wanted && !STEPS.includes(wanted)) throw new Stop(`Möglich sind: ${STEPS.join(', ')}`);
  checkRepository();

  const { version: from } = readJson('package.json');
  const commits = commitsSince(`v${from}`);
  const features = commits.filter(({ type }) => type === 'feat');
  const fixes = commits.filter(({ type }) => type === 'fix');
  const step = wanted ?? stepFor(commits);
  if (!step) throw new Stop(`Seit ${from} gibt es nichts, was ein Release braucht.`);

  const version = raise(from, step);
  if (git('tag', '--list', `v${version}`)) {
    throw new Stop(
      `Den Tag v${version} gibt es schon, vermutlich von einem Release, das du zurückgenommen hast.\n` +
        `Dann lösch ihn zuerst: git tag -d v${version}`,
    );
  }
  const releases = readJson(RELEASES);
  const { beast, plasters } = beastFor(step, version, releases[0]);
  console.log(`\nNeue Funktionen: ${features.length}, behobene Fehler: ${fixes.length}`);
  console.log(`${from} → ${green(version)}   Bestie: ${yellow(beast.name)}\n`);

  const news = await writeNews(from, version, [...features, ...fixes]);
  done('Neuigkeiten auf Deutsch und Englisch');

  const picture = `public/beasts/${version}.svg`;
  const changed = [RELEASES, README, 'package.json', 'package-lock.json'];
  // Without a listener Ctrl+C would end this process before it can clean up.
  let interrupted = false;
  const interrupt = () => (interrupted = true);
  process.on('SIGINT', interrupt);
  const run = async (command) => {
    const running = promisify(exec)(command, { maxBuffer: 64 * 1024 * 1024 });
    // Windows asks whether to end a batch file after Ctrl+C and would wait for the answer.
    running.child.stdin.end();
    await running;
    if (interrupted) throw new Error('Ctrl+C');
  };
  try {
    const { background, light } = beast.colors;
    const entry = {
      version,
      date: today(),
      beast: { name: beast.name, background, accent: light },
      news,
    };
    writeFileSync(picture, drawBeast(beast, plasters));
    writeJson(RELEASES, [entry, ...releases]);
    writeFileSync(README, showBeasts(readFileSync(README, 'utf8'), [entry, ...releases]));
    await run(`npx prettier --write ${RELEASES}`);
    await run(`npm version ${version} --no-git-tag-version`);
    done('package.json und package-lock.json');
    await run('npm run test:ci');
    await run('npm run build');
    done('Tests und Build');
    git('add', picture, ...changed);
    git('commit', '-m', `chore: release ${version}`);
  } catch (error) {
    git('reset', '--quiet');
    git('checkout', '--', ...changed);
    rmSync(picture, { force: true });
    console.error(error.stdout ?? error.message, error.stderr ?? '');
    throw new Stop('Abgebrochen, alles ist wieder wie vorher. Der Entwurf bleibt liegen.');
  } finally {
    process.off('SIGINT', interrupt);
  }
  done(`Commit chore: release ${version}`);
  git('tag', '-a', `v${version}`, '-m', `chore: release ${version}`);
  done(`Tag v${version}`);

  // Both or none: the build looks for the tag to tell which release it belongs to.
  const push = ['push', '--atomic', 'origin', 'main', `v${version}`];
  const later = `Commit und Tag sind fertig. Später geht es weiter mit:\n  git ${push.join(' ')}`;
  if (!(await confirm('\nPushen und veröffentlichen?'))) {
    console.log(`\nNoch nicht veröffentlicht. ${later}`);
    return;
  }
  try {
    execFileSync('git', push, { stdio: 'inherit' });
  } catch {
    throw new Stop(
      `Das Pushen hat nicht geklappt. ${later}\n` +
        'Gibt es auf GitHub neuere Commits, nimm das Release zurück, hol sie und fang noch mal an:\n' +
        `  git tag -d v${version}\n  git reset --hard HEAD~1\n  git pull`,
    );
  }
  rmSync(DRAFT);
  console.log(`\n${green(`${beast.name} ist los.`)}`);
}

/** Only what is on main and nowhere else in the works goes into a release. */
function checkRepository() {
  if (git('branch', '--show-current') !== 'main') throw new Stop('Releases gibt es nur von main.');
  if (git('status', '--porcelain')) throw new Stop('Es gibt noch Änderungen ohne Commit.');
  git('fetch', '--quiet', '--tags', 'origin', 'main');
  if (git('rev-list', '--count', 'HEAD..FETCH_HEAD') !== '0') {
    throw new Stop('Auf GitHub gibt es neuere Commits. Hol sie zuerst mit git pull.');
  }
}

function commitsSince(tag) {
  if (!git('tag', '--list', tag)) throw new Stop(`Der Tag ${tag} fehlt.`);
  const log = git('log', '--format=%H%x1f%s%x1f%b%x1e', '--no-merges', `${tag}..HEAD`);
  return log
    .split('\x1e')
    .map((commit) => commit.trim())
    .filter(Boolean)
    .map((commit) => {
      const [hash, subject, body = ''] = commit.split('\x1f');
      const [, type, bang, text] = /^(\w+)(?:\([^)]*\))?(!)?: (.+)$/.exec(subject) ?? [];
      return {
        hash: hash.slice(0, 10),
        type,
        text,
        breaking: !!bang || /^BREAKING[ -]CHANGE:/m.test(body),
      };
    });
}

function stepFor(commits) {
  if (commits.some(({ breaking }) => breaking)) return 'major';
  if (commits.some(({ type }) => type === 'feat')) return 'minor';
  return commits.some(({ type }) => type === 'fix') ? 'patch' : null;
}

function raise(version, step) {
  const [major, minor, patch] = version.split('.').map(Number);
  if (step === 'major') return `${major + 1}.0.0`;
  return step === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
}

/** The next beast, or for a release of fixes the last one with a plaster for each of them. */
function beastFor(step, version, last) {
  const current = BEASTS.findIndex(({ name }) => name === last.beast.name);
  const beast = BEASTS[step === 'patch' ? current : current + 1];
  if (!beast?.colors) throw new Stop('Es fehlt eine Bestie: tools/release/beasts.mjs');
  return { beast, plasters: Number(version.split('.')[2]) };
}

/** Lets the draft be edited until nothing is missing. */
async function writeNews(from, version, commits) {
  // Left over from a release that was pushed by hand.
  if (draftVersion() === from) rmSync(DRAFT);
  for (;;) {
    updateDraft(version, commits);
    console.log('Der Entwurf der Neuigkeiten ist im Editor offen.');
    console.log('Speichern und schließen, dann geht es weiter.\n');
    execSync(`${editor()} ${DRAFT}`, { stdio: 'inherit' });
    const problem = problemWithDraft(commits);
    if (!problem) break;
    console.log(yellow(problem));
    if (!(await confirm('Noch mal öffnen?'))) throw new Stop('Der Entwurf bleibt liegen.');
  }
  const { de, en } = readJson(DRAFT);
  return { de, en };
}

function draftVersion() {
  try {
    return readJson(DRAFT).version;
  } catch {
    return null;
  }
}

/**
 * Adds what was committed since the draft was written and leaves the rest of it alone, also when
 * the version has changed. The draft knows its commits, so an entry taken out on purpose stays out.
 */
function updateDraft(version, commits) {
  const empty = { summary: '', features: [], fixes: [] };
  let draft = { version, commits: [], de: empty, en: empty };
  if (existsSync(DRAFT)) {
    try {
      draft = readJson(DRAFT);
    } catch {
      return; // The check after editing tells what is wrong with it.
    }
    if (!isDraft(draft)) return;
  }
  const added = missingIn(draft, commits);
  if (existsSync(DRAFT) && added.length) console.log(`Neue Commits im Entwurf: ${added.length}\n`);

  const features = added.filter(({ type }) => type === 'feat');
  const fixes = added.filter(({ type }) => type === 'fix');
  // Commits are in English, so in German everything is left to do.
  const extend = (news, mark, onlyFixes) => ({
    summary: summaryFor(news, features, onlyFixes),
    features: [
      ...news.features,
      ...features.map(({ text }) => ({ title: mark + text, text: TODO })),
    ],
    fixes: [...news.fixes, ...fixes.map(({ text }) => mark + text)],
  });
  writeJson(DRAFT, {
    version,
    commits: [...draft.commits, ...added.map(({ hash }) => hash)],
    de: extend(draft.de, `${TODO} `, 'Fehler behoben'),
    en: extend(draft.en, '', 'Bug fixes'),
  });
}

/** Nothing announces a release of fixes, so its summary matters only with the first feature. */
function summaryFor(news, features, onlyFixes) {
  if (features.length && !news.features.length) return `${TODO} ${news.summary}`.trim();
  return news.summary || onlyFixes;
}

function missingIn(draft, commits) {
  return commits.filter(({ hash }) => !draft.commits.includes(hash));
}

function isDraft(draft) {
  return (
    Array.isArray(draft?.commits) &&
    [draft.de, draft.en].every((news) => Array.isArray(news?.features) && Array.isArray(news.fixes))
  );
}

function problemWithDraft(commits) {
  let draft;
  try {
    draft = readJson(DRAFT);
  } catch (error) {
    return `Das ist kein gültiges JSON: ${error.message}`;
  }
  if (!isDraft(draft)) return 'Im Entwurf fehlt etwas.';
  if (JSON.stringify(draft).includes(TODO)) return `Es steht noch ${TODO} im Entwurf.`;
  if (missingIn(draft, commits).length) return 'Im Entwurf fehlen noch neue Commits.';
  const { de, en } = draft;
  if (![de, en].every(isNews)) return 'Im Entwurf fehlt etwas oder es ist leer.';
  if (de.features.length !== en.features.length || de.fixes.length !== en.fixes.length) {
    return 'Deutsch und Englisch haben nicht gleich viele Einträge.';
  }
  return de.features.length + de.fixes.length ? null : 'Es gibt keine Neuigkeiten.';
}

function isNews(news) {
  const isText = (text) => typeof text === 'string' && text.trim() !== '';
  return (
    isText(news?.summary) &&
    Array.isArray(news.features) &&
    news.features.every(({ title, text }) => isText(title) && isText(text)) &&
    Array.isArray(news.fixes) &&
    news.fixes.every(isText)
  );
}

function editor() {
  const chosen = process.env.VISUAL || process.env.EDITOR || gitEditor();
  if (chosen) return chosen;
  try {
    execSync('code --version', { stdio: 'ignore' });
    return 'code --wait';
  } catch {
    return process.platform === 'win32' ? 'notepad' : 'vi';
  }
}

function gitEditor() {
  try {
    return git('config', 'core.editor');
  } catch {
    return '';
  }
}

/** The day here, not in UTC. */
function today() {
  const now = new Date();
  const two = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

async function confirm(question) {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new Promise((resolve) => lines.once('close', () => resolve('')));
  const answer = await Promise.race([lines.question(`${question} ${yellow('(j/n)')} `), closed]);
  lines.close();
  return /^(j|ja|y|yes)$/i.test(answer.trim());
}
